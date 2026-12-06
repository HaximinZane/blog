import { getPost, getTags, createPost, updatePost, importMarkdown } from "../api.js";
import { requireUser } from "../auth.js";
import { $, element, showError, readId, returnUrl, postUrl } from "../shared.js";

const editing = new URLSearchParams(location.search).has("id");
const importing = !editing && new URLSearchParams(location.search).get("import") === "1";
let id;
let back;
let original = null;
let selectedTags = new Set();
let tagCounter = 0;
let saving = false;

function renderSelectedTags() {
  $("selected-tags").replaceChildren();
  for (const name of selectedTags) {
    const chip = element("span", undefined, "tag-chip");
    const remove = element("button", "×");
    remove.type = "button";
    remove.setAttribute("aria-label", `移除标签 ${name}`);
    remove.addEventListener("click", () => {
      selectedTags.delete(name);
      renderSelectedTags();
    });
    chip.append(element("span", name), remove);
    $("selected-tags").append(chip);
  }
  for (const input of $("available-tags").querySelectorAll("input")) input.checked = selectedTags.has(input.value);
}

function renderAvailableTags(tags) {
  $("available-tags").replaceChildren();
  for (const tag of tags) {
    const label = element("label");
    const input = element("input");
    input.type = "checkbox";
    input.value = tag.name;
    input.addEventListener("change", () => {
      if (input.checked) selectedTags.add(tag.name);
      else selectedTags.delete(tag.name);
      renderSelectedTags();
    });
    label.append(input, document.createTextNode(tag.name));
    $("available-tags").append(label);
  }
  if (!tags.length) $("available-tags").textContent = "暂无已有标签，可以添加新标签。";
  renderSelectedTags();
}

function addTagInput() {
  tagCounter += 1;
  const row = element("div", undefined, "new-tag-row");
  const label = element("label", `新标签 ${tagCounter}`);
  const input = element("input");
  input.type = "text";
  input.maxLength = 50;
  input.className = "new-tag-input";
  label.append(input);
  const remove = element("button", "×", "pure-button");
  remove.type = "button";
  remove.setAttribute("aria-label", `移除新标签输入框 ${tagCounter}`);
  remove.addEventListener("click", () => row.remove());
  row.append(label, remove);
  $("new-tags").append(row);
  input.focus();
}

function fillPost(post) {
  original = post;
  for (const field of ["title", "summary", "content", "status"]) $(field).value = post[field] ?? "";
  selectedTags = new Set(post.tags);
  $("new-tags").replaceChildren();
  renderSelectedTags();
}

function collectForm() {
  const title = $("title").value.trim();
  const content = $("content").value;
  $("title").setCustomValidity(title ? "" : "请输入标题。");
  $("content").setCustomValidity(importing || content.trim() ? "" : "请输入正文。");
  if (!$("editor-form").reportValidity()) return null;
  const tags = [...new Set([...selectedTags,
    ...[...$("new-tags").querySelectorAll("input")].map(input => input.value.trim()).filter(Boolean)])];
  if (tags.length > 30) throw new Error("最多可以选择或添加30个标签。");
  if (tags.some(tag => Array.from(tag).length > 50)) throw new Error("每个标签最多包含50个字符。");
  return { title, content, summary: $("summary").value.trim() || null, status: $("status").value, tags };
}

function selectedFile() {
  const file = $("markdown-file").files[0];
  if (!file) throw new Error("请选择 Markdown 文件。");
  if (!file.name.endsWith(".md")) throw new Error("文件扩展名必须是 .md。");
  if (file.size > 5 * 1024 * 1024) throw new Error("Markdown 文件最多为5MB。");
  return file;
}

$("markdown-file").addEventListener("change", () => {
  const file = $("markdown-file").files[0];
  if (file && !$("title").value.trim()) $("title").value = Array.from(file.name.replace(/\.md$/, "")).slice(0, 100).join("");
});

$("add-tag").addEventListener("click", addTagInput);
for (const field of ["title", "content"]) $(field).addEventListener("input", () => $(field).setCustomValidity(""));

$("editor-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (saving) return;
  $("editor-error").hidden = true;
  $("editor-status").hidden = true;
  let values;
  let file;
  try {
    if (importing) file = selectedFile();
    values = collectForm();
    if (!values) return;
    if (editing) {
      const changes = {};
      for (const [field, value] of Object.entries(values)) {
        const same = field === "tags"
          ? value.length === original.tags.length && value.every(tag => original.tags.includes(tag))
          : value === original[field];
        if (!same) changes[field] = value;
      }
      if (!Object.keys(changes).length) {
        $("editor-status").textContent = "没有修改内容。";
        $("editor-status").hidden = false;
        return;
      }
      values = { ...changes, expected_version: original.updated_at };
    }
  } catch (error) {
    showError($("editor-error"), error);
    return;
  }
  saving = true;
  $("editor-fields").disabled = true;
  $("reload-post").disabled = true;
  $("editor-status").textContent = "正在保存…";
  $("editor-status").hidden = false;
  try {
    let post;
    if (editing) post = await updatePost(id, values);
    else if (importing) post = { id: await importMarkdown(file, values), status: values.status };
    else post = { id: await createPost(values), status: values.status };
    location.href = postUrl(post, back);
  } catch (error) {
    $("editor-status").hidden = true;
    if (error.status === 409 && error.code === "POST_VERSION_CONFLICT") {
      showError($("editor-error"), new Error("服务器上的文章已经变化，当前输入已保留。请核对后重新加载最新内容。"));
      $("reload-post").hidden = false;
    } else if (error.kind === "network" || error.kind === "parse" || error.kind === "protocol") {
      showError($("editor-error"), new Error(`${error.message} 请前往“我的帖子”确认保存结果，当前输入已保留。`));
    } else {
      showError($("editor-error"), error);
    }
  } finally {
    saving = false;
    $("editor-fields").disabled = false;
    $("reload-post").disabled = false;
  }
});

$("reload-post").addEventListener("click", async () => {
  if (!window.confirm("重新加载会替换当前尚未保存的输入，是否继续？")) return;
  $("reload-post").disabled = true;
  $("editor-fields").disabled = true;
  try {
    const [post, tags] = await Promise.all([getPost(id, true), getTags()]);
    fillPost(post);
    renderAvailableTags(tags);
    $("editor-error").hidden = true;
    $("reload-post").hidden = true;
    $("editor-status").textContent = "已加载最新内容。";
    $("editor-status").hidden = false;
  } catch (error) {
    showError($("editor-error"), error);
  } finally {
    $("reload-post").disabled = false;
    $("editor-fields").disabled = false;
  }
});

async function init() {
  try {
    if (!await requireUser()) return;
    back = returnUrl("manage.html");
    $("cancel-edit").href = back;
    $("cancel-edit").textContent = new URL(back, location.href).pathname === new URL("manage.html", location.href).pathname ? "返回我的帖子" : "返回列表";
    if (importing) {
      document.title = "导入 Markdown";
      $("editor-heading").textContent = "导入 Markdown";
      $("import-fields").hidden = false;
      $("markdown-file").disabled = false;
      $("markdown-file").required = true;
      $("content").disabled = true;
      $("content").hidden = true;
      $("content").required = false;
      $("content-label").hidden = true;
    }
    if (editing) {
      id = readId();
      document.title = "编辑帖子";
      $("editor-heading").textContent = "编辑帖子";
      const [post, tags] = await Promise.all([getPost(id, true), getTags()]);
      fillPost(post);
      renderAvailableTags(tags);
    } else {
      renderAvailableTags(await getTags());
    }
    $("editor-fields").disabled = false;
  } catch (error) {
    showError($("editor-error"), error);
  } finally {
    $("editor-wait").hidden = true;
  }
}

init();
