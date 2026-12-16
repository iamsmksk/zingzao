// The hub must show something straight away, however slow or broken one of its sources is.
const test = require("node:test");
const assert = require("node:assert");
const Module = require("module");
let posted, handler;
const vscode = {
  ViewColumn: {}, ProgressLocation: {}, Uri: { file: (f) => f }, commands: { executeCommand: async () => {} },
  window: {
    createWebviewPanel: () => ({ webview: { postMessage: (m) => posted.push(m), onDidReceiveMessage: (h) => (handler = h) } }),
    showWarningMessage: async () => {}, showInformationMessage: async () => {}, showErrorMessage: async () => {},
  },
  workspace: { workspaceFolders: [] },
};
const orig = Module._load;
Module._load = function (r, ...a) { return r === "vscode" ? vscode : orig.call(this, r, ...a); };
const hub = require("../extension/hub");
const hubpanel = require("../extension/hubpanel");

const snap = { skills: [{ name: "a" }], codexSkills: [], geminiSkills: [], mcp: [], chats: [], beads: null, memory: true };
const notes = { up: true, url: "http://x/", found: null, notes: [{ id: 1, title: "a note", text: "", type: "note" }], sessions: [] };
const real = { snapshot: hub.snapshot, memory: hub.memory };
test.afterEach(() => Object.assign(hub, real));
const settle = () => new Promise((r) => setTimeout(r, 400));
function open(saved = {}) {
  posted = [];
  const state = { get: (k) => saved[k], update: async (k, v) => { saved[k] = v; } };
  hubpanel.open({ subscriptions: [], workspaceState: state }, { agentId: () => "claude", agentLabel: () => "Claude Code" });
  return saved;
}
const shown = () => posted.filter((m) => !m.kind);

test("skills appear without waiting for claude-mem, and the notes follow when it answers", async () => {
  let answer;
  hub.snapshot = async () => snap;
  hub.memory = () => new Promise((r) => (answer = r));
  open();
  handler({ type: "load" });
  await settle();
  assert.strictEqual(shown().length, 1, "something is drawn while claude-mem is still thinking");
  assert.strictEqual(shown()[0].counts.skills, 1);
  assert.strictEqual(shown()[0].memory.loading, true);
  answer(notes);
  await settle();
  const last = shown()[shown().length - 1];
  assert.deepStrictEqual(last.memory, notes);
  assert.strictEqual(last.counts.memory, 1);
});

test("if reading the setup fails, the page is told why instead of loading forever", async () => {
  hub.snapshot = async () => { throw new Error("the disk said no"); };
  hub.memory = async () => notes;
  open();
  handler({ type: "load" });
  await settle();
  const e = posted.find((m) => m.kind === "load-error");
  assert.ok(e);
  assert.match(e.message, /the disk said no/);
  assert.match(hubpanel.page("n"), /load-error/, "and the page knows how to show it");
});

test("the next time the hub opens, it draws what it showed last time before anything is read", async () => {
  hub.snapshot = async () => snap;
  hub.memory = async () => notes;
  const saved = open();
  handler({ type: "load" });
  await settle();
  hub.snapshot = () => new Promise(() => {});
  hub.memory = () => new Promise(() => {});
  open(saved);
  handler({ type: "load" });
  assert.strictEqual(shown().length, 1, "posted synchronously");
  assert.strictEqual(shown()[0].counts.skills, 1);
});
