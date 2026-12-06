import { getCurrentUser, logoutUser } from "./api.js";
import { $, element, link, showError, APP_ROOT } from "./shared.js";

let session;

export function authUrl(next = location.pathname + location.search) {
  const url = new URL("auth.html", APP_ROOT);
  url.searchParams.set("next", next);
  return url.pathname + url.search;
}

export function nextUrl() {
  const raw = new URLSearchParams(location.search).get("next");
  const url = new URL(raw ?? "index.html", APP_ROOT);
  const pages = ["index.html", "manage.html", "editor.html", "post.html"].map(name => new URL(name, APP_ROOT).pathname);
  if (url.origin !== location.origin || !pages.includes(url.pathname)) throw new Error("登录后的返回地址无效。");
  return url.pathname + url.search;
}

function renderUser(user) {
  for (const node of document.querySelectorAll("[data-login-required]")) node.hidden = !user;
  $("account-actions").replaceChildren();
  if (user) {
    $("account-actions").append(element("span", user.username));
    const button = element("button", "退出登录", "pure-button");
    button.type = "button";
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await logoutUser();
        location.href = new URL("index.html", APP_ROOT).href;
      } catch (error) {
        showError($("account-error"), error);
        button.disabled = false;
      }
    });
    $("account-actions").append(button);
  } else {
    $("account-actions").append(element("span", "当前为游客模式"), link("登录 / 注册", authUrl()));
  }
}

export function initializeAuth() {
  if (!session) {
    session = (async () => {
      try {
        const user = await getCurrentUser();
        renderUser(user);
        return { user, error: null };
      } catch (error) {
        showError($("account-error"), error);
        return { user: null, error };
      }
    })();
  }
  return session;
}

export async function requireUser() {
  const state = await initializeAuth();
  if (state.error) throw state.error;
  if (!state.user) location.replace(authUrl());
  return state.user;
}

document.addEventListener("session-expired", () => {
  renderUser(null);
});
