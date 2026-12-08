// Notes drawn beside lines of code: errors, tutor comments and the "your turn" marker. The file is never changed.
const vscode = require("vscode");

const KINDS = {
  error: { icon: "⚠", color: "#ff9d8a" },
  review: { icon: "✎", color: "#ffd76a" },
  typo: { icon: "✗", color: "#ff9d8a" },
  turn: { icon: "◀ your turn:", color: "#e6c15a" },
};
const types = {};
const notes = new Map(); // file path -> kind -> [{ line (1-based), text }]

const type = (kind) => (types[kind] = types[kind] || vscode.window.createTextEditorDecorationType({
  isWholeLine: true,
  backgroundColor: kind === "error" || kind === "typo" ? "rgba(255,120,100,.10)" : "rgba(230,193,90,.07)",
}));

function paint(editor) {
  if (!editor) return;
  const mine = notes.get(editor.document.uri.fsPath.toLowerCase()) || {};
  for (const [kind, look] of Object.entries(KINDS)) {
    editor.setDecorations(type(kind), (mine[kind] || []).map(({ line, text }) => {
      const at = Math.min(Math.max(line, 1), editor.document.lineCount) - 1;
      const short = text.length > 90 ? text.slice(0, 90) + "…" : text;
      return {
        range: editor.document.lineAt(at).range,
        hoverMessage: new vscode.MarkdownString().appendText(text),
        renderOptions: { after: { contentText: `   ${look.icon} ${short}`, color: look.color, fontStyle: "italic" } },
      };
    }));
  }
}

function set(file, kind, list) {
  const key = file.toLowerCase();
  notes.set(key, { ...notes.get(key), [kind]: list });
  vscode.window.visibleTextEditors.forEach(paint);
}

function watch(context) {
  context.subscriptions.push(
    vscode.window.onDidChangeVisibleTextEditors((all) => all.forEach(paint)),
    // Typing makes errors and comments stale; the "your turn" marker stays until the step is checked.
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (!e.contentChanges.length) return;
      const file = e.document.uri.fsPath;
      if (notes.has(file.toLowerCase())) { set(file, "error", []); set(file, "review", []); }
    }),
  );
}

module.exports = { set, watch };
