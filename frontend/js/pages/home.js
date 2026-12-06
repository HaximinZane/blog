import { latestPosts } from "../api.js";
import { initializeAuth } from "../auth.js";
import { $, showError, readListState, initSearch, loadList, authorNames, postCard, renderTitles, setupAgent } from "../shared.js";

setupAgent();
initializeAuth();
const back = location.pathname + location.search;

async function showLatest() {
  try {
    renderTitles($("latest-posts"), await latestPosts(), back);
  } catch (error) {
    showError($("latest-error"), error);
  } finally {
    $("latest-wait").hidden = true;
  }
}

async function showPosts() {
  try {
    const state = readListState();
    initSearch(state, "index.html");
    const data = await loadList(state, false, "index.html");
    if (!data) return;
    const names = await authorNames(data.posts);
    $("posts").replaceChildren(...data.posts.map(post => postCard(post, names, back)));
    if (!data.posts.length) $("posts").textContent = "暂无文章。";
  } catch (error) {
    showError($("list-error"), error);
  } finally {
    $("list-wait").hidden = true;
  }
}

showLatest();
showPosts();
