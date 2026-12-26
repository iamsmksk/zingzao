// Host side of the agent swarm: starts extension/swarm/swarm.py (LangGraph) and reads what its agents are doing
// from .zing/swarm/<run>/events.jsonl. No vscode here, so it can be tested with plain Node.
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");
const crypto = require("crypto");
const myagents = require("./myagents");
const workflows = require("./workflows");
const trail = require("./trail");
const beads = require("./beads");
const guard = require("./guard");
// A ticket is a harness entry (BUG-0001, FUP-0002, SPC-0003) or, in a folder that uses beads, a beads task.
const isBead = (root, id) => !/^[A-Z]+-\d{4,}$/.test(String(id)) && beads.enabled(root);

const SCRIPT = path.join(__dirname, "swarm", "swarm.py");
const RUN_ID = /^run-[0-9a-z-]{6,40}$/;
const venvDir = () => process.env.ZING_SWARM_VENV || path.join(os.homedir(), ".zingzao", "swarm-venv");
const venvPython = () => path.join(venvDir(), ...(process.platform === "win32" ? ["Scripts", "python.exe"] : ["bin", "python"]));

function ready() {
  const dir = venvDir(), lib = process.platform === "win32" ? [path.join(dir, "Lib", "site-packages")]
    : (() => { try { return fs.readdirSync(path.join(dir, "lib")).map((v) => path.join(dir, "lib", v, "site-packages")); } catch (_) { return []; } })();
  return fs.existsSync(venvPython()) && lib.some((p) => fs.existsSync(path.join(p, "langgraph", "checkpoint", "sqlite")));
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
  await run(venvPython(), ["-m", "pip", "install", "-q", "langgraph>=1,<2", "langgraph-checkpoint-sqlite>=3,<4", "pydantic>=2,<3"]);
}

const children = new Map(); // run id -> child process started by this window

function start(root, goal, runner, env = {}, opts = {}) {
  goal = String(goal || "").trim();
  if (!goal) throw new Error("Write what the agents should do first.");
  // Passwords and keys pasted into a task are hidden before any model sees it. The count goes back so the person can be told.
  const hid = guard.scrub(goal);
  goal = hid.text;
  if (goal.length > 4000) throw new Error("That goal is too long (4000 characters at most).");
  if (!["claude", "practice"].includes(runner)) throw new Error("Unknown runner: " + runner);
  // MCP servers chosen on the task: checked before anything starts, so a missing or changed server stops the run with a clear reason.
  const mcpConfig = runner === "claude" && Array.isArray(opts.cardMcp) && opts.cardMcp.length ? require("./mcpservers").forRun(opts.home || os.homedir(), root, opts.cardMcp) : null;
  if (!ready()) throw new Error("LangGraph is not set up yet. Press Set up LangGraph first.");
  // One at a time unless the person allowed two. A run that is waiting for their answer still holds its place.
  const cap = Number(opts.maxParallel) === 2 ? 2 : 1, running = list(root).filter((r) => r.active).length;
  if (running >= cap) throw new Error(cap === 1 ? "A swarm is already running in this folder. Stop it or answer it first." : "Two swarms are already running in this folder. Wait for one to finish, or answer it first.");
  const day = limits(opts.home).day;
  if (day && spentToday(root) >= day) throw new Error("Today's spending limit is used up ($" + spentToday(root).toFixed(2) + " of $" + day.toFixed(2) + ", as Claude Code counts it). Raise it under Spending limits on the Board, or wait for tomorrow.");
  const flow = opts.workflow ? workflows.get(root, opts.workflow) : null;
  const team = myagents.forRun(root, opts.home || os.homedir(), opts.solo || null, flow ? [...new Set(flow.steps.map((s) => s.agent).filter(Boolean))] : null); // throws before anything is created
  // Improve tries a changed job without saving it: the run is given this text instead of what is on disk.
  if (opts.jobs) for (const a of team.agents) if (typeof opts.jobs[a.name] === "string") a.job = opts.jobs[a.name].slice(0, 8000);
  const id = "run-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  const dir = path.join(root, ".zing", "swarm", id);
  fs.mkdirSync(dir, { recursive: true });
  const ignore = path.join(root, ".zing", "swarm", ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n");
  fs.writeFileSync(path.join(dir, "agents.json"), JSON.stringify(team, null, 1));
  if (flow) fs.writeFileSync(path.join(dir, "workflow.json"), JSON.stringify(flow, null, 1));
  if (opts.trial) fs.writeFileSync(path.join(dir, "trial"), "");
  if (mcpConfig && Object.keys(mcpConfig.mcpServers).length) {
    // Kept with the run's working copy, not in the project: the settings may hold secrets, and the folder goes when the run is over.
    const top = path.join(env.ZING_SWARM_WORK || process.env.ZING_SWARM_WORK || path.join(os.homedir(), ".zingzao", "swarm-work"), id);
    fs.mkdirSync(top, { recursive: true });
    require("./safewrite").writeFile(path.join(top, "mcp.json"), JSON.stringify(mcpConfig));
  }
  if (["haiku", "sonnet", "opus"].includes(opts.cardModel)) fs.writeFileSync(path.join(dir, "card-model.txt"), opts.cardModel);
  if (opts.cardDebate === true && !flow && !opts.solo && !opts.quick) fs.writeFileSync(path.join(dir, "debate"), "");
  if (Array.isArray(opts.cardAgents) && opts.cardAgents.length && !flow && !opts.solo && !opts.quick) fs.writeFileSync(path.join(dir, "agents.txt"), opts.cardAgents.filter((a) => require("./cardmeta").AGENT_IDS.includes(a)).join(","));
  if (Number.isInteger(opts.cardBuilders) && opts.cardBuilders >= 2 && opts.cardBuilders <= 6 && !flow && !opts.solo) fs.writeFileSync(path.join(dir, "builders.txt"), String(opts.cardBuilders));
  if (Number.isInteger(opts.cardRounds) && opts.cardRounds >= 1 && opts.cardRounds <= 6) fs.writeFileSync(path.join(dir, "fix-rounds.txt"), String(opts.cardRounds));
  const skillList = (opts.cardSkills || (opts.cardSkill ? [opts.cardSkill] : [])).slice(0, 4);
  if (skillList.length) fs.writeFileSync(path.join(dir, "card-skill.json"), JSON.stringify(skillList.map((k) => ({ name: String(k.name).slice(0, 80), path: String(k.path) }))));
  if (opts.quick && !flow && !opts.solo) fs.writeFileSync(path.join(dir, "quick"), "");
  if (opts.ticket) fs.writeFileSync(path.join(dir, "ticket.json"), JSON.stringify({ id: opts.ticket, settled: "" }));
  return { id, child: launch(root, id, ["--runner", runner, "--goal=" + goal], env), hidden: hid.count, hiddenNote: guard.note(hid) };
}

// "Try again differently": a new run that starts at one agent of an earlier run, from what that agent started with then.
const AGAIN = { "brainstorm-simple": "brainstorm", "brainstorm-user": "brainstorm", "brainstorm-risk": "brainstorm", planner: "planner", builder: "builder", bugfixer: "bugfixer", reviewer: "reviewer" };
const MODELS = ["", "haiku", "sonnet", "opus"];
function whatif(root, from, ask, env = {}, home = os.homedir()) {
  const r = read(root, from);
  const agent = String(ask.agent || "");
  if (!Object.prototype.hasOwnProperty.call(AGAIN, agent)) throw new Error("That is not an agent you can try again.");
  const node = AGAIN[agent], note = guard.scrub(String(ask.note || "").trim().slice(0, 4000)).text, model = String(ask.model || "");
  if (!MODELS.includes(model)) throw new Error("Pick one of the models in the list.");
  if (r.workflow || r.solo) throw new Error("Trying again from one agent works on normal swarm runs, not on workflows or single agents yet.");
  if (r.status === "deployed") throw new Error("This version is already in your project. Press Undo this run first, then try again.");
  if (list(root).some((x) => ["starting", "running"].includes(x.status))) throw new Error("Agents are working in this folder right now. Wait for them to finish first.");
  const family = r.whatif ? r.whatif.root : from;
  if (list(root).some((x) => x.active && (x.whatif ? x.whatif.root : x.id) !== family)) throw new Error("Another run is waiting for your answer. Approve or reject it first.");
  const src = path.join(root, ".zing", "swarm", from), points = path.join(src, "points"), at = path.join(points, node);
  if (!fs.existsSync(path.join(at, "state.json"))) throw new Error("This run has no saved starting point for that agent (it may be from an older ZingZao, or that agent never ran). Run the task once more and you can try it from there.");
  let skill = null;
  if (ask.skill) {
    const found = require("./hub").listSkills(home, root).find((x) => x.name === ask.skill);
    if (!found || !found.file) throw new Error("The skill " + ask.skill + " is not installed on this computer.");
    skill = { name: found.name, path: found.file };
  }
  if (!ask.again && !note && !model && !skill) throw new Error("Write what should be different first.");
  if (!ready()) throw new Error("LangGraph is not set up yet. Press Set up LangGraph first.");
  // Its ticket has to still be the agents' to work on. Claiming throws if someone else has taken it by now.
  if (r.ticket && isBead(root, r.ticket)) beads.claim(root, r.ticket, "swarm");
  else if (r.ticket && !trail.claims(root).some((c) => c.target === r.ticket && c.role === "build" && c.by === "swarm")) trail.claim(root, r.ticket, "swarm");
  const id = "run-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  const dir = path.join(root, ".zing", "swarm", id);
  fs.mkdirSync(path.join(dir, "points"), { recursive: true });
  for (const f of ["agents.json", "base.json", "memory.md"]) fs.copyFileSync(path.join(src, f), path.join(dir, f));
  // Its own starting point and the ones before it come along, so this version can be tried again too.
  const made = (n) => fs.statSync(path.join(points, n, "state.json")).mtimeMs;
  for (const n of fs.readdirSync(points)) {
    if (!n.endsWith(".partial") && fs.existsSync(path.join(points, n, "state.json")) && made(n) <= made(node)) fs.cpSync(path.join(points, n), path.join(dir, "points", n), { recursive: true, preserveTimestamps: true });
  }
  if (r.ticket) fs.writeFileSync(path.join(dir, "ticket.json"), JSON.stringify({ id: r.ticket, settled: "" }));
  fs.writeFileSync(path.join(dir, "whatif.json"), JSON.stringify({ from, root: family, agent, node, note, model, skill }, null, 1));
  return { id, child: launch(root, id, ["--runner", r.runner, "--goal=" + r.goal], env) };
}

// What one agent was told, word for word: the last prompt it was sent in that run.
function told(root, id, agent) {
  if (!RUN_ID.test(id)) throw new Error("Bad run id.");
  const dir = path.join(root, ".zing", "swarm", id, "prompts"), tail = "-" + String(agent).replace(/:/g, "-") + ".txt";
  let names = [];
  try { names = fs.readdirSync(dir).filter((f) => /^\d+-/.test(f) && f.slice(f.indexOf("-")) === tail); } catch (_) {}
  names.sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  return names.length ? fs.readFileSync(path.join(dir, names[names.length - 1]), "utf8").slice(0, 120000) : "";
}

// Hands an open bug, follow-up or plan item from the trail to the swarm. The ticket is claimed first, so no other agent takes it.
// What the person said while handing the task over goes at the end of the goal, and is never the part that gets cut off.
function withNote(goal, opts) {
  const note = String(opts.note || "").trim().slice(0, 1200);
  const cardSpec = String(opts.cardSpec || "").trim().slice(0, 1000);
  const cardNotes = String(opts.cardNotes || "").trim().slice(0, 1500);
  const earlier = String(opts.earlier || "").trim().slice(0, 1500);
  const rebase = String(opts.rebase || "").trim().slice(0, 2200);
  const impact = String(opts.cardImpact || "").trim().slice(0, 1000);
  const useSkill = (opts.cardSkills || (opts.cardSkill ? [opts.cardSkill] : [])).slice(0, 4).map((k) => "Use the skill " + String(k.name).slice(0, 80) + " for this task. Its instructions are in .claude/skills/" + String(k.name).replace(/[^A-Za-z0-9_-]/g, "-") + "/SKILL.md in your working folder.").join(" ");
  const tail = (cardSpec ? "\n\n" + cardSpec : "") + (useSkill ? "\n\n" + useSkill : "") + (cardNotes ? "\n\n" + cardNotes : "") + (impact ? "\n\n" + impact : "") + (earlier ? "\n\n" + earlier : "") + (rebase ? "\n\n" + rebase : "") + (note ? "\n\nThe person added this when they gave you the task:\n" + note : "");
  return goal.slice(0, Math.max(600, 4000 - tail.length)) + tail;
}

// Agents that crashed or were stopped still hold their task, so that the run can be resumed. Giving it again lets go first.
function letGo(root, ticket) {
  const mine = list(root).filter((r) => r.ticket === ticket);
  if (!mine.length || mine.some((r) => ["starting", "running", "waiting"].includes(r.status))) return;
  if (!mine.some((r) => ["failed", "stopped"].includes(r.status))) return;
  if (isBead(root, ticket)) {
    const b = beads.list(root).find((x) => x.id === ticket);
    if (b && b.status === "in_progress" && b.holder === "swarm") beads.unclaim(root, ticket, "swarm");
  } else if (trail.claims(root).some((c) => c.target === ticket && c.role === "build" && c.by === "swarm")) trail.release(root, ticket, "swarm", "given to the agents again");
}

// Words for the agents when a finished version cannot be copied in because something else changed the same files.
// They do the task again on the folder as it is now, with the earlier change as a guide.
function rebaseText(r) {
  const files = (r.stale || []).slice(0, 8).join(", ");
  const head = "The project was changed by something else since a colleague worked on this task (" + files + "), so their finished version cannot be copied in. "
    + "Do the task again on the files as they are now. Keep what that other change did; Do not undo it. Their version, for reference only (do not copy it blindly):\n";
  return (head + String(r.diff || "")).slice(0, 2200);
}

// Turns the clashing version down and starts the same task again from the folder as it is now. One more run, so one more use of Claude.
async function rebase(root, id, runner, env = {}, opts = {}) {
  const r = read(root, id);
  if (r.status !== "waiting" || !r.approval || r.approval.kind !== "final") throw new Error("That run is not waiting for you to approve its work.");
  if (!r.stale || !r.stale.length) throw new Error("Nothing in your folder has changed under this run, so there is nothing to merge. You can approve it.");
  if (r.workflow || r.solo) throw new Error("Merging works on the normal team and the short team for now.");
  const text = rebaseText(r), ticket = r.ticket, goal = r.goal, quick = r.quick;
  decide(root, id, "reject", "", env, null);
  for (let i = 0; i < 100 && read(root, id).active; i++) await new Promise((s) => setTimeout(s, 300));
  settle(root);
  const o = { ...opts, rebase: text, quick: opts.quick !== undefined ? opts.quick : quick };
  if (ticket) return give(root, ticket, runner, env, o);
  return start(root, withNote(goal, o), runner, env, o);
}

function give(root, ticket, runner, env = {}, opts = {}) {
  opts = { ...opts, cardSpec: require("./cardmeta").specText(root, ticket), cardNotes: require("./cardmeta").notesText(root, ticket) };
  const pinned = require("./cardmeta").get(root, ticket);
  if (pinned.model) opts.cardModel = pinned.model;
  if (pinned.rounds) opts.cardRounds = pinned.rounds;
  if (pinned.builders) opts.cardBuilders = pinned.builders;
  if ((pinned.mcp || []).length) opts.cardMcp = pinned.mcp;
  if (pinned.debate) opts.cardDebate = true;
  if ((pinned.agents || []).length && !opts.cardAgents) opts.cardAgents = pinned.agents;
  const names = [...new Set([pinned.skill, ...(pinned.skills || [])].filter(Boolean))];
  if (names.length) {
    const have = require("./hub").listSkills(opts.home || os.homedir(), root);
    opts.cardSkills = names.map((n) => {
      const found = have.find((x) => x.name === n);
      if (!found || !found.file) throw new Error("The skill " + n + " pinned to this task is not installed on this computer. Pick others in the task's details, or clear it.");
      return { name: found.name, path: found.file };
    });
  }
  if (/^\s*remember\s*[:\-–]/i.test(String(opts.note || ""))) { try { require("./lessons").note(root, opts.note); } catch (_) {} }
  letGo(root, ticket);
  if (isBead(root, ticket)) return giveBead(root, ticket, runner, env, opts);
  const e = trail.get(root, ticket);
  if (!e || !["bug", "followup", "spec"].includes(e.kind)) throw new Error("Only a bug, a follow-up or a plan item can be given to the agents.");
  const state = trail.states(root)[e.id];
  if (!["open", ""].includes(state || "")) throw new Error(e.id + " is not open (it is " + state + ").");
  if (trail.claims(root).some((c) => c.target === e.id && c.role === "build" && c.by === "swarm")) throw new Error(e.id + " is already with the agents.");
  trail.claim(root, e.id, "swarm");
  const kind = { bug: "Fix this bug", followup: "Do this follow-up", spec: "Build this plan item" }[e.kind];
  let goal = kind + " from the project's trail (" + e.id + "): " + e.title + (e.text ? "\n\n" + e.text : "");
  if (e.contract) goal += "\n\nIt is done when:\n" + e.contract.acceptance.map((x) => "- " + x).join("\n") + (e.contract.files ? "\nOnly change these files: " + e.contract.files.join(", ") : "");
  try { return start(root, withNote(goal, opts), runner, env, { ...opts, ticket: e.id }); }
  catch (err) { try { trail.release(root, e.id, "swarm", "the agents could not start"); } catch (_) {} throw err; }
}

function giveBead(root, id, runner, env, opts) {
  const all = beads.list(root), b = all.find((x) => x.id === id);
  if (!b) throw new Error("There is no task " + String(id).slice(0, 40) + " in this folder.");
  if (b.status === "closed") throw new Error(id + " is not open (it is closed).");
  if (b.blockedBy.length) throw new Error(id + " can't start yet. It is waiting for: " + b.blockedBy.map((d) => (all.find((x) => x.id === d) || { title: d }).title).join(", "));
  if (b.holder) throw new Error(b.holder === "swarm" ? id + " is already with the agents." : id + " is already claimed by " + b.holder + ".");
  beads.claim(root, id, "swarm");
  const goal = "Do this task from the project's task list (" + id + "): " + b.title + (b.text ? "\n\n" + b.text : "");
  try { opts = { ...opts, earlier: require("./handoff").text(b.after, list(root), all) }; } catch (_) {}
  try { return start(root, withNote(goal, opts), runner, env, { ...opts, ticket: id }); }
  catch (err) { try { beads.unclaim(root, id, "swarm"); } catch (_) {} throw err; }
}

const DRAFT_WORD = { ideas: "list of ideas", plan: "plan", spec: "spec", tests: "test run" };
// A card whose agents only drafted something gets a note saying so, once, so the next person or the next full run knows it exists.
function draftNote(root, id, r, run) {
  try { require("./cardmeta").addNote(root, id, "The agents drafted a " + DRAFT_WORD[r.draft] + " for this task (run " + run + "). Open the Agent swarm tab to read it, save it as a file, or carry on in chat. Nothing in your files was changed.", "swarm"); } catch (_) {}
}

function settleBead(root, run, file, t) {
  const r = read(root, run);
  if (r.status === t.settled) return false;
  const b = beads.list(root).find((x) => x.id === t.id);
  let outcome = "";
  if (r.status === "deployed") {
    if (b && b.status !== "closed") beads.close(root, t.id, "swarm", "agent run " + run + ", approved by you");
    if (b && trail.config(root)) trail.add(root, { kind: "impl", title: ("Agents finished task " + t.id + ": " + b.title).slice(0, 140), text: "agent run " + run + ", approved by you", by: "swarm", refs: ["bead:" + t.id, "run:" + run] });
    outcome = "deployed";
  } else if (r.status === "undone") {
    if (b && t.settled === "deployed" && b.status === "closed") beads.reopen(root, t.id, "swarm");
    outcome = "undone";
  } else if (["rejected", "gave-up", "finished", "answered"].includes(r.status) || (["failed", "stopped"].includes(r.status) && !r.canRetry)) {
    outcome = r.status;
    if (r.status === "answered" && r.draft) draftNote(root, t.id, r, run);
    const stillOn = list(root).some((x) => x.id !== run && x.ticket === t.id && (x.active || x.status === "deployed"));
    if (b && !stillOn && b.status === "in_progress" && b.holder === "swarm") beads.unclaim(root, t.id, "swarm");
  } else return false;
  require("./safewrite").writeFile(file, JSON.stringify({ id: t.id, settled: outcome }));
  return true;
}

// Brings tickets in line with how their runs ended: closed when the work was approved, back in the queue when it was not.
// Safe to call as often as you like; each outcome is written once.
// Only one program settles at a time: the hub window, a second window and scripts all call this, and two of them reading
// "not settled yet" at once would each log the finished task. A lock left by a crash is taken over after 30 seconds.
function settle(root) {
  const lock = path.join(root, ".zing", "swarm", "settle.lock");
  try { fs.mkdirSync(lock); } catch (e) {
    if (e.code !== "EEXIST") return false;
    try { if (Date.now() - fs.statSync(lock).mtimeMs < 30000) return false; fs.rmdirSync(lock); fs.mkdirSync(lock); } catch (_) { return false; }
  }
  try { return settleLocked(root); } finally { try { fs.rmdirSync(lock); } catch (_) {} }
}

function settleLocked(root) {
  const home = path.join(root, ".zing", "swarm");
  let names = [], changed = false;
  try { names = fs.readdirSync(home).filter((n) => RUN_ID.test(n)).sort(); } catch (_) { return false; }
  // Once one version of a task has been added, the other versions still waiting for an answer are turned down.
  const all = list(root), familyOf = (x) => (x.whatif ? x.whatif.root : x.id);
  const kept = new Set(all.filter((x) => x.status === "deployed").map(familyOf));
  for (const x of all) {
    if (x.status !== "waiting" || x.workflow || !kept.has(familyOf(x)) || fs.existsSync(path.join(home, x.id, "decision.json"))) continue;
    try { decide(root, x.id, "reject"); changed = true; } catch (_) {}
  }
  for (const run of names) {
    const file = path.join(home, run, "ticket.json");
    let t; try { t = JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { continue; }
    // "stopped" and "failed" are not the last word: a run reads as stopped for a moment while it starts, and a failed one can be resumed.
    if (t.settled && !["deployed", "stopped", "failed"].includes(t.settled)) continue;
    if (isBead(root, t.id)) { try { changed = settleBead(root, run, file, t) || changed; } catch (_) {} continue; }
    const r = read(root, run), e = trail.get(root, t.id);
    if (!e || r.status === t.settled) continue;
    let outcome = "";
    if (r.status === "deployed") {
      const note = "agent run " + run + ", approved by you";
      if (e.kind === "spec") trail.add(root, { kind: "impl", title: ("Agents built " + e.id + ": " + e.title).slice(0, 140), text: note, by: "swarm", refs: [e.id, "run:" + run] });
      else trail.setStatus(root, e.id, e.kind === "bug" ? "fixed" : "done", note, "swarm");
      outcome = "deployed";
    } else if (r.status === "undone") {
      if (t.settled === "deployed" && e.kind !== "spec") trail.setStatus(root, e.id, "open", "you undid agent run " + run, "you");
      outcome = "undone";
    } else if (["rejected", "gave-up", "finished", "answered"].includes(r.status) || (["failed", "stopped"].includes(r.status) && !r.canRetry)) {
      outcome = r.status;
      if (r.status === "answered" && r.draft) draftNote(root, e.id, r, run);
    } else continue;
    const stillOn = list(root).some((x) => x.id !== run && x.ticket === e.id && x.active);
    if (!stillOn && trail.claims(root).some((c) => c.target === e.id && c.role === "build" && c.by === "swarm")) trail.release(root, e.id, "swarm", "agent run " + run + ": " + outcome);
    require("./safewrite").writeFile(file, JSON.stringify({ id: t.id, settled: outcome }));
    changed = true;
  }
  return changed;
}

// The model the person chose for each job (planning, building, testing, reviewing), from the Board's settings file.
// Only the three known model names and the four known jobs get through. Returns a JSON string, or undefined for "no choice".
function roleModelsEnv(home) {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(home || os.homedir(), ".zingzao", "settings.json"), "utf8")).roleModels;
    const out = {};
    for (const role of ["planning", "building", "testing", "reviewing"]) {
      const v = s && typeof s[role] === "string" ? s[role].trim().toLowerCase() : "";
      if (["haiku", "sonnet", "opus"].includes(v)) out[role] = v;
    }
    return Object.keys(out).length ? JSON.stringify(out) : undefined;
  } catch (_) { return undefined; }
}

// The most one task may use, and the most all tasks may use in a day, in dollars, from the Board's settings. 0 means no limit.
// The amounts are Claude Code's own estimates of what each call cost.
function limits(home) {
  let b = {};
  try { b = JSON.parse(fs.readFileSync(path.join(home || os.homedir(), ".zingzao", "settings.json"), "utf8")).budget || {}; } catch (_) {}
  const one = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0.01 && n <= 1000 ? Math.round(n * 100) / 100 : 0; };
  return { run: one(b.run), day: one(b.day) };
}
function budgetEnv(home) { const n = limits(home).run; return n ? String(n) : undefined; }
// What the runs that started today (this computer's day) cost so far.
function spentToday(root, now = Date.now()) {
  const day = new Date(now).toDateString();
  return Math.round(list(root).filter((r) => r.started && new Date(r.started * 1000).toDateString() === day).reduce((n, r) => n + (r.spent || 0), 0) * 100) / 100;
}

// Everything that happened in a run, in time order and in plain words: the agents' steps, what their tools did, the change after each
// builder or bug-fixer round, the test results and the cost. For working out afterwards why a run went the way it did.
function readLines(file) {
  let raw = ""; try { raw = fs.readFileSync(file, "utf8"); } catch (_) { return []; }
  const out = [];
  for (const line of raw.split("\n")) { try { const e = JSON.parse(line); if (e && typeof e === "object") out.push(e); } catch (_) {} }
  return out;
}
function timeline(root, id) {
  if (!RUN_ID.test(String(id))) return [];
  const dir = path.join(root, ".zing", "swarm", id), out = [];
  const add = (e, kind, text, more = {}) => out.push({ t: e.t || 0, agent: e.agent || "", kind, text: String(text).slice(0, 600), ...more });
  for (const e of readLines(path.join(dir, "events.jsonl"))) {
    if (e.type === "agent-start") add(e, "start", "starts");
    else if (e.type === "agent-end") add(e, "end", (e.status === "done" ? "finished: " : "stopped: ") + (e.summary || ""), e.status === "done" ? {} : { bad: true });
    else if (e.type === "snapshot") add(e, "snapshot", "The change now: " + (e.files || []).map((f) => f.file).slice(0, 6).join(", ") + " (+" + (e.added || 0) + " -" + (e.removed || 0) + ")", { diff: e.file });
    else if (e.type === "tests") add(e, "tests", (e.ok ? "Tests pass. " : "Tests fail. ") + String(e.tail || "").slice(-300), e.ok ? {} : { bad: true });
    else if (e.type === "cost") add(e, "cost", "Cost so far about $" + Number(e.total || 0).toFixed(2));
    else if (e.type === "approval") add(e, "approval", "Waiting for you");
    else if (e.type === "decision") add(e, "decision", "You answered: " + (e.action || ""));
    else if (e.type === "run-end") add(e, "run-end", "Run " + (e.status || "ended") + (e.error ? ": " + e.error : ""), e.status === "failed" ? { bad: true } : {});
  }
  for (const e of readLines(path.join(dir, "trace.jsonl"))) {
    if (e.kind === "call") add(e, "call", e.tool + " " + Object.values(e.input || {})[0]);
    else if (e.kind === "result") add(e, "result", (e.tool || "tool") + (e.error ? " failed: " : " returned: ") + (e.text || ""), e.error ? { bad: true } : {});
  }
  return out.map((x, i) => ({ ...x, i })).sort((a, b) => a.t - b.t || a.i - b.i).map(({ i, ...x }) => x).slice(0, 1500);
}
function snapshotDiff(root, id, file) {
  if (!RUN_ID.test(String(id))) throw new Error("That is not a run.");
  if (!/^\d{2,3}-[a-z]{3,12}\.diff$/.test(String(file))) throw new Error("That is not a snapshot I can open.");
  try { return fs.readFileSync(path.join(root, ".zing", "swarm", id, "trace", file), "utf8"); } catch (_) { throw new Error("That snapshot is no longer there."); }
}

function launch(root, id, args, env) {
  const dir = path.join(root, ".zing", "swarm", id);
  const out = fs.openSync(path.join(dir, "process.log"), "a");
  const child = cp.spawn(venvPython(), ["-I", SCRIPT, "--root", root, "--run", id, ...args], { cwd: dir, stdio: ["ignore", out, out], windowsHide: true, detached: process.platform !== "win32", env: { ...process.env, ...(roleModelsEnv() ? { ZING_SWARM_ROLE_MODELS: roleModelsEnv() } : {}), ...(budgetEnv() ? { ZING_SWARM_BUDGET: budgetEnv() } : {}), ZING_USAGE_FILE: require("./usage").file(), ...env } });
  fs.closeSync(out);
  children.set(id, child);
  // Only forget this process if it is still the one on file: an old run that exits late must not hide the one that replaced it (Retry).
  const forget = () => { if (children.get(id) === child) children.delete(id); };
  child.on("exit", forget);
  child.on("error", forget);
  return child;
}

// Asks Claude to lay out a workflow from a sentence. Returns a validated workflow for the person to look over; nothing is saved.
function draft(description, agents) {
  description = guard.scrub(String(description || "").trim().slice(0, 4000)).text;
  if (!description) return Promise.reject(new Error("Describe what you want the workflow to do first."));
  return new Promise((resolve, reject) => {
    const child = cp.execFile(venvPython(), ["-I", SCRIPT, "--draft"], { timeout: 180000, windowsHide: true, encoding: "utf8" }, (e, out, err) => {
      if (e) return reject(new Error((err || e.message).trim().slice(-500)));
      try { resolve(workflows.validate(JSON.parse(out))); } catch (x) { reject(new Error("Claude's draft was not usable: " + x.message)); }
    });
    child.stdin.end(JSON.stringify({ description, agents: agents.map((a) => ({ name: a.name, role: a.role, job: a.job.slice(0, 400), skills: a.skills })) }));
  });
}

// One question to Claude with no tools and no project files. Used by Improve to propose a change and to judge two results.
// opts.web turns on web search and nothing else. opts.model is haiku, sonnet or opus.
function ask(prompt, env = {}, opts = {}) {
  prompt = guard.scrub(String(prompt || "").slice(0, 60000)).text;
  return new Promise((resolve, reject) => {
    const child = cp.execFile(venvPython(), ["-I", SCRIPT, "--ask"], { timeout: opts.web ? 250000 : 190000, windowsHide: true, encoding: "utf8", env: { ...process.env, ...env } }, (e, out, err) => {
      if (e) return reject(new Error((err || e.message).trim().slice(-500)));
      resolve(out);
    });
    child.stdin.end(JSON.stringify({ prompt, web: opts.web === true, model: ["haiku", "sonnet", "opus"].includes(opts.model) ? opts.model : "" }));
  });
}

// One tiny Claude call, only to read how much of the 5-hour and weekly limits is used. Costs a few cents of the plan's usage.
function probe() {
  return new Promise((resolve, reject) => {
    cp.execFile(venvPython(), ["-I", SCRIPT, "--probe"], { timeout: 120000, windowsHide: true, encoding: "utf8", env: { ...process.env, ZING_USAGE_FILE: require("./usage").file() } }, (e, out, err) => {
      if (e) return reject(new Error((err || e.message).trim().slice(-300)));
      resolve(out.trim());
    });
  });
}

function grill(root, ask, env = {}) {
  const idea = guard.scrub(String(ask.idea || "").trim().slice(0, 4000)).text;
  if (!idea) return Promise.reject(new Error("Write your idea first."));
  const answers = (Array.isArray(ask.answers) ? ask.answers : []).slice(0, 8).map((x) => ({ q: String((x && x.q) || "").slice(0, 300), a: guard.scrub(String((x && x.a) || "").slice(0, 600)).text }));
  return new Promise((resolve, reject) => {
    const child = cp.execFile(venvPython(), ["-I", SCRIPT, "--grill"], { timeout: 180000, windowsHide: true, encoding: "utf8", env: { ...process.env, ...env } }, (e, out, err) => {
      if (e) return reject(new Error((err || e.message).trim().slice(-500)));
      try { resolve(JSON.parse(out)); } catch (x) { reject(new Error("Claude's answer was not usable: " + x.message)); }
    });
    child.stdin.end(JSON.stringify({ root, idea, answers }));
  });
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

// Folds a run's events into what the UI draws.
// The files these agents will change, which are no longer what they were when the agents started. Approving would be refused (nothing is copied),
// and this says so while the person is still deciding. It is the same check the deployer makes, with the same fingerprint.
function staleFiles(root, dir, files) {
  let base; try { base = JSON.parse(fs.readFileSync(path.join(dir, "base.json"), "utf8")); } catch (_) { return []; }
  const out = [];
  for (const f of files || []) {
    const rel = String(f.file || "");
    if (!rel || rel.includes("..") || path.isAbsolute(rel)) continue;
    let have = null;
    try { have = require("crypto").createHash("sha256").update(fs.readFileSync(path.join(root, rel))).digest("hex"); } catch (_) {}
    if (have !== (base[rel] || null)) out.push(rel);
  }
  return out;
}

function read(root, id) {
  if (!RUN_ID.test(id)) throw new Error("Bad run id.");
  const dir = path.join(root, ".zing", "swarm", id);
  const r = { id, quick: fs.existsSync(path.join(dir, "quick")), trial: fs.existsSync(path.join(dir, "trial")), goal: "", runner: "", status: "starting", error: "", errorKind: "", retryable: false, memory: "", ticket: "", spent: 0, whatif: null, points: [], stats: null, agents: [], approval: null, diff: "", pid: null, started: 0, workDir: "", solo: "", answer: "", workflow: null, parked: false, resultDir: path.join(dir, "result"), canUndo: false };
  let raw = "";
  try { raw = fs.readFileSync(path.join(dir, "events.jsonl"), "utf8"); } catch (_) {}
  try {
    // A run whose ticked agents cannot change files only gives an answer. What it is called follows the last agent that worked.
    const a = fs.readFileSync(path.join(dir, "agents.txt"), "utf8").trim().split(",");
    if (!a.includes("builder") && !a.includes("fixer")) r.draft = a.includes("tester") ? "tests" : a.includes("spec") ? "spec" : a.includes("planner") ? "plan" : a.includes("brainstorm") ? "ideas" : "";
    if (a[0]) r.agentsPicked = a;
  } catch (_) {}
  // The skills pinned to this task, so a skill can be judged by how the runs that used it went.
  try { r.skills = JSON.parse(fs.readFileSync(path.join(dir, "card-skill.json"), "utf8")).map((k) => String(k.name)); } catch (_) { r.skills = []; }
  const open = {}, live = {};
  r.usage = {};
  for (const line of raw.split("\n")) {
    let e; try { e = JSON.parse(line); } catch (_) { continue; }
    if (e.type === "run-start") Object.assign(r, { goal: e.goal, runner: e.runner, pid: e.pid, workDir: e.work || "", solo: e.solo || "", workflow: e.workflow || null, started: e.t, status: "running" });
    else if (e.type === "resume") r.pid = e.pid;
    else if (e.type === "cost") {
      r.spent = Number(e.total) || r.spent;
      const u = r.usage[e.agent] || (r.usage[e.agent] = { calls: 0, usd: 0, tin: 0, tout: 0, secs: 0 });
      u.calls += 1; u.usd += Number(e.usd) || 0; u.tin += Number(e.tin) || 0; u.tout += Number(e.tout) || 0; u.secs += Number(e.secs) || 0;
    }
    else if (e.type === "call-start") live[e.agent] = "running";
    else if (e.type === "agent-paused" && live[e.agent]) live[e.agent] = "paused";
    else if (e.type === "agent-resumed" && live[e.agent]) live[e.agent] = "running";
    else if (e.type === "call-end") delete live[e.agent];
    else if (e.type === "memory") r.memory = e.text;
    else if (e.type === "retry") {
      Object.assign(r, { status: "running", error: "", errorKind: "", retryable: false, approval: null, pid: null });
      for (const k of Object.keys(live)) delete live[k];
      r.agents.forEach((a) => { if (a.status === "working") a.status = "stopped"; });
    }
    else if (e.type === "handoff" && open[e.agent]) open[e.agent].handoff = { did: e.did, files: e.files, assumed: e.assumed, unsure: e.unsure, verified: e.verified || "", risks: e.risks || [] };
    else if (e.type === "agent-start") { const a = { agent: e.agent, title: e.title, status: "working", summary: "", log: [], start: e.t, end: null }; r.agents.push(a); open[e.agent] = a; }
    else if (e.type === "agent-log" && open[e.agent]) open[e.agent].log.push(e.text);
    else if (e.type === "tests" && open.tester && e.tail) open.tester.log.push(e.tail.slice(-600));
    else if (e.type === "agent-end" && open[e.agent]) Object.assign(open[e.agent], { status: e.status, summary: e.summary, end: e.t });
    else if (e.type === "answer") r.answer = e.text;
    else if (e.type === "approval") { r.status = "waiting"; r.approval = { kind: e.kind || "final", question: e.question || "", tryout: !!e.tryout, step: e.step, title: e.title || "", folder: e.folder || "", options: e.options || null, files: e.files, review: e.review, decisions: e.decisions || [], tests: e.tests || { ran: false, command: "", output: "" }, checks: e.checks || {} }; }
    else if (e.type === "decision") { r.status = "running"; r.approval = null; }
    else if (e.type === "run-end") Object.assign(r, { status: e.status, error: e.error || "", errorKind: e.kind || "", retryable: !!e.retry });
  }
  const seen = r.approval && r.approval.checks && r.approval.checks.look;
  if (seen && seen.status === "ok") {
    seen.images = {};
    for (const k of ["before", "after"]) try { seen.images[k] = "data:image/png;base64," + fs.readFileSync(path.join(dir, "look-" + k + ".png")).toString("base64"); } catch (_) {}
  }
  // One row per agent that made a Claude call: what it is doing now (if anything), and what it has used so far.
  const names = [...new Set([...Object.keys(r.usage), ...Object.keys(live)])];
  r.perAgent = names.map((agent) => ({ agent, state: live[agent] || "", ...(r.usage[agent] || { calls: 0, usd: 0, tin: 0, tout: 0, secs: 0 }) }));
  // A workflow that is waiting for the person has saved itself to disk and has no process. It can wait for days.
  r.parked = !!r.workflow && r.status === "waiting" && !children.has(id);
  r.active = !r.parked && ["starting", "running", "waiting"].includes(r.status);
  if (r.active) {
    const dead = r.pid ? !alive(r.pid) : !children.has(id);
    if (dead) {
      r.active = false; r.status = "stopped";
      if (!r.error) { try { r.error = fs.readFileSync(path.join(dir, "process.log"), "utf8").trim().slice(-500); } catch (_) {} }
      r.agents.forEach((a) => { if (a.status === "working") a.status = "stopped"; });
      r.perAgent.forEach((a) => { a.state = ""; });
    }
  }
  // A run can pick up where it left off if it failed in a way that allows it, or was cut off before it began deploying.
  r.canRetry = !r.active && !!r.workDir && fs.existsSync(path.join(r.workDir)) && fs.existsSync(path.join(dir, "graph.db")) && fs.existsSync(path.join(dir, "base.json"))
    && ((r.status === "failed" && r.retryable) || (r.status === "stopped" && !r.agents.some((a) => a.agent === "deployer")));
  try { r.ticket = JSON.parse(fs.readFileSync(path.join(dir, "ticket.json"), "utf8")).id; } catch (_) {}
  try { r.whatif = JSON.parse(fs.readFileSync(path.join(dir, "whatif.json"), "utf8")); if (r.whatif.skill) r.whatif.skill = { name: r.whatif.skill.name }; } catch (_) {}
  try { r.points = fs.readdirSync(path.join(dir, "points")).filter((n) => !n.endsWith(".partial")); } catch (_) {}
  try {
    const d = fs.readFileSync(path.join(dir, "changes.diff"), "utf8"), lines = d.split("\n");
    r.stats = { added: lines.filter((l) => l[0] === "+" && !l.startsWith("+++ after/")).length, removed: lines.filter((l) => l[0] === "-" && !l.startsWith("--- before/")).length, diff: d.slice(0, 40000), review: "" };
    const rv = r.agents.filter((a) => a.agent === "reviewer" && a.status === "done").pop();
    if (rv) r.stats.review = rv.summary;
  } catch (_) {}
  r.hasResult = fs.existsSync(r.resultDir);
  r.canUndo = !r.active && r.status !== "undone" && fs.existsSync(path.join(dir, "backup", "manifest.json"));
  if (r.approval) { try { r.diff = fs.readFileSync(path.join(dir, "changes.diff"), "utf8").slice(0, 60000); r.diffFiles = require("./diffview").parse(r.diff); } catch (_) {} }
  if (r.status === "waiting" && r.approval && r.approval.kind === "final") r.stale = staleFiles(root, dir, r.approval.files);
  return r;
}

function list(root) {
  let names = [];
  try { names = fs.readdirSync(path.join(root, ".zing", "swarm")).filter((n) => RUN_ID.test(n)); } catch (_) {}
  return names.sort().reverse().slice(0, 15).map((id) => read(root, id));
}

const sha = (f) => { try { return crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex"); } catch (e) { if (e.code === "ENOENT") return null; throw e; } };

// Puts back what a deploy changed, from the backup the deployer made first. All files or none.
function undo(root, id) {
  const r = read(root, id);
  if (!r.canUndo) throw new Error("There is nothing to undo for that run.");
  const dir = path.join(root, ".zing", "swarm", id), backup = path.join(dir, "backup");
  const manifest = JSON.parse(fs.readFileSync(path.join(backup, "manifest.json"), "utf8"));
  const todo = [];
  for (const m of manifest) {
    const target = path.resolve(root, m.file);
    if (!target.startsWith(path.resolve(root) + path.sep)) throw new Error("The backup names a file outside this folder.");
    const now = sha(target);
    if (now === m.before) continue; // never changed, or already back
    if (now !== m.after) throw new Error(m.file + " has changed since the agents' work was added, so nothing was undone. Undoing would lose your newer work.");
    if (m.before && sha(path.join(backup, "files", m.file)) !== m.before) throw new Error("The backup copy of " + m.file + " is damaged, so nothing was undone.");
    todo.push({ ...m, target });
  }
  for (const m of todo) {
    if (m.before) { fs.mkdirSync(path.dirname(m.target), { recursive: true }); fs.copyFileSync(path.join(backup, "files", m.file), m.target); }
    else fs.unlinkSync(m.target);
  }
  fs.appendFileSync(path.join(dir, "events.jsonl"), JSON.stringify({ t: Date.now() / 1000, type: "run-end", status: "undone" }) + "\n");
}

// The files an approved run changed, and where each one stands now: "agents" (still the agents' version), "back" (already as it was before),
// or "edited" (changed by the person since, so putting the old one back would lose that work). Read from the run's own backup list.
function changedFiles(root, id) {
  const r = read(root, id);
  const dir = path.join(root, ".zing", "swarm", id), mf = path.join(dir, "backup", "manifest.json");
  if (r.active || r.status === "undone" || !fs.existsSync(mf)) return [];
  const manifest = JSON.parse(fs.readFileSync(mf, "utf8"));
  return manifest.map((m) => {
    const now = sha(path.resolve(root, m.file));
    return { file: m.file, isNew: !m.before, removed: m.after === null, state: now === m.before ? "back" : now === m.after ? "agents" : "edited" };
  });
}

// Puts ONE file back as it was before the agents' change, and leaves the run's other files as they are.
// A file the person has edited since is refused unless force is true, because that would throw their work away.
function undoFile(root, id, file, opts = {}) {
  const r = read(root, id);
  if (r.active || r.status === "undone") throw new Error("That run can not give a single file back now.");
  const dir = path.join(root, ".zing", "swarm", id), backup = path.join(dir, "backup"), mf = path.join(backup, "manifest.json");
  if (!fs.existsSync(mf)) throw new Error("There is no backup for that run.");
  const m = JSON.parse(fs.readFileSync(mf, "utf8")).find((x) => x.file === String(file));
  if (!m) throw new Error("That run did not change " + String(file).slice(0, 80) + ".");
  const target = path.resolve(root, m.file);
  if (!target.startsWith(path.resolve(root) + path.sep)) throw new Error("The backup names a file outside this folder.");
  const now = sha(target);
  if (now === m.before) throw new Error(m.file + " is already as it was before this run.");
  if (now !== m.after && opts.force !== true) { const e = new Error(m.file + " has changed since the agents' work was added. Putting the old one back would lose your newer work."); e.code = "edited"; throw e; }
  if (m.before) {
    if (sha(path.join(backup, "files", m.file)) !== m.before) throw new Error("The backup copy of " + m.file + " is damaged, so nothing was changed.");
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(backup, "files", m.file), target);
  } else if (now !== null) fs.unlinkSync(target);
  fs.appendFileSync(path.join(dir, "events.jsonl"), JSON.stringify({ t: Date.now() / 1000, type: "file-restored", file: m.file }) + "\n");
}

function decide(root, id, action, note = "", env = {}, pick = null) {
  if (!["approve", "reject", "revise"].includes(action)) throw new Error("Unknown answer: " + action);
  note = guard.scrub(String(note).trim().slice(0, 4000)).text;
  if (action === "revise" && !note) throw new Error("Write what you want changed first.");
  const r = read(root, id);
  if (r.status !== "waiting" || (r.workflow && !r.parked)) throw new Error("That run is not waiting for an answer.");
  const options = r.approval && r.approval.options;
  if (options && action !== "reject" && !options.some((o) => o.step === pick)) throw new Error("Choose which one you mean first.");
  if (r.parked && list(root).some((x) => x.active)) throw new Error("Another run is working in this folder right now. Wait for it to finish first.");
  const f = path.join(root, ".zing", "swarm", id, "decision.json");
  fs.writeFileSync(f + ".tmp", JSON.stringify(options ? { action, note, pick } : { action, note }));
  fs.renameSync(f + ".tmp", f);
  // What the person asks for again and again becomes a suggested rule, which they still have to approve.
  if (action === "revise") { try { require("./lessons").note(root, note, { run: id }); } catch (_) {} }
  return r.parked ? launch(root, id, ["--resume", "--runner", r.runner], env) : null;
}

// Carries on with a run that failed or was stopped, from the last step that finished.
function retry(root, id, env = {}) {
  const r = read(root, id);
  if (!r.canRetry) throw new Error("There is nothing to retry for that run. Start it again.");
  if (list(root).some((x) => x.active)) throw new Error("Another run is working in this folder right now. Wait for it to finish first.");
  if (!ready()) throw new Error("LangGraph is not set up yet. Press Set up LangGraph first.");
  fs.appendFileSync(path.join(root, ".zing", "swarm", id, "events.jsonl"), JSON.stringify({ t: Date.now() / 1000, type: "retry" }) + "\n");
  return launch(root, id, ["--retry", "--runner", r.runner], env);
}

// Where a finished draft (ideas, plan or spec) is saved as a file, and saving it. The file name comes from the task's first words.
function draftFile(root, id) {
  const r = read(root, id);
  if (!r.draft || r.status !== "answered" || !r.answer) throw new Error("That run has no draft to save.");
  const first = String(r.goal || "").split("\n")[0].replace(/^.*?\): /, "");
  const slug = first.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "task";
  return { rel: "docs/drafts/" + r.draft + "-" + slug + "-" + id.slice(-4) + ".md", text: r.answer, kind: r.draft, goal: first, ticket: r.ticket };
}
function saveDraft(root, id) {
  const d = draftFile(root, id), file = path.join(root, d.rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  require("./safewrite").writeFile(file, d.text.trim() + "\n");
  return d;
}

// What one builder call has cost in the person's own recent runs, to preview what parallel builders would cost. Kept for 30 seconds.
const costMemo = new Map();
function buildCost(root, now = Date.now()) {
  const hit = costMemo.get(root);
  if (hit && now - hit.at < 30000) return hit.value;
  let sum = 0, n = 0;
  try {
    for (const r of list(root)) {
      const b = (r.perAgent || []).find((a) => a.agent === "builder");
      if (b && b.calls && b.usd > 0) { sum += b.usd / b.calls; n += 1; }
    }
  } catch (_) {}
  const value = { perCall: n ? sum / n : null, runs: n };
  costMemo.set(root, { at: now, value });
  return value;
}

// Asks one agent of a running run to pause, carry on, or stop. The agent's own call looks at the file about once a second.
function agentControl(root, id, agent, action) {
  if (!["pause", "resume", "stop"].includes(action)) throw new Error("Unknown action: " + action);
  const r = read(root, id);
  const row = r.perAgent.find((a) => a.agent === String(agent));
  if (!r.active || !row || !row.state) throw new Error("That agent is not working right now.");
  const file = path.join(root, ".zing", "swarm", id, "control.json");
  let d = {}; try { d = JSON.parse(fs.readFileSync(file, "utf8")) || {}; } catch (_) {}
  if (action === "resume") delete d[row.agent]; else d[row.agent] = { do: action };
  require("./safewrite").writeFile(file, JSON.stringify(d));
}

// Stops only a swarm that this window started, together with the agents it launched.
function stop(id) {
  const child = children.get(id);
  if (!child) throw new Error("This window did not start that run. Close the window that did.");
  if (process.platform === "win32") cp.execFileSync(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"), ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  else process.kill(-child.pid);
}

function stopAll() { for (const id of [...children.keys()]) { try { stop(id); } catch (_) {} } }

module.exports = { draftFile, saveDraft, buildCost, agentControl, changedFiles, undoFile, probe, timeline, snapshotDiff, limits, budgetEnv, spentToday, rebase, rebaseText, roleModelsEnv, ready, install, ask, grill, draft, whatif, told, withNote, give, settle, start, read, list, decide, retry, undo, stop, stopAll, venvPython };
