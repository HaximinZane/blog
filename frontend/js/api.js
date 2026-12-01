export const API_BASE = "http://127.0.0.1:8000";
export const AUTHOR_ID = 1;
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

async function request(path, { method = "GET", params = {}, body, status = 200 } = {}) {
  const url = new URL(path, API_BASE);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(name, value);
  }
  const options = { method, headers: { Accept: "application/json" } };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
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
    let detail;
    if (Array.isArray(data.detail)) {
      detail = data.detail.map(item => `${item.loc.join(" / ")}：${item.msg}`).join("；");
    } else {
      detail = typeof data.detail === "string" ? data.detail : `请求失败（HTTP ${response.status}）`;
    }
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
  const path = own ? `/api/v1/posts/author/${AUTHOR_ID}` : "/api/v1/posts/";
  const data = await request(path, { params: { skip: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE, keyword, tag } });
  requireValue(data && Number.isSafeInteger(data.total) && data.total >= 0
    && Number.isSafeInteger(data.skip) && data.skip >= 0 && data.limit === PAGE_SIZE,
  "分页响应格式不正确。");
  data.posts = postArray(data.posts);
  return data;
}

export async function getPost(id, own = false) {
  return postRecord(await request(own ? `/api/v1/posts/author/${AUTHOR_ID}/${id}` : `/api/v1/posts/${id}`), true);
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
  const author = await request(`/api/v1/users/user/${id}`);
  requireValue(author && typeof author.username === "string", "作者响应缺少 username 字段。");
  return author;
}

export async function createPost(body) {
  const id = await request("/api/v1/posts/", { method: "POST", params: { author_id: AUTHOR_ID }, body, status: 201 });
  requireValue(Number.isSafeInteger(id) && id > 0, "创建响应没有返回有效的文章编号。");
  return id;
}

export async function updatePost(id, body) {
  return postRecord(await request(`/api/v1/posts/${id}`, {
    method: "PATCH", params: { author_id: AUTHOR_ID }, body,
  }), true);
}

export function deletePost(id) {
  return request(`/api/v1/posts/${id}`, { method: "DELETE", params: { author_id: AUTHOR_ID }, status: 204 });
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
