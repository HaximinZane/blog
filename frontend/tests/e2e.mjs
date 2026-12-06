import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { SITE, path, api, database, registerAndLogin } from "./support.mjs";

const prefix = `frontend-e2e-${randomUUID().slice(0, 8)}`;
const username = `${prefix}-author`;
const password = `Test-${randomUUID()}`;
const usernames = [username, `${prefix}-other`];
const ids = [];
const failures = [];
const errors = [];
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
const page = await context.newPage();
page.setDefaultTimeout(12000);
let user;
let primary;

async function test(name, callback) {
  try { await callback(); console.log(`PASS ${name}`); }
  catch (error) { failures.push(name); console.error(`FAIL ${name}\n${error.stack}`); }
}

async function listing(filename = "index.html", query = "") {
  await page.goto(`${SITE}/${filename}${query}`);
  await page.locator("#list-wait").waitFor({ state: "hidden" });
  assert.equal(await page.locator("#list-error").isVisible(), false, await page.locator("#list-error").textContent());
}

async function editor(id) {
  await page.goto(`${SITE}/editor.html${id === undefined ? "" : `?id=${id}`}`);
  await page.waitForFunction(() => !document.getElementById("editor-fields").disabled);
}

async function save() {
  await page.locator("#save-post").click();
  await page.waitForURL(url => url.pathname === path("post.html"));
  const id = Number(new URL(page.url()).searchParams.get("id"));
  if (!ids.includes(id)) ids.push(id);
  await page.locator("#post").waitFor();
  return id;
}

try {
  await test("游客阅读、游客登录及受保护页面跳转", async () => {
    await listing();
    await page.getByText("游客", { exact: true }).waitFor();
    assert.equal(await page.locator(".post-card").count(), (await api(context, "/api/v1/posts/?limit=10")).posts.length);
    assert.equal(await page.getByRole("link", { name: "我的帖子", exact: true }).count(), 0);
    await page.goto(`${SITE}/auth.html`);
    await page.locator("#guest-login").click();
    await page.waitForURL(url => url.pathname === path("index.html"));
    assert.equal((await context.cookies()).length, 0);
    await page.goto(`${SITE}/editor.html?import=1`);
    await page.waitForURL(url => url.pathname === path("auth.html"));
    assert.equal(new URL(page.url()).searchParams.get("next"), path("editor.html") + "?import=1");
  });

  await test("注册默认author、cookie登录与刷新恢复", async () => {
    user = await registerAndLogin(page, username, password);
    const cookies = await context.cookies();
    assert.equal(cookies.find(cookie => cookie.name === "blog_session").httpOnly, true);
    assert.equal(cookies.find(cookie => cookie.name === "csrf_token").httpOnly, false);
    assert.equal((await api(context, "/api/v1/auth/me")).id, user.id);
    assert.equal(await page.evaluate(async () => await cookieStore.get("blog_session")), null);
    await page.reload();
    await page.getByText(username, { exact: true }).waitFor();
  });

  await test("重复注册和错误密码的真实错误", async () => {
    await api(context, "/api/v1/auth/register", { method: "POST", body: { username, email: `${username}@example.com`, password } }, 409);
    await page.goto(`${SITE}/auth.html`);
    await page.locator("#login-username").fill(username);
    await page.locator("#login-password").fill("Wrong-password-123");
    const failure = page.waitForResponse(response => response.url().endsWith("/auth/login"));
    await page.locator("#login-submit").click();
    assert.equal((await failure).status(), 401);
    await page.locator("#auth-error").waitFor();
    assert.equal(await page.locator("#login-password").inputValue(), "Wrong-password-123");
  });

  await test("Live Server返回地址与其他作者的编辑入口", async () => {
    const back = path("index.html") + "?page=2&tag=c&keyword=C%2B%2B";
    await page.goto(`${SITE}/post.html?id=3&return=${encodeURIComponent(back)}`);
    await page.locator("#post").waitFor();
    assert.equal(await page.locator("#edit-link").isVisible(), false);
    for (const invalid of ["https://example.com/index.html", "/other/index.html", path("editor.html")]) {
      await page.goto(`${SITE}/post.html?id=3&return=${encodeURIComponent(invalid)}`);
      await page.locator("#post-error").waitFor();
      assert.equal(await page.locator("#post-error").textContent(), "返回列表的地址无效。");
    }
  });

  await test("本人文章创建、CSRF、标签及安全渲染", async () => {
    await editor();
    await page.locator("#title").fill(`${prefix} 中文 空格 C++ <script>alert(1)</script>`);
    await page.locator("#summary").fill("**摘要内容** " + "正文摘要 ".repeat(60));
    await page.locator("#content").fill("# 正文标题\n\n<script>window.unexpectedScript=1</script>\n\n[危险链接](javascript:alert(1))");
    await page.locator("details").click();
    await page.getByRole("checkbox", { name: "SQL", exact: true }).check();
    await page.locator("#add-tag").click();
    await page.locator(".new-tag-input").fill(`${prefix}-新标签`);
    const request = page.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname === "/api/v1/posts/");
    primary = await save();
    const sent = await request;
    assert.ok(sent.headers()["x-csrf-token"]);
    assert.equal(new URL(sent.url()).searchParams.has("author_id"), false);
    assert.equal(database("inspect", prefix, [primary])[0].author_id, user.id);
    assert.equal(await page.locator("#post-content script").count(), 0);
    assert.equal(await page.locator('#post-content a[href^="javascript:"]').count(), 0);
    assert.equal(await page.evaluate(() => window.unexpectedScript), undefined);
    assert.equal(await page.locator("#edit-link").isVisible(), true);
  });

  await test("联合搜索、摘要截取、翻页和空结果", async () => {
    await listing("index.html", `?keyword=${encodeURIComponent(`${prefix} 中文 空格 C++`)}&tag=sql`);
    assert.equal(await page.locator(".post-card").count(), 1);
    assert.equal(Array.from(await page.locator(".summary").textContent()).length, 161);
    await page.reload();
    await page.waitForFunction(() => !document.getElementById("tag").disabled);
    assert.equal(await page.locator("#tag").inputValue(), "sql");
    await listing("index.html", "?page=2");
    assert.match(await page.locator(".page-number").textContent(), /^2\//);
    await listing("index.html", `?keyword=${prefix}-不存在`);
    assert.equal(await page.locator(".page-number").textContent(), "0/0");
  });

  await test("摘要清空、标签删除与三种状态", async () => {
    await editor(primary);
    await page.locator("#summary").fill("");
    while (await page.locator("#selected-tags button").count()) await page.locator("#selected-tags button").first().click();
    for (const status of ["draft", "archived", "published"]) {
      await page.locator("#status").selectOption(status);
      await save();
      const stored = database("inspect", prefix, [primary])[0];
      assert.equal(stored.summary, null);
      assert.equal(stored.status, status);
      if (status !== "published") assert.equal(new URL(page.url()).searchParams.get("view"), "author");
      await editor(primary);
    }
  });

  await test("并发编辑409保留输入和重新加载", async () => {
    const second = await context.newPage();
    try {
      await editor(primary);
      await second.goto(`${SITE}/editor.html?id=${primary}`);
      await second.waitForFunction(() => !document.getElementById("editor-fields").disabled);
      await page.locator("#title").fill(`${prefix} 第一个页面保存`);
      await save();
      await second.locator("#title").fill(`${prefix} 第二个页面输入`);
      await second.locator("#save-post").click();
      await second.locator("#reload-post").waitFor();
      assert.equal(await second.locator("#title").inputValue(), `${prefix} 第二个页面输入`);
      second.once("dialog", dialog => dialog.accept());
      await second.locator("#reload-post").click();
      await second.locator("#reload-post").waitFor({ state: "hidden" });
      assert.equal(await second.locator("#title").inputValue(), `${prefix} 第一个页面保存`);
    } finally { await second.close(); }
  });

  await test("其他作者不能读取、修改或删除本人文章", async () => {
    const other = await browser.newContext();
    try {
      await api(other, "/api/v1/auth/register", { method: "POST", body: { username: usernames[1], email: `${usernames[1]}@example.com`, password } }, 201);
      await api(other, "/api/v1/auth/login", { method: "POST", body: { username: usernames[1], password } }, 201);
      const current = await api(context, `/api/v1/posts/me/${primary}`);
      await api(other, `/api/v1/posts/me/${primary}`, {}, 403);
      await api(other, `/api/v1/posts/${primary}`, { method: "PATCH", body: { title: "越权修改", expected_version: current.updated_at } }, 403);
      await api(other, `/api/v1/posts/${primary}`, { method: "DELETE" }, 403);
    } finally { await other.close(); }
  });

  await test("本人列表分页、删除确认和空页恢复", async () => {
    for (let i = 0; i < 12; i += 1) ids.push(await api(context, "/api/v1/posts/", {
      method: "POST", body: { title: `${prefix} 分页 ${i}`, content: "分页内容", status: ["draft", "published", "archived"][i % 3] },
    }, 201));
    await listing("manage.html", `?keyword=${prefix}`);
    assert.equal(await page.locator(".post-card").count(), 10);
    await page.getByRole("link", { name: "下一页", exact: true }).click();
    await page.locator("#list-wait").waitFor({ state: "hidden" });
    const count = await page.locator(".post-card").count();
    page.once("dialog", dialog => dialog.dismiss());
    await page.getByRole("button", { name: "删除", exact: true }).first().click();
    assert.equal(await page.locator(".post-card").count(), count);
    for (let i = 0; i < count; i += 1) {
      page.once("dialog", dialog => dialog.accept());
      const deleted = page.waitForResponse(response => response.request().method() === "DELETE");
      await page.getByRole("button", { name: "删除", exact: true }).first().click();
      assert.equal((await deleted).status(), 204);
      await page.locator("#list-wait").waitFor({ state: "hidden" });
    }
    await page.waitForURL(url => !url.searchParams.has("page"));
  });

  await test("会话过期时保留编辑输入", async () => {
    await editor(primary);
    await page.locator("#title").fill(`${prefix} 过期后保留输入`);
    database("expire", prefix, ids, [username]);
    await page.locator("#save-post").click();
    await page.locator("#editor-error").waitFor();
    assert.equal(await page.locator("#title").inputValue(), `${prefix} 过期后保留输入`);
    assert.equal(await page.locator("#save-post").isDisabled(), false);
    await page.getByText("游客", { exact: true }).waitFor();
  });

  await test("退出登录清除cookie", async () => {
    await page.goto(`${SITE}/auth.html`);
    await page.locator("#login-username").fill(username);
    await page.locator("#login-password").fill(password);
    await page.locator("#login-submit").click();
    await page.waitForURL(url => url.pathname === path("index.html"));
    await page.getByRole("button", { name: "退出登录" }).click();
    await page.getByText("游客", { exact: true }).waitFor();
    assert.equal((await context.cookies()).some(cookie => ["blog_session", "csrf_token"].includes(cookie.name)), false);
    await api(context, "/api/v1/posts/me", {}, 401);
    await page.goto(`${SITE}/auth.html`);
    await page.locator("#login-username").fill(username);
    await page.locator("#login-password").fill(password);
    await page.locator("#login-submit").click();
    await page.waitForURL(url => url.pathname === path("index.html"));
    await page.goto(`${SITE}/auth.html`);
    await page.getByText(username, { exact: true }).waitFor();
    await page.locator("#guest-login").click();
    await page.waitForURL(url => url.pathname === path("index.html"));
    await page.getByText("游客", { exact: true }).waitFor();
    assert.equal((await context.cookies()).length, 0);
  });

  await test("桌面、手机页面宽度与JavaScript执行", async () => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const filename of ["index.html", "auth.html", "post.html?id=3"]) {
        await page.goto(`${SITE}/${filename}`);
        await page.waitForLoadState("networkidle");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
      }
    }
    assert.deepEqual(errors, []);
  });
} finally {
  await browser.close();
  console.log("数据库清理", database("cleanup", prefix, ids, usernames));
}
console.log(`RESULT ${failures.length ? "FAIL" : "PASS"}: ${failures.length} 项未通过`);
if (failures.length) process.exitCode = 1;
