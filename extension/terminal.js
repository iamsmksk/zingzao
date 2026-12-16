// A ">_" icon in the left strip that opens a full-size terminal as an editor tab.
// That strip can only open views, so the view is empty: when it appears, we open the terminal and put the files back.
function register(vscode, context) {
  let term;
  const view = vscode.window.createTreeView("zing.terminal", { treeDataProvider: { getChildren: () => [], getTreeItem: (x) => x } });
  context.subscriptions.push(view, view.onDidChangeVisibility(async (e) => {
    if (!e.visible) return;
    await vscode.commands.executeCommand("workbench.view.explorer");
    if (!term || term.exitStatus !== undefined) {
      term = vscode.window.createTerminal({ location: vscode.TerminalLocation.Editor, cwd: (vscode.workspace.workspaceFolders || [])[0]?.uri.fsPath });
    }
    term.show();
  }));
}

module.exports = { register };
