import { PAGE_SIZE, getAuthor, getTags, askAgent, listPosts } from "./api.js";

export const $ = id => document.getElementById(id);
export const STATUS_NAMES = { draft: "草稿", published: "已发布", archived: "已归档" };
const markdown = window.markdownit({ html: false });
const authors = new Map();
export const APP_ROOT = new URL("./", location.href);

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function showError(node, error) {
  node.textContent = error.message;
  node.hidden = false;
}

export function renderMarkdown(node, text) {
  node.innerHTML = markdown.render(text);
}

export function summaryText(source) {
  const template = document.createElement("template");
  template.innerHTML = markdown.render(source ?? "");
  for (const node of template.content.querySelectorAll("p,li,h1,h2,h3,h4,h5,h6,pre,tr,br")) node.append(" ");
  const text = template.content.textContent.replace(/\s+/g, " ").trim();
  const chars = Array.from(text);
  return chars.length > 160 ? chars.slice(0, 160).join("") + "…" : text;
}

export function readId(label = "文章") {
  const raw = new URLSearchParams(location.search).get("id");
  if (raw === null) throw new Error(`缺少${label}编号。`);
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw new Error(`${label}编号必须是正整数。`);
  return Number(raw);
}

export function readListState() {
  const params = new URLSearchParams(location.search);
  const raw = params.get("page") ?? "1";
  const page = Number(raw);
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger((page - 1) * PAGE_SIZE)) {
    throw new Error("页码必须是有效的正整数。");
  }
  const type = params.get("type") ?? "posts";
  if (!["posts", "authors"].includes(type)) throw new Error("搜索类型无效。");
  const keyword = params.get(type === "authors" ? "username" : "keyword") ?? "";
  if (Array.from(keyword).length > 100) throw new Error("搜索内容最多包含100个字符。");
  return { page, keyword, tag: type === "authors" ? "" : params.get("tag") ?? "", type };
}

export function listUrl(filename, state) {
  const url = new URL(filename, location.href);
  if (state.type === "authors") {
    if (state.keyword) url.searchParams.set("username", state.keyword);
  } else {
    for (const name of ["keyword", "tag"]) if (state[name]) url.searchParams.set(name, state[name]);
  }
  if (state.status !== undefined) url.searchParams.set("status", state.status);
  if (state.id !== undefined) url.searchParams.set("id", state.id);
  if (state.type === "authors") url.searchParams.set("type", "authors");
  if (state.page > 1) url.searchParams.set("page", state.page);
  return url.pathname + url.search;
}

export function returnUrl(defaultPage = "index.html") {
  const raw = new URLSearchParams(location.search).get("return");
  if (raw === null) return new URL(defaultPage, location.href).pathname;
  const url = new URL(raw, location.href);
  const allowed = [APP_ROOT.pathname, ...["index.html", "manage.html", "author.html"].map(name => new URL(name, APP_ROOT).pathname)];
  if (url.origin !== location.origin || !allowed.includes(url.pathname)) {
    throw new Error("返回列表的地址无效。");
  }
  return url.pathname + url.search;
}

export function postUrl(post, back, own = post.status !== "published") {
  const url = new URL("post.html", location.href);
  url.searchParams.set("id", post.id);
  if (own) url.searchParams.set("view", "author");
  url.searchParams.set("return", back);
  return url.pathname + url.search;
}

export function editorUrl(id, back) {
  const url = new URL("editor.html", location.href);
  if (id !== undefined) url.searchParams.set("id", id);
  url.searchParams.set("return", back);
  return url.pathname + url.search;
}

export function authorUrl(id, user) {
  const url = new URL(user?.id === id ? "manage.html" : "author.html", APP_ROOT);
  if (user?.id !== id) url.searchParams.set("id", id);
  return url.pathname + url.search;
}

export function link(text, href, className) {
  const node = element("a", text, className);
  node.href = href;
  return node;
}

export async function authorNames(posts) {
  for (const id of new Set(posts.map(post => post.author_id))) {
    if (!authors.has(id)) authors.set(id, getAuthor(id));
  }
  await Promise.all(posts.map(post => authors.get(post.author_id)));
  const entries = await Promise.all([...authors].map(async ([id, promise]) => [id, (await promise).username]));
  return new Map(entries);
}

export function postCard(post, names, back, user) {
  const card = element("article", undefined, "post-card");
  card.dataset.postId = post.id;
  const heading = element("h3");
  heading.append(link(post.title, postUrl(post, back)));
  const metadata = element("p", undefined, "metadata");
  metadata.append(`编号：${post.id}　作者：`, link(names.get(post.author_id), authorUrl(post.author_id, user)), `　${STATUS_NAMES[post.status]}`);
  card.append(heading, metadata);
  const summary = summaryText(post.summary);
  if (summary) card.append(element("p", summary, "summary"));
  if (post.tags.length) card.append(element("p", post.tags.join(" · "), "metadata"));
  card.append(link("查看详情", postUrl(post, back)));
  return card;
}

export function renderTitles(node, posts, back) {
  node.replaceChildren();
  if (!posts.length) {
    node.append(element("p", "暂无文章。"));
    return;
  }
  const list = element("ul");
  for (const post of posts) {
    const item = element("li");
    item.append(link(post.title, postUrl(post, back)));
    list.append(item);
  }
  node.append(list);
}

export async function initSearch(state, filename) {
  $("keyword").value = state.keyword;
  const typeSelect = $("search-type");
  function searchType() {
    return typeSelect ? typeSelect.value : "posts";
  }
  function updateType() {
    if (!typeSelect) return;
    $("tag-filter").hidden = searchType() === "authors";
    $("search-button").disabled = searchType() === "authors" ? false : $("tag").disabled;
    $("keyword").placeholder = searchType() === "authors" ? "请输入用户名" : "请输入关键词";
    $("clear-search").href = listUrl(filename, { ...state, page: 1, keyword: "", tag: "", type: searchType() });
  }
  $("clear-search").href = listUrl(filename, { ...state, page: 1, keyword: "", tag: "" });
  if (typeSelect) {
    typeSelect.value = state.type;
    typeSelect.addEventListener("change", updateType);
    updateType();
  }
  $("search-form").addEventListener("submit", event => {
    event.preventDefault();
    location.href = listUrl(filename, { ...state, page: 1, keyword: $("keyword").value.trim(),
      tag: searchType() === "authors" ? "" : $("tag").value, type: searchType() });
  });
  try {
    const tags = await getTags();
    for (const tag of tags) {
      const option = element("option", tag.name);
      option.value = tag.slug;
      $("tag").append(option);
    }
    if (state.tag && !tags.some(tag => tag.slug === state.tag)) {
      const option = element("option", state.tag);
      option.value = state.tag;
      $("tag").append(option);
    }
    $("tag").value = state.tag;
    $("tag").disabled = false;
    $("search-button").disabled = false;
  } catch (error) {
    showError($("search-error"), error);
  }
}

export async function loadList(state, own, filename) {
  const data = await listPosts(state, own);
  return renderPagination(data, state, filename) ? data : null;
}

export function renderPagination(data, state, filename) {
  const pages = Math.ceil(data.total / PAGE_SIZE);
  if (data.total > 0 && state.page > pages) {
    location.replace(listUrl(filename, { ...state, page: pages }));
    return false;
  }
  const pagination = $("pagination");
  pagination.replaceChildren();
  function control(text, page, disabled) {
    if (disabled) {
      const button = element("button", text, "pure-button");
      button.disabled = true;
      return button;
    }
    return link(text, listUrl(filename, { ...state, page }), "pure-button");
  }
  pagination.append(control("上一页", state.page - 1, state.page === 1 || pages === 0),
    element("span", `${pages === 0 ? 0 : state.page}/${pages}`, "page-number"),
    control("下一页", state.page + 1, state.page >= pages),
    element("span", `共 ${data.total} ${state.type === "authors" ? "位作者" : "篇"}`, "metadata"));
  return true;
}

export function setupAgent(postId) {
  const form = $("agent-form");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const input = $("agent-message");
    input.setCustomValidity(input.value.trim() ? "" : "请输入问题。");
    if (!form.reportValidity()) return;
    const button = $("agent-submit");
    if (button.disabled) return;
    button.disabled = true;
    $("agent-wait").hidden = false;
    $("agent-error").hidden = true;
    $("agent-answer").replaceChildren();
    try {
      renderMarkdown($("agent-answer"), await askAgent(input.value.trim(), postId));
    } catch (error) {
      showError($("agent-error"), error);
    } finally {
      button.disabled = false;
      $("agent-wait").hidden = true;
    }
  });
  $("agent-message").addEventListener("input", () => $("agent-message").setCustomValidity(""));
}
