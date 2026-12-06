import { deletePost } from "../api.js";
import { requireUser } from "../auth.js";
import { $, STATUS_NAMES, element, link, showError, readListState, initSearch, loadList, authorNames, postCard, editorUrl } from "../shared.js";

const back = location.pathname + location.search;
let state;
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
    const groups = [];
    for (const status of ["draft", "published", "archived"]) {
      const section = element("section");
      section.dataset.status = status;
      section.append(element("h2", STATUS_NAMES[status]));
      const posts = data.posts.filter(post => post.status === status);
      if (!posts.length) section.append(element("p", "本页没有此状态的文章。", "metadata"));
      for (const post of posts) {
        const card = postCard(post, names, back);
        const actions = element("div", undefined, "actions");
        const remove = element("button", "删除", "pure-button delete-button");
        remove.type = "button";
        remove.addEventListener("click", () => removePost(post, card, remove));
        actions.append(link("编辑", editorUrl(post.id, back), "pure-button"), remove);
        card.append(actions);
        section.append(card);
      }
      groups.push(section);
    }
    $("posts").replaceChildren(...groups);
    if (!data.posts.length) $("posts").prepend(element("p", "暂无文章。"));
  } catch (error) {
    showError($("list-error"), error);
  } finally {
    $("list-wait").hidden = true;
  }
}

async function init() {
  try {
    if (!await requireUser()) return;
    state = readListState();
    initSearch(state, "manage.html");
    await showPosts();
  } catch (error) {
    $("list-wait").hidden = true;
    showError($("list-error"), error);
  }
}

init();
