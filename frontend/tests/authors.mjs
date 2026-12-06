import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { SITE, path, api, database, registerAndLogin } from "./support.mjs";

const prefix = `frontend-e2e-authors-${randomUUID().slice(0, 8)}`;
const usernames = [`${prefix}-first`, `${prefix}-second`];
const password = `Test-${randomUUID()}`;
const ids = [];
const browser = await chromium.launch({ headless: true });
const owner = await browser.newContext();
const guest = await browser.newContext();
const page = await owner.newPage();
const visitor = await guest.newPage();
const errors = [];
for (const target of [page, visitor]) target.on("pageerror", error => errors.push(error.message));

try {
  const user = await registerAndLogin(page, usernames[0], password);
  await api(owner, "/api/v1/auth/register", { method: "POST", body: {
    username: usernames[1], email: `${usernames[1]}@example.com`, password,
  } }, 201);
  for (let index = 0; index < 15; index += 1) {
    ids.push(await api(owner, "/api/v1/posts/", { method: "POST", body: {
      title: `${prefix} published-${index}`, content: "作者公开文章验收内容",
      status: index < 12 ? "published" : index === 12 ? "draft" : "archived",
    } }, 201));
  }

  await visitor.goto(`${SITE}/index.html`);
  await visitor.waitForFunction(() => !document.getElementById("search-button").disabled);
  await visitor.locator("#search-type").selectOption("authors");
  await visitor.locator("#keyword").fill(prefix);
  const searchRequest = visitor.waitForRequest(request => new URL(request.url()).pathname === "/api/v1/users/");
  await visitor.locator("#search-button").click();
  const searchUrl = new URL((await searchRequest).url());
  assert.equal(searchUrl.searchParams.get("username"), prefix);
  assert.equal(searchUrl.searchParams.has("keyword"), false);
  await visitor.locator("#list-wait").waitFor({ state: "hidden" });
  assert.equal(await visitor.locator("#list-error").isVisible(), false, await visitor.locator("#list-error").textContent());
  assert.equal(await visitor.locator(".author-card").count(), 2);
  assert.equal(await visitor.locator("#pagination .metadata").textContent(), "共 2 位作者");
  assert.equal(await visitor.locator("#tag-filter").isVisible(), false);
  assert.equal(await visitor.locator("#latest-section").isVisible(), false);
  assert.equal(new URL(visitor.url()).searchParams.get("type"), "authors");
  await visitor.reload();
  await visitor.locator("#list-wait").waitFor({ state: "hidden" });
  assert.equal(await visitor.locator("#search-type").inputValue(), "authors");
  console.log("PASS 作者用户名搜索、多个作者结果和地址状态恢复");

  await visitor.getByRole("link", { name: usernames[0], exact: true }).click();
  await visitor.locator("#list-wait").waitFor({ state: "hidden" });
  assert.equal(await visitor.locator("#list-error").isVisible(), false, await visitor.locator("#list-error").textContent());
  assert.equal(await visitor.locator("#author-name").textContent(), usernames[0]);
  const expectedDate = new Date(user.created_at).toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
  assert.equal(await visitor.locator("#author-info").textContent(), `已发布帖子：12　注册时间：${expectedDate}`);
  assert.equal(await visitor.locator(".post-card").count(), 10);
  assert.equal(await visitor.locator(".page-number").textContent(), "1/2");
  assert.equal((await api(guest, `/api/v1/posts/author/${user.id}?skip=0&limit=1`)).total, 12);
  console.log("PASS 作者主页显示注册日期及公开数量，草稿和归档不占数量");

  await visitor.getByRole("link", { name: "下一页", exact: true }).click();
  await visitor.locator("#list-wait").waitFor({ state: "hidden" });
  assert.equal(new URL(visitor.url()).searchParams.get("id"), String(user.id));
  assert.equal(await visitor.locator(".post-card").count(), 2);
  await visitor.locator("#keyword").fill("published-11");
  await visitor.locator("#search-button").click();
  await visitor.locator("#list-wait").waitFor({ state: "hidden" });
  assert.equal(await visitor.locator(".post-card").count(), 1);
  assert.equal(new URL(visitor.url()).searchParams.get("id"), String(user.id));
  assert.match(await visitor.locator("#author-info").textContent(), /已发布帖子：12/);
  const returnedList = new URL(visitor.url()).pathname + new URL(visitor.url()).search;
  await visitor.locator(".post-card h3 a").click();
  await visitor.locator("#post").waitFor();
  assert.equal(new URL(visitor.url()).searchParams.get("return"), returnedList);
  assert.equal(await visitor.locator("#post-metadata a").getAttribute("href"), `${path("author.html")}?id=${user.id}`);
  console.log("PASS 作者文章分页与筛选保留作者编号，详情作者链接指向作者主页");

  await page.goto(`${SITE}/post.html?id=${ids[0]}`);
  await page.locator("#post").waitFor();
  assert.equal(await page.locator("#post-metadata a").getAttribute("href"), path("manage.html"));
  await page.locator("#post-metadata a").click();
  await page.waitForURL(url => url.pathname === path("manage.html"));
  await page.goto(`${SITE}/author.html?id=${user.id}`);
  await page.waitForURL(url => url.pathname === path("manage.html"));
  console.log("PASS 本人作者链接和本人作者主页进入我的帖子");

  await visitor.goto(`${SITE}/index.html?type=authors&username=${prefix}-没有结果`);
  await visitor.locator("#list-wait").waitFor({ state: "hidden" });
  assert.equal(await visitor.locator("#posts").textContent(), "没有找到作者。");
  assert.equal(await visitor.locator("#pagination").textContent(), "");
  await visitor.goto(`${SITE}/author.html?id=abc`);
  await visitor.locator("#list-error").waitFor();
  assert.match(await visitor.locator("#list-error").textContent(), /作者编号/);
  assert.deepEqual(errors, []);
  console.log("PASS 作者搜索空结果及非法作者编号");
} finally {
  await browser.close();
  console.log("数据库清理", database("cleanup", prefix, ids, usernames));
}
