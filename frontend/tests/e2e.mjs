import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const SITE = "http://127.0.0.1:5500";
const API = "http://127.0.0.1:8000";
const prefix = `frontend-e2e-${randomUUID().slice(0, 8)}`;
const created = [];
const failures = [];
const pageErrors = [];
const root = fileURLToPath(new URL("../", import.meta.url));

function database(action, ids = created) {
  const result = spawnSync(`${root}../backend/.venv/bin/python`, [`${root}tests/database.py`], {
    input: JSON.stringify({ action, ids, prefix }), encoding: "utf8",
  });
  assert.equal(result.status, 0, result.error?.message ?? result.stderr);
  return JSON.parse(result.stdout);
}

async function api(path, options = {}, status = 200) {
  const response = await fetch(API + path, options);
  assert.equal(response.status, status, await response.clone().text());
  return status === 204 ? undefined : response.json();
}

async function createFixture(status, index) {
  const id = await api("/api/v1/posts/?author_id=1", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: `${prefix} 分页文章 ${index}`, content: "真实数据库验收内容", summary: null, status, tags: [] }),
  }, 201);
  created.push(id);
  return id;
}

async function test(name, callback) {
  try {
    await callback();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures.push(name);
    console.error(`FAIL ${name}\n${error.stack}`);
  }
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
context.on("page", page => page.on("pageerror", error => pageErrors.push(error.message)));
const page = await context.newPage();
page.setDefaultTimeout(12000);

async function listing(path = "/") {
  await page.goto(SITE + path);
  await page.locator("#list-wait").waitFor({ state: "hidden" });
  assert.equal(await page.locator("#list-error").isVisible(), false, await page.locator("#list-error").textContent());
}

try {
  await test("首页、最新文章、作者名称和 CORS", async () => {
    await listing();
    const data = await api("/api/v1/posts/?limit=10");
    assert.equal(await page.locator(".post-card").count(), data.posts.length);
    assert.equal(await page.locator(".page-number").textContent(), `1/${Math.ceil(data.total / 10)}`);
    assert.equal(await page.getByRole("button", { name: "上一页", exact: true }).isDisabled(), true);
    assert.match(await page.locator(".post-card .metadata").first().textContent(), /作者：zhm/);
    await page.locator("#latest-wait").waitFor({ state: "hidden" });
    assert.equal(await page.locator("#latest-error").isVisible(), false);
    assert.equal(await page.locator("#latest-posts li").count(), Math.min(5, data.total));
    const cors = await page.evaluate(async () => {
      const response = await fetch("http://127.0.0.1:8000/health");
      return { status: response.status, data: await response.json() };
    });
    assert.equal(cors.status, 200);
    assert.equal(cors.data.status, "ok");
  });

  await test("首页翻页、刷新和前进后退", async () => {
    await page.getByRole("link", { name: "下一页", exact: true }).click();
    await page.locator("#list-wait").waitFor({ state: "hidden" });
    assert.equal(new URL(page.url()).searchParams.get("page"), "2");
    const firstId = await page.locator(".post-card").first().getAttribute("data-post-id");
    await page.reload();
    await page.locator("#list-wait").waitFor({ state: "hidden" });
    assert.equal(await page.locator(".post-card").first().getAttribute("data-post-id"), firstId);
    await page.goBack();
    await page.locator("#list-wait").waitFor({ state: "hidden" });
    assert.equal(new URL(page.url()).searchParams.has("page"), false);
    await page.goForward();
    await page.locator("#list-wait").waitFor({ state: "hidden" });
    assert.equal(await page.locator(".post-card").first().getAttribute("data-post-id"), firstId);
  });

  await test("公开详情、相关文章和返回条件", async () => {
    const expectedBack = new URL(page.url()).pathname + new URL(page.url()).search;
    await page.locator(".post-card h3 a").first().click();
    await page.locator("#post").waitFor();
    assert.ok((await page.locator("#post-content").textContent()).length > 0);
    assert.equal(new URL(await page.locator("#back-link").getAttribute("href"), SITE).pathname, "/index.html");
    assert.equal(await page.locator("#back-link").getAttribute("href"), expectedBack);
    await page.locator("#related-wait").waitFor({ state: "hidden" });
    assert.equal(await page.locator("#related-error").isVisible(), false);
    assert.ok(await page.locator("#related-posts li").count() <= 5);
  });

  await test("正文图片实际加载", async () => {
    for (const id of [10, 15, 18]) {
      await page.goto(`${SITE}/post.html?id=${id}`);
      await page.locator("#post").waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll("#post-content img")].every(img => img.complete && img.naturalWidth > 0));
      assert.ok(await page.locator("#post-content img").count() > 0);
    }
  });

  await test("非法页码、非法编号、404与草稿403", async () => {
    let listRequests = 0;
    const listener = request => {
      if (new URL(request.url()).pathname === "/api/v1/posts/") listRequests += 1;
    };
    page.on("request", listener);
    await page.goto(`${SITE}/index.html?page=-1`);
    await page.locator("#list-error").waitFor();
    assert.equal(listRequests, 0);
    page.off("request", listener);
    for (const suffix of ["", "?id=abc", "?id=999999999"]) {
      await page.goto(`${SITE}/post.html${suffix}`);
      await page.locator("#post-error").waitFor();
      assert.equal(await page.locator("#post").isVisible(), false);
    }
    await page.goto(`${SITE}/post.html?id=2`);
    await page.locator("#post-error").waitFor();
    await page.goto(`${SITE}/post.html?id=2&view=author`);
    await page.locator("#post").waitFor();
    assert.match(await page.locator("#post-metadata").textContent(), /草稿/);
    assert.equal(await page.locator("#article-agent").isVisible(), false);
  });

  let primaryId;
  const primaryTitle = `${prefix} 中文 空格 C++ <script>window.unexpectedScript=1</script>`;
  await test("创建文章、多选标签、新增标签与安全渲染", async () => {
    await page.goto(`${SITE}/editor.html`);
    await page.locator("#editor-fields").waitFor({ state: "visible" });
    await page.waitForFunction(() => !document.getElementById("editor-fields").disabled);
    await page.locator("#title").fill(primaryTitle);
    await page.locator("#summary").fill("**摘要内容**\n\n" + "正文摘要 ".repeat(60));
    await page.locator("#content").fill('# 正文标题\n\n**粗体内容**\n\n<script>window.unexpectedScript=1</script>\n\n[危险链接](javascript:alert(1))\n\n```text\n' + "long_code_".repeat(100) + '\n```\n\n| 名称 | 数值 |\n| --- | --- |\n| 示例 | 123 |');
    await page.locator("details").click();
    await page.getByRole("checkbox", { name: "SQL", exact: true }).check();
    await page.getByRole("checkbox", { name: "Python", exact: true }).check();
    await page.getByRole("button", { name: "增加标签输入框" }).click();
    await page.locator(".new-tag-input").first().fill(`${prefix}-标签 A`);
    await page.getByRole("button", { name: "增加标签输入框" }).click();
    await page.locator(".new-tag-input").last().fill(`${prefix}-标签 B`);
    let createRequests = 0;
    const countCreate = request => {
      if (request.method() === "POST" && new URL(request.url()).pathname === "/api/v1/posts/") createRequests += 1;
    };
    page.on("request", countCreate);
    const responsePromise = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/v1/posts/");
    await page.getByRole("button", { name: "保存", exact: true }).dblclick();
    const response = await responsePromise;
    assert.equal(response.status(), 201);
    await page.waitForURL(url => url.pathname === "/post.html" && url.searchParams.has("id"));
    primaryId = Number(new URL(page.url()).searchParams.get("id"));
    created.push(primaryId);
    page.off("request", countCreate);
    assert.equal(createRequests, 1);
    await page.locator("#post").waitFor();
    assert.equal(new URL(page.url()).searchParams.has("view"), false);
    assert.equal(await page.locator("#post-title").textContent(), primaryTitle);
    assert.equal(await page.locator("#post-content h1").textContent(), "正文标题");
    assert.equal(await page.locator("#post-content script").count(), 0);
    assert.equal(await page.locator('#post-content a[href^="javascript:"]').count(), 0);
    assert.equal(await page.evaluate(() => window.unexpectedScript), undefined);
    const stored = database("inspect", [primaryId]);
    assert.equal(stored[0].title, primaryTitle);
    assert.equal(stored[0].status, "published");
    assert.ok((await api(`/api/v1/posts/${primaryId}`)).tags.includes(`${prefix}-标签 A`));
  });

  await test("中文、空格、加号与标签联合搜索和摘要截取", async () => {
    assert.ok(primaryId);
    await listing();
    await page.locator("#search-button").waitFor();
    await page.waitForFunction(() => !document.getElementById("search-button").disabled);
    await page.locator("#keyword").fill(`${prefix} 中文 空格 C++`);
    await page.locator("#tag").selectOption("sql");
    await page.getByRole("button", { name: "搜索", exact: true }).click();
    await page.locator("#list-wait").waitFor({ state: "hidden" });
    assert.equal(await page.locator(".post-card").count(), 1);
    assert.equal(new URL(page.url()).searchParams.get("keyword"), `${prefix} 中文 空格 C++`);
    const summary = await page.locator(".summary").textContent();
    assert.ok(summary.startsWith("摘要内容"));
    assert.equal(summary.includes("**"), false);
    assert.equal(Array.from(summary).length, 161);
    await page.reload();
    await page.locator("#list-wait").waitFor({ state: "hidden" });
    assert.equal(await page.locator("#keyword").inputValue(), `${prefix} 中文 空格 C++`);
    await page.waitForFunction(() => !document.getElementById("tag").disabled);
    assert.equal(await page.locator("#tag").inputValue(), "sql");
    await listing(`/index.html?keyword=${prefix}-没有结果`);
    assert.equal(await page.locator(".page-number").textContent(), "0/0");
    assert.equal(await page.getByRole("button", { name: "下一页", exact: true }).isDisabled(), true);
  });

  await test("编辑回填、摘要清空、删除全部标签和三种状态", async () => {
    assert.ok(primaryId);
    await page.goto(`${SITE}/editor.html?id=${primaryId}`);
    await page.waitForFunction(() => !document.getElementById("editor-fields").disabled);
    assert.equal(await page.locator("#title").inputValue(), primaryTitle);
    await page.locator("#summary").fill("");
    while (await page.locator("#selected-tags button").count()) await page.locator("#selected-tags button").first().click();
    await page.locator("#status").selectOption("draft");
    const patchPromise = page.waitForRequest(request => request.method() === "PATCH");
    await page.getByRole("button", { name: "保存", exact: true }).click();
    const payload = (await patchPromise).postDataJSON();
    assert.deepEqual(payload.tags, []);
    assert.equal(payload.summary, null);
    assert.equal(typeof payload.expected_version, "string");
    assert.equal("title" in payload, false);
    await page.locator("#post").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("view"), "author");
    assert.equal(database("inspect", [primaryId])[0].summary, null);
    for (const status of ["archived", "published"]) {
      await page.getByRole("link", { name: "继续编辑" }).click();
      await page.waitForFunction(() => !document.getElementById("editor-fields").disabled);
      await page.locator("#status").selectOption(status);
      await page.getByRole("button", { name: "保存", exact: true }).click();
      await page.locator("#post").waitFor();
      assert.equal(database("inspect", [primaryId])[0].status, status);
    }
  });

  await test("两个编辑页面的真实409冲突和重新加载", async () => {
    assert.ok(primaryId);
    const second = await context.newPage();
    try {
      for (const target of [page, second]) {
        await target.goto(`${SITE}/editor.html?id=${primaryId}`);
        await target.waitForFunction(() => !document.getElementById("editor-fields").disabled);
      }
      await page.locator("#title").fill(`${prefix} 第一个页面保存`);
      await page.getByRole("button", { name: "保存", exact: true }).click();
      await page.locator("#post").waitFor();
      await second.locator("#title").fill(`${prefix} 第二个页面保留输入`);
      const conflict = second.waitForResponse(response => response.status() === 409);
      await second.getByRole("button", { name: "保存", exact: true }).click();
      await conflict;
      await second.locator("#reload-post").waitFor();
      assert.equal(await second.locator("#title").inputValue(), `${prefix} 第二个页面保留输入`);
      assert.equal(database("inspect", [primaryId])[0].title, `${prefix} 第一个页面保存`);
      second.once("dialog", dialog => dialog.accept());
      await second.locator("#reload-post").click();
      await second.locator("#reload-post").waitFor({ state: "hidden" });
      assert.equal(await second.locator("#title").inputValue(), `${prefix} 第一个页面保存`);
    } finally {
      await second.close();
    }
  });

  await test("真实断网时保留编辑输入并恢复按钮", async () => {
    assert.ok(primaryId);
    await page.goto(`${SITE}/editor.html?id=${primaryId}`);
    await page.waitForFunction(() => !document.getElementById("editor-fields").disabled);
    await page.locator("#title").fill(`${prefix} 断网保留内容`);
    await context.setOffline(true);
    try {
      await page.getByRole("button", { name: "保存", exact: true }).click();
      await page.locator("#editor-error").waitFor();
      assert.match(await page.locator("#editor-error").textContent(), /确认保存结果/);
      assert.equal(await page.locator("#title").inputValue(), `${prefix} 断网保留内容`);
      assert.equal(await page.locator("#save-post").isDisabled(), false);
    } finally {
      await context.setOffline(false);
    }
  });

  await test("真实422响应的字段错误解析", async () => {
    const error = await page.evaluate(async () => {
      const { createPost } = await import("/js/api.js");
      try {
        await createPost({ title: "x".repeat(101), content: "验证字段长度" });
        throw new Error("预期的校验错误没有发生");
      } catch (error) {
        return { status: error.status, message: error.message };
      }
    });
    assert.equal(error.status, 422);
    assert.match(error.message, /title/);
  });

  await test("创建草稿和归档文章后进入作者预览", async () => {
    for (const status of ["draft", "archived"]) {
      await page.goto(`${SITE}/editor.html`);
      await page.waitForFunction(() => !document.getElementById("editor-fields").disabled);
      await page.locator("#title").fill(`${prefix} 创建${status}`);
      await page.locator("#content").fill("验证创建后的作者预览。");
      await page.locator("#status").selectOption(status);
      await page.getByRole("button", { name: "保存", exact: true }).click();
      await page.waitForURL(url => url.pathname === "/post.html" && url.searchParams.has("id"));
      const id = Number(new URL(page.url()).searchParams.get("id"));
      created.push(id);
      await page.locator("#post").waitFor();
      assert.equal(new URL(page.url()).searchParams.get("view"), "author");
      assert.equal(database("inspect", [id])[0].status, status);
    }
  });

  await test("空白输入和超过10个标签时停止提交", async () => {
    await page.goto(`${SITE}/editor.html`);
    await page.waitForFunction(() => !document.getElementById("editor-fields").disabled);
    await page.locator("#title").fill("   ");
    await page.locator("#content").fill("   ");
    await page.locator("#save-post").click();
    assert.equal(await page.locator("#title").evaluate(input => input.validity.valid), false);
    await page.locator("#title").fill(`${prefix} 标签数量校验`);
    await page.locator("#content").fill("标签数量校验内容。");
    await page.locator("details").click();
    for (const checkbox of (await page.locator("#available-tags input").all()).slice(0, 11)) await checkbox.check();
    let writes = 0;
    const listener = request => { if (request.method() === "POST") writes += 1; };
    page.on("request", listener);
    await page.locator("#save-post").click();
    await page.locator("#editor-error").waitFor();
    assert.match(await page.locator("#editor-error").textContent(), /10个标签/);
    assert.equal(writes, 0);
    page.off("request", listener);
    assert.equal(await page.locator("#save-post").isDisabled(), false);
  });

  await test("作者列表三种状态、分页及删除确认", async () => {
    for (let i = 0; i < 12; i += 1) await createFixture(["draft", "published", "archived"][i % 3], i);
    await listing(`/manage.html?keyword=${prefix}`);
    assert.equal(await page.locator(".post-card").count(), 10);
    assert.equal(await page.locator("section[data-status]").count(), 3);
    await page.getByRole("link", { name: "下一页", exact: true }).click();
    await page.locator("#list-wait").waitFor({ state: "hidden" });
    assert.equal(await page.locator(".page-number").textContent(), "2/2");
    const before = await page.locator(".post-card").count();
    page.once("dialog", dialog => dialog.dismiss());
    await page.getByRole("button", { name: "删除", exact: true }).first().click();
    assert.equal(await page.locator(".post-card").count(), before);
    for (let i = 0; i < before; i += 1) {
      page.once("dialog", dialog => dialog.accept());
      const response = page.waitForResponse(response => response.request().method() === "DELETE");
      await page.getByRole("button", { name: "删除", exact: true }).first().click();
      assert.equal((await response).status(), 204);
      await page.locator("#list-wait").waitFor({ state: "hidden" });
    }
    await page.waitForURL(url => !url.searchParams.has("page"));
    await page.locator("#list-wait").waitFor({ state: "hidden" });
    assert.equal(await page.locator(".page-number").textContent(), "1/1");
  });

  await test("桌面与窄屏的页面宽度", async () => {
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ["/", "/manage.html", `/post.html?id=${primaryId}`, `/editor.html?id=${primaryId}`]) {
        await page.goto(SITE + path);
        await page.waitForLoadState("networkidle");
        const sizes = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
        assert.ok(sizes.scroll <= sizes.client + 1, `${width}px ${path}: ${JSON.stringify(sizes)}`);
      }
    }
  });

  await test("页面 JavaScript 执行没有未处理异常", async () => assert.deepEqual(pageErrors, []));
} finally {
  await browser.close();
  console.log("数据库清理", database("cleanup"));
}

console.log(`RESULT ${failures.length === 0 ? "PASS" : "FAIL"}: ${failures.length} 项未通过`);
console.log("公开列表越界页码按本次约定待验收，使用 npm run test:pagination 单独执行。");
if (failures.length) process.exitCode = 1;
