const Module = require("module");
const items = [], cmds = [], ctx = [];
const mk = (name) => new Proxy(function () {}, {
  get: (t, k) => k === "then" ? undefined : k === Symbol.toPrimitive ? () => name : (k in t ? t[k] : mk(name + "." + String(k))),
  apply: () => mk(name + "()"), construct: () => mk("new " + name),
});
const vscode = mk("vscode");
vscode.window = Object.assign(mk("window"), {
  showWarningMessage: async () => undefined, showInformationMessage: async () => undefined, createStatusBarItem: () => { const i = { show() { i.shown = true; }, hide() { i.shown = false; }, dispose() {} }; items.push(i); return i; },
});
vscode.workspace = Object.assign(mk("workspace"), { workspaceFolders: [{ uri: { fsPath: "/some/own/folder" } }], getConfiguration: () => ({ get: () => undefined, update: async () => {} }), onDidGrantWorkspaceTrust: () => ({}) , isTrusted: process.env.TRUSTED !== "0" });
vscode.commands = { registerCommand: (n) => { cmds.push(n); return { dispose() {} }; }, executeCommand: async (n, ...a) => { ctx.push([n, ...a]); } };
vscode.StatusBarAlignment = { Left: 1, Right: 2 };
const orig = Module._load; Module._load = function (r, ...a) { return r === "vscode" ? vscode : orig.call(this, r, ...a); };
const ext = require("" + require("path").join(__dirname, "..", "extension").replace(/\\/g, "/") + "/extension.js");
const store = new Map();
const context = { subscriptions: [], globalState: { get: (k, d) => store.has(k) ? store.get(k) : d, update: async (k, v) => store.set(k, v) }, extensionPath: "" + require("path").join(__dirname, "..", "extension").replace(/\\/g, "/") + "", extensionUri: {}, globalStorageUri: { fsPath: require("os").tmpdir() }, workspaceState: { get: () => undefined, update: async () => {} } };
Promise.resolve().then(() => ext.activate(context)).then(() => setTimeout(() => {
  console.log("activated; status items shown:", items.filter((i) => i.shown).map((i) => i.text).join(" | "));
  console.log("commands:", cmds.filter((c) => /openGemini|openCline|hub|agent/.test(c)).join(", "));
  console.log("setContext:", JSON.stringify(ctx.filter((c) => c[0] === "setContext").map((c) => c.slice(1))));
  process.exit(0);
}, 500)).catch((e) => { console.log("ACTIVATE FAILED:", e && e.stack || e); process.exit(1); });
