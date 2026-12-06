import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { SITE, API, api, database as runDatabase, registerAndLogin } from "./support.mjs";

const prefix = `frontend-documents-${randomUUID().slice(0, 8)}`;
const ids = [];
const imported = new Map();
const failures = [];
const errors = [];
const username = `${prefix}-author`;
const password = `Test-${randomUUID()}`;
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(12000);
page.on("pageerror", error => errors.push(error.message));
const path = filename => new URL(filename, SITE + "/").pathname;

function database(action) {
  return runDatabase(action, prefix, ids, [username]);
}

async function upload(fields, filename, buffer) {
  const csrf = (await context.cookies()).find(cookie => cookie.name === "csrf_token");
  return context.request.post(`${API}/api/v1/posts/import`, {
    headers: { Origin: new URL(SITE).origin, "X-CSRF-Token": csrf.value },
    multipart: { ...fields, file: { name: filename, mimeType: "text/markdown", buffer } },
  });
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

async function openImport() {
  await page.goto(`${SITE}/editor.html?import=1`);
  await page.waitForFunction(() => !document.getElementById("editor-fields").disabled);
}

async function download() {
  const event = page.waitForEvent("download");
  await page.locator("#export-post").click();
  const file = await event;
  assert.equal(await file.failure(), null);
  return { filename: file.suggestedFilename(), content: await readFile(await file.path()) };
}

try {
  await registerAndLogin(page, username, password);
  const ownId = await api(context, "/api/v1/posts/", {
    method: "POST", body: { title: `${prefix} 返回链接`, content: "# 返回链接验收", status: "published" },
  }, 201);
  ids.push(ownId);
  await test("当前前端目录下的详情和编辑保留返回地址", async () => {
    const back = path("index.html") + "?page=2&tag=c&keyword=C%2B%2B";
    await page.goto(`${SITE}/post.html?id=${ownId}&return=${encodeURIComponent(back)}`);
    await page.locator("#post").waitFor();
    assert.equal(await page.locator("#post-error").isVisible(), false);
    await page.locator("#edit-link").click();
    await page.waitForFunction(() => !document.getElementById("editor-fields").disabled);
    assert.equal(await page.locator("#cancel-edit").getAttribute("href"), back);
    const ownBack = path("manage.html") + "?page=2";
    await page.goto(`${SITE}/editor.html?id=${ownId}&return=${encodeURIComponent(ownBack)}`);
    await page.waitForFunction(() => !document.getElementById("editor-fields").disabled);
    assert.equal(await page.locator("#cancel-edit").textContent(), "返回我的帖子");
  });

  await test("返回地址仅接受当前应用的列表页面", async () => {
    for (const back of ["https://example.com/index.html", path("editor.html"), "/other/index.html"]) {
      await page.goto(`${SITE}/post.html?id=3&return=${encodeURIComponent(back)}`);
      await page.locator("#post-error").waitFor();
      assert.equal(await page.locator("#post-error").textContent(), "返回列表的地址无效。");
    }
  });

  await test("JSON导出产生真实Markdown下载文件", async () => {
    const response = await fetch(`${API}/api/v1/posts/3/export`);
    assert.equal(response.status, 200);
    const expected = await response.json();
    await page.goto(`${SITE}/post.html?id=3`);
    await page.locator("#post").waitFor();
    const actual = await download();
    assert.equal(actual.filename, expected.filename);
    assert.deepEqual(actual.content, Buffer.from(expected.content, "utf8"));
    assert.equal(await page.locator("#export-post").isDisabled(), false);
    assert.equal(await page.locator("#export-status").textContent(), "已发起下载。");
  });

  await test("下载请求断网时显示错误并恢复按钮", async () => {
    await context.setOffline(true);
    try {
      await page.locator("#export-post").click();
      await page.locator("#export-error").waitFor();
      assert.equal(await page.locator("#export-post").isDisabled(), false);
      assert.equal(await page.locator("#export-status").isVisible(), false);
    } finally {
      await context.setOffline(false);
    }
  });

  await test("导入表单校验扩展名和文件大小", async () => {
    await openImport();
    assert.equal(await page.locator("#content").isVisible(), false);
    assert.equal(await page.locator("#content").isDisabled(), true);
    let uploads = 0;
    const listener = request => { if (request.method() === "POST") uploads += 1; };
    page.on("request", listener);
    try {
      await page.locator("#markdown-file").setInputFiles({ name: "错误类型.txt", mimeType: "text/plain", buffer: Buffer.from("正文") });
      await page.locator("#save-post").click();
      await page.locator("#editor-error").waitFor();
      assert.match(await page.locator("#editor-error").textContent(), /扩展名/);
      await page.locator("#markdown-file").setInputFiles({ name: "过大.md", mimeType: "text/markdown", buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 65) });
      await page.locator("#save-post").click();
      await page.waitForFunction(() => document.getElementById("editor-error").textContent.includes("5MB"));
      assert.equal(uploads, 0);
      assert.equal(await page.locator("#markdown-file").evaluate(input => input.files.length), 1);
    } finally {
      page.off("request", listener);
    }
  });

  if (!process.argv.includes("--read-only")) {
    await test("三种状态的文件导入、数据库内容及导出内容一致", async () => {
      for (const status of ["published", "draft", "archived"]) {
        await openImport();
        const title = `${prefix} 中文 ${status}`;
        const content = `# 中文文档\r\n\r\n状态：${status}，内容包含空格、C++ 与 **Markdown**。\r\n`;
        const buffer = Buffer.from(content, "utf8");
        await page.locator("#markdown-file").setInputFiles({ name: `${title}.md`, mimeType: "text/markdown", buffer });
        assert.equal(await page.locator("#title").inputValue(), title);
        await page.locator("#summary").fill("导入的摘要");
        await page.locator("#status").selectOption(status);
        await page.locator("details").click();
        await page.getByRole("checkbox", { name: "SQL", exact: true }).check();
        await page.getByRole("checkbox", { name: "Python", exact: true }).check();
        const responsePromise = page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/posts/import");
        await page.locator("#save-post").dblclick();
        const response = await responsePromise;
        assert.equal(response.status(), 201, response.status() === 201 ? "" : await response.text());
        await page.waitForURL(url => url.pathname === path("post.html") && url.searchParams.has("id"));
        const id = Number(new URL(page.url()).searchParams.get("id"));
        ids.push(id);
        imported.set(status, id);
        await page.locator("#post").waitFor();
        const record = database("inspect").find(post => post.id === id);
        assert.equal(record.title, title);
        assert.equal(record.content, content);
        assert.equal(record.summary, "导入的摘要");
        assert.equal(record.status, status);
        assert.deepEqual((await api(context, `/api/v1/posts/me/${id}`)).tags.sort(), ["Python", "SQL"]);
        if (status === "published") {
          const actual = await download();
          assert.equal(actual.filename, `${title}.md`);
          assert.deepEqual(actual.content, buffer);
        } else {
          assert.equal(new URL(page.url()).searchParams.get("view"), "author");
          assert.equal(await page.locator("#export-post").isVisible(), false);
        }
      }
    });

    await test("非UTF-8文件的导入错误保留文件与表单", async () => {
      await openImport();
      await page.locator("#markdown-file").setInputFiles({ name: `${prefix}-编码.md`, mimeType: "text/markdown", buffer: Buffer.from([0xff, 0xfe, 0x80]) });
      const responsePromise = page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/posts/import");
      await page.locator("#save-post").click();
      const response = await responsePromise;
      assert.equal(response.status(), 422, await response.text());
      await page.locator("#editor-error").waitFor();
      assert.equal(await page.locator("#markdown-file").evaluate(input => input.files.length), 1);
      assert.equal(await page.locator("#save-post").isDisabled(), false);
    });

    await test("后端校验表单字段和文件扩展名", async () => {
      for (const [fields, filename, code] of [
        [{ status: "draft" }, "验证.md", undefined],
        [{ title: `${prefix} 类型校验`, status: "draft" }, "验证.txt", "FILE_TYPE_ERROR"],
      ]) {
        const response = await upload(fields, filename, Buffer.from("# 正文"));
        assert.equal(response.status(), 422, await response.text());
        const error = await response.json();
        if (code) assert.equal(error.code, code);
        else assert.ok(Array.isArray(error.detail));
      }
    });

    await test("后端允许5MB文件并拒绝超出一个字节的文件", async () => {
      const maxSize = 5 * 1024 * 1024;
      for (const size of [maxSize, maxSize + 1]) {
        const response = await upload({ title: `${prefix} 大小边界 ${size}`, status: "draft" }, "边界.md", Buffer.alloc(size, 65));
        if (size === maxSize) {
          assert.equal(response.status(), 201, await response.text());
          const id = await response.json();
          ids.push(id);
          const saved = await api(context, `/api/v1/posts/me/${id}`);
          assert.equal(Buffer.byteLength(saved.content, "utf8"), maxSize);
        } else {
          assert.equal(response.status(), 413, await response.text());
          assert.equal((await response.json()).code, "UPLOAD_FILE_TOO_LARGE");
        }
      }
    });

    await test("后端拒绝导出草稿、归档文章和不存在的文章", async () => {
      for (const status of ["draft", "archived"]) {
        const id = imported.get(status);
        assert.ok(id);
        const response = await fetch(`${API}/api/v1/posts/${id}/export`);
        assert.equal(response.status, 403, await response.clone().text());
        assert.equal((await response.json()).code, "EXPORT_PERMISSION_DENIED");
      }
      const missing = await fetch(`${API}/api/v1/posts/999999999/export`);
      assert.equal(missing.status, 404);
    });
  }

  await test("页面没有未处理的JavaScript异常", async () => assert.deepEqual(errors, []));
} finally {
  await browser.close();
  console.log("数据库清理", database("cleanup"));
}
if (failures.length) process.exitCode = 1;
