// A task that comes back by itself. Off for every card until the person sets "repeat" on that card.
// When a finished card is due again it goes back to To do. If the person also switched on "start it by itself",
// the agents they chose are given it, one run at a time, and what they make still waits for the person's approval.
// This only happens while ZingZao is open, and it stops at the spending limits like any other run.
const cardmeta = require("./cardmeta");
const STREAK = 3;

// Checks with no AI. Told to whoever listens (the editor shows a message when one fails).
const listeners = [];
const onEvent = (fn) => { listeners.push(fn); };
const emit = (e) => { for (const fn of listeners) { try { fn(e); } catch (_) {} } };
const RUNNING = new Set();

// Runs the card's check command now. The result goes in its history. A pass closes the task; a failure brings it back to To do with the
// output, and the agents start only if the person switched on "start it by itself". Resolves with the result, or null if it did not run.
function runCheck(root, id, deps, now = Date.now()) {
  const key = root + "|" + id;
  const c = cardmeta.get(root, id);
  if (!c.checkCmd || RUNNING.has(key)) return Promise.resolve(null);
  if (!deps.approved(c.checkCmd)) {
    const last = c.notes[c.notes.length - 1];
    const text = "The check \"" + c.checkCmd + "\" has not been approved on this computer, so it did not run. Set it again in Details to approve it.";
    if (!last || last.text !== text) cardmeta.addNote(root, id, text, "swarm");
    return Promise.resolve(null);
  }
  RUNNING.add(key);
  return Promise.resolve(deps.runCheck(root, c.checkCmd)).then((res) => {
    cardmeta.addCheck(root, id, res, now);
    cardmeta.edit(root, id, (x) => { if (x.repeatEvery) x.repeatNext = cardmeta.plusDays(now, x.repeatEvery); });
    const closed = deps.isClosed(root, id);
    if (res.ok) { if (!closed) deps.close(root, id, "its check passed"); return res; }
    if (closed) deps.reopen(root, id);
    cardmeta.addNote(root, id, "The check failed (" + c.checkCmd + "):\n" + String(res.tail || "no output").slice(-400), "swarm");
    cardmeta.edit(root, id, (x) => { if (x.repeatAuto) x.repeatPending = cardmeta.dayStr(now); });
    emit({ type: "check-failed", id, title: deps.title ? deps.title(root, id) : id, text: "A check failed: " + (deps.title ? deps.title(root, id) : id) });
    return res;
  }).catch(() => null).finally(() => RUNNING.delete(key));
}

function tick(root, deps, now = Date.now()) {
  const today = cardmeta.dayStr(now), started = [];
  let all = {}; try { all = cardmeta.all(root); } catch (_) { return started; }
  for (const id of Object.keys(all)) {
    const c = all[id];
    if (!c.repeatEvery) continue;
    if (c.checkCmd && deps.runCheck) {                          // a check card: the command decides, not the agents
      if (c.repeatNext && c.repeatNext <= today && !deps.working(root, id)) started.push(runCheck(root, id, deps, now));
      if (!c.repeatPending) continue;
    }
    if (c.repeatPending) {                                    // it came back earlier and is waiting for its turn to start
      if (c.repeatAuto && deps.limitHigh && deps.limitHigh()) continue;   // near the plan's limit: wait, it starts after the window resets
      if (!c.repeatAuto || deps.busy(root) || deps.isClosed(root, id)) { if (!c.repeatAuto || deps.isClosed(root, id)) cardmeta.edit(root, id, (x) => { x.repeatPending = ""; }); continue; }
      cardmeta.edit(root, id, (x) => { x.repeatPending = ""; });
      // The brake: a task whose last few runs all failed, gave up or were turned down is not started again by itself. It stays a repeating task.
      if (deps.failStreak && deps.failStreak(root, id) >= STREAK) {
        cardmeta.edit(root, id, (x) => { x.repeatAuto = false; });
        cardmeta.addNote(root, id, "The last " + STREAK + " tries in a row did not work out, so \"start it by itself\" is switched off for this task. It still comes back to To do. Switch it on again when you have looked at why.", "swarm");
        continue;
      }
      try { deps.give(root, id, c.repeatAgent); }
      catch (e) { cardmeta.addNote(root, id, "The repeat could not start it: " + String(e.message).slice(0, 200), "swarm"); }
      continue;
    }
    if (!c.repeatNext || c.repeatNext > today || !deps.isClosed(root, id)) continue;
    try { deps.reopen(root, id); } catch (_) { continue; }
    cardmeta.edit(root, id, (x) => { x.repeatNext = cardmeta.plusDays(now, x.repeatEvery); x.repeatPending = x.repeatAuto ? today : ""; });
    cardmeta.addNote(root, id, "It comes back every " + c.repeatEvery + (c.repeatEvery === 1 ? " day" : " days") + ", and it is back in To do.", "swarm");
  }
  return started;
}

// The real thing tick() works with.
function deps(home) {
  const swarm = require("./swarm"), beads = require("./beads"), trail = require("./trail"), kanban = require("./kanban");
  const isBead = (root, id) => !/^[A-Z]+-\d{4,}$/.test(id) && beads.enabled(root);
  return {
    isClosed: (root, id) => {
      if (isBead(root, id)) { const b = beads.list(root).find((x) => x.id === id); return !!b && b.status === "closed"; }
      return !["open", ""].includes(trail.states(root)[id] || "");
    },
    reopen: (root, id) => { if (isBead(root, id)) beads.reopen(root, id, "you"); else trail.setStatus(root, id, "open", "it repeats and is due again", "you"); },
    // How many of this task's most recent runs in a row did not work out (failed, gave up, or were turned down). A stopped or finished run ends the count.
    failStreak: (root, id) => {
      let n = 0;
      for (const r of swarm.list(root).filter((x) => x.ticket === id).sort((a, b) => (b.started || 0) - (a.started || 0))) {
        if (["failed", "gave-up", "rejected"].includes(r.status)) n++; else break;
      }
      return n;
    },
    limitHigh: () => require("./usage").warning(home),
    approved: (cmd) => require("./checks").isApproved(home, cmd),
    runCheck: (root, cmd) => require("./checks").run(root, cmd),
    working: (root, id) => swarm.list(root).some((r) => r.ticket === id && ["starting", "running", "waiting"].includes(r.status)),
    close: (root, id, why) => { if (isBead(root, id)) beads.close(root, id, "you", why); else trail.setStatus(root, id, id[0] === "B" ? "fixed" : "done", why, "you"); },
    title: (root, id) => { try { const t = isBead(root, id) ? beads.list(root).find((b) => b.id === id) : trail.get(root, id); return (t && t.title) || id; } catch (_) { return id; } },
    busy: (root) => { swarm.settle(root); return swarm.list(root).some((r) => ["starting", "running", "waiting"].includes(r.status)); },
    give: (root, id, agent) => {
      const t = isBead(root, id) ? beads.list(root).find((b) => b.id === id) : trail.get(root, id);
      if (!t) throw new Error("the task is no longer there");
      return swarm.give(root, id, "claude", {}, { home, ...(agent ? { solo: agent } : { quick: kanban.suggest(t.title, t.text).mode === "quick" }) });
    },
  };
}

module.exports = { tick, deps, runCheck, onEvent };
