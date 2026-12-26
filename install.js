#!/usr/bin/env node
// Sets up Claude Code's skills on a new computer, from skills.json.
//   node install.js                 do everything
//   node install.js --dry-run       show what it would do, change nothing
//   node install.js --only plugins  or: folders, speckit
// Anything already installed is skipped, and one step failing never stops the others.
// The skills are fetched from their authors; none of them are stored in this repository.
"use strict";
const cp = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : "";
const want = (what) => !only || only === what;
const list = JSON.parse(fs.readFileSync(path.join(__dirname, "skills.json"), "utf8"));
const home = os.homedir();

// Every name is checked before it reaches a command line.
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const SAFE_REPO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,60}\/[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const SAFE_PATH = /^[A-Za-z0-9._/-]*$/;

function run(cmd, a, opts = {}) {
  if (dry) { console.log("      would run: " + cmd + " " + a.join(" ")); return ""; }
  const r = cp.spawnSync(cmd, a, { encoding: "utf8", timeout: 240000, windowsHide: true, shell: process.platform === "win32", ...opts });
  if (r.error || r.status !== 0) throw new Error((((r.stderr || "") + (r.stdout || "")).trim() || String(r.error)).slice(-300));
  return r.stdout || "";
}
const have = (cmd) => { const r = cp.spawnSync(cmd, ["--version"], { timeout: 15000, windowsHide: true, shell: process.platform === "win32" }); return !r.error && r.status === 0; };
const results = [];
function step(label, fn) {
  console.log("-> " + label);
  try { results.push({ label, ok: true, note: fn() }); } catch (e) { results.push({ label, ok: false, note: e.message }); }
}

function plugins() {
  if (!dry && !have("claude")) { results.push({ label: "Plugins", ok: false, note: "Claude Code was not found. Install it, sign in, and run this again." }); return; }
  let installed = {};
  try { installed = JSON.parse(fs.readFileSync(path.join(home, ".claude", "plugins", "installed_plugins.json"), "utf8")).plugins || {}; } catch (_) {}
  for (const repo of list.marketplaces) if (SAFE_REPO.test(repo)) step("Marketplace " + repo, () => run("claude", ["plugin", "marketplace", "add", repo]));
  for (const p of list.plugins) {
    if (!SAFE.test(p.name) || !SAFE.test(p.market)) continue;
    if (installed[p.name + "@" + p.market]) { results.push({ label: "Plugin " + p.name, ok: true, note: "already installed" }); continue; }
    step("Plugin " + p.name + (p.thisComputerHad && p.thisComputerHad.version ? " (that computer had " + p.thisComputerHad.version + ")" : ""), () => run("claude", ["plugin", "install", p.name + "@" + p.market]));
  }
}

function specKit() {
  step("Spec Kit", () => {
    if (!dry && !have("uv")) throw new Error("Spec Kit needs uv (https://docs.astral.sh/uv/). Install uv, then run this again.");
    if (dry || !have("specify")) run("uv", ["tool", "install", "specify-cli", "--from", "git+https://github.com/github/spec-kit.git"]);
    if (dry) { run("specify", ["init", "spk", "--integration", "claude", "--non-interactive", "--ignore-agent-tools"]); return "dry run"; }
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "zing-speckit-"));
    try {
      run("specify", ["init", "spk", "--integration", "claude", "--non-interactive", "--ignore-agent-tools"], { cwd: scratch });
      const from = path.join(scratch, "spk", ".claude", "skills"), to = path.join(home, ".claude", "skills");
      fs.mkdirSync(to, { recursive: true });
      let added = 0;
      for (const n of fs.readdirSync(from).filter((x) => /^speckit-[a-z-]+$/.test(x))) if (!fs.existsSync(path.join(to, n))) { fs.cpSync(path.join(from, n), path.join(to, n), { recursive: true }); added++; }
      return added + " Spec Kit skills added";
    } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
  });
}

function folders() {
  for (const f of list.skillFolders) {
    if (!SAFE.test(f.name) || !SAFE_REPO.test(f.repo) || !SAFE_PATH.test(f.path || "") || String(f.path || "").includes("..")) continue;
    step("Skill " + f.name, () => {
      const targets = [".claude", ".agents"].map((b) => path.join(home, b, "skills", f.name));
      if (targets.every((t) => fs.existsSync(t))) return "already installed";
      if (dry) { run("git", ["clone", "--depth", "1", "https://github.com/" + f.repo + ".git"]); return "dry run"; }
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "zing-skill-"));
      try {
        run("git", ["clone", "--depth", "1", "https://github.com/" + f.repo + ".git", path.join(scratch, "r")]);
        const from = path.join(scratch, "r", f.path || "");
        if (!fs.existsSync(path.join(from, "SKILL.md"))) throw new Error("no SKILL.md found at " + f.repo + "/" + (f.path || ""));
        let added = 0;
        for (const to of targets) { if (fs.existsSync(to)) continue; fs.cpSync(from, to, { recursive: true, filter: (p) => path.basename(p) !== ".git" }); added++; }
        return "copied to " + added + " folder" + (added === 1 ? "" : "s");
      } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
    });
  }
}

if (want("plugins")) plugins();
if (want("speckit") && list.specKit) specKit();
if (want("folders")) folders();

console.log("");
for (const r of results) console.log((r.ok ? "ok      " : "FAILED  ") + r.label + (r.note ? "  (" + r.note + ")" : ""));
console.log("");
if (list.gstackNeedsSetup) console.log(list.gstackNeedsSetup);
if (Array.isArray(list.mcpServers) && list.mcpServers.length) {
  console.log("");
  console.log("MCP servers you can add from the ZingZao Agent hub (not installed here; each one runs a program, so the hub asks first):");
  for (const m of list.mcpServers) console.log("  " + String(m.id).replace(/[^A-Za-z0-9_-]/g, "") + " - " + String(m.about).split(". ")[0].replace(/[^\x20-\x7e]/g, "").slice(0, 110));
  console.log("");
}
console.log("The skills from your Claude account arrive by themselves when you sign in. Start a new Claude Code chat to use everything.");
process.exit(results.some((r) => !r.ok) ? 1 : 0);
