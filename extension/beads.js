// Beads (github.com/gastownhall/beads): a task list with dependencies, driven through its `bd` program. No vscode here.
// bd is always run as a program with a list of arguments, never through a shell, so a task's title can only ever be text.
const fs = require("fs");
const path = require("path");
const cp = require("child_process");

let exe;
function find() {
  if (exe !== undefined) return exe;
  const win = process.platform === "win32";
  for (const dir of String(process.env.PATH || "").split(path.delimiter).filter(Boolean)) {
    // npm puts a script called bd on the PATH and the real program inside its package.
    const tries = win ? [path.join(dir, "bd.exe"), path.join(dir, "node_modules", "@beads", "bd", "bin", "bd.exe")] : [path.join(dir, "bd")];
    for (const f of tries) if (fs.existsSync(f)) return (exe = f);
  }
  return (exe = null);
}
const installed = () => !!find();
const enabled = (root) => !!root && fs.existsSync(path.join(root, ".beads"));

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const check = (id) => { if (!ID.test(String(id))) throw new Error(String(id).slice(0, 40) + " is not a task id."); return String(id); };
// bd records who made a task, taken from git. ZingZao gives it a neutral name, so a personal or work email is not stamped on tasks.
const envFor = (by) => ({ ...process.env, BEADS_ACTOR: by, GIT_AUTHOR_NAME: by, GIT_AUTHOR_EMAIL: "zingzao@localhost", GIT_COMMITTER_NAME: by, GIT_COMMITTER_EMAIL: "zingzao@localhost", GIT_CONFIG_COUNT: "2", GIT_CONFIG_KEY_0: "user.email", GIT_CONFIG_VALUE_0: "zingzao@localhost", GIT_CONFIG_KEY_1: "user.name", GIT_CONFIG_VALUE_1: by });

function bd(root, args, by = "you") {
  if (!find()) throw new Error("Beads is not installed on this computer. In a terminal: npm install -g @beads/bd");
  try {
    return cp.execFileSync(find(), args, { cwd: root, env: envFor(by), encoding: "utf8", timeout: 60000, windowsHide: true, maxBuffer: 16 << 20, stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    const said = String(e.stderr || e.stdout || e.message).trim();
    const held = /already claimed by (\S+)/.exec(said);
    throw new Error(held ? "That task is already claimed by " + held[1] + "." : "Beads said: " + said.slice(-400));
  }
}

function setup(root) {
  if (enabled(root)) return;
  bd(root, ["init", "--stealth", "--skip-agents", "--skip-hooks", "--non-interactive"]);
}

const raw = (root) => JSON.parse(bd(root, ["list", "--all", "--json", "-n", "0"]) || "[]") || [];
function list(root) {
  const rows = raw(root), open = new Set(rows.filter((r) => r.status !== "closed").map((r) => r.id));
  return rows.map((r) => ({
    id: String(r.id), title: String(r.title || ""), text: String(r.description || ""), status: String(r.status || "open"),
    holder: String(r.assignee || ""),
    after: (r.dependencies || []).filter((d) => d.type === "blocks").map((d) => d.depends_on_id),
    blockedBy: (r.dependencies || []).filter((d) => d.type === "blocks" && open.has(d.depends_on_id)).map((d) => d.depends_on_id),
  }));
}

function create(root, input) {
  const title = String(input.title || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!title) throw new Error("A task needs a title.");
  const after = (input.after || []).map(check);
  const args = ["create", "--json", "--title=" + title];
  if (input.text) args.push("--description=" + String(input.text).slice(0, 4000));
  const id = check(JSON.parse(bd(root, args)).id);
  for (const a of after) bd(root, ["dep", "add", id, a]);
  return id;
}

const claim = (root, id, by) => { bd(root, ["update", check(id), "--claim"], by); };
const unclaim = (root, id, by) => { bd(root, ["unclaim", check(id)], by); };
function close(root, id, by, reason) {
  check(id);
  bd(root, ["close", id, "--reason=" + String(reason || "done").slice(0, 400)], by);
}
function reopen(root, id, by) {
  bd(root, ["reopen", check(id)], by);
  if ((list(root).find((b) => b.id === id) || {}).holder) bd(root, ["update", id, "--assignee=", "--force"], by);
}

// Several tasks at once, where `after` holds positions of earlier tasks in the same list.
function plan(root, tasks) {
  const ids = [];
  for (const t of tasks) {
    const after = [...new Set(Array.isArray(t.after) ? t.after : [])].filter((n) => Number.isInteger(n) && n >= 0 && n < ids.length).map((n) => ids[n]);
    ids.push(create(root, { title: t.title, text: t.text || "", after }));
  }
  return ids;
}

module.exports = { installed, enabled, setup, raw, list, create, plan, claim, unclaim, close, reopen };
