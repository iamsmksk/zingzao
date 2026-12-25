const vscode = require("vscode");
const fs = require("fs");
const path = require("path");
const bridge = require("./bridge");
const tutor = require("./tutor");
const learner = require("./learner");
const guide = require("./guide");
const marks = require("./marks");
const watch = require("./watch");
const book = require("./book");
const suggest = require("./suggest");
const projects = require("./projects");
const providers = require("./providers");
const { recap } = require("./recap");
let helios = null;

let conn = null, starting = null, current = null, solo = null;
const hunts = new Map();
const lessons = new Map();
let completionsBefore = null;
const views = {};
let store = null;
let interview = null;
let preparing = false;
let watching = null; // { id, data, at, original, pattern, typing }
let project = null; // { name, open } while a project file is in the editor

const isLessons = (dir) => !!dir && fs.existsSync(path.join(dir, "practice", "server.py"));
const lessonsOpen = () => {
  for (const f of vscode.workspace.workspaceFolders || []) if (isLessons(f.uri.fsPath)) return f.uri.fsPath;
  return null;
};

// The lessons folder holds your progress and the tutor server. It is found even when you have opened a
// different folder: first the one open now, then the one used last time, then the usual places beside this app.
function zingRoot() {
  const open = lessonsOpen();
  if (open) {
    if (store && store.globalState.get("zing.lessonsRoot") !== open) store.globalState.update("zing.lessonsRoot", open);
    return open;
  }
  const saved = store && store.globalState.get("zing.lessonsRoot");
  if (isLessons(saved)) return saved;
  if (store) {
    const home = path.resolve(store.extensionPath, "..", "..", "..", "..");
    for (const name of ["zingzao-lessons", "zing"]) {
      const guess = path.join(path.dirname(home), name);
      if (isLessons(guess)) return guess;
    }
  }
  return null;
}

function connect() {
  const root = zingRoot();
  if (!vscode.workspace.isTrusted) return Promise.reject(new Error("Trust this folder first, then press Retry."));
  if (!root) return Promise.reject(new Error("ZingZao could not find your lessons folder (zingzao-lessons). Open it once with File > Open Folder; it is remembered after that."));
  starting = starting || bridge.ensureServer(root).then((c) => (conn = c)).catch((e) => { starting = null; throw e; });
  return starting;
}

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

async function render(name, context) {
  const view = views[name];
  const web = view.webview;
  const root = zingRoot();
  const practice = vscode.Uri.file(path.join(root || context.extensionPath, "practice"));
  const media = vscode.Uri.joinPath(context.extensionUri, "media");
  web.options = { enableScripts: true, localResourceRoots: [practice, media] };
  try {
    await connect();
  } catch (e) {
    web.html = `<!DOCTYPE html><body><p>${escapeHtml(e.message)}</p><button id="t">Manage folder trust</button> <button id="r">Retry</button>
      <script nonce="zing">const v = acquireVsCodeApi(); document.getElementById("t").onclick = () => v.postMessage({ type: "trust" }); document.getElementById("r").onclick = () => v.postMessage({ type: "retry" });</script></body>`;
    return;
  }
  // The ?v= stamp stops the webview serving a cached copy after a file changes.
  const uri = (base, file) => {
    const target = vscode.Uri.joinPath(base, file);
    return `${web.asWebviewUri(target)}?v=${Math.trunc(fs.statSync(target.fsPath).mtimeMs)}`;
  };
  const page = fs.readFileSync(path.join(root, "practice", "index.html"), "utf8");
  const body = page.slice(page.indexOf("<body>") + 6, page.indexOf("<script src="))
    .replace(/src="\/logo\.svg"/g, `src="${uri(practice, "logo.svg")}"`);
  const fonts = [["Cinzel Decorative", "CinzelDecorative-Bold", 700], ["Chakra Petch", "ChakraPetch-Regular", 400], ["Chakra Petch", "ChakraPetch-SemiBold", 600]]
    .map(([family, file, w]) => `@font-face{font-family:"${family}";src:url("${uri(practice, `fonts/${file}.ttf`)}");font-weight:${w}}`).join("");
  const csp = `default-src 'none'; img-src ${web.cspSource} data:; font-src ${web.cspSource}; style-src ${web.cspSource} 'unsafe-inline'; script-src ${web.cspSource}`;
  web.html = `<!DOCTYPE html><html data-theme="neon" data-hud="off"><head><meta charset="utf-8"><meta name="tutor-token" content="via-extension">
<meta http-equiv="Content-Security-Policy" content="${csp}"><style>${fonts}</style>
${["themes.css", "style.css", "hud.css"].map((f) => `<link rel="stylesheet" href="${uri(practice, f)}">`).join("")}
<link rel="stylesheet" href="${uri(media, "panel.css")}"></head><body data-view="${name}" data-mermaid="${uri(media, "vendor/mermaid.min.js")}">${body}
<script src="${uri(media, "shim.js")}"></script><script src="${uri(practice, "app.js")}"></script><script src="${uri(media, "sync.js")}"></script><script src="${uri(media, "practice.js")}"></script><script src="${uri(media, "guide.js")}"></script><script src="${uri(media, "layout.js")}"></script><script src="${uri(media, "help.js")}"></script><script src="${uri(media, "projects.js")}"></script>
</body></html>`;
}

const post = (name, msg) => views[name] && views[name].webview.postMessage(msg);

// The exercise whose solution.py is on screen, saved to disk, or null with a message.
async function activeSolution() {
  const editor = vscode.window.activeTextEditor;
  const root = zingRoot();
  const id = editor && root ? bridge.itemIdFor(editor.document.uri.fsPath, root) : null;
  if (!id) {
    vscode.window.showInformationMessage("ZingZao: open an exercise or problem solution.py first.");
    return null;
  }
  if (editor.document.isDirty) await editor.document.save();
  current = id;
  return { id, code: editor.document.getText().replace(/\r\n/g, "\n") };
}

async function act(type, extra = {}) {
  const sol = await activeSolution();
  if (!sol) return;
  const target = type === "hint" ? "problem" : "results";
  await vscode.commands.executeCommand(`zing.${target}.focus`);
  // A view opened just now needs a moment to load before it can take messages.
  for (let i = 0; i < 40 && !(views[target] && views[target].ready); i++) await new Promise((r) => setTimeout(r, 150));
  post(target, { type, ...sol, ...extra });
}

async function editorCode(id) {
  const root = zingRoot();
  const file = path.join(root, id, "solution.py");
  if (bridge.itemIdFor(file, root) !== id) throw new Error("unknown item");
  const doc = await vscode.workspace.openTextDocument(file);
  if (doc.isDirty) await doc.save();
  return doc.getText().split(String.fromCharCode(13)).join("");
}

// Editor-wide settings in this portable copy only. Never AI completion, which would solve the exercise.
async function setAutocomplete(on) {
  const config = vscode.workspace.getConfiguration("editor", { languageId: "python" });
  const values = {
    quickSuggestions: on ? { other: true, comments: false, strings: false } : { other: false, comments: false, strings: false },
    suggestOnTriggerCharacters: on, wordBasedSuggestions: on ? "matchingDocuments" : "off",
    "parameterHints.enabled": on, tabCompletion: on ? "on" : "off", snippetSuggestions: on ? "top" : "none",
  };
  for (const [key, value] of Object.entries(values)) await config.update(key, value, vscode.ConfigurationTarget.Global, true);
  await vscode.commands.executeCommand("setContext", "zing.autocompleteDisabled", !on);
  vscode.window.setStatusBarMessage(`ZingZao autocomplete ${on ? "on" : "off"}`, 3000);
  if (!on) await vscode.commands.executeCommand("hideSuggestWidget");
}

let building = false;
async function newQuestion(text) {
  if (building) return;
  building = true;
  try {
    await connect();
    post("problem", { type: "building", text: "Setting up your exercise and checking its tests. This can take a minute or two..." });
    const id = await tutor.makeQuestion(zingRoot(), text);
    current = id;
    for (const name of Object.keys(views)) post(name, { type: "reload", id });
    await vscode.window.showTextDocument(vscode.Uri.file(path.join(zingRoot(), id, "solution.py")), { viewColumn: vscode.ViewColumn.One });
    post("problem", { type: "built" });
  } catch (e) {
    post("problem", { type: "buildFailed", text: e.message });
  } finally {
    building = false;
  }
}

const itemInfo = async (id) => bridge.api(await connect(), "/api/item?id=" + encodeURIComponent(id));
const patternOf = (item) => item.pattern || item.topic || "general";

function broadcast(msg) { for (const name of Object.keys(views)) post(name, msg); }

const completionsOn = () => vscode.workspace.getConfiguration("editor", { languageId: "python" }).get("quickSuggestions")?.other !== false;

// Lessons and solo rounds switch suggestions off, then put back whatever the learner had.
async function quiet(on) {
  if (on) {
    if (completionsBefore === null) completionsBefore = completionsOn();
    await setAutocomplete(false);
  } else if (completionsBefore !== null) {
    await setAutocomplete(completionsBefore);
    completionsBefore = null;
  }
}

async function setSolo(id) {
  solo = id;
  await quiet(!!id);
  broadcast({ type: "solo", id });
}

const solutionPath = (id) => path.join(zingRoot(), id, "solution.py");

async function showError(id, pattern, failed) {
  const found = failed ? await tutor.findError(path.join(zingRoot(), id)) : null;
  marks.set(solutionPath(id), "error", found ? [{ line: found.line, text: found.plain }] : []);
  if (found) learner.record(zingRoot(), { item: id, pattern, type: "error", note: found.plain });
}

// Ghost text for the lines the learner asked for. Tab accepts it, Esc drops it.
let ghost = null; // { file, position, text }
const suggestEnabled = () => store.globalState.get("zing.suggestOn", true);
let suggestBar = null;
function showSuggestBar() {
  if (!suggestBar) {
    suggestBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    suggestBar.name = "ZingZao next-line suggestions";
  }
  if (!lessonsOpen()) return suggestBar.hide();
  const on = suggestEnabled();
  suggestBar.text = on ? "$(wand) Suggest: on" : "$(circle-slash) Suggest: off";
  suggestBar.tooltip = on ? "Next-line suggestions are ON. Click to turn off." : "Next-line suggestions are OFF. Click to turn on.";
  suggestBar.command = on ? "zing.suggestOff" : "zing.suggestOn";
  suggestBar.show();
}
async function setSuggest(on) {
  await store.globalState.update("zing.suggestOn", on);
  await vscode.commands.executeCommand("setContext", "zing.suggestOff", !on);
  showSuggestBar();
  vscode.window.setStatusBarMessage(`ZingZao next-line suggestions ${on ? "on" : "off"}`, 3000);
}

async function suggestLines() {
  if (!suggestEnabled()) return vscode.window.showInformationMessage("ZingZao: next-line suggestions are off. Click the toggle in the toolbar to turn them on.");
  const editor = vscode.window.activeTextEditor;
  const sol = await activeSolution();
  if (!editor || !sol) return vscode.window.showInformationMessage("ZingZao: open an exercise's solution.py first.");
  if (solo || interview?.on || watching || lessons.has(sol.id)) {
    return vscode.window.showInformationMessage("ZingZao: no suggestions during a solo round, interview mode, a lesson or a walkthrough.");
  }
  const doc = editor.document, at = editor.selection.active;
  const before = doc.getText(new vscode.Range(0, 0, at.line, at.character));
  const after = doc.getText(new vscode.Range(at, doc.positionAt(doc.getText().length)));
  const providedAt = sol.code.indexOf("# ===== Provided by Zing");
  if (providedAt >= 0 && doc.offsetAt(at) > providedAt) return vscode.window.showInformationMessage("ZingZao: write above the provided code.");
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: "ZingZao is thinking of the next lines..." }, async () => {
    try {
      const item = await itemInfo(sol.id);
      const text = suggest.clean(await tutor.suggestNext(item.readme, before, after.split("# ===== Provided by Zing")[0]), doc.lineAt(at.line).text.slice(0, at.character));
      if (!text) return vscode.window.showInformationMessage("ZingZao: nothing to suggest here. Try a hint, or ask in the Tutor tab.");
      ghost = { file: doc.uri.fsPath, position: at, text };
      await vscode.commands.executeCommand("editor.action.inlineSuggest.trigger");
    } catch (err) {
      vscode.window.showErrorMessage("ZingZao suggestion failed: " + err.message);
    }
  });
}

async function reviewCode() {
  const sol = await activeSolution();
  if (!sol) return;
  if (solo === sol.id) return vscode.window.showInformationMessage("ZingZao: no reviews during a solo round.");
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: "ZingZao is reading your code..." }, async () => {
    try {
      const item = await itemInfo(sol.id);
      const comments = await tutor.review(item.readme, sol.code);
      marks.set(solutionPath(sol.id), "review", comments);
      if (!comments.length) vscode.window.showInformationMessage("ZingZao: nothing to flag.");
    } catch (e) {
      vscode.window.showErrorMessage("ZingZao review failed: " + e.message);
    }
  });
}

async function explainSelection() {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !vscode.workspace.isTrusted) return;
  const picked = editor.selection.isEmpty ? editor.document.lineAt(editor.selection.active.line).text
    : editor.document.getText(editor.selection);
  if (!picked.trim()) return vscode.window.showInformationMessage("ZingZao: put the cursor on a line with code first.");
  if (solo) return vscode.window.showInformationMessage("ZingZao: no explanations during a solo round.");
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "ZingZao is explaining..." }, async () => {
    try {
      const reply = await tutor.explainLines(editor.document.getText(), picked);
      await vscode.commands.executeCommand("zing.results.focus");
      post("results", { type: "explained", text: "`" + picked.trim().split("\n")[0] + "`\n\n" + reply });
    } catch (e) {
      vscode.window.showErrorMessage("ZingZao could not explain that: " + e.message);
    }
  });
}

// Remember what happened on the server side of every run and hint.
async function remember(route, body, data) {
  if (route !== "/api/run" && route !== "/api/hint") return;
  if (watching && watching.id === body.id) return; // the tutor's code is not the learner's progress
  const pattern = patternOf(await itemInfo(body.id));
  if (route === "/api/hint") return learner.record(zingRoot(), { item: body.id, pattern, type: "hint", rung: body.rung });
  learner.record(zingRoot(), { item: body.id, pattern, type: "run", passed: data.passed, total: data.total, hidden: !!body.hidden });
  await showError(body.id, pattern, data.passed < data.total);
  if (body.hidden && data.passed === data.total) {
    post("results", { type: "recap", recap: recap(await editorCode(body.id), learner.load(zingRoot()), body.id) });
  }
  if (solo === body.id && body.hidden && data.passed === data.total) {
    learner.record(zingRoot(), { item: body.id, pattern, type: "solo", right: true });
    await setSolo(null);
    vscode.window.showInformationMessage("ZingZao: solo round passed. Solved with no help!");
  }
}

const same = (a, b) => String(a).replace(/[\s'"]/g, "") === String(b).replace(/[\s'"]/g, "");

async function markTurn(id, step) {
  const lines = (await editorCode(id)).replace(/\s+$/, "").split("\n");
  const todo = lines.findIndex((l) => l.trim() === "pass");
  marks.set(solutionPath(id), "turn", step ? [{ line: todo >= 0 ? todo + 1 : lines.length, text: step.plain }] : []);
}

function stepView(lesson) {
  const step = lesson.data.steps[lesson.at];
  return { level: lesson.level, number: lesson.at + 1, total: lesson.data.steps.length, label: step.label, plain: step.plain,
    example: lesson.level === 1 ? lesson.data.example : null, blank: lesson.level === 2 ? step.blank : null };
}

async function finishLesson(id, lesson) {
  const report = await bridge.api(await connect(), "/api/run", { id, code: await editorCode(id), hidden: true });
  await remember("/api/run", { id, hidden: true }, report);
  if (report.passed !== report.total) {
    return { text: `All steps are written, but ${report.total - report.passed} test(s) still fail. Press Run, read the first failing case, then Check again.` };
  }
  learner.record(zingRoot(), { item: id, pattern: lesson.pattern, type: "guided", right: !lesson.struggled });
  lessons.delete(id);
  await quiet(false);
  await markTurn(id, null);
  return { done: true, right: true, text: `Solved! All ${report.total} tests pass. ` +
    (lesson.struggled ? "Next time you get a bit more support." : "Next time you get a little less help.") + " Now try Explain it back in Practice." };
}

async function guided(action, id, input, item) {
  const root = zingRoot();
  const pattern = patternOf(item);
  if (action === "guideStart") {
    if (solo) throw new Error("Finish or leave the solo round first.");
    const level = guide.level(learner.load(root), pattern);
    if (level === 4) return { done: true, text: `You are at level 4 for ${pattern}: write it on your own, then press Submit. Ask the tutor if you get stuck.` };
    const data = await tutor.makeLesson(root, id, item.readme, item.code);
    lessons.set(id, { data, level, pattern, at: 0, misses: 0, struggled: false });
    await quiet(true);
    await markTurn(id, data.steps[0]);
    return { step: stepView(lessons.get(id)), text: "Type this step in your code on the left, then press Check my step." };
  }
  if (action === "guideStop") {
    lessons.delete(id);
    await quiet(false);
    await markTurn(id, null);
    return { done: true, text: "Lesson closed." };
  }
  if (action === "guidePlan") {
    const result = await tutor.grade(`Exercise:\n${item.readme.split(/^## Hints/m)[0]}\nA beginner describes in their own words what goes in, what should come out, and the steps:\n${input.text}\nIs their understanding right? Use very simple words.`);
    return { right: !!result.right, text: String(result.feedback) };
  }
  const lesson = lessons.get(id);
  if (!lesson) throw new Error("Press Start lesson first.");
  const step = lesson.data.steps[lesson.at];
  if (action === "guideShow") {
    lesson.struggled = true;
    return { reveal: step.lines, text: "Read it, say what each part does, then type it yourself." };
  }
  const code = await editorCode(id);
  const wanted = lesson.data.steps.slice(0, lesson.at + 1).map((s) => s.lines).join("\n");
  if (!guide.hasLines(code, wanted)) {
    const result = await tutor.grade(`A beginner is writing code step by step.\nTheir code:\n${code}\nThe current step is: ${step.label}: ${step.plain}\nOne correct way to write the steps so far:\n${wanted}\nDoes their code correctly do the current step (other names or style are fine)? Use very simple words and explain any syntax mistake.`);
    if (!result.right) {
      if (++lesson.misses >= 2) lesson.struggled = true;
      return { right: false, text: String(result.feedback) };
    }
  }
  if (lesson.at === lesson.data.steps.length - 1) return finishLesson(id, lesson);
  lesson.at++;
  lesson.misses = 0;
  await markTurn(id, lesson.data.steps[lesson.at]);
  return { right: true, step: stepView(lesson), text: "Correct! On to the next step." };
}

async function solutionEditor(id) {
  const doc = await vscode.workspace.openTextDocument(solutionPath(id));
  return vscode.window.showTextDocument(doc, { preview: false, preserveFocus: true });
}

async function replaceAll(id, text) {
  const editor = await solutionEditor(id);
  const whole = new vscode.Range(0, 0, editor.document.lineCount, 0);
  await editor.edit((edit) => edit.replace(whole, text));
  await editor.document.save();
}

// Types like a person, so the learner can follow the order the code is written in.
async function typeIn(id, text, below) {
  const editor = await solutionEditor(id);
  for (const chunk of text.match(/\n[ \t]*|./g) || []) {
    const end = editor.document.positionAt(editor.document.getText().length - below);
    await editor.edit((edit) => edit.insert(end, chunk), { undoStopBefore: false, undoStopAfter: false });
    await new Promise((r) => setTimeout(r, 28));
  }
  editor.revealRange(new vscode.Range(editor.document.positionAt(editor.document.getText().length - below), editor.document.positionAt(editor.document.getText().length - below)));
  await editor.document.save();
}

// What stays in the file while the learner's part is being written: the provided helpers, if any.
function providedPart(code) {
  const at = code.indexOf("# ===== Provided by Zing");
  return at < 0 ? "" : "\n\n\n" + code.slice(at);
}

async function endWatch() {
  if (!watching) return;
  const { id, original } = watching;
  marks.set(solutionPath(id), "turn", []);
  marks.set(solutionPath(id), "typo", []);
  const retyping = watching.retype;
  watching = null;
  await replaceAll(id, original);
  if (retyping) await quiet(false);
  await store.globalState.update("zing.watching", undefined);
}

function retypeView() {
  const { methods, method, round, retype: target, result } = watching;
  return { round, rounds: watch.ROUNDS, method, names: methods.map((m) => m.name), plan: methods[method].plan || [],
    lines: watch.shown(target, round), matched: result.matched, total: result.total, done: result.done };
}

// Called as the learner types.
function retyped(event) {
  if (!watching?.retype || watching.clearing || !event.contentChanges.length) return;
  const file = solutionPath(watching.id);
  if (event.document.uri.fsPath.toLowerCase() !== file.toLowerCase()) return;
  const editor = vscode.window.visibleTextEditors.find((e) => e.document === event.document);
  const was = watching.result.done;
  watching.result = watch.check(watching.retype, event.document.getText().split("# ===== Provided by Zing")[0].split(/\r?\n/), editor ? editor.selection.active.line : -1);
  marks.set(file, "typo", watching.result.wrong);
  if (!was && watching.result.done && watching.round === watch.ROUNDS - 1) {
    learner.record(zingRoot(), { item: watching.id, pattern: watching.pattern, type: "recalled" });
  }
  post("results", { type: "practice", action: "watchType", data: { retype: retypeView() } });
}

async function clearForRound(round) {
  watching.clearing = true;
  try {
    await replaceAll(watching.id, providedPart(watching.original));
    marks.set(solutionPath(watching.id), "typo", []);
    watching.round = round;
    watching.result = watch.check(watching.retype, [], 0);
  } finally {
    watching.clearing = false;
  }
  (await solutionEditor(watching.id)).selection = new vscode.Selection(0, 0, 0, 0);
  await vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup");
}

async function retype(id, input) {
  if (watching?.id === id && watching.retype && input.next) {
    if (watching.result.done && watching.round < watch.ROUNDS - 1) await clearForRound(watching.round + 1);
    return { retype: retypeView(), text: "" };
  }
  if (solo || interview?.on) throw new Error("Not during a solo round or interview mode.");
  const methods = book.read(zingRoot()).questions[id]?.methods || [];
  if (!methods.length) throw new Error("Nothing to retype yet. Finish a Watch me solve it for this question first.");
  await endWatch();
  lessons.delete(id);
  const method = methods[input.method] ? input.method : methods.length - 1;
  const original = await editorCode(id);
  watching = { id, original, methods, method, retype: methods[method].lines.map((l) => l.code), pattern: methods[method].pattern?.name, round: 0 };
  await store.globalState.update("zing.watching", { id, original, completions: completionsOn() });
  await quiet(true);
  await clearForRound(0);
  return { retype: retypeView(), text: "Type the code in the editor. Red notes show where it differs." };
}

function watchView() {
  const { data, at } = watching;
  const done = at >= data.lines.length;
  return { number: at, total: data.lines.length, done, code: at ? data.lines[at - 1].code : "", note: at ? data.lines[at - 1].note : "",
    intro: at ? null : { diagram: data.diagram, method: data.approach?.name, understand: data.understand, example: data.example, pattern: data.pattern, plan: data.plan },
    recall: done ? data.recall : null, pattern: done ? data.pattern : null };
}

const today = () => new Date().toLocaleDateString("en-CA");

// Rebuilds the PDF in the background and says so only if it fails.
const saveBook = () => book.pdf(zingRoot()).catch((e) => vscode.window.showWarningMessage("ZingZao: " + e.message));

async function openBook() {
  if (!Object.keys(book.read(zingRoot()).questions).length) throw new Error("Your book is empty. Finish a Watch me solve it, or ask the tutor for a diagram.");
  const file = book.pdfFile(zingRoot());
  if (!fs.existsSync(file)) await book.pdf(zingRoot());
  await vscode.env.openExternal(vscode.Uri.file(file));
}

async function watched(action, id, item, input = {}) {
  if (action === "watchBook") {
    await openBook();
    return { text: "Opened your coding book." };
  }
  if (action === "watchType") return retype(id, input);
  if (action === "watchStop") {
    const wasRetyping = watching?.retype;
    await endWatch();
    if (wasRetyping) return { closed: true, text: "Your file is back as it was." };
    return { closed: true, text: "Your file is back as it was. Now write it yourself: use the plan, then press Run. Stuck? Try Start lesson." };
  }
  if (action === "watchStart") {
    if (solo || interview?.on) throw new Error("Not during a solo round or interview mode.");
    await endWatch();
    lessons.delete(id);
    const original = await editorCode(id);
    if (preparing) throw new Error("I am already preparing one. Give me a few seconds.");
    preparing = true;
    let data;
    try {
      data = await tutor.walkThrough(zingRoot(), id, item.readme, original, undefined, input.other ? book.methodNames(zingRoot(), id) : []);
    } finally {
      preparing = false;
    }
    watching = { id, data, at: 0, original, pattern: patternOf(item), title: item.readme.match(/^#\s+(.+)$/m)?.[1].trim() || path.basename(id) };
    await store.globalState.update("zing.watching", { id, original }); // restored if the app closes mid-way
    await replaceAll(id, providedPart(original));
    watching.below = (await solutionEditor(id)).document.getText().length;
    return { watch: watchView(), text: "First the approach. Press Start typing when ready." };
  }
  if (!watching || watching.id !== id || watching.retype) throw new Error("Press Watch me solve it first.");
  if (watching.typing || watching.at >= watching.data.lines.length) return { watch: watchView() };
  watching.typing = true;
  try {
    // Blank lines are typed together with the line after them.
    do { await typeIn(id, watch.piece(watching.data, watching.at), watching.below); watching.at++; }
    while (watching.at < watching.data.lines.length && !watching.data.lines[watching.at - 1].code.trim());
  } finally {
    watching.typing = false;
  }
  marks.set(solutionPath(id), "turn", []);
  if (watching.at < watching.data.lines.length) return { watch: watchView(), text: "" };
  learner.record(zingRoot(), { item: id, pattern: watching.pattern, type: "watched" });
  book.addWalk(zingRoot(), { item: id, title: watching.title }, watching.data, today());
  saveBook();
  return { watch: watchView(), text: "Added to your coding book." };
}

function drills(action, input) {
  const root = zingRoot();
  const today = new Date().toLocaleDateString("en-CA");
  const due = () => guide.dueDrills(learner.load(root), today).map(({ id, task, meaning }) => ({ id, task, meaning }));
  if (action === "drills") return { due: due() };
  const drill = guide.DRILLS.find((d) => d.id === input.drill);
  if (!drill) throw new Error("Unknown drill.");
  if (action === "drillShow") {
    learner.record(root, { type: "drill", drill: drill.id, right: false });
    return { answer: drill.answer };
  }
  const right = guide.drillRight(drill, String(input.typed));
  learner.record(root, { type: "drill", drill: drill.id, right });
  return { right, due: right ? due() : null };
}

async function practice(action, id, input) {
  const root = zingRoot();
  if (!vscode.workspace.isTrusted) throw new Error("Trust this folder first.");
  if (action === "overview") {
    const { items } = await bridge.api(await connect(), "/api/items");
    const title = (x) => (items.find((i) => i.id === x) || { title: x }).title;
    const waiting = new Set(learner.due(root).map((d) => d.item));
    const next = learner.suggest(root, items.filter((i) => !waiting.has(i.id))); // the review has its own line
    return { due: learner.due(root).map((d) => ({ id: d.item, title: title(d.item) })),
      weak: learner.summary(root).weak, next: next && { id: next.item, title: title(next.item), why: next.why } };
  }
  if (action.startsWith("drill")) return drills(action, input);
  if (action.startsWith("watch")) return watched(action, id, action === "watchStart" ? await itemInfo(id) : null, input);
  if (action.startsWith("guide")) return guided(action, id, input, await itemInfo(id));
  if (action === "weakspot") {
    const weak = learner.summary(root).weak[0];
    if (!weak) throw new Error("No weak spot recorded yet. Solve a few questions first.");
    newQuestion(`Invent a new, fairly easy practice question that trains this: ${weak}.`);
    return { text: "Creating a question; watch the left panel." };
  }
  if (solo && ["twist", "predict", "testfirst", "hunt"].includes(action)) throw new Error("Finish or leave the solo round first.");
  const item = await itemInfo(id);
  const note = (type, right, text) => learner.record(root, { item: id, pattern: patternOf(item), type, right, note: text });
  const readme = item.readme.split(/^## Hints/m)[0];
  if (action === "solo") {
    await setSolo(solo === id ? null : id);
    return { text: solo ? "Solo round on: hints, tutor and autocomplete are locked until Submit passes." : "Solo round off." };
  }
  if (action === "predict") {
    const res = await bridge.api(await connect(), "/api/runcode", { id, code: await editorCode(id), custom: input.input });
    const actual = (res.stdout || "").trim() || res.error || "(nothing printed)";
    const right = same(actual, input.guess);
    note("predict", right);
    return { right, text: right ? "Your prediction was right." : `It actually produced:\n${actual}\nOpen Visualizer with the same input to find where it differs.` };
  }
  if (action === "testfirst" || action === "explain") {
    const task = action === "testfirst"
      ? `Exercise:\n${readme}\nThe learner claims input ${input.input} should give ${input.expected}. Is that correct for this exercise? Say whether it is an edge case.`
      : `Exercise:\n${readme}\nLearner's code:\n${await editorCode(id)}\nLearner's explanation of approach and time/space complexity:\n${input.text}\nIs the explanation and Big-O right for this code?`;
    const result = await tutor.grade(task);
    note(action, !!result.right, String(result.feedback).slice(0, 200));
    return { right: !!result.right, text: String(result.feedback) };
  }
  if (action === "twist") {
    newQuestion(`Create a new exercise from this one by changing exactly one requirement, and say what changed at the top of the description.\n\n${readme}`);
    return { text: "Creating the twist; watch the left panel." };
  }
  if (action === "hunt") {
    if (item.function?.endsWith("_from_test")) throw new Error("Bug hunt does not work on linked list or tree questions yet.");
    if (item.mode !== "function") throw new Error("Bug hunt works on function questions. Pick one with a function to write.");
    const hunt = await tutor.makeHunt(root, item.function, item.readme);
    hunts.set(id, { hunt, fn: item.function });
    return { code: hunt.buggy, text: `This ${item.function} has one bug. Find arguments that make it give a wrong result.` };
  }
  if (action === "probe") {
    const found = hunts.get(id);
    if (!found) throw new Error("Start a bug hunt first.");
    let args;
    try { args = JSON.parse(`[${input.args}]`); } catch { throw new Error('Write the arguments as JSON, for example: [1, 2, 3], 5  (use true, false, null and double quotes)'); }
    const r = await tutor.compareHunt(root, found.fn, found.hunt, args);
    if (r.found) note("bughunt", true);
    return { right: r.found, text: r.found ? `Found it! It gives ${r.buggy} but should give ${r.correct}. Now say which line is wrong and why, in the Tutor tab.` : `Both give ${r.correct}. Try an edge case.` };
  }
  throw new Error("Unknown action");
}

async function explainSimply({ id, rung, key }) {
  try {
    if (!vscode.workspace.isTrusted) throw new Error("Trust this folder first.");
    if (solo === id) throw new Error("You are in a solo round. Pass Submit or leave the round first.");
    post("problem", { type: "simple", key, text: await tutor.simplify(await itemInfo(id), rung) });
  } catch (e) {
    post("problem", { type: "simple", key, error: e.message });
  }
}

async function askTutor(msg) {
  try {
    if (!vscode.workspace.isTrusted) throw new Error("Trust this folder first.");
    if (solo === msg.id) throw new Error("You are in a solo round. Pass Submit or leave the round to ask.");
    const memory = zingRoot() ? learner.summary(zingRoot()).text : "";
    let reply;
    if (msg.project) {
      await vscode.workspace.saveAll(false);
      reply = await tutor.answer({ ...msg, project: projects.context(zingRoot(), msg.project.name, msg.project.file), memory });
    } else {
      const readme = fs.readFileSync(path.join(zingRoot(), msg.id, "README.md"), "utf8");
      reply = await tutor.answer({ ...msg, project: null, readme, code: await editorCode(msg.id), memory });
      const title = readme.match(/^#\s+(.+)$/m)?.[1].trim() || path.basename(msg.id);
      const asked = String(msg.question || msg.text || "").slice(0, 300);
      try {
        if (book.addDiagrams(zingRoot(), { item: msg.id, title }, asked, reply, today())) saveBook();
      } catch (e) {
        vscode.window.showWarningMessage("ZingZao: " + e.message);
      }
    }
    post("results", { type: "reply", text: reply });
  } catch (e) {
    post("results", { type: "reply", text: "Sorry, that did not work: " + e.message });
  }
}


function settings() {
  const saved = store.globalState.get("zing.ai", { provider: "claude" });
  const ai = providers.PROVIDERS[saved.provider].label + (saved.model ? ` (${saved.model})` : "");
  return { type: "settings", hover: store.globalState.get("zing.hover", true), provider: ai };
}
const sendSettings = () => Object.keys(views).forEach((name) => post(name, settings()));

async function loadProvider() {
  const saved = store.globalState.get("zing.ai", { provider: "claude" });
  const info = providers.PROVIDERS[saved.provider];
  tutor.configure({ ...saved, baseUrl: saved.baseUrl || info.baseUrl, key: info.key ? await store.secrets.get("zing.key." + saved.provider) : undefined });
}

async function chooseProvider() {
  const pick = await vscode.window.showQuickPick(
    Object.entries(providers.PROVIDERS).map(([id, p]) => ({ id, label: p.label, description: p.detail })),
    { title: "Which AI should be your tutor?", ignoreFocusOut: true });
  if (!pick) return;
  const info = providers.PROVIDERS[pick.id];
  const next = { provider: pick.id };
  try {
    if (info.ownUrl) {
      next.baseUrl = await vscode.window.showInputBox({ title: "Address of the AI service", placeHolder: "http://127.0.0.1:11434/v1", ignoreFocusOut: true });
      if (!next.baseUrl) return;
    }
    if (info.key) {
      const key = await vscode.window.showInputBox({ title: `${info.label} API key`, prompt: "Kept in your computer's secure store. Leave empty to keep the saved one.", password: true, ignoreFocusOut: true });
      if (key === undefined) return;
      if (key) await store.secrets.store("zing.key." + pick.id, key.trim());
      const access = { baseUrl: next.baseUrl || info.baseUrl, key: await store.secrets.get("zing.key." + pick.id) };
      const models = await providers.listModels(access).catch(() => []);
      next.model = models.length ? await vscode.window.showQuickPick(models, { title: "Which model?", ignoreFocusOut: true })
        : await vscode.window.showInputBox({ title: "Model name", ignoreFocusOut: true });
      if (!next.model) return;
    }
    await store.globalState.update("zing.ai", next);
    await loadProvider();
    const reply = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Checking the connection to ${info.label}...` }, async () => {
      return tutor.ping();
    });
    vscode.window.showInformationMessage(`ZingZao: ${info.label} is connected. (${reply.slice(0, 40)})`);
  } catch (e) {
    vscode.window.showErrorMessage(`ZingZao: could not connect to ${info.label}. ${e.message}`);
  }
  sendSettings();
}

let bigPanel = null;
function showBig(svg) {
  if (!bigPanel) {
    bigPanel = vscode.window.createWebviewPanel("zingDiagram", "Diagram", vscode.ViewColumn.Active, { enableScripts: false, localResourceRoots: [] });
    bigPanel.onDidDispose(() => (bigPanel = null));
  }
  const full = svg.includes("xmlns=") ? svg : svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  // No scripts: the zoom is a checkbox and CSS.
  bigPanel.webview.html = `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<style>body{background:#0b0b0b;color:#ddd;font-family:Segoe UI,sans-serif;margin:12px}img{width:100%;background:#111}#z:checked~img{width:220%}label{cursor:pointer;color:#e6c15a;margin-left:4px}</style></head>
<body><input type="checkbox" id="z"><label for="z">Zoom in (then scroll)</label><br><img alt="Diagram" src="data:image/svg+xml;base64,${Buffer.from(full).toString("base64")}"></body></html>`;
  bigPanel.reveal();
}

// Say once what the monthly update did.
function updateNews() {
  try {
    const news = JSON.parse(fs.readFileSync(path.join(zingRoot(), "progress", "zing-update.json"), "utf8"));
    const seen = store.globalState.get("zing.updateSeen");
    if (!news.message || seen === news.message + news.date || /up to date/.test(news.message)) return;
    store.globalState.update("zing.updateSeen", news.message + news.date);
    vscode.window.showInformationMessage("ZingZao: " + news.message);
  } catch { /* no update has run yet */ }
}

function showProject() {
  if (!project) return broadcast({ type: "project", name: null });
  try {
    broadcast({ type: "project", name: project.name, open: project.open, files: projects.list(zingRoot(), project.name), map: projects.tree(zingRoot(), project.name) });
  } catch {
    project = null;
    broadcast({ type: "project", name: null });
  }
}

async function openProjectFile(name, rel) {
  const file = path.join(projects.folder(zingRoot(), name), projects.safeFile(rel) || "main.py");
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file), { preview: false });
  follow(vscode.window.activeTextEditor);
}

// Moving between your lessons and your own files and folders, like any editor.
// The coding agents that live on the right-hand side. Each one adds its own icon there, so switching is one click.
const AGENTS = {
  claude: { label: "Claude Code", open: "claude-vscode.sidebar.open" },
  codex: { label: "Codex", open: "chatgpt.openSidebar" },
  // Gemini CLI has no side panel: it runs in a terminal tab, started with its plain command.
  gemini: { label: "Gemini", terminal: "gemini" },
  // Cline is an editor extension that can use Gemini (or any other model) with its own key or sign-in.
  cline: { label: "Cline", open: "cline.focusChatInput" },
};

// Cline declares its icon for the left icon bar, which this editor hides. Move it to the right-hand side bar, where Claude Code
// and Codex are. Cline's own updates put it back, so this runs on every start; it asks for one reload when it changes something.
function keepClineOnRight() {
  try {
    const cline = vscode.extensions.getExtension("saoudrizwan.claude-dev");
    if (!cline) return;
    const file = require("path").join(cline.extensionPath, "package.json");
    const pkg = JSON.parse(require("fs").readFileSync(file, "utf8"));
    const boxes = (pkg.contributes || {}).viewsContainers || {};
    const mine = (boxes.activitybar || []).filter((c) => c.id === "claude-dev-ActivityBar");
    if (!mine.length) return;
    boxes.secondarySidebar = [...(boxes.secondarySidebar || []), ...mine];
    boxes.activitybar = boxes.activitybar.filter((c) => c.id !== "claude-dev-ActivityBar");
    if (!boxes.activitybar.length) delete boxes.activitybar;
    require("fs").writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
    vscode.window.showInformationMessage("ZingZao: Cline was updated. Reload once to keep its icon on the right.", "Reload")
      .then((pick) => pick === "Reload" && vscode.commands.executeCommand("workbench.action.reloadWindow"));
  } catch { /* Cline missing or read-only: leave it as it is */ }
}

function geminiTerminal(args) {
  let term = vscode.window.terminals.find((t) => t.name === "Gemini" && t.exitStatus === undefined);
  const fresh = !term;
  if (!term) term = vscode.window.createTerminal({ name: "Gemini", cwd: (vscode.workspace.workspaceFolders || [])[0]?.uri.fsPath });
  term.show();
  if (fresh) term.sendText(args ? "gemini " + args : "gemini"); // fixed text only, never anything typed by a person or a page
  return term;
}

async function openAgent(id, quiet) {
  const agent = AGENTS[id];
  if (!agent) throw new Error("Unknown agent.");
  await store.globalState.update("zing.agent", id);
  if (agent.terminal) return geminiTerminal();
  try {
    await vscode.commands.executeCommand(agent.open);
  } catch {
    if (quiet) return false;
    if (!vscode.workspace.isTrusted) {
      const pick = await vscode.window.showWarningMessage(`ZingZao: this folder is not trusted yet, so ${agent.label} and the other coding agents are switched off here. Trust the folder to turn them on.`, "Trust this folder");
      if (pick) vscode.commands.executeCommand("workbench.trust.manage");
    } else vscode.window.showInformationMessage(`ZingZao: ${agent.label} is not installed in this editor. Run setup again, or install its extension from the Extensions view.`);
  }
  return true;
}

async function chooseAgent() {
  const pick = await vscode.window.showQuickPick(Object.entries(AGENTS).map(([id, a]) => ({ id, label: a.label })), { title: "Which coding agent?" });
  if (pick) await openAgent(pick.id);
}

// The agent hub: one list of your skills, chats, MCP servers and beads, aimed at whichever agent you use.
const hubData = require("./hub");

// Claude Code takes the text through its own link, so it lands in the chat box. Codex has no such link:
// the text goes to the clipboard and its panel opens, ready to paste.
async function sendToAgent(agentId, { text, session }) {
  if (agentId === "claude") {
    const url = hubData.openUrl(vscode.env.uriScheme, { session, prompt: text });
    if (await vscode.env.openExternal(vscode.Uri.parse(url))) return;
  }
  if (text) await vscode.env.clipboard.writeText(text);
  if (agentId === "gemini" && session === "resume") { await store.globalState.update("zing.agent", "gemini"); geminiTerminal("--resume"); return; }
  await openAgent(agentId);
  if (text) vscode.window.setStatusBarMessage("ZingZao: copied to your clipboard. Paste it into the chat.", 6000);
}

// Give Claude Code, Codex and Gemini a search tool for the open project (a small MCP server shipped with ZingZao).
async function connectProjectSearch() {
  const folder = (vscode.workspace.workspaceFolders || [])[0];
  if (!folder) return vscode.window.showInformationMessage("ZingZao: open a project folder first.");
  const ok = await vscode.window.showWarningMessage(
    "Connect project search for this folder?",
    { modal: true, detail: "This adds one entry to .mcp.json in this folder (Claude Code) one to your Codex config (~/.codex/config.toml) and one to .gemini/settings.json in this folder (Gemini), and copies the small search server to ~/.zingzao. It reads only this folder, ignores .env and secrets files, and sends nothing anywhere. Existing entries are kept." },
    "Connect");
  if (ok !== "Connect") return;
  try {
    const r = require("./connect").connect({ extensionDir: store.extensionPath, project: folder.uri.fsPath });
    vscode.window.showInformationMessage(`ZingZao: connected as "${r.name}". Start a new chat in Claude Code, Codex or Gemini to use it. Claude Code will ask once to approve the server.`, ...[]);
  } catch (err) {
    vscode.window.showErrorMessage("ZingZao: " + err.message);
  }
}

let hubPanel = null;
function showHubPanel(context) {
  if (hubPanel) return hubPanel.reveal();
  hubPanel = require("./hubpanel").open(context, {
    sendToAgent,
    agentId: () => store.globalState.get("zing.agent", "claude"),
    agentLabel: () => AGENTS[store.globalState.get("zing.agent", "claude")].label,
    setAgent: (id) => store.globalState.update("zing.agent", id),
    openAgentChat: (agent, id) => sendToAgent(agent, { session: agent === "claude" ? id : agent === "gemini" ? "resume" : undefined }),
  });
  hubPanel.onDidDispose(() => { hubPanel = null; });
}

async function openHub() {
  const cwd = (vscode.workspace.workspaceFolders || [])[0] ? vscode.workspace.workspaceFolders[0].uri.fsPath : null;
  const home = require("os").homedir();
  const agentId = store.globalState.get("zing.agent", "claude");
  const data = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: "ZingZao: reading your agent setup" }, () => hubData.snapshot(home, cwd));
  const top = [
    { label: "$(book) Skills", description: `${data.skills.length} found`, id: "skills" },
    { label: "$(comment-discussion) Chats in this folder", description: cwd ? `${data.chats.length} found` : "open a folder first", id: "chats" },
    { label: "$(plug) MCP servers", description: `${data.mcp.length} found`, id: "mcp" },
    { label: "$(checklist) Beads", description: data.beads === null ? "no .beads folder here" : `${data.beads.length} ready`, id: "beads" },
    { label: "$(database) claude-mem", description: data.memory ? "installed for Claude Code" : "not installed", id: "mem" },
    { label: "$(arrow-swap) Switch agent", description: `now: ${AGENTS[agentId].label}`, id: "agent" },
  ];
  const first = await vscode.window.showQuickPick(top, { title: "ZingZao agent hub" });
  if (!first) return;
  if (first.id === "agent") return chooseAgent();
  if (first.id === "mem") return vscode.window.showInformationMessage(data.memory ? "claude-mem is installed, so Claude Code remembers across chats on its own. Ask it to search memory when you need an old decision." : "claude-mem is not installed for Claude Code.");
  const lists = {
    skills: data.skills.map((s) => ({ label: s.name, description: s.source, detail: s.description, run: () => sendToAgent(agentId, { text: hubData.promptFor.skill(s.name) }) })),
    chats: data.chats.map((c) => ({ label: c.title, description: `${AGENTS[c.agent].label} · ${new Date(c.when).toLocaleString()}`, run: () => sendToAgent(c.agent, { session: c.agent === "claude" ? c.id : undefined }) })),
    mcp: data.mcp.map((m) => ({ label: m.name, description: m.where, detail: m.runs ? `runs: ${m.runs}` : "", run: () => vscode.commands.executeCommand("vscode.open", vscode.Uri.file(m.file)) })),
    beads: (data.beads || []).map((b) => ({ label: `${b.id}  ${b.title}`, description: b.status, run: () => sendToAgent(agentId, { text: hubData.promptFor.bead(b.id, b.title) }) })),
  }[first.id];
  if (!lists.length) return vscode.window.showInformationMessage("ZingZao: nothing found here yet.");
  const pick = await vscode.window.showQuickPick(lists, { title: first.label.replace(/\$\([^)]*\)\s*/, ""), matchOnDescription: true, matchOnDetail: true });
  if (pick) await pick.run();
}

async function openLessons() {
  const root = zingRoot();
  if (!root) throw new Error("ZingZao could not find your lessons folder. Use File > Open Folder and pick zingzao-lessons once.");
  return vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(root));
}

async function workspaceAction(action) {
  const run = (cmd, ...args) => vscode.commands.executeCommand(cmd, ...args);
  if (action === "openFolder") return run("workbench.action.files.openFolder");
  if (action === "openFile") return run("workbench.action.files.openFile");
  if (action === "newFile") return run("workbench.action.files.newUntitledFile", { languageId: "python" });
  if (action === "explorer") return views.results && views.results.visible ? run("workbench.view.explorer") : run("zing.results.focus");
  if (action === "coach") return run("zing.results.focus");
  if (action === "hub") return run("zing.hub");
  if (action === "icons") return run("workbench.action.toggleActivityBarVisibility");
  if (action === "lessons") {
    // Already in the lessons: go back to the exercise and bring the Coach up. From your own folder: open the lessons folder.
    if (!lessonsOpen()) return openLessons();
    await projectMessage({ type: "leaveProject" });
    return run("zing.results.focus");
  }
  throw new Error("Unknown action.");
}

async function projectMessage(msg) {
  try {
    if (!vscode.workspace.isTrusted) throw new Error("Trust this folder first.");
    const root = zingRoot();
    if (msg.type === "projects") return post("problem", { type: "projectList", names: root ? projects.all(root) : [] });
    if (msg.type === "newProject") {
      const plan = msg.idea.trim() ? await tutor.planProject(msg.name, msg.idea) : {};
      const { name } = projects.create(root, msg.name, plan);
      return await openProjectFile(name, "README.md");
    }
    if (msg.type === "openProject") {
      const files = projects.list(root, msg.name);
      return await openProjectFile(msg.name, files.includes("main.py") ? "main.py" : files[0]);
    }
    if (msg.type === "openFile") return await openProjectFile(msg.name, msg.file);
    if (msg.type === "addFile") {
      projects.add(root, msg.name, msg.file);
      return await openProjectFile(msg.name, msg.file);
    }
    if (msg.type === "leaveProject") {
      project = null;
      showProject();
      const id = current || "exercises/01_basics/01_hello_name";
      return await vscode.window.showTextDocument(vscode.Uri.file(solutionPath(id)));
    }
    if (msg.type === "runProject") {
      const dir = projects.folder(root, msg.name);
      if (!fs.existsSync(path.join(dir, "main.py"))) throw new Error("Add a main.py file first: that is the one that runs.");
      await vscode.workspace.saveAll(false);
      const old = vscode.window.terminals.find((t) => t.name === "ZingZao project");
      if (old) old.dispose();
      const terminal = vscode.window.createTerminal({ name: "ZingZao project", cwd: dir });
      terminal.show();
      terminal.sendText("python main.py");
    }
  } catch (e) {
    post("problem", { type: "projectError", text: e.message });
  }
}

async function onMessage(name, context, msg) {
  if (msg.type === "api") {
    try {
      if (msg.path === "/api/hint" && solo === msg.body.id) throw new Error("Hints are locked in a solo round.");
      const body = await bridge.withEditorCode(msg.path, msg.body, editorCode);
      const data = await bridge.api(await connect(), msg.path, body);
      post(name, { type: "api", id: msg.id, data });
      remember(msg.path, body, data).catch((e) => console.error("ZingZao memory:", e.message));
    } catch (e) {
      post(name, { type: "api", id: msg.id, error: e.message });
    }
  } else if (msg.type === "ready") {
    views[name].ready = true;
    post(name, settings());
    if (name === "results" && interview) post(name, interview);
    if (current) post(name, { type: "show", id: current });
    if (solo) post(name, { type: "solo", id: solo });
    if (project) showProject();
  } else if (msg.type === "bigDiagram") {
    showBig(String(msg.svg));
  } else if (msg.type === "projectHint") {
    post("results", { type: "projectHint" });
  } else if (msg.type === "workspace") {
    workspaceAction(msg.action).catch((err) => vscode.window.showInformationMessage("ZingZao: " + err.message));
  } else if (["projects", "newProject", "openProject", "openFile", "addFile", "leaveProject", "runProject"].includes(msg.type)) {
    projectMessage(msg);
  } else if (msg.type === "simple") {
    explainSimply(msg);
  } else if (msg.type === "interview") {
    interview = msg;
    post("results", msg);
  } else if (msg.type === "chooseProvider") {
    chooseProvider();
  } else if (msg.type === "toggleHover") {
    store.globalState.update("zing.hover", !store.globalState.get("zing.hover", true)).then(sendSettings);
  } else if (msg.type === "practice") {
    practice(msg.action, msg.id, msg.input || {})
      .then((data) => post(name, { type: "practice", action: msg.action, data }))
      .catch((e) => post(name, { type: "practice", action: msg.action, error: e.message }));
  } else if (msg.type === "goto") {
    onMessage(name, context, { type: "open", id: msg.id });
  } else if (msg.type === "new") {
    newQuestion(String(msg.text));
  } else if (msg.type === "ask") {
    askTutor(msg);
  } else if (msg.type === "trust") {
    vscode.commands.executeCommand("workbench.trust.manage");
  } else if (msg.type === "retry") {
    render(name, context);
  } else if (msg.type === "open") {
    const file = path.join(zingRoot(), msg.id, "solution.py");
    if (fs.existsSync(file)) await vscode.window.showTextDocument(vscode.Uri.file(file), { viewColumn: vscode.ViewColumn.One });
  } else if (msg.type === "visualize") {
    act("visualize");
  }
}

function follow(editor) {
  const root = zingRoot();
  if (!editor || !root || editor.document.uri.scheme !== "file") return;
  const name = projects.of(editor.document.uri.fsPath, root);
  if (name) {
    project = { name, open: path.relative(path.join(root, "projects", name), editor.document.uri.fsPath).split(path.sep).join("/") };
    return showProject();
  }
  const id = bridge.itemIdFor(editor.document.uri.fsPath, root);
  if (!id) return;
  if (project) { project = null; showProject(); }
  current = id;
  for (const name of Object.keys(views)) post(name, { type: "show", id });
}

function activate(context) {
  require("./terminal").register(vscode, context);
  helios = require("./heliospanel").register(vscode, context);   // the golden orb assistant, right under the Terminal icon
  require("./notify").start(vscode, context, require("os").homedir(), () => { showHubPanel(context); if (hubPanel && hubPanel.zingGoto) hubPanel.zingGoto("board"); });
  store = context;
  keepClineOnRight();
  loadProvider();
  // Harness folders carry their own copy of trail.js; agents in chat use it, so fixes have to reach it without opening the hub.
  if (vscode.workspace.isTrusted) for (const f of vscode.workspace.workspaceFolders || []) { try { require("./trail").refreshCopy(f.uri.fsPath); } catch (_) {} }
  context.subscriptions.push(vscode.workspace.onDidChangeTextDocument(retyped));
  context.subscriptions.push(vscode.commands.registerCommand("zing.book", () => openBook().catch((e) => vscode.window.showInformationMessage("ZingZao: " + e.message))));
  const left = context.globalState.get("zing.watching");
  if (left && vscode.workspace.isTrusted) replaceAll(left.id, left.original).then(() => (left.completions ? setAutocomplete(true) : null)).then(() => context.globalState.update("zing.watching", undefined)).catch(() => {});
  updateNews();
  marks.watch(context);
  for (const name of ["problem", "results"]) {
    context.subscriptions.push(vscode.window.registerWebviewViewProvider(`zing.${name}`, {
      resolveWebviewView(view) {
        views[name] = view;
        view.webview.onDidReceiveMessage((m) => onMessage(name, context, m));
        view.onDidDispose(() => delete views[name]);
        render(name, context);
      },
    }, { webviewOptions: { retainContextWhenHidden: true } }));
  }
  context.subscriptions.push(
    vscode.commands.registerCommand("zing.newQuestion", async () => {
      await vscode.commands.executeCommand("zing.problem.focus");
      post("problem", { type: "compose" });
    }),
    vscode.commands.registerCommand("zing.autocompleteOn", () => setAutocomplete(true)),
    vscode.commands.registerCommand("zing.autocompleteOff", () => setAutocomplete(false)),
    vscode.commands.registerCommand("zing.chooseProvider", chooseProvider),
    vscode.commands.registerCommand("zing.help", async () => {
      await vscode.commands.executeCommand("zing.results.focus");
      post("results", { type: "openHelp" });
    }),
    vscode.commands.registerCommand("zing.explain", explainSelection),
    vscode.commands.registerCommand("zing.review", reviewCode),
    vscode.commands.registerCommand("zing.openLessons", () => openLessons().catch((err) => vscode.window.showInformationMessage("ZingZao: " + err.message))),
    vscode.window.registerTreeDataProvider("zing.home", { getChildren: () => [], getTreeItem: (item) => item }),
    vscode.commands.registerCommand("zing.agent", chooseAgent),
    // The stop key: ends every agent started from this window, whatever tab is open.
    vscode.commands.registerCommand("zing.stopAgents", () => {
      require("./improve").stopNow();
      require("./swarm").stopAll();
      if (helios) helios.stopAll();   // Helios stops talking and stops listening
      vscode.window.showInformationMessage("ZingZao: every agent is stopped. Your files only change when you press Keep, so nothing new was added.");
    }),
    vscode.commands.registerCommand("zing.hub", () => showHubPanel(context)),
    vscode.commands.registerCommand("zing.hubMenu", openHub),
    // Claude Code and Codex put their own icons on the right. Gemini (a terminal) and Cline (left icon bar, hidden here) get a button each.
    vscode.commands.registerCommand("zing.openClaude", () => openAgent("claude")),
    vscode.commands.registerCommand("zing.openCodex", () => openAgent("codex")),
    vscode.commands.registerCommand("zing.openGemini", () => openAgent("gemini")),
    vscode.commands.registerCommand("zing.openCline", () => openAgent("cline")),
    // One status-bar button per agent, always there, so they never depend on a side bar being open in a new window.
    ...[["claude", "$(comment-discussion) Claude Code", 93, "Open Claude Code"], ["codex", "$(code) Codex", 92, "Open Codex"], ["gemini", "$(sparkle) Gemini", 89, "Open Gemini CLI in a terminal"], ["cline", "$(robot) Cline", 88, "Open Cline (pick Gemini or any model inside it)"]].map(([id, text, rank, tip]) => {
      const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, rank);
      item.text = text; item.tooltip = tip; item.command = { claude: "zing.openClaude", codex: "zing.openCodex", gemini: "zing.openGemini", cline: "zing.openCline" }[id]; item.show(); return item;
    }),
    vscode.commands.registerCommand("zing.connectSearch", connectProjectSearch),
    (() => { const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 90); item.text = "$(hubot) Agent hub"; item.tooltip = "Skills, chats, MCP servers and beads for Claude Code, Codex and Gemini"; item.command = "zing.hub"; item.show(); return item; })(),
    vscode.commands.registerCommand("zing.showExplorer", () => workspaceAction("explorer")),
    vscode.commands.registerCommand("zing.showCoach", () => workspaceAction("coach")),
    vscode.commands.registerCommand("zing.suggest", suggestLines),
    vscode.commands.registerCommand("zing.suggestOn", () => setSuggest(true)),
    vscode.commands.registerCommand("zing.suggestOff", () => setSuggest(false)),
    vscode.languages.registerInlineCompletionItemProvider({ language: "python" }, {
      provideInlineCompletionItems(document, position) {
        if (!ghost || document.uri.fsPath !== ghost.file || !position.isEqual(ghost.position)) return [];
        const text = ghost.text;
        ghost = null; // shown once
        return [new vscode.InlineCompletionItem(text, new vscode.Range(position, position))];
      },
    }),
    vscode.commands.registerCommand("zing.run", () => act("run")),
    vscode.commands.registerCommand("zing.submit", () => act("run", { hidden: true })),
    vscode.commands.registerCommand("zing.visualize", () => act("visualize")),
    vscode.commands.registerCommand("zing.hint", () => act("hint")),
    vscode.window.onDidChangeActiveTextEditor(follow),
    vscode.workspace.onDidGrantWorkspaceTrust(() => Object.keys(views).forEach((n) => render(n, context))),
  );
  const lessonsContext = vscode.commands.executeCommand("setContext", "zing.lessons", !!lessonsOpen());
  vscode.commands.executeCommand("setContext", "zing.suggestOff", !suggestEnabled());
  showSuggestBar();
  const quick = vscode.workspace.getConfiguration("editor", { languageId: "python" }).get("quickSuggestions");
  vscode.commands.executeCommand("setContext", "zing.autocompleteDisabled", !!quick && quick.other === false);
  if (!lessonsOpen() && (vscode.workspace.workspaceFolders || []).length) {
    // Your own codebase: a plain editor with Claude Code beside it. ZingZao steps aside.
    const back = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 0);
    back.text = "$(book) ZingZao lessons";
    back.tooltip = "Go back to your ZingZao lessons";
    back.command = "zing.openLessons";
    back.show();
    context.subscriptions.push(back);
    (async () => {
      await lessonsContext;
      await vscode.commands.executeCommand("workbench.view.explorer");
      const id = store.globalState.get("zing.agent", "claude");
      // The agent extensions may still be starting: try quietly, then once more, before saying anything.
      if (await openAgent(id, true) === false) { await new Promise((r) => setTimeout(r, 3000)); await openAgent(id, true); }
      // A workspace made by "Start an agent" leaves a note: open that agent with its role instructions in the chat box.
      const folder = vscode.workspace.workspaceFolders[0].uri.fsPath, note = require("path").join(folder, ".zing", "startup.json");
      let job = null;
      try { job = JSON.parse(require("fs").readFileSync(note, "utf8")); require("fs").unlinkSync(note); } catch { job = null; }
      if (job && AGENTS[job.agent] && typeof job.prompt === "string") {
        await store.globalState.update("zing.agent", job.agent);
        await new Promise((r) => setTimeout(r, 2500));
        await sendToAgent(job.agent, { text: job.prompt });
      }
    })().catch(() => {});
    // A new folder opens in Restricted Mode until you trust it, and Claude Code, Codex and Cline are switched off there.
    const warn = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 200);
    warn.text = "$(shield) Folder not trusted: agents are off. Click to trust.";
    warn.tooltip = "Claude Code, Codex and Cline do not run in a folder you have not trusted. Click, then press Trust.";
    warn.command = "workbench.trust.manage";
    warn.backgroundColor = new vscode.ThemeColor("statusBarItem.warningBackground");
    if (!vscode.workspace.isTrusted) {
      warn.show();
      vscode.window.showWarningMessage("ZingZao: this folder is not trusted yet, so Claude Code, Codex and Cline are switched off here. Trust it to turn them on.", "Trust this folder").then((p) => p && vscode.commands.executeCommand("workbench.trust.manage"));
    }
    context.subscriptions.push(warn, vscode.workspace.onDidGrantWorkspaceTrust(() => { warn.hide(); openAgent(store.globalState.get("zing.agent", "claude"), true).catch(() => {}); }));
  } else if (zingRoot()) {
    follow(vscode.window.activeTextEditor);
    (async () => {
      await lessonsContext;
      await vscode.commands.executeCommand("zing.problem.focus");
      await vscode.commands.executeCommand("zing.results.focus");
      if (!vscode.window.activeTextEditor) {
        const file = path.join(zingRoot(), "exercises/01_basics/01_hello_name/solution.py");
        if (fs.existsSync(file)) await vscode.window.showTextDocument(vscode.Uri.file(file));
      }
    })();
  }
}

function deactivate() { if (helios) helios.dispose(); require("./swarm").stopAll(); if (conn && conn.child) conn.child.kill(); }

module.exports = { activate, deactivate };
