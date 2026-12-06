import { deletePost, getOwnPostCounts } from "../api.js";
import { requireUser } from "../auth.js";
import { $, STATUS_NAMES, element, link, showError, readListState, initSearch, loadList, authorNames, postCard, editorUrl, listUrl } from "../shared.js";

const back = location.pathname + location.search;
let state;
let currentUser;
let deleting = false;

async function removePost(post, card, button) {
  if (deleting || button.disabled || !window.confirm(`确定删除《${post.title}》吗？`)) return;
  deleting = true;
  for (const control of document.querySelectorAll(".delete-button")) control.disabled = true;
  $("list-error").hidden = true;
  $("delete-status").hidden = true;
  try {
    await deletePost(post.id);
  } catch (error) {
    showError($("list-error"), error);
    deleting = false;
    for (const control of document.querySelectorAll(".delete-button")) control.disabled = false;
    return;
  }
  card.remove();
  $("delete-status").textContent = `已删除《${post.title}》。`;
  $("delete-status").hidden = false;
  await showPosts();
  deleting = false;
}

async function showPosts() {
  $("list-wait").hidden = false;
  try {
    const data = await loadList(state, true, "manage.html");
    if (!data) return;
    const names = await authorNames(data.posts);
    const cards = [];
    for (const post of data.posts) {
      const card = postCard(post, names, back, currentUser);
      const actions = element("div", undefined, "actions");
      const remove = element("button", "删除", "pure-button delete-button");
      remove.type = "button";
      remove.addEventListener("click", () => removePost(post, card, remove));
      actions.append(link("编辑", editorUrl(post.id, back), "pure-button"), remove);
      card.append(actions);
      cards.push(card);
    }
    $("posts").replaceChildren(...cards);
    if (!data.posts.length) $("posts").prepend(element("p", "暂无文章。"));
  } catch (error) {
    showError($("list-error"), error);
  } finally {
    $("list-wait").hidden = true;
  }
}

async function init() {
  try {
    currentUser = await requireUser();
    if (!currentUser) return;
    const status = new URLSearchParams(location.search).get("status");
    if (status === null) {
      const counts = await getOwnPostCounts();
      $("status-overview").replaceChildren();
      for (const value of ["draft", "published", "archived"]) {
        const card = link("", listUrl("manage.html", { status: value, page: 1 }), "status-card");
        card.dataset.status = value;
        card.append(element("span", STATUS_NAMES[value]), element("strong", String(counts[value])));
        $("status-overview").append(card);
      }
      $("status-overview").hidden = false;
      return;
    }
    if (!Object.hasOwn(STATUS_NAMES, status)) throw new Error("文章状态无效。");
    state = { ...readListState(), status };
    $("manage-heading").textContent = `我的帖子-${STATUS_NAMES[status]}`;
    document.title = $("manage-heading").textContent;
    $("manage-list").hidden = false;
    initSearch(state, "manage.html");
    await showPosts();
  } catch (error) {
    $("list-wait").hidden = true;
    showError($("list-error"), error);
  } finally {
    $("manage-wait").hidden = true;
  }
}

init();
