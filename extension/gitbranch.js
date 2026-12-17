// Saves what the agents made as a new git branch, instead of (or as well as) writing it into the folder.
// It works in a short-lived second copy of the repository (a git worktree), so the folder you are working in,
// and the branch you are on, are never touched. Nothing is pushed from here.
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");

const run = (cwd, args) => cp.execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000, windowsHide: true }).trim();
const tryGit = (cwd, args) => { try { return run(cwd, args); } catch (e) { return null; } };

// A task given from the Board starts with a fixed sentence and the task id; the name should be about the task itself.
const plain = (g) => String(g || "").replace(/^do this task from the project's task list \([^)]*\):\s*/i, "");

function nameFor(r) {
  const words = plain(r.goal).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/g, "");
  const ticket = String(r.ticket || "").toLowerCase().replace(/[^a-z0-9-]+/g, "").slice(0, 20);
  return "zing/" + ([ticket, words].filter(Boolean).join("-") || "task");
}

function save(root, r) {
  const top = tryGit(root, ["rev-parse", "--show-toplevel"]);
  if (!top) throw new Error("This is not a git folder, so there is no branch to make. Run git init in it first, or just approve the change.");
  if (tryGit(top, ["rev-parse", "--verify", "-q", "HEAD"]) === null) throw new Error("This git folder has no commit yet, so a branch cannot start from it. Make a first commit, then try again.");
  const prefix = path.relative(path.resolve(top), path.resolve(root)).split(path.sep).join("/");
  const files = ((r.approval && r.approval.files) || []).map((f) => ({ file: String(f.file || ""), change: f.change }));
  if (!files.length) throw new Error("There are no changed files to save.");
  for (const f of files) {
    if (!f.file || path.isAbsolute(f.file) || f.file.split(/[\\/]/).includes("..")) throw new Error("A file in this run points outside your folder (" + f.file + "), so nothing was saved.");
  }
  let branch = nameFor(r), n = 1;
  while (tryGit(top, ["rev-parse", "--verify", "-q", "refs/heads/" + branch]) !== null) branch = nameFor(r) + "-" + (++n);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zing-branch-"));
  const wt = path.join(tmp, "wt");
  try {
    run(top, ["worktree", "add", "-q", "-b", branch, wt, "HEAD"]);
    for (const f of files) {
      const rel = (prefix ? prefix + "/" : "") + f.file, dest = path.join(wt, rel);
      if (f.change === "deleted") { try { fs.unlinkSync(dest); } catch (_) {} continue; }
      const from = path.join(r.resultDir, f.file);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(from, dest);
    }
    run(wt, ["add", "-A"]);
    const msg = plain(r.goal || "Changes from the agents").split("\n")[0].slice(0, 100) + "\n\nMade by the ZingZao agents" + (r.ticket ? " for " + r.ticket : "") + " (" + r.id + ").";
    try { run(wt, ["commit", "-q", "-m", msg]); }
    catch (e) {
      const t = String((e.stderr || "") + (e.stdout || ""));
      if (/author identity|user\.email|user\.name|tell me who you are/i.test(t)) throw new Error("Git does not know who you are yet, so it cannot commit. Run git config user.name and git config user.email once, then try again.");
      if (/nothing to commit/i.test(t)) throw new Error("The agents' files are the same as what is already committed, so there is nothing to save.");
      throw e;
    }
  } catch (e) {
    tryGit(top, ["worktree", "remove", "--force", wt]);
    tryGit(top, ["branch", "-D", branch]);
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
    throw e;
  }
  tryGit(top, ["worktree", "remove", "--force", wt]);
  tryGit(top, ["worktree", "prune"]);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  return { branch, files: files.map((f) => f.file) };
}

function prText(r) {
  const files = ((r.approval && r.approval.files) || []).map((f) => "- " + f.file + " (" + f.change + ")").join("\n");
  return {
    title: plain(r.goal || "Changes from the agents").split("\n")[0].slice(0, 100),
    body: [(r.summary || "").slice(0, 1500), r.ticket ? "Task: " + r.ticket : "", "Files:", files, "", "Made by the ZingZao agents and approved by a person before this was opened."].filter((x, i) => x || i > 0).join("\n"),
  };
}

// Pushing and opening a pull request go outside the computer, so the hub asks first and calls these only after a yes.
function push(root, branch) {
  const top = tryGit(root, ["rev-parse", "--show-toplevel"]);
  if (!top) throw new Error("This is not a git folder.");
  if (!/^zing\/[A-Za-z0-9._\/-]{1,80}$/.test(branch)) throw new Error("That is not a branch ZingZao made.");
  return run(top, ["push", "-u", "origin", branch]);
}
function pullRequest(root, branch, r) {
  if (!/^zing\/[A-Za-z0-9._\/-]{1,80}$/.test(branch)) throw new Error("That is not a branch ZingZao made.");
  const t = prText(r);
  let out;
  try { out = cp.execFileSync("gh", ["pr", "create", "--head", branch, "--title", t.title, "--body", t.body], { cwd: root, encoding: "utf8", timeout: 60000, windowsHide: true }); }
  catch (e) { if (e.code === "ENOENT") throw new Error("The branch was pushed, but the GitHub tool (gh) is not installed, so no pull request was opened. Open one on GitHub, or install gh and sign in."); throw e; }
  return out.trim().split("\n").pop();
}

module.exports = { nameFor, save, prText, push, pullRequest };
