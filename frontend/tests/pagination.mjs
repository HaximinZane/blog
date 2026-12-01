import assert from "node:assert/strict";
import { chromium } from "playwright";

const firstResponse = await fetch("http://127.0.0.1:8000/api/v1/posts/?limit=10");
const emptyResponse = await fetch("http://127.0.0.1:8000/api/v1/posts/?skip=99990&limit=10");
assert.equal(firstResponse.status, 200);
assert.equal(emptyResponse.status, 200);
const first = await firstResponse.json();
const empty = await emptyResponse.json();
assert.ok(first.total > 0, "验收数据库需要存在公开文章");
assert.equal(empty.total, first.total, "公开列表超出范围时需要保留真实 total");
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5500/index.html?page=10000");
  await page.waitForURL(url => url.searchParams.get("page") === String(Math.ceil(first.total / 10)));
  await page.locator("#list-wait").waitFor({ state: "hidden" });
  assert.ok(await page.locator(".post-card").count() > 0);
  console.log("PASS 公开列表超出最后一页时恢复有效页码");
} finally {
  await browser.close();
}
