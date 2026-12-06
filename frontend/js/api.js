export const API_BASE = `${location.protocol}//${location.hostname}:8000`;
export const PAGE_SIZE = 10;

export class RequestError extends Error {
  constructor(message, { status = 0, code = "", kind = "protocol", cause } = {}) {
    super(message, { cause });
    this.status = status;
    this.code = code;
    this.kind = kind;
  }
}

function requireValue(condition, message) {
  if (!condition) throw new RequestError(message);
}

async function request(path, { method = "GET", params = {}, body, status = 200, csrf = false } = {}) {
  const url = new URL(path, API_BASE);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(name, value);
  }
  const options = { method, credentials: "include", headers: { Accept: "application/json" } };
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
    throw new RequestError("无法连接后端，请检查后端服务和网络连接。", { kind: "network", cause });
  }
  if (response.status === 204 && status === 204) return;
  let data;
  try {
    data = await response.json();
  } catch (cause) {
    throw new RequestError(`后端响应无法解析（HTTP ${response.status}）。`, {
      status: response.status, kind: "parse", cause,
    });
  }
  if (!response.ok) {
    if (data.code === "SESSION_NOT_FOUND") document.dispatchEvent(new Event("session-expired"));
    let detail;
    if (Array.isArray(data.detail)) {
      detail = data.detail.map(item => `${item.loc.join(" / ")}：${item.msg}`).join("；");
    } else {
      detail = typeof data.detail === "string" ? data.detail : `请求失败（HTTP ${response.status}）`;
    }
    if (data.code === "SESSION_NOT_FOUND") detail = "登录状态已失效，请重新登录。";
    throw new RequestError(detail, { status: response.status, code: data.code, kind: "http" });
  }
  requireValue(response.status === status, `后端返回了未约定的状态（HTTP ${response.status}）。`);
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

export async function listPosts({ page = 1, keyword = "", tag = "" } = {}, own = false) {
  const path = own ? "/api/v1/posts/me" : "/api/v1/posts/";
  const data = await request(path, { params: { skip: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE, keyword, tag } });
  requireValue(data && Number.isSafeInteger(data.total) && data.total >= 0
    && Number.isSafeInteger(data.skip) && data.skip >= 0 && data.limit === PAGE_SIZE,
  "分页响应格式不正确。");
  data.posts = postArray(data.posts);
  return data;
}

export async function getPost(id, own = false) {
  return postRecord(await request(own ? `/api/v1/posts/me/${id}` : `/api/v1/posts/${id}`), true);
}

export async function latestPosts() {
  return postArray(await request("/api/v1/posts/latest", { params: { limit: 5 } }));
}

export async function relatedPosts(id) {
  return postArray(await request(`/api/v1/posts/${id}/related`, { params: { limit: 5 } }));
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

export function registerUser(body) {
  return request("/api/v1/auth/register", { method: "POST", body, status: 201 });
}

export async function loginUser(body) {
  const id = await request("/api/v1/auth/login", { method: "POST", body, status: 201 });
  const user = await getCurrentUser();
  requireValue(user && user.id === id, "登录后的会话无法读取，请检查 cookie 设置。");
  return user;
}

export function logoutUser() {
  return request("/api/v1/auth/logout", { method: "POST", csrf: true, status: 204 });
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
  const data = await request(path, { method: "POST", params: { message } });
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
