const isDev = ["localhost", "127.0.0.1"].includes(location.hostname)
         && !["", "80", "443"].includes(location.port);
export const API_BASE = isDev ? `${location.protocol}//${location.hostname}:8000` : "";
export const PAGE_SIZE = 10;


export class RequestError extends Error {
  constructor(message, { status = 0, code = "", kind = "protocol", field = "", cause } = {}) {
    super(message, { cause });
    this.status = status;
    this.code = code;
    this.kind = kind;
    this.field = field;
  }
}

function requireValue(condition, message) {
  if (!condition) throw new RequestError(message);
}

const ERROR_MESSAGES = {
  AUTHENTICATION_FAILED: "用户名或密码错误，请重新输入。",
  USER_ALREADY_EXISTS: "用户名或邮箱已被使用，请更换后重新注册。",
  USER_INACTIVE: "该账号已被停用，暂时无法登录或继续操作。",
  SESSION_NOT_FOUND: "登录状态已失效，请重新登录。",
  USER_PERMISSION_DENIED: "当前账号没有执行此操作的权限。",
  CSRF_REJECTED: "页面验证已失效，请刷新页面后重试。尚未保存的内容请先自行保留。",
  ORIGIN_NOT_TRUSTED: "当前访问地址未获服务器允许，请通过配置的前端地址访问。",
  INVALID_CONTENT_TYPE: "提交内容的格式不正确，请刷新页面后重试。",
  USER_NOT_FOUND: "没有找到该用户。",
  POST_NOT_FOUND: "文章不存在或无法读取。",
  TAG_NOT_FOUND: "所选标签不存在，请刷新页面后重新选择。",
  POST_ACCESS_DENIED: "你没有查看或修改这篇文章的权限。",
  POST_VERSION_CONFLICT: "文章已被其他操作修改，当前输入已保留，请核对后重新加载。",
  FILE_TYPE_ERROR: "请选择 Markdown 文件，文件扩展名应为 .md 或 .markdown。",
  FILE_NAME_MISSING: "文件缺少名称，请重新选择文件。",
  UPLOAD_FILE_TOO_LARGE: "文件超过允许大小，请选择不超过 5MB 的 Markdown 文件。",
  FILE_DECODE_FAILED: "文件无法按 UTF-8 编码读取，请转换文件编码后重新导入。",
  EXPORT_PERMISSION_DENIED: "只有已发布的文章可以导出。",
  MODEL_CONFIG_MISSING: "问答服务尚未配置完成，请稍后再试。",
  MODEL_AUTH_FAILED: "问答服务暂时不可用，请稍后再试。",
  MODEL_TRANSIENT_FAILED: "问答服务暂时无法连接，请稍后再试。",
  AGENT_RUNTIME_ERROR: "本次问答未能完成，请稍后重新提问。",
};

const FIELD_NAMES = {
  username: "用户名", password: "密码", email: "邮箱", title: "标题", summary: "摘要",
  content: "正文", tags: "标签", status: "文章状态", keyword: "关键词", message: "问题",
  skip: "分页起始位置", limit: "每页数量", expected_version: "文章版本", file: "文件",
};

function validationMessage(item) {
  const field = item.loc?.findLast(name => Object.hasOwn(FIELD_NAMES, name));
  const label = FIELD_NAMES[field] ?? "提交内容";
  if (item.type === "missing") return `请填写${label}。`;
  if (item.type === "string_too_short") return `${label}至少需要 ${item.ctx.min_length} 个字符。`;
  if (item.type === "string_too_long") return `${label}最多允许 ${item.ctx.max_length} 个字符。`;
  if (field === "email") return "邮箱格式不正确，请检查后重新输入。";
  if (item.type === "enum") return `${label}无效，请重新选择。`;
  if (item.type === "extra_forbidden") return "提交内容包含不支持的字段，请刷新页面后重试。";
  return `${label}不符合要求，请检查后重新提交。`;
}

function responseError(data, status, path) {
  const code = typeof data?.code === "string" ? data.code : "";
  const action = {
    "/api/v1/auth/login": "登录", "/api/v1/auth/register": "注册",
    "/api/v1/auth/logout": "退出登录", "/api/v1/auth/me": "读取登录状态",
  }[path] ?? "操作";
  let message;
  if (path === "/api/v1/auth/login" && ["AUTHENTICATION_FAILED", "USER_NOT_FOUND"].includes(code)) {
    message = ERROR_MESSAGES.AUTHENTICATION_FAILED;
  } else if (status >= 500) {
    message = `服务器暂时无法完成${action}，请稍后重试。`;
  } else if (Object.hasOwn(ERROR_MESSAGES, code)) {
    message = ERROR_MESSAGES[code];
  } else if (status === 422 && Array.isArray(data?.detail)) {
    message = [...new Set(data.detail.map(validationMessage))].join(" ");
  } else if (status === 429) {
    message = "操作过于频繁，请稍后再试。";
  } else if (status === 401) {
    message = "请先登录后再操作。";
  } else if (status === 403) {
    message = "当前操作未获允许，请检查登录状态后重试。";
  } else {
    message = `${action}未能完成，请检查输入内容后重试。`;
  }
  const field = Array.isArray(data?.detail)
    ? data.detail[0]?.loc?.findLast(name => Object.hasOwn(FIELD_NAMES, name)) : "";
  return new RequestError(message, { status, code, kind: "http", field });
}

async function request(path, { method = "GET", params = {}, body, status = 200, csrf = false } = {}) {
  const url = new URL(path, API_BASE || location.origin);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(name, value);
  }
  const options = {
    method, credentials: "include", headers: { Accept: "application/json" },
    signal: path.startsWith("/api/v1/auth/") ? AbortSignal.timeout(15000) : undefined,
  };
  if (body instanceof FormData) {
    options.body = body;
  } else if (body !== undefined || ["POST", "PATCH", "DELETE"].includes(method)) {
    options.headers["Content-Type"] = "application/json";
    if (body !== undefined) options.body = JSON.stringify(body);
  }
  if (csrf) {
    const token = await window.cookieStore.get("csrf_token");
    if (!token) {
      document.dispatchEvent(new Event("session-expired"));
      throw new RequestError("登录状态已失效，请重新登录。", { status: 401, code: "SESSION_NOT_FOUND", kind: "http" });
    }
    options.headers["X-CSRF-Token"] = token.value;
  }
  let response;
  try {
    response = await fetch(url, options);
  } catch (cause) {
    throw new RequestError(cause.name === "TimeoutError"
      ? "服务器响应超时，请稍后重试。" : "无法连接服务器，请检查网络连接后重试。", { kind: "network", cause });
  }
  if (response.status === 204 && status === 204) return;
  let data;
  try {
    data = await response.json();
  } catch (cause) {
    if (!response.ok) throw responseError(null, response.status, path);
    throw new RequestError("服务器返回的结果无法读取，请稍后重试。", {
      status: response.status, kind: "parse", cause,
    });
  }
  if (!response.ok) {
    if (data?.code === "SESSION_NOT_FOUND" && path !== "/api/v1/auth/me") document.dispatchEvent(new Event("session-expired"));
    throw responseError(data, response.status, path);
  }
  requireValue(response.status === status, "服务器返回的结果不符合要求，请稍后重试。");
  return data;
}

function postRecord(post, detail = false) {
  requireValue(post && Number.isSafeInteger(post.id) && Number.isSafeInteger(post.author_id)
    && typeof post.title === "string" && Array.isArray(post.tags)
    && post.tags.every(tag => typeof tag === "string")
    && (post.summary === null || typeof post.summary === "string")
    && ["draft", "published", "archived"].includes(post.status)
    && typeof post.updated_at === "string"
    && (!detail || typeof post.content === "string"), "文章响应缺少必要字段，或字段类型不正确。");
  return post;
}

function postArray(posts) {
  requireValue(Array.isArray(posts), "文章列表响应格式不正确。");
  return posts.map(post => postRecord(post));
}

export async function listPosts({ page = 1, keyword = "", tag = "", status } = {}, own = false) {
  const path = own ? "/api/v1/posts/me" : "/api/v1/posts/";
  const data = await request(path, { params: { skip: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE, keyword, tag, status: own ? status : undefined } });
  requireValue(data && Number.isSafeInteger(data.total) && data.total >= 0
    && Number.isSafeInteger(data.skip) && data.skip >= 0 && data.limit === PAGE_SIZE,
  "分页响应格式不正确。");
  data.posts = postArray(data.posts);
  if (own && status) requireValue(data.posts.every(post => post.status === status), "文章响应的状态与当前选择不一致。");
  return data;
}

export async function getPost(id, own = false) {
  return postRecord(await request(own ? `/api/v1/posts/me/${id}` : `/api/v1/posts/${id}`), true);
}

export async function latestPosts() {
  return postArray(await request("/api/v1/posts/latest", { params: { limit: 5 } }));
}

export async function relatedPosts(id) {
  return postArray(await request(`/api/v1/posts/${id}/related`, { params: { limit: 25 } }));
}

export async function getTags() {
  const tags = await request("/api/v1/tags/");
  requireValue(Array.isArray(tags) && tags.every(tag => typeof tag.name === "string" && typeof tag.slug === "string"),
    "标签响应格式不正确。");
  return tags;
}

export async function getAuthor(id) {
  const author = await request(`/api/v1/users/${id}`);
  requireValue(author && typeof author.username === "string", "作者响应缺少 username 字段。");
  return author;
}

export async function searchAuthors({ page = 1, username } = {}) {
  const data = await request("/api/v1/users/", { params: { username, skip: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE } });
  requireValue(data && Array.isArray(data.users) && Number.isSafeInteger(data.total) && data.total >= 0
    && data.limit === PAGE_SIZE && Number.isSafeInteger(data.skip)
    && data.users.every(user => Number.isSafeInteger(user.id) && typeof user.username === "string"),
  "作者搜索响应格式不正确。");
  return data;
}

export async function getAuthorProfile(id) {
  const user = await getAuthor(id);
  requireValue(typeof user.created_at === "string" && Number.isFinite(new Date(user.created_at).getTime()), "作者资料缺少有效的注册时间。");
  return user;
}

export async function listAuthorPosts(id, { page = 1, keyword = "", tag = "" } = {}) {
  const data = await request(`/api/v1/posts/author/${id}`, { params: { skip: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE, keyword, tag } });
  requireValue(data && Number.isSafeInteger(data.total) && data.total >= 0
    && Number.isSafeInteger(data.skip) && data.limit === PAGE_SIZE, "作者文章分页响应格式不正确。");
  data.posts = postArray(data.posts);
  return data;
}

export async function getAuthorPublishedCount(id) {
  const data = await request(`/api/v1/posts/author/${id}`, { params: { skip: 0, limit: 1 } });
  requireValue(Number.isSafeInteger(data.total) && data.total >= 0, "作者文章响应缺少有效的总数。");
  return data.total;
}

export async function getOwnPostCounts() {
  const entries = await Promise.all(["draft", "published", "archived"].map(async status => {
    const data = await request("/api/v1/posts/me", { params: { status, skip: 0, limit: 1 } });
    requireValue(Number.isSafeInteger(data.total) && data.total >= 0 && Array.isArray(data.posts)
      && data.posts.every(post => post.status === status), "文章状态统计响应与当前选择不一致。");
    return [status, data.total];
  }));
  return Object.fromEntries(entries);
}

export async function createPost(body) {
  const id = await request("/api/v1/posts/", { method: "POST", csrf: true, body, status: 201 });
  requireValue(Number.isSafeInteger(id) && id > 0, "创建响应没有返回有效的文章编号。");
  return id;
}

export async function updatePost(id, body) {
  return postRecord(await request(`/api/v1/posts/${id}`, {
    method: "PATCH", csrf: true, body,
  }), true);
}

export function deletePost(id) {
  return request(`/api/v1/posts/${id}`, { method: "DELETE", csrf: true, status: 204 });
}

export async function getCurrentUser() {
  try {
    return await request("/api/v1/auth/me");
  } catch (error) {
    if (error.status === 401 && error.code === "SESSION_NOT_FOUND") return null;
    throw error;
  }
}

export async function registerUser(body) {
  const user = await request("/api/v1/auth/register", { method: "POST", body, status: 201 });
  requireValue(user && Number.isSafeInteger(user.id) && typeof user.username === "string", "注册结果无法确认，请尝试登录。");
  return user;
}

export async function loginUser(body) {
  const id = await request("/api/v1/auth/login", { method: "POST", body, status: 201 });
  requireValue(Number.isSafeInteger(id) && id > 0, "登录结果无法确认，请重新登录。");
  const user = await getCurrentUser();
  if (!user || user.id !== id) throw new RequestError("登录状态未能保存，请确认浏览器允许此网站使用 Cookie 后重新登录。", { kind: "session" });
  return user;
}

export async function logoutUser() {
  try {
    await request("/api/v1/auth/logout", { method: "POST", csrf: true, status: 204 });
  } catch (error) {
    if (error.status !== 401 || error.code !== "SESSION_NOT_FOUND") throw error;
  }
}

export async function importMarkdown(file, values) {
  const form = new FormData();
  form.append("file", file);
  form.append("title", values.title);
  if (values.summary !== null) form.append("summary", values.summary);
  form.append("status", values.status);
  for (const tag of values.tags) form.append("tags", tag);
  const id = await request("/api/v1/posts/import", { method: "POST", csrf: true, body: form, status: 201 });
  requireValue(Number.isSafeInteger(id) && id > 0, "导入响应没有返回有效的文章编号。");
  return id;
}

export async function exportMarkdown(id) {
  const data = await request(`/api/v1/posts/${id}/export`);
  requireValue(data && typeof data.filename === "string" && typeof data.content === "string", "导出响应缺少文件名或正文。");
  return data;
}

export async function askAgent(message, id) {
  const path = id === undefined ? "/api/v1/agent/text" : `/api/v1/agent/posts/${id}/ask`;
  const data = await request(path, { method: "POST", body: message });
  let answer;
  if (id === undefined) {
    requireValue(typeof data === "string", "Agent 响应应当是文本字符串。");
    answer = data;
  } else {
    requireValue(Array.isArray(data), "文章问答响应应当是数组。");
    answer = data.filter(item => item.type === "message").flatMap(item => item.content)
      .filter(item => item.type === "output_text").map(item => item.text).join("\n\n");
  }
  requireValue(typeof answer === "string" && answer.trim().length > 0, "Agent 返回了空回答。");
  return answer;
}
