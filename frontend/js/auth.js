import { getCurrentUser, logoutUser } from "./api.js";
import { $, element, link, showError, APP_ROOT } from "./shared.js";

let session;

function normalizeNext(raw) {
  let url;
  try {
    url = new URL(raw, APP_ROOT);
  } catch {
    throw new Error("登录后的返回地址无效。");
  }
  if (url.origin !== location.origin) throw new Error("登录后的返回地址无效。");
  if (url.pathname === APP_ROOT.pathname) url.pathname = new URL("index.html", APP_ROOT).pathname;
  if (["auth.html", "register.html"].some(name => url.pathname === new URL(name, APP_ROOT).pathname)) {
    url.pathname = new URL("index.html", APP_ROOT).pathname;
    url.search = "";
  }
  const pages = ["index.html", "manage.html", "editor.html", "post.html", "author.html"].map(name => new URL(name, APP_ROOT).pathname);
  if (!pages.includes(url.pathname)) throw new Error("登录后的返回地址无效。");
  return url.pathname + url.search;
}

export function authUrl(next) {
  if (next === undefined) {
    const accountPages = ["auth.html", "register.html"].map(name => new URL(name, APP_ROOT).pathname);
    next = accountPages.includes(location.pathname)
      ? new URLSearchParams(location.search).get("next") ?? "index.html"
      : location.pathname + location.search;
  }
  const url = new URL("auth.html", APP_ROOT);
  url.searchParams.set("next", normalizeNext(next));
  return url.pathname + url.search;
}

export function nextUrl() {
  const raw = new URLSearchParams(location.search).get("next");
  return normalizeNext(raw ?? "index.html");
}

function renderUser(user, uncertain = false) {
  for (const node of document.querySelectorAll("[data-login-required]")) node.hidden = !user;
  $("account-actions").replaceChildren();
  if (user) {
    $("account-actions").append(element("span", user.username));
    const button = element("button", "退出登录", "pure-button");
    button.type = "button";
    button.addEventListener("click", async () => {
      button.disabled = true;
      button.textContent = "正在退出…";
      $("account-error").hidden = true;
      try {
        await logoutUser();
        location.href = new URL("index.html", APP_ROOT).href;
      } catch (error) {
        showError($("account-error"), new Error(error.kind === "network"
          ? "网络连接中断，暂时无法确认退出结果。请检查网络后重试。" : `退出登录未完成。${error.message}`));
        button.disabled = false;
        button.textContent = "退出登录";
      }
    });
    $("account-actions").append(button);
  } else {
    $("account-actions").append(element("span", uncertain ? "登录状态暂时无法确认" : "当前为游客模式"));
    try {
      $("account-actions").append(link("登录 / 注册", authUrl()));
    } catch (error) {
      showError($("account-error"), error);
    }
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
        renderUser(null, true);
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
  session = Promise.resolve({ user: null, error: null });
  renderUser(null);
});
