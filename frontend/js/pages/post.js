import { AUTHOR_ID, getPost, relatedPosts, getAuthor } from "../api.js";
import { $, STATUS_NAMES, showError, readId, returnUrl, editorUrl, renderMarkdown, renderTitles, setupAgent } from "../shared.js";

async function showRelated(id, back) {
  $("related-section").hidden = false;
  try {
    renderTitles($("related-posts"), await relatedPosts(id), back);
  } catch (error) {
    showError($("related-error"), error);
  } finally {
    $("related-wait").hidden = true;
  }
}

async function showPost() {
  try {
    const id = readId();
    const view = new URLSearchParams(location.search).get("view");
    if (view !== null && view !== "author") throw new Error("文章查看方式无效。");
    const back = returnUrl();
    $("back-link").href = back;
    const post = await getPost(id, view === "author");
    const author = await getAuthor(post.author_id);
    document.title = post.title;
    $("post-title").textContent = post.title;
    $("post-metadata").textContent = `编号：${post.id}　作者：${author.username}　${STATUS_NAMES[post.status]}`;
    const times = [];
    for (const [field, label] of [["published_at", "发布时间"], ["updated_at", "更新时间"]]) {
      if (!post[field]) continue;
      const date = new Date(post[field]);
      if (!Number.isFinite(date.getTime())) throw new Error("文章响应包含无效的时间字段。");
      times.push(`${label}：${date.toLocaleString("zh-CN", { hour12: false })}`);
    }
    $("post-times").textContent = times.join("　");
    $("post-tags").textContent = post.tags.join(" · ");
    $("post-summary").hidden = !post.summary;
    renderMarkdown($("post-summary"), post.summary ?? "");
    renderMarkdown($("post-content"), post.content);
    $("post").hidden = false;
    if (post.author_id === AUTHOR_ID) {
      $("edit-link").href = editorUrl(post.id, back);
      $("edit-link").hidden = false;
    }
    if (post.status === "published") {
      showRelated(id, back);
      $("article-agent").hidden = false;
      setupAgent(id);
    }
  } catch (error) {
    showError($("post-error"), error);
  } finally {
    $("post-wait").hidden = true;
  }
}

showPost();
