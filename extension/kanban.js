// One board over everything a project has to do: harness tickets, beads tasks and what the swarm is doing with them.
// Nothing is stored here. The columns, the progress and the notes on each card are worked out from where the truth already is.
const { titleOf } = require("./notify");
const COLUMNS = [["todo", "To do"], ["blocked", "Blocked"], ["doing", "Being worked on"], ["waiting", "Waiting for you"], ["done", "Done"]];

const BIG = /\b(redesign|rewrite|refactor|rebuild|whole|entire|everything|migrate|architecture|app|login|database)\b/i;
function suggest(title, text) {
  const all = (title || "") + " " + (text || "");
  if (BIG.test(all)) return { mode: "team", why: "this sounds like a big change, so it is worth planning first" };
  if (all.length > 260) return { mode: "team", why: "there is a lot in this one, so it is worth planning first" };
  return { mode: "quick", why: "this looks small: a builder, your tests and a reviewer are enough" };
}

const STAGE = { planner: 1, builder: 2, tester: 3, bugfixer: 3, reviewer: 4 };
const SAYS = { planner: "Planner is writing the plan", builder: "Builder is writing the code", tester: "Tester is running your tests", bugfixer: "Bug fixer is fixing what went wrong", reviewer: "Reviewer is checking the work" };
const STEP_SAYS = { tryout: "Trying out whether it can work", think: "Looking into it", prototype: "Making a prototype", build: "Builder is writing the code", team: "Builders are writing the code", test: "Running your tests", check: "Checking the work", ask: "Getting ready to ask you" };
function progress(run) {
  const agents = run.agents || [];
  let of, at = 0, label = "Getting started";
  const steps = run.workflow && run.workflow.steps;
  for (const a of agents) {
    let i = null, says = "";
    if (steps) {
      const m = /^step:(\d+)/.exec(a.agent);
      if (m && steps[+m[1]]) { i = +m[1]; says = STEP_SAYS[steps[i].type]; }
    } else if (run.solo) {
      if (a.agent.startsWith("agent:")) { i = 0; says = run.solo + " is working on it"; }
      else if (a.agent === "tester" || a.agent === "bugfixer") { i = 1; says = SAYS[a.agent]; }
    } else {
      const stage = a.agent.startsWith("brainstorm") ? 0 : STAGE[a.agent];
      if (stage !== undefined) { i = run.quick ? Math.max(0, stage - 2) : stage; says = stage === 0 ? "Brainstorming how to do it" : SAYS[a.agent]; }
    }
    if (i === null) continue;
    at = i;
    if (says) label = says;
  }
  of = steps ? steps.length : run.solo ? 2 : run.quick ? 3 : 5;
  return { pct: Math.round((at / of) * 100), step: at + 1, of, label, since: run.started };
}

function review(run, only) {
  const a = run.approval;
  if (!a || a.kind !== "final") return null;
  const warns = [], c = a.checks || {}, t = a.tests || {};
  if (run.stale && run.stale.length) warns.push("Your folder changed since these agents started: " + run.stale.slice(0, 6).join(", ") + (run.stale.length > 6 ? " and more" : "") + ". Approving would be refused and nothing copied. Press Merge it for me to have the agents do it again on the folder as it is now.");
  if (only && only.length) {
    const globRe = require("./trail").globRe;
    const out = (a.files || []).map((f) => String(f.file).replace(/\\/g, "/")).filter((f) => !only.some((g) => globRe(g).test(f)));
    if (out.length) warns.push("They changed files outside the list you gave: " + out.slice(0, 6).join(", ") + (out.length > 6 ? " and more" : "") + ".");
  }
  for (const g of (c.guards || []).slice(0, 3)) warns.push("They " + (g.change === "deleted" ? "deleted " : "changed ") + g.file + ", the test that guards your rule: " + g.rule + ". Look closely before you approve.");
  if (c.yours && c.yours.status === "fail") warns.push("They changed your tests, and your tests as they were fail on this work.");
  else if (c.yours && c.yours.status !== "pass") warns.push("They changed your tests, and your own version could not be run.");
  if (!t.ran) warns.push("Not tested: nothing was run to check this work.");
  else if ((t.output || "").includes("could read files on this computer")) warns.push("The tests ran in the basic sandbox.");
  const gone = (a.files || []).filter((f) => f.change === "deleted").map((f) => f.file);
  if (gone.length) warns.push("This will DELETE " + gone.join(", "));
  if (c.look && c.look.status === "ok" && (c.look.errors || []).length) warns.push("The page showed an error when it was tried.");
  return {
    image: (c.look && c.look.status === "ok" && c.look.images && c.look.images.after) || "",
    summary: String(a.review || ""), files: (a.files || []).length, warns,
    approve: (c.yours && c.yours.status === "fail") || (c.guards || []).length ? "Approve anyway" : "Approve",
    ...(run.stale && run.stale.length ? { stale: true } : {}),
  };
}

function failure(run) {
  if (run.status === "failed") return "It stopped: " + (String(run.error || "").slice(0, 220) || "something went wrong");
  if (run.status === "stopped") return "You stopped it before it finished.";
  if (run.status !== "gave-up") return "";
  const agents = run.agents || [];
  const bad = agents.filter((a) => a.agent === "tester" && /^Tests fail/.test(a.summary || ""));
  if (bad.length) {
    const m = /✖ (.+?)(?: \([\d.]+m?s\))?\s*$/m.exec((bad[bad.length - 1].log || []).join("\n"));
    return "Tests failed " + (bad.length === 1 ? "once" : bad.length + " times") + (m && m[1] !== "failing tests:" ? ": " + m[1].slice(0, 160) : "");
  }
  const no = agents.filter((a) => /^reviewer/.test(a.agent) && /^Changes requested/.test(a.summary || "")).pop();
  if (no) return "The reviewer wasn’t happy: " + no.summary.replace(/^Changes requested\.\s*/, "").slice(0, 220);
  return "The agents couldn’t get it to work.";
}

function cost(run) {
  const worked = (run.agents || []).filter((a) => a.agent !== "deployer" && a.end);
  if (!worked.length) return "";
  const n = new Set(worked.map((a) => a.agent)).size;
  const secs = Math.max(...worked.map((a) => a.end)) - Math.min(run.started || Infinity, ...worked.map((a) => a.start || Infinity));
  const time = secs < 60 ? "under a minute" : Math.round(secs / 60) === 1 ? "1 minute" : Math.round(secs / 60) + " minutes";
  return n + (n === 1 ? " agent, " : " agents, ") + time;
}

// Three failures in a row, and the agents stop being handed the task until you let it go. Stopping it yourself or turning it down is not a failure.
const FAIL_LIMIT = 3;
function failStreak(runsNewestFirst, resetAt) {
  let n = 0;
  for (const r of runsNewestFirst) {
    if (resetAt && (r.started || 0) * 1000 < resetAt) break;
    if (r.status === "stopped") continue;
    if (r.status === "failed" || r.status === "gave-up") n++;
    else break;
  }
  return n;
}
// Why a task must not go to the agents right now: "hold" (you paused it), "snoozed" (you parked it until a day), "parked" (it kept failing), or "" (it can go).
function holdReason(runsForTask, m, now = Date.now()) {
  const meta = m || {};
  if (meta.hold) return "hold";
  if (meta.snooze && meta.snooze > today(now)) return "snoozed";
  const newest = [...runsForTask].sort((a, b) => (b.started || 0) - (a.started || 0));
  return failStreak(newest, meta.resetAt || 0) >= FAIL_LIMIT ? "parked" : "";
}
const RANK = { critical: 3, high: 2, medium: 1, low: 0 };
function ago(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "less than a minute";
  if (m < 60) return m + (m === 1 ? " minute" : " minutes");
  const h = Math.floor(m / 60);
  if (h < 24) return h + (h === 1 ? " hour" : " hours");
  const d = Math.floor(h / 24);
  return d + (d === 1 ? " day" : " days");
}
function today(now) { const d = new Date(now); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function said(r) {
  const f = failure(r);
  if (f) return f;
  return { deployed: "Done. The changes are in your folder." + (cost(r) ? " (" + cost(r) + ")" : ""), rejected: "You turned it down.", undone: "You undid it.", waiting: "Waiting for your answer.", running: "The agents are working on it.", starting: "The agents are getting started." }[r.status] || r.status;
}

function columns(src) {
  const meta = src.meta || {}, now = src.now || Date.now();
  const planBy = Object.fromEntries((((src.plan || {}).items) || []).map((p) => [p.id, p.contract || {}]));
  const out = Object.fromEntries(COLUMNS.map(([id]) => [id, []]));
  const runs = [...(src.runs || [])].sort((a, b) => (b.started || Infinity) - (a.started || Infinity) || 0);
  const claims = (src.claims || []).filter((c) => c.role === "build");
  const place = (card, holder, blockedBy, done, text) => {
    const mine = runs.filter((r) => r.ticket === card.id);
    const waiting = mine.find((r) => r.status === "waiting");
    const working = mine.find((r) => ["starting", "running"].includes(r.status));
    if (done) {
      const kept = mine.find((r) => r.status === "deployed");
      return out.done.push(kept && cost(kept) ? { ...card, cost: cost(kept) } : card);
    }
    if (waiting) { const look = review(waiting, ((meta[card.id] || {}).onlyFiles || []).length ? meta[card.id].onlyFiles : (planBy[card.id] || {}).files); return out.waiting.push({ ...card, run: waiting.id, note: look ? "the agents are finished and want your answer" : "the agents need a word with you", ...(look ? { review: look } : {}) }); }
    if (working) return out.doing.push({ ...card, run: working.id, progress: progress(working) });
    const failed = mine.length ? failure(mine[0]) : "";
    const why = holdReason(mine, meta[card.id], now);
    if (why === "snoozed") return out.blocked.push({ ...card, snoozed: meta[card.id].snooze, note: "snoozed until " + meta[card.id].snooze + ". It comes back by itself that day." });
    if (why === "hold") return out.blocked.push({ ...card, held: true, note: "on hold: you paused this one" });
    if (why === "parked") return out.blocked.push({ ...card, parked: true, note: "failed " + failStreak(mine, (meta[card.id] || {}).resetAt || 0) + " times in a row, so I stopped giving it to the agents. Press Let it try again when you have changed something.", ...(mine[0] ? { run: mine[0].id } : {}) });
    if (holder && !(failed && holder === "swarm")) return out.doing.push({ ...card, note: holder === "swarm" ? "the agents have it" : holder + " is on it" });
    if (blockedBy && blockedBy.length) return out.blocked.push({ ...card, note: "waiting for: " + blockedBy.join(", ") });
    out.todo.push({ ...card, give: true, pick: suggest(card.title, text), ...(failed ? { failed, run: mine[0].id } : {}) });
  };
  const held = (id) => (claims.find((c) => c.target === id) || {}).by || "";
  const work = src.work || {};
  (work.bugs || []).forEach((b) => place({ id: b.id, title: b.title, kind: "bug" }, held(b.id), null, false, b.text));
  (work.followups || []).forEach((f) => place({ id: f.id, title: f.title, kind: "follow-up" }, held(f.id), null, false, f.text));
  ((src.plan || {}).items || []).forEach((p) => place({ id: p.id, title: p.title, kind: "plan" }, held(p.id), null, p.passes || p.closed, ""));
  const beads = src.beads || [], name = (id) => (beads.find((b) => b.id === id) || { title: id }).title;
  const waitingOn = (id) => beads.filter((x) => x.status !== "closed" && x.blockedBy.includes(id)).length;
  beads.forEach((b) => { const n = waitingOn(b.id); place({ id: b.id, title: b.title, kind: "beads", ...(n ? { unlocks: n } : {}) }, b.status === "in_progress" ? b.holder || "someone" : "", b.blockedBy.map(name), b.status === "closed", b.text); });
  // A bug or follow-up that was fixed drops out of the Harness's open work. What the agents finished still belongs in Done.
  const KINDS = { BUG: "bug", FUP: "follow-up" };
  const shown = new Set(Object.values(out).flat().map((c) => c.id));
  for (const r of runs) {
    const kind = KINDS[String(r.ticket || "").split("-")[0]];
    if (r.status !== "deployed" || !kind || shown.has(r.ticket)) continue;
    shown.add(r.ticket);
    out.done.unshift({ id: r.ticket, title: titleOf(r), kind, ...(cost(r) ? { cost: cost(r) } : {}) });
  }
  out.done = out.done.slice(0, 30);
  const texts = {};
  [...(work.bugs || []), ...(work.followups || []), ...beads].forEach((x) => { if (x.text) texts[x.id] = String(x.text).slice(0, 600); });
  const decorate = (c) => {
    const m = meta[c.id] || {}, mine = runs.filter((r) => r.ticket === c.id);
    const live = mine.find((r) => ["starting", "running", "waiting"].includes(r.status));
    const holder = (src.beads || []).find((b) => b.id === c.id && b.status === "in_progress") ? ((src.beads || []).find((b) => b.id === c.id).holder || "someone") : held(c.id);
    const who = live ? live.solo || "the agents" : holder === "swarm" ? "the agents" : holder || "";
    return {
      ...c, who, priority: m.priority || "medium", ...(m.due ? { due: m.due, late: m.due < today(now) } : {}),
      ...(planBy[c.id] && (planBy[c.id].acceptance || []).length ? { doneWhen: planBy[c.id].acceptance, onlyFiles: planBy[c.id].files || [], fromPlan: true }
        : { ...((m.doneWhen || []).length ? { doneWhen: m.doneWhen } : {}), ...((m.onlyFiles || []).length ? { onlyFiles: m.onlyFiles } : {}) }),
      ...(m.snooze && m.snooze <= today(now) ? { woke: m.snooze } : {}), ...((m.mustNot || []).length ? { mustNot: m.mustNot } : {}), ...((m.attached || []).length ? { attached: m.attached } : {}), ...(m.checkCmd ? { checkCmd: m.checkCmd, checks: (m.checks || []).slice(-5) } : {}), ...((m.stopWhen || []).length ? { stopWhen: m.stopWhen } : {}), ...(m.model ? { model: m.model } : {}), ...(m.builders ? { builders: m.builders } : {}), ...((m.mcp || []).length ? { mcp: m.mcp } : {}), ...((m.skills || []).length ? { skills: m.skills } : {}), ...((m.agents || []).length ? { agents: m.agents } : {}), ...(m.rounds ? { rounds: m.rounds } : {}), ...(m.debate ? { debate: true } : {}), ...(m.repeatEvery ? { repeatEvery: m.repeatEvery, repeatNext: m.repeatNext, repeatAuto: !!m.repeatAuto, repeatAgent: m.repeatAgent || "" } : {}), ...(m.skill ? { skill: m.skill } : {}),
      ...(texts[c.id] ? { text: texts[c.id] } : {}), ...(m.seen ? { age: ago(Math.max(0, now - m.seen)) } : {}),
      ...((m.notes || []).length ? { notes: m.notes.length, noteList: m.notes.slice(-30) } : {}),
      history: mine.slice(0, 6).map((r) => ({ run: r.id, status: r.status, at: r.started || 0, text: said(r) })),
    };
  };
  for (const [id] of COLUMNS) {
    out[id] = out[id].map(decorate);
    if (id !== "done") out[id] = out[id].map((c, i) => [c, i]).sort((a, b) => RANK[b[0].priority] - RANK[a[0].priority] || a[1] - b[1]).map((x) => x[0]);
  }
  return COLUMNS.map(([id, title]) => ({ id, title, cards: out[id] }));
}

module.exports = { columns, suggest, progress, review, failure, cost, holdReason, failStreak, FAIL_LIMIT };
