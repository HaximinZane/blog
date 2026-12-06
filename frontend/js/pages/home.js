import { latestPosts, searchAuthors } from "../api.js";
import { initializeAuth } from "../auth.js";
import { $, showError, readListState, initSearch, loadList, authorNames, postCard, renderTitles, setupAgent,
  renderPagination, element, link, authorUrl } from "../shared.js";
import { listUrl } from "../shared.js";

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
    const auth = await initializeAuth();
    if (state.type === "authors") {
      if (!state.keyword.trim()) {
        $("posts").textContent = "请输入用户名进行搜索。";
        $("pagination").replaceChildren();
        return;
      }
      let data;
      try {
        data = await searchAuthors({ page: state.page, username: state.keyword });
      } catch (error) {
        if (error.status !== 404 || error.code !== "USER_NOT_FOUND") throw error;
        $("posts").textContent = state.page === 1 ? "没有找到作者。" : "当前页没有作者。";
        $("pagination").replaceChildren();
        if (state.page > 1) $("pagination").append(link("返回第一页", listUrl("index.html", { ...state, page: 1 })));
        return;
      }
      if (!renderPagination(data, state, "index.html")) return;
      $("posts").replaceChildren();
      for (const author of data.users) {
        const card = element("article", undefined, "post-card author-card");
        const heading = element("h2");
        heading.append(link(author.username, authorUrl(author.id, auth.user)));
        card.append(heading, link("查看作者", authorUrl(author.id, auth.user)));
        $("posts").append(card);
      }
      if (!data.users.length) $("posts").textContent = "没有找到作者。";
      return;
    }
    const data = await loadList(state, false, "index.html");
    if (!data) return;
    const names = await authorNames(data.posts);
    $("posts").replaceChildren(...data.posts.map(post => postCard(post, names, back, auth.user)));
    if (!data.posts.length) $("posts").textContent = "暂无文章。";
  } catch (error) {
    showError($("list-error"), error);
  } finally {
    $("list-wait").hidden = true;
  }
}

$("latest-section").hidden = new URLSearchParams(location.search).get("type") === "authors";
if (!$("latest-section").hidden) showLatest();
showPosts();
