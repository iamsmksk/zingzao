// Host side of the agent swarm: starts extension/swarm/swarm.py (LangGraph) and reads what its agents are doing
// from .zing/swarm/<run>/events.jsonl. No vscode here, so it can be tested with plain Node.
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");

const SCRIPT = path.join(__dirname, "swarm", "swarm.py");
const RUN_ID = /^run-[0-9a-z-]{6,40}$/;
const venvDir = () => process.env.ZING_SWARM_VENV || path.join(os.homedir(), ".zingzao", "swarm-venv");
const venvPython = () => path.join(venvDir(), ...(process.platform === "win32" ? ["Scripts", "python.exe"] : ["bin", "python"]));

function ready() {
  const dir = venvDir(), lib = process.platform === "win32" ? [path.join(dir, "Lib", "site-packages")]
    : (() => { try { return fs.readdirSync(path.join(dir, "lib")).map((v) => path.join(dir, "lib", v, "site-packages")); } catch (_) { return []; } })();
  return fs.existsSync(venvPython()) && lib.some((p) => fs.existsSync(path.join(p, "langgraph")));
}

function run(cmd, args) {
  return new Promise((resolve, reject) => cp.execFile(cmd, args, { timeout: 300000, windowsHide: true, maxBuffer: 8 << 20 }, (e, out, err) => (e ? reject(new Error((err || e.message).trim().slice(-500))) : resolve(out))));
}

// One-time: a private Python environment with LangGraph, outside any project.
async function install() {
  if (ready()) return;
  if (!fs.existsSync(venvPython())) {
    const tries = process.platform === "win32" ? [["python", []], ["py", ["-3"]]] : [["python3", []], ["python", []]];
    let last = null;
    for (const [cmd, pre] of tries) {
      try { fs.mkdirSync(path.dirname(venvDir()), { recursive: true }); await run(cmd, [...pre, "-m", "venv", venvDir()]); last = null; break; } catch (e) { last = e; }
    }
    if (last) throw new Error("Python 3.10 or newer is needed (python.org). " + last.message);
  }
  await run(venvPython(), ["-m", "pip", "install", "-q", "langgraph>=1,<2", "pydantic>=2,<3"]);
}

const children = new Map(); // run id -> child process started by this window

function start(root, goal, runner, env = {}) {
  goal = String(goal || "").trim();
  if (!goal) throw new Error("Write what the agents should do first.");
  if (goal.length > 4000) throw new Error("That goal is too long (4000 characters at most).");
  if (!["claude", "practice"].includes(runner)) throw new Error("Unknown runner: " + runner);
  if (!ready()) throw new Error("LangGraph is not set up yet. Press Set up LangGraph first.");
  if (list(root).some((r) => r.active)) throw new Error("A swarm is already running in this folder. Stop it or answer it first.");
  const id = "run-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  const dir = path.join(root, ".zing", "swarm", id);
  fs.mkdirSync(dir, { recursive: true });
  const ignore = path.join(root, ".zing", "swarm", ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n");
  const out = fs.openSync(path.join(dir, "process.log"), "a");
  const child = cp.spawn(venvPython(), ["-I", SCRIPT, "--root", root, "--run", id, "--runner", runner, "--goal=" + goal], { cwd: dir, stdio: ["ignore", out, out], windowsHide: true, detached: process.platform !== "win32", env: { ...process.env, ...env } });
  fs.closeSync(out);
  children.set(id, child);
  child.on("exit", () => children.delete(id));
  child.on("error", () => children.delete(id));
  return { id, child };
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

// Folds a run's events into what the UI draws.
function read(root, id) {
  if (!RUN_ID.test(id)) throw new Error("Bad run id.");
  const dir = path.join(root, ".zing", "swarm", id);
  const r = { id, goal: "", runner: "", status: "starting", error: "", agents: [], approval: null, diff: "", pid: null, started: 0 };
  let raw = "";
  try { raw = fs.readFileSync(path.join(dir, "events.jsonl"), "utf8"); } catch (_) {}
  const open = {};
  for (const line of raw.split("\n")) {
    let e; try { e = JSON.parse(line); } catch (_) { continue; }
    if (e.type === "run-start") Object.assign(r, { goal: e.goal, runner: e.runner, pid: e.pid, started: e.t, status: "running" });
    else if (e.type === "agent-start") { const a = { agent: e.agent, title: e.title, status: "working", summary: "", log: [], start: e.t, end: null }; r.agents.push(a); open[e.agent] = a; }
    else if (e.type === "agent-log" && open[e.agent]) open[e.agent].log.push(e.text);
    else if (e.type === "tests" && open.tester && e.tail) open.tester.log.push(e.tail.slice(-600));
    else if (e.type === "agent-end" && open[e.agent]) Object.assign(open[e.agent], { status: e.status, summary: e.summary, end: e.t });
    else if (e.type === "approval") { r.status = "waiting"; r.approval = { files: e.files, review: e.review, decisions: e.decisions || [], tests: e.tests || { ran: false, command: "", output: "" } }; }
    else if (e.type === "decision") { r.status = "running"; r.approval = null; }
    else if (e.type === "run-end") Object.assign(r, { status: e.status, error: e.error || "" });
  }
  r.active = ["starting", "running", "waiting"].includes(r.status);
  if (r.active) {
    const dead = r.pid ? !alive(r.pid) : !children.has(id);
    if (dead) {
      r.active = false; r.status = "stopped";
      if (!r.error) { try { r.error = fs.readFileSync(path.join(dir, "process.log"), "utf8").trim().slice(-500); } catch (_) {} }
      r.agents.forEach((a) => { if (a.status === "working") a.status = "stopped"; });
    }
  }
  if (r.approval) { try { r.diff = fs.readFileSync(path.join(dir, "changes.diff"), "utf8").slice(0, 60000); } catch (_) {} }
  return r;
}

function list(root) {
  let names = [];
  try { names = fs.readdirSync(path.join(root, ".zing", "swarm")).filter((n) => RUN_ID.test(n)); } catch (_) {}
  return names.sort().reverse().slice(0, 15).map((id) => read(root, id));
}

function decide(root, id, action, note = "") {
  if (!["approve", "reject", "revise"].includes(action)) throw new Error("Unknown answer: " + action);
  note = String(note).trim().slice(0, 4000);
  if (action === "revise" && !note) throw new Error("Write what you want changed first.");
  if (read(root, id).status !== "waiting") throw new Error("That run is not waiting for an answer.");
  const f = path.join(root, ".zing", "swarm", id, "decision.json");
  fs.writeFileSync(f + ".tmp", JSON.stringify({ action, note }));
  fs.renameSync(f + ".tmp", f);
}

// Stops only a swarm that this window started, together with the agents it launched.
function stop(id) {
  const child = children.get(id);
  if (!child) throw new Error("This window did not start that run. Close the window that did.");
  if (process.platform === "win32") cp.execFileSync(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"), ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  else process.kill(-child.pid);
}

function stopAll() { for (const id of [...children.keys()]) { try { stop(id); } catch (_) {} } }

module.exports = { ready, install, start, read, list, decide, stop, stopAll, venvPython };
