// The >_ icon in the left strip: one full-size terminal, reused.
const test = require("node:test");
const assert = require("node:assert");
const { register } = require("../extension/terminal");

function editor() {
  const made = [], log = [];
  let onVisible;
  const vscode = {
    TerminalLocation: { Editor: 2 },
    workspace: { workspaceFolders: [{ uri: { fsPath: "C:/proj" } }] },
    commands: { executeCommand: async (c) => { log.push(c); } },
    window: {
      createTreeView: () => ({ onDidChangeVisibility: (f) => { onVisible = f; return {}; }, dispose() {} }),
      createTerminal: (o) => { const t = { opts: o, exitStatus: undefined, show: () => log.push("show") }; made.push(t); return t; },
    },
  };
  register(vscode, { subscriptions: [] });
  return { made, log, click: () => onVisible({ visible: true }), leave: () => onVisible({ visible: false }) };
}

test("clicking the icon opens a terminal in the editor area, in this folder, and puts the files back in the sidebar", async () => {
  const e = editor();
  await e.click();
  assert.strictEqual(e.made.length, 1);
  assert.deepStrictEqual([e.made[0].opts.location, e.made[0].opts.cwd], [2, "C:/proj"]);
  assert.deepStrictEqual(e.log, ["workbench.view.explorer", "show"]);
});
test("clicking again goes back to the same terminal", async () => {
  const e = editor();
  await e.click(); await e.click();
  assert.strictEqual(e.made.length, 1);
});
test("after you close it, the icon opens a new one", async () => {
  const e = editor();
  await e.click();
  e.made[0].exitStatus = { code: 0 };
  await e.click();
  assert.strictEqual(e.made.length, 2);
});
test("the icon disappearing from view opens nothing", async () => {
  const e = editor();
  await e.leave();
  assert.strictEqual(e.made.length, 0);
});
