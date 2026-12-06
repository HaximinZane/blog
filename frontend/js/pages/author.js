import { getAuthorProfile, listAuthorPosts, getAuthorPublishedCount } from "../api.js";
import { initializeAuth } from "../auth.js";
import { $, readId, readListState, initSearch, renderPagination, authorNames, postCard, showError, APP_ROOT } from "../shared.js";

async function init() {
  try {
    const id = readId("作者");
    const auth = await initializeAuth();
    if (auth.user?.id === id) {
      location.replace(new URL("manage.html", APP_ROOT).href);
      return;
    }
    const state = { ...readListState(), id };
    initSearch(state, "author.html");
    const [author, data] = await Promise.all([getAuthorProfile(id), listAuthorPosts(id, state)]);
    const count = state.keyword || state.tag ? await getAuthorPublishedCount(id) : data.total;
    $("author-name").textContent = author.username;
    document.title = `${author.username}的主页`;
    const date = new Date(author.created_at).toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
    $("author-info").textContent = `已发布帖子：${count}　注册时间：${date}`;
    if (!renderPagination(data, state, "author.html")) return;
    const names = await authorNames(data.posts);
    const back = location.pathname + location.search;
    $("posts").replaceChildren(...data.posts.map(post => postCard(post, names, back, auth.user)));
    if (!data.posts.length) $("posts").textContent = "暂无已发布文章。";
  } catch (error) {
    showError($("list-error"), error);
  } finally {
    $("list-wait").hidden = true;
  }
}

init();
