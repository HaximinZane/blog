import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const SITE = (process.env.FRONTEND_URL ?? "http://127.0.0.1:5500").replace(/\/$/, "");
export const API = `${new URL(SITE).protocol}//${new URL(SITE).hostname}:8000`;
export const path = filename => new URL(filename, SITE + "/").pathname;
const root = fileURLToPath(new URL("../", import.meta.url));

export function database(action, prefix, ids = [], usernames = []) {
  const result = spawnSync(`${root}../backend/.venv/bin/python`, [`${root}tests/database.py`], {
    input: JSON.stringify({ action, prefix, ids, usernames }), encoding: "utf8",
    env: { ...process.env, PYTHONPATH: `${root}../backend/src` },
  });
  assert.equal(result.status, 0, result.error?.message ?? result.stderr);
  return JSON.parse(result.stdout);
}

export async function api(context, pathname, { method = "GET", body, headers = {} } = {}, status = 200) {
  const requestHeaders = { Origin: new URL(SITE).origin, ...headers };
  if (["POST", "PATCH", "DELETE"].includes(method)) {
    requestHeaders["Content-Type"] = "application/json";
    const token = (await context.cookies()).find(cookie => cookie.name === "csrf_token");
    if (token) requestHeaders["X-CSRF-Token"] = token.value;
  }
  const response = await context.request.fetch(API + pathname, { method, data: body, headers: requestHeaders });
  assert.equal(response.status(), status, await response.text());
  return status === 204 ? undefined : response.json();
}

export async function registerAndLogin(page, username, password) {
  await page.goto(`${SITE}/auth.html`);
  await page.getByRole("link", { name: "去注册", exact: true }).click();
  await page.locator("#register-username").fill(username);
  await page.locator("#register-email").fill(`${username}@example.com`);
  await page.locator("#register-password").fill(password);
  await page.locator("#register-confirm").fill(password);
  const registration = page.waitForResponse(response => response.url().endsWith("/api/v1/auth/register"));
  await page.locator("#register-submit").click();
  const response = await registration;
  assert.equal(response.status(), 201, response.status() === 201 ? "" : await response.text());
  await page.waitForURL(url => url.pathname === path("auth.html") && url.searchParams.get("registered") === "1");
  assert.equal(await page.locator("#login-username").inputValue(), username);
  assert.equal(await page.locator("#register-form").count(), 0);
  await page.locator("#auth-status").waitFor();
  await page.locator("#login-password").fill(password);
  await page.locator("#login-submit").click();
  await page.waitForURL(url => url.pathname === path("index.html"));
  await page.locator("#account-actions").getByText(username, { exact: true }).waitFor();
  const user = await api(page.context(), "/api/v1/auth/me");
  assert.equal(user.role, "author");
  assert.equal("hash_password" in user, false);
  return user;
}
