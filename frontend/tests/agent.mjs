import assert from "node:assert/strict";
import { chromium } from "playwright";
import { SITE } from "./support.mjs";

const browser = await chromium.launch({ headless: true });
const failures = [];
const requireSuccess = process.argv.includes("--require-success");

async function check(name, path, postId) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const requests = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/v1/agent/")) requests.push(request);
  });
  try {
    await page.goto(`${SITE}${path}`);
    if (postId !== undefined) await page.locator("#post").waitFor();
    await page.locator("#agent-message").fill("请读取编号为3的文章，简要说明文章标题和它讲解的主要内容。");
    const responsePromise = page.waitForResponse(response => new URL(response.url()).pathname.startsWith("/api/v1/agent/"), { timeout: 180000 });
    await page.locator("#agent-submit").click();
    assert.equal(await page.locator("#agent-submit").isDisabled(), true);
    assert.equal(await page.locator("#agent-wait").isVisible(), true);
    const response = await responsePromise;
    await page.locator("#agent-wait").waitFor({ state: "hidden", timeout: 180000 });
    if (response.ok()) {
      assert.equal(response.status(), 200);
      assert.equal(await page.locator("#agent-error").isVisible(), false, await page.locator("#agent-error").textContent());
      const answer = await page.locator("#agent-answer").textContent();
      assert.ok(answer.trim().length > 0);
      console.log(`PASS ${name}：真实回答${answer.trim().length}个字符，HTTP 200`);
    } else {
      assert.equal(response.status(), 400, await response.text());
      assert.equal((await response.json()).code, "MODEL_AUTH_FAILED");
      assert.equal(await page.locator("#agent-error").isVisible(), true);
      assert.equal(await page.locator("#agent-answer").textContent(), "");
      console.log(`PASS ${name}：真实模型服务错误得到显示；成功回答尚未验证`);
    }
    assert.equal(requests.length, 1);
    assert.equal(await page.locator("#agent-submit").isDisabled(), false);
    assert.ok(new URL(requests[0].url()).searchParams.get("message").includes("编号为3"));
    console.log(`PASS ${name}：只发送一次请求，等待结束后恢复按钮`);

    await context.setOffline(true);
    await page.locator("#agent-message").fill("再次说明文章内容。");
    await page.locator("#agent-submit").click();
    await page.locator("#agent-error").waitFor();
    assert.equal(await page.locator("#agent-answer").textContent(), "");
    assert.equal(await page.locator("#agent-submit").isDisabled(), false);
    assert.equal(await page.locator("#agent-message").inputValue(), "再次说明文章内容。");
    console.log(`PASS ${name}：真实断网时清除上一条回答、保留输入并恢复按钮`);
    if (requireSuccess) assert.equal(response.status(), 200, "当前网络条件下没有取得成功回答");
  } catch (error) {
    failures.push(name);
    console.error(`FAIL ${name}\n${error.stack}`);
  } finally {
    await context.close();
  }
}

try {
  await Promise.all([
    check("首页 Agent", "/"),
    check("针对本文提问", "/post.html?id=3", 3),
  ]);
} finally {
  await browser.close();
}
if (failures.length) process.exitCode = 1;
