// Loaded after app.js: keeps the panels on the same item as the editor.
"use strict";
let wanted = null;
const view = document.body.dataset.view;
async function show(id) {
  wanted = id;
  if (!state.items.length || (state.item && state.item.id === id)) return;
  $("itemSelect").value = id;
  await openItem(id);
}
document.addEventListener("tutor:item", (e) => {
  if (wanted && e.detail.id !== wanted && !userPicked) return void show(wanted);
  userPicked = false;
  wanted = e.detail.id;
});
let userPicked = false;
for (const id of ["itemSelect", "prevItem", "nextItem"]) {
  $(id).addEventListener(id === "itemSelect" ? "change" : "click", () => {
    userPicked = true;
    setTimeout(() => vscodeApi.postMessage({ type: "open", id: $("itemSelect").value }), 0);
  }, true);
}
window.addEventListener("message", async ({ data }) => {
  if (["api", "practice", "solo", "recap", "explained", "settings", "openHelp", "interview", "simple", "project", "projectList", "projectError", "projectHint"].includes(data.type)) return;
  if (["compose", "building", "built", "buildFailed"].includes(data.type)) return composer(data);
  if (data.type === "reply") return addChat("Tutor", data.text);
  if (data.type === "reload") {
    wanted = data.id;
    localStorage.setItem("tutor.item", data.id);
    return loadItems();
  }
  if (data.type === "show") return show(data.id);
  await show(data.id);
  if (!state.item || state.item.id !== data.id) return;
  if (data.type === "run" || data.type === "visualize") {
    setCode(data.code);
    if (data.type === "visualize") await runCode(true);
    else if (data.hidden) $("submit").onclick();
    else await runTests(false);
  } else if (data.type === "hint") {
    showTab("left", "hints");
    const next = [...document.querySelectorAll("#hintList .hint.locked > button")].find((b) => !b.disabled);
    if (next) next.click();
  }
});
if (view === "results") {
  const status = document.createElement("div");
  status.id = "status";
  status.append($("console"));
  document.body.append(status);
  const custom = document.querySelector(".custom");
  document.querySelector('.tabbody[data-group="right"][data-tab="viz"]').prepend(custom);
  const go = document.createElement("button");
  go.textContent = "👁 Visualize this input";
  go.onclick = () => vscodeApi.postMessage({ type: "visualize" });
  custom.append(go);
}
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

// ---- New question (problem panel)
let composer = () => {};
if (view === "problem") {
  const text = el("textarea", { id: "newText", rows: 8, placeholder: "Paste a LeetCode or any programming question here" });
  const go = el("button", { className: "primary", textContent: "Set up exercise" });
  const note = el("p", { className: "muted" });
  const box = el("div", { id: "composer", className: "hidden" }, text, go, note);
  const open = el("button", { id: "newQuestion", className: "primary", textContent: "+ New question" });
  document.querySelector(".topbar").append(open, box);
  open.onclick = () => box.classList.toggle("hidden");
  go.onclick = () => { if (text.value.trim()) vscodeApi.postMessage({ type: "new", text: text.value }); };
  composer = (data) => {
    box.classList.remove("hidden");
    go.disabled = data.type === "building";
    note.textContent = data.text || "";
    if (data.type === "built") { text.value = ""; box.classList.add("hidden"); }
    if (data.type === "compose") text.focus();
  };
}

// ---- Ask the tutor (results panel)
let history = [], lastResults = "", chatItem = null, thinking = null;
let addChat = () => {};
if (view === "results") {
  const tab = document.querySelector('.tabbody[data-group="right"][data-tab="tutor"]');
  const log = el("div", { id: "chatLog" });
  const input = el("textarea", { id: "chatInput", rows: 3, placeholder: "Ask about this question or your code (Enter to send)" });
  const send = el("button", { className: "primary", textContent: "Ask the tutor" });
  tab.replaceChildren(log, input, send);
  // app.js still writes to these, so keep them in the page but out of sight.
  const spare = el("div", { className: "hidden" });
  for (const id of ["feed", "askText", "copyAsk", "copyHint", "copyCheck", "progressView"]) spare.append(el("div", { id }));
  document.body.append(spare);
  addChat = (who, message) => {
    if (thinking) { thinking.remove(); thinking = null; send.disabled = false; }
    history.push({ who, text: message });
    const body = el("div", { className: "md" });
    body.innerHTML = markdown(message); // markdown() escapes HTML
    log.append(el("div", { className: "chat " + who.toLowerCase() }, el("b", { textContent: who }), body));
    log.lastChild.scrollIntoView({ block: "end" });
  };
  send.onclick = () => {
    const question = input.value.trim();
    if (!question || !state.item || send.disabled) return;
    const before = history.slice();
    addChat("Learner", question);
    input.value = "";
    thinking = el("p", { className: "muted", textContent: "Thinking..." });
    log.append(thinking);
    send.disabled = true;
    vscodeApi.postMessage({ type: "ask", id: state.item.id, question, history: before, results: lastResults, project: window.zingProject || null });
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send.onclick(); } });
  document.addEventListener("tutor:tests", ({ detail }) => {
    const failed = detail.results.filter((r) => !r.passed).slice(0, 3)
      .map((r) => `${r.group} #${r.n}: ${r.error || "got " + JSON.stringify(r.got)}`);
    lastResults = `${detail.passed}/${detail.total} passed. ${failed.join("; ")}`;
  });
  document.addEventListener("tutor:item", ({ detail }) => {
    if (detail.id === chatItem) return;
    chatItem = detail.id;
    history = []; lastResults = ""; thinking = null; send.disabled = false;
    log.replaceChildren(el("p", { className: "muted", textContent: "Your tutor sees this question, your code and your last test run. It hints first." }));
  });
}
vscodeApi.postMessage({ type: "ready" });
