// Tells you when a run starts needing you. `check()` is called every few seconds; the first call only takes note.
function watcher(list, titleOf, say) {
  let seen = null;
  return function check() {
    const now = new Map();
    for (const r of list()) {
      const state = r.status + (r.status === "waiting" && r.approval ? ":" + r.approval.kind : "");
      now.set(r.id, state);
      if (!seen || seen.get(r.id) === state) continue;
      const name = "“" + titleOf(r) + "”";
      if (r.status === "waiting") say(r.approval && r.approval.kind === "question" ? name + ": the agents have a question for you" : name + " is ready to look at");
      else if (["failed", "gave-up"].includes(r.status)) say(name + " didn’t work out. The Board says why");
    }
    seen = now;
  };
}

const titleOf = (r) => {
  const first = String(r.goal || "").split("\n")[0];
  const m = /\): (.+)$/.exec(first);
  return (m ? m[1] : first).slice(0, 70) || "Your task";
};

// Watches the open folder for as long as ZingZao is open, hub or no hub. Also moves the Board's queue along.
function start(vscode, context, home, openBoard) {
  const fs = require("fs"), path = require("path"), swarm = require("./swarm"), queue = require("./queue");
  const root = (vscode.workspace.workspaceFolders || [])[0]?.uri.fsPath;
  if (!root) return;
  // A check with no AI that failed: say so, in the editor, with a way to the Board.
  require("./recur").onEvent((e) => vscode.window.showInformationMessage(e.text + ". The Board has the output.", "Open the Board").then((picked) => { if (picked) openBoard(); }));
  const check = watcher(() => swarm.list(root), titleOf, (text) => {
    vscode.window.showInformationMessage(text, "Open the Board").then((picked) => { if (picked) openBoard(); });
  });
  const beat = () => {
    if (!fs.existsSync(path.join(root, ".zing", "swarm"))) return;
    try { if (vscode.workspace.isTrusted !== false) queue.tick(root, queue.deps(home)); } catch (_) {}
    try { if (vscode.workspace.isTrusted !== false) require("./recur").tick(root, require("./recur").deps(home)); } catch (_) {}
    try { check(); } catch (_) {}
  };
  try { check(); } catch (_) {}
  const timer = setInterval(beat, 4000);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
}

module.exports = { watcher, titleOf, start };
