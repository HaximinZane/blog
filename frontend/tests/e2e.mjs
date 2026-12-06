import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { SITE, path, api, database, registerAndLogin } from "./support.mjs";

const prefix = `frontend-e2e-${randomUUID().slice(0, 8)}`;
const username = `${prefix}-author`;
const password = `Test-${randomUUID()}`;
const usernames = [username, `${prefix}-other`, `${prefix}-new`];
const ids = [];
const errors = [];
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
const page = await context.newPage();
page.setDefaultTimeout(12000);
let user;
let primary;

async function test(name, callback) {
  await callback();
  console.log(`PASS ${name}`);
}

async function listing(filename = "index.html", query = "") {
  await page.goto(`${SITE}/${filename}${query}`);
  if (filename === "manage.html") await page.locator("#manage-wait").waitFor({ state: "hidden" });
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
    await page.getByText("当前为游客模式", { exact: true }).waitFor();
    assert.equal(await page.locator(".post-card").count(), (await api(context, "/api/v1/posts/?limit=10")).posts.length);
    assert.equal(await page.getByRole("link", { name: "我的帖子", exact: true }).count(), 0);
    await page.goto(`${SITE}/auth.html`);
    await page.locator("#account-actions a").waitFor();
    await page.locator("#account-actions a").click();
    await page.locator("#login-form").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("next"), path("index.html"));
    await page.goto(`${SITE}/auth.html?next=${encodeURIComponent("https://example.com")}`);
    await page.locator("#auth-error").waitFor();
    assert.equal(await page.locator("#auth-error").textContent(), "登录后的返回地址无效。");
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

  await test("错误密码与不存在账号显示中文并保留输入", async () => {
    for (const name of [username, `${prefix}-missing`]) {
      await page.goto(`${SITE}/auth.html`);
      await page.locator("#login-username").fill(name);
      await page.locator("#login-password").fill("Wrong-password-123");
      const failure = page.waitForResponse(response => response.url().endsWith("/auth/login"));
      await page.locator("#login-submit").click();
      assert.equal((await failure).ok(), false);
      await page.locator("#auth-error").waitFor();
      assert.equal(await page.locator("#auth-error").textContent(), "用户名或密码错误，请重新输入。");
      assert.equal(await page.locator("#login-username").inputValue(), name);
      assert.equal(await page.locator("#login-password").inputValue(), "Wrong-password-123");
      assert.equal(await page.locator("#login-submit").isDisabled(), false);
      assert.equal(await page.locator("#auth-status").isVisible(), false);
      assert.equal(await page.locator("#login-password").getAttribute("aria-invalid"), "true");
    }
  });

  await test("重复用户名和服务端校验显示中文", async () => {
    for (const values of [
      { name: username, email: `${prefix}-new@example.com`, status: 409, message: "用户名或邮箱已被使用，请更换后重新注册。" },
      { name: `${prefix}-new`, email: "invalid@localhost", status: 422, message: "邮箱格式不正确，请检查后重新输入。" },
    ]) {
      await page.goto(`${SITE}/register.html`);
      await page.locator("#register-username").fill(values.name);
      await page.locator("#register-email").fill(values.email);
      await page.locator("#register-password").fill(password);
      await page.locator("#register-confirm").fill(password);
      const failure = page.waitForResponse(response => response.url().endsWith("/auth/register"));
      await page.locator("#register-submit").click();
      assert.equal((await failure).status(), values.status, `注册账号 ${values.name}、邮箱 ${values.email}`);
      await page.locator("#auth-error").waitFor();
      assert.equal(await page.locator("#auth-error").textContent(), values.message);
      assert.equal(await page.locator("#register-username").inputValue(), values.name);
      assert.equal(await page.locator("#register-email").inputValue(), values.email);
      assert.equal(await page.locator("#register-password").inputValue(), password);
      assert.equal(await page.locator("#register-submit").isDisabled(), false);
    }
  });

  await test("表单校验显示中文并停止无效提交", async () => {
    await page.goto(`${SITE}/register.html`);
    const requests = [];
    const record = request => { if (request.url().endsWith("/auth/register")) requests.push(request); };
    page.on("request", record);
    try {
      for (const values of [
        { name: "   ", email: "name@example.com", password, confirm: password, message: "请输入用户名。" },
        { name: username, email: "invalid", password, confirm: password, message: "邮箱格式不正确，请检查后重新输入。" },
        { name: username, email: "name@example.com", password: "short", confirm: "short", message: "密码长度需要在 8 到 128 个字符之间。" },
        { name: username, email: "name@example.com", password, confirm: "different-password", message: "两次输入的密码不一致。" },
      ]) {
        await page.locator("#register-username").fill(values.name);
        await page.locator("#register-email").fill(values.email);
        await page.locator("#register-password").fill(values.password);
        await page.locator("#register-confirm").fill(values.confirm);
        await page.locator("#register-submit").click();
        assert.equal(await page.locator("#auth-error").textContent(), values.message);
        assert.equal(await page.locator("#register-submit").isDisabled(), false);
      }
      assert.equal(requests.length, 0);
    } finally {
      page.off("request", record);
    }
  });

  await test("账号停用错误使用明确中文提示", async () => {
    const visitor = await browser.newContext();
    const login = await visitor.newPage();
    database("deactivate", prefix, ids, [username]);
    try {
      await login.goto(`${SITE}/auth.html`);
      await login.locator("#login-username").fill(username);
      await login.locator("#login-password").fill(password);
      const failure = login.waitForResponse(response => response.url().endsWith("/auth/login"));
      await login.locator("#login-submit").click();
      assert.equal((await failure).status(), 403);
      await login.locator("#auth-error").waitFor();
      assert.equal(await login.locator("#auth-error").textContent(), "该账号已被停用，暂时无法登录或继续操作。");
      assert.equal(await login.locator("#login-submit").isDisabled(), false);
    } finally {
      database("activate", prefix, ids, [username]);
      await visitor.close();
    }
  });

  await test("登录注册网络中断保留输入并提示确认结果", async () => {
    for (const kind of ["login", "register"]) {
      await page.goto(`${SITE}/${kind === "login" ? "auth" : "register"}.html`);
      await page.locator("#account-actions").getByText(username, { exact: true }).waitFor();
      await page.locator(`#${kind}-username`).fill(username);
      await page.locator(`#${kind}-password`).fill(password);
      if (kind === "register") {
        await page.locator("#register-email").fill(`${username}@example.com`);
        await page.locator("#register-confirm").fill(password);
      }
      await context.setOffline(true);
      try {
        await page.locator(`#${kind}-submit`).click();
        await page.locator("#auth-error").waitFor();
        assert.match(await page.locator("#auth-error").textContent(), new RegExp(`暂时无法确认${kind === "login" ? "登录" : "注册"}结果`));
        assert.equal(await page.locator(`#${kind}-password`).inputValue(), password);
        assert.equal(await page.locator(`#${kind}-submit`).isDisabled(), false);
      } finally {
        await context.setOffline(false);
      }
    }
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
    for (let i = 0; i < 14; i += 1) ids.push(await api(context, "/api/v1/posts/", {
      method: "POST", body: { title: `${prefix} 分页 ${i}`, content: "分页内容", status: i < 12 ? "published" : i === 12 ? "draft" : "archived" },
    }, 201));
    await page.goto(`${SITE}/manage.html`);
    await page.locator("#status-overview").waitFor();
    assert.equal(await page.locator("#search-form").isVisible(), false);
    for (const [status, count] of [["draft", "1"], ["published", "13"], ["archived", "1"]]) {
      assert.equal(await page.locator(`.status-card[data-status="${status}"] strong`).textContent(), count);
    }
    await page.locator('.status-card[data-status="archived"]').click();
    await page.waitForURL(url => url.searchParams.get("status") === "archived");
    await page.locator("#manage-wait").waitFor({ state: "hidden" });
    await page.locator("#list-wait").waitFor({ state: "hidden" });
    assert.equal(await page.locator("#manage-heading").textContent(), "我的帖子-已归档");
    assert.equal(await page.locator(".post-card").count(), 1);
    await listing("manage.html", `?status=published&keyword=${prefix}`);
    assert.equal(await page.locator(".post-card").count(), 10);
    await page.getByRole("link", { name: "下一页", exact: true }).click();
    await page.waitForURL(url => url.searchParams.get("page") === "2");
    await page.locator("#manage-wait").waitFor({ state: "hidden" });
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
    const remaining = await api(context, "/api/v1/posts/me?status=published&limit=1");
    assert.ok(remaining.posts.length > 0);
    primary = remaining.posts[0].id;
  });

  await test("会话过期时保留编辑输入", async () => {
    await editor(primary);
    await page.locator("#title").fill(`${prefix} 过期后保留输入`);
    database("expire", prefix, ids, [username]);
    await page.locator("#save-post").click();
    await page.locator("#editor-error").waitFor();
    assert.equal(await page.locator("#title").inputValue(), `${prefix} 过期后保留输入`);
    assert.equal(await page.locator("#save-post").isDisabled(), false);
    assert.equal(await page.locator("#editor-error").textContent(), "登录状态已失效，请重新登录。");
    await page.getByText("当前为游客模式", { exact: true }).waitFor();
  });

  await test("退出失败保留状态，过期会话可以结束登录", async () => {
    await page.goto(`${SITE}/auth.html`);
    await page.locator("#login-username").fill(username);
    await page.locator("#login-password").fill(password);
    await page.locator("#login-submit").click();
    await page.waitForURL(url => url.pathname === path("index.html"));
    await page.getByRole("button", { name: "退出登录" }).waitFor();
    await context.setOffline(true);
    try {
      await page.getByRole("button", { name: "退出登录" }).click();
      await page.locator("#account-error").waitFor();
      assert.equal(await page.locator("#account-error").textContent(), "网络连接中断，暂时无法确认退出结果。请检查网络后重试。");
      assert.equal(await page.getByRole("button", { name: "退出登录" }).isDisabled(), false);
      assert.equal(await page.locator("#account-actions").getByText(username, { exact: true }).isVisible(), true);
    } finally {
      await context.setOffline(false);
    }
    const token = (await context.cookies()).find(cookie => cookie.name === "csrf_token");
    await context.addCookies([{ ...token, value: "invalid-csrf-token" }]);
    const rejected = page.waitForResponse(response => response.url().endsWith("/auth/logout"));
    await page.getByRole("button", { name: "退出登录" }).click();
    assert.equal((await rejected).status(), 403);
    await page.locator("#account-error").waitFor();
    assert.equal(await page.locator("#account-error").textContent(), "退出登录未完成。页面验证已失效，请刷新页面后重试。尚未保存的内容请先自行保留。");
    assert.equal(await page.getByRole("button", { name: "退出登录" }).isDisabled(), false);
    await context.addCookies([token]);
    database("expire", prefix, ids, [username]);
    await page.getByRole("button", { name: "退出登录" }).click();
    await page.getByText("当前为游客模式", { exact: true }).waitFor();
    assert.equal(await page.locator("#account-error").isVisible(), false);
  });

  await test("退出登录清除cookie", async () => {
    await page.goto(`${SITE}/auth.html`);
    await page.locator("#login-username").fill(username);
    await page.locator("#login-password").fill(password);
    await page.locator("#login-submit").click();
    await page.waitForURL(url => url.pathname === path("index.html"));
    await page.getByRole("button", { name: "退出登录" }).click();
    await page.getByText("当前为游客模式", { exact: true }).waitFor();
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
    await page.getByText("当前为游客模式", { exact: true }).waitFor();
    assert.equal((await context.cookies()).length, 0);
  });

  await test("桌面、手机页面宽度与JavaScript执行", async () => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const filename of ["index.html", "auth.html", "register.html", "post.html?id=3"]) {
        await page.goto(`${SITE}/${filename}`);
        await page.waitForLoadState("networkidle");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
      }
    }
    assert.deepEqual(errors, []);
  });

  await test("重复邮箱注册得到明确的冲突提示", async () => {
    await page.goto(`${SITE}/register.html`);
    await page.locator("#register-username").fill(`${prefix}-new`);
    await page.locator("#register-email").fill(`${username}@example.com`);
    await page.locator("#register-password").fill(password);
    await page.locator("#register-confirm").fill(password);
    const failure = page.waitForResponse(response => response.url().endsWith("/auth/register"));
    await page.locator("#register-submit").click();
    assert.equal((await failure).status(), 409, "重复邮箱需要由后端拒绝注册");
    await page.locator("#auth-error").waitFor();
    assert.equal(await page.locator("#auth-error").textContent(), "用户名或邮箱已被使用，请更换后重新注册。");
    assert.equal(await page.locator("#register-email").inputValue(), `${username}@example.com`);
    assert.equal(await page.locator("#register-submit").isDisabled(), false);
  });
} finally {
  await browser.close();
  console.log("数据库清理", database("cleanup", prefix, ids, usernames));
}
console.log("RESULT PASS");
