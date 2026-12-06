import { registerUser, loginUser, logoutUser } from "../api.js";
import { $, showError, APP_ROOT } from "../shared.js";
import { initializeAuth, nextUrl, authUrl } from "../auth.js";

const kind = $("register-form") ? "register" : "login";
const action = kind === "login" ? "登录" : "注册";
const form = $(`${kind}-form`);
const button = $(`${kind}-submit`);
const guest = $("guest-login");
const session = initializeAuth();
let submitting = false;

function invalid(field, message) {
  const input = $(`${kind}-${field}`);
  input.setAttribute("aria-invalid", "true");
  input.setAttribute("aria-describedby", "auth-error");
  input.focus();
  throw new Error(message);
}

function readValues() {
  const username = $(`${kind}-username`).value.trim();
  const password = $(`${kind}-password`).value;
  if (!username) invalid("username", "请输入用户名。");
  if (Array.from(username).length > 100) invalid("username", "用户名最多允许 100 个字符。");
  if (!password) invalid("password", "请输入密码。");
  if (Array.from(password).length < 8 || Array.from(password).length > 128) {
    invalid("password", "密码长度需要在 8 到 128 个字符之间。");
  }
  const values = { username, password };
  if (kind === "register") {
    const email = $("register-email");
    email.value = email.value.trim();
    if (!email.value) invalid("email", "请输入邮箱。");
    if (email.validity.typeMismatch) invalid("email", "邮箱格式不正确，请检查后重新输入。");
    if (Array.from(email.value).length > 100) invalid("email", "邮箱最多允许 100 个字符。");
    if (!$("register-confirm").value) invalid("confirm", "请再次输入密码。");
    if (password !== $("register-confirm").value) invalid("confirm", "两次输入的密码不一致。");
    values.email = email.value;
  }
  return values;
}

function setSubmitting(value, guestMode = false) {
  submitting = value;
  button.disabled = value;
  button.textContent = value && !guestMode ? `正在${action}…` : action;
  if (guest) {
    guest.disabled = value;
    guest.textContent = value && guestMode ? "正在进入…" : "游客登录";
  }
  form.setAttribute("aria-busy", String(value));
}

try {
  const next = nextUrl();
  const other = new URL(kind === "login" ? "register.html" : "auth.html", APP_ROOT);
  other.searchParams.set("next", next);
  $("switch-auth").href = other.pathname + other.search;
  if (kind === "login") {
    const params = new URLSearchParams(location.search);
    $("login-username").value = params.get("username") ?? "";
    if (params.get("registered") === "1") {
      $("auth-status").textContent = "注册成功，请登录。";
      $("auth-status").hidden = false;
    }
  }
} catch (error) {
  showError($("auth-error"), error);
}

form.addEventListener("input", event => {
  event.target.removeAttribute("aria-invalid");
  event.target.removeAttribute("aria-describedby");
  $("auth-error").hidden = true;
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (submitting) return;
  $("auth-error").hidden = true;
  $("auth-status").hidden = true;
  for (const input of form.querySelectorAll("input")) {
    input.removeAttribute("aria-invalid");
    input.removeAttribute("aria-describedby");
  }
  try {
    const values = readValues();
    const next = nextUrl();
    setSubmitting(true);
    $("account-error").hidden = true;
    $("auth-status").textContent = `正在${action}，请稍候…`;
    $("auth-status").hidden = false;
    if (kind === "register") {
      const user = await registerUser(values);
      const login = new URL(authUrl(next), location.href);
      login.searchParams.set("username", user.username);
      login.searchParams.set("registered", "1");
      location.href = login.href;
    } else {
      await loginUser(values);
      location.href = next;
    }
  } catch (error) {
    $("auth-status").hidden = true;
    let message = error.message;
    if (kind === "register" && error.status >= 500) {
      message += " 请先尝试登录，确认是否已经注册成功。";
    }
    if (["network", "parse", "protocol"].includes(error.kind)) {
      message = kind === "register"
        ? "暂时无法确认注册结果。请检查网络连接，并先尝试登录；若尚未注册，请重新注册。"
        : "暂时无法确认登录结果。请检查网络连接后重新登录。";
      if (error.cause?.name === "TimeoutError") {
        message = kind === "register"
          ? "注册请求超时，暂时无法确认注册结果。请稍后尝试登录。"
          : "登录请求超时，暂时无法确认登录结果。请稍后重新登录。";
      }
    }
    showError($("auth-error"), new Error(message));
    const field = error.field || (["AUTHENTICATION_FAILED", "USER_NOT_FOUND"].includes(error.code) ? "password" : "");
    if (field && $(`${kind}-${field}`)) {
      const input = $(`${kind}-${field}`);
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", "auth-error");
      input.focus();
    }
  } finally {
    setSubmitting(false);
  }
});

guest?.addEventListener("click", async () => {
  if (submitting) return;
  setSubmitting(true, true);
  $("auth-error").hidden = true;
  try {
    const state = await session;
    if (state.error) throw state.error;
    if (state.user) await logoutUser();
    location.href = new URL("index.html", APP_ROOT).href;
  } catch (error) {
    showError($("auth-error"), new Error(`暂时无法进入游客模式。${error.message}`));
  } finally {
    setSubmitting(false, true);
  }
});
