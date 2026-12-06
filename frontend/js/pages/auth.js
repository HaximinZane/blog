import { registerUser, loginUser, logoutUser } from "../api.js";
import { $, showError } from "../shared.js";
import { initializeAuth, nextUrl } from "../auth.js";

const session = initializeAuth();

$("guest-login").addEventListener("click", async () => {
  $("guest-login").disabled = true;
  try {
    const state = await session;
    if (state.error) throw state.error;
    if (state.user) await logoutUser();
    location.href = "index.html";
  } catch (error) {
    showError($("auth-error"), error);
    $("guest-login").disabled = false;
  }
});

for (const kind of ["login", "register"]) {
  const form = $(`${kind}-form`);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = $(`${kind}-submit`);
    if (button.disabled) return;
    button.disabled = true;
    $("auth-error").hidden = true;
    $("auth-status").hidden = true;
    try {
      const values = { username: $(`${kind}-username`).value.trim(), password: $(`${kind}-password`).value };
      if (!values.username) throw new Error("请输入用户名。");
      if (kind === "register") {
        if (values.password !== $("register-confirm").value) throw new Error("两次输入的密码不一致。");
        values.email = $("register-email").value.trim();
        await registerUser(values);
        $("login-username").value = values.username;
        $("auth-status").textContent = "注册成功，请登录。";
        $("auth-status").hidden = false;
        form.reset();
        $("login-password").focus();
      } else {
        const next = nextUrl();
        await loginUser(values);
        location.href = next;
      }
    } catch (error) {
      showError($("auth-error"), error);
    } finally {
      button.disabled = false;
    }
  });
}
