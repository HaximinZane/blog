import { getPost, relatedPosts, getAuthor, exportMarkdown } from "../api.js";
import { initializeAuth, authUrl } from "../auth.js";
import { $, STATUS_NAMES, showError, readId, returnUrl, editorUrl, renderMarkdown, renderTitles, setupAgent, link, authorUrl } from "../shared.js";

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
    const auth = await initializeAuth();
    if (view === "author" && !auth.user) {
      if (auth.error) throw auth.error;
      location.replace(authUrl());
      return;
    }
    const post = await getPost(id, view === "author");
    const author = await getAuthor(post.author_id);
    document.title = post.title;
    $("post-title").textContent = post.title;
    $("post-metadata").replaceChildren(`编号：${post.id}　作者：`, link(author.username, authorUrl(post.author_id, auth.user)), `　${STATUS_NAMES[post.status]}`);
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
    if (post.author_id === auth.user?.id) {
      $("edit-link").href = editorUrl(post.id, back);
      $("edit-link").hidden = false;
    }
    if (post.status === "published") {
      setupExport(id);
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

function setupExport(id) {
  const button = $("export-post");
  button.hidden = false;
  button.addEventListener("click", async () => {
    if (button.disabled) return;
    button.disabled = true;
    $("export-error").hidden = true;
    $("export-status").hidden = true;
    try {
      const file = await exportMarkdown(id);
      const url = URL.createObjectURL(new Blob([file.content], { type: "text/markdown;charset=utf-8" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.filename;
      document.body.append(anchor);
      try {
        anchor.click();
      } finally {
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      $("export-status").textContent = "已发起下载。";
      $("export-status").hidden = false;
    } catch (error) {
      showError($("export-error"), error);
    } finally {
      button.disabled = false;
    }
  });
}

showPost();
