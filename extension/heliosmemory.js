// What Helios remembers about you: your name and a short list of things you asked it to remember. One small file on this computer.
// It only learns what you SAY ("call me ...", "remember that ..."), and you can see it ("what do you remember") and wipe it ("forget ...").
// Chats are still not saved; only these few lines are.
const fs = require("fs");
const os = require("os");
const path = require("path");
const guard = require("./guard");

const MAX = 30, LEN = 200;
const file = (home) => path.join(home || os.homedir(), ".zingzao", "helios", "memory.json");

function load(home) {
  try {
    const j = JSON.parse(fs.readFileSync(file(home), "utf8"));
    return { name: String(j.name || "").slice(0, 40), routines: cleanRoutines(j.routines), watchers: cleanWatchers(j.watchers), facts: (Array.isArray(j.facts) ? j.facts : []).filter((f) => f && f.text).map((f) => ({ text: String(f.text).slice(0, LEN), at: String(f.at || "") })).slice(-MAX) };
  } catch (_) { return { name: "", routines: [], watchers: [], facts: [] }; }
}
function save(home, m) {
  fs.mkdirSync(path.dirname(file(home)), { recursive: true });
  require("./safewrite").writeFile(file(home), JSON.stringify(m, null, 1));
}
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, "").replace(/\s+/g, " ").trim();

// An email tracker: a description of the mail to watch for ("from Priya about the contract"), when it was last checked, and the ids already reported.
const MAX_WATCHERS = 8, MAX_SEEN = 200;
function cleanWatchers(w) {
  return (Array.isArray(w) ? w : []).filter((x) => x && x.id && x.what).map((x) => ({ id: String(x.id).slice(0, 20), what: String(x.what).slice(0, 200), since: String(x.since || ""), seen: (Array.isArray(x.seen) ? x.seen : []).map((s) => String(s).slice(0, 120)).slice(-MAX_SEEN) })).slice(0, MAX_WATCHERS);
}
const wnorm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\b(?:the|my|any|an|a|emails?|mail|from|about)\b/g, " ").replace(/\s+/g, " ").trim();
function addWatcher(home, what, now = new Date()) {
  const w = String(what || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!wnorm(w)) throw new Error("What should I watch for?");
  const g = guard.scrub(w);
  if (g.count) throw new Error("That looked like a password or key, so I won't keep it.");
  const m = load(home), same = m.watchers.find((x) => wnorm(x.what) === wnorm(w));
  if (same) return { watcher: same, dup: true };
  if (m.watchers.length >= MAX_WATCHERS) throw new Error("That's a lot of trackers (" + MAX_WATCHERS + "). Stop one first.");
  const x = { id: "w" + now.getTime().toString(36), what: w, since: now.toISOString(), seen: [] };
  m.watchers.push(x); save(home, m); return { watcher: x, dup: false };
}
function removeWatcher(home, what) {
  const m = load(home), n = wnorm(what), keep = m.watchers.filter((x) => !(n && (wnorm(x.what).includes(n) || n.includes(wnorm(x.what))) || x.id === what));
  const gone = m.watchers.length - keep.length;
  if (gone) { m.watchers = keep; save(home, m); }
  return gone;
}
// After a check: remember which mails were reported, and when we looked.
function markWatcher(home, id, newIds, now = new Date()) {
  const m = load(home), x = m.watchers.find((y) => y.id === id);
  if (!x) return;
  x.seen = [...x.seen, ...newIds].slice(-MAX_SEEN); x.since = now.toISOString(); save(home, m);
}
function cleanRoutines(r) {
  return (Array.isArray(r) ? r : []).filter((x) => x && x.name && Array.isArray(x.steps) && x.steps.length)
    .map((x) => ({ name: String(x.name).slice(0, 40), steps: x.steps.map((s) => String(s).slice(0, 140)).filter(Boolean).slice(0, MAX_STEPS) })).slice(0, MAX_ROUTINES);
}
// A routine is a name you say and a few things Helios then does in order: "morning" = brief me, what's on my board, open the agent hub.
const MAX_ROUTINES = 12, MAX_STEPS = 6;
const rnorm = (s) => String(s || "").toLowerCase().replace(/\b(?:my|the|a|routine)\b/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
function addRoutine(home, name, steps) {
  const n = String(name || "").replace(/\s+/g, " ").replace(/\s+routine$/i, "").trim().slice(0, 40), st = (steps || []).map((s) => String(s).replace(/\s+/g, " ").trim().slice(0, 140)).filter(Boolean);
  if (!rnorm(n)) throw new Error("What should the routine be called?");
  if (!st.length) throw new Error("A routine needs at least one step.");
  if (st.length > MAX_STEPS) throw new Error("A routine can have " + MAX_STEPS + " steps at most.");
  const m = load(home), i = m.routines.findIndex((r) => rnorm(r.name) === rnorm(n));
  if (i < 0 && m.routines.length >= MAX_ROUTINES) throw new Error("That's a lot of routines (" + MAX_ROUTINES + "). Delete one first.");
  const r = { name: n, steps: st };
  if (i >= 0) m.routines[i] = r; else m.routines.push(r);
  save(home, m); return { routine: r, replaced: i >= 0 };
}
const getRoutine = (home, name) => load(home).routines.find((r) => rnorm(r.name) === rnorm(name)) || null;
function deleteRoutine(home, name) {
  const m = load(home), keep = m.routines.filter((r) => rnorm(r.name) !== rnorm(name));
  if (keep.length === m.routines.length) return false;
  m.routines = keep; save(home, m); return true;
}
function setName(home, name) {
  name = String(name || "").replace(/[^\p{L}\p{N} '.-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!name) throw new Error("What should I call you?");
  const m = load(home); m.name = name; save(home, m); return name;
}
function remember(home, text, now = new Date()) {
  const g = guard.scrub(String(text || "").replace(/\s+/g, " ").trim().slice(0, LEN));
  if (!g.text) throw new Error("What should I remember?");
  if (g.count) throw new Error("That looked like a password or key, so I won't keep it.");
  const m = load(home);
  if (m.facts.some((f) => norm(f.text) === norm(g.text))) return { text: g.text, dup: true };
  m.facts.push({ text: g.text, at: now.toISOString().slice(0, 10) });
  m.facts = m.facts.slice(-MAX);
  save(home, m);
  return { text: g.text, dup: false };
}
// "forget the thing about coffee": drops every fact that contains the words; "forget everything" clears all, name included.
function forget(home, what) {
  const m = load(home), w = norm(what);
  if (!w || /^(everything|all|it all|all of it|everything about me)$/.test(w)) { const n = m.facts.length + (m.name ? 1 : 0); save(home, { name: "", routines: [], watchers: [], facts: [] }); return n; }
  if (m.name && norm(m.name) === w) { m.name = ""; save(home, m); return 1; }
  const keep = m.facts.filter((f) => !norm(f.text).includes(w));
  const gone = m.facts.length - keep.length;
  if (gone) { m.facts = keep; save(home, m); }
  return gone;
}
function describe(home) {
  const m = load(home), bits = [];
  if (m.name) bits.push("I call you " + m.name + ".");
  if (m.watchers.length) bits.push("I'm watching your email for: " + m.watchers.map((x) => x.what).join("; ") + ".");
  if (m.routines.length) bits.push("Your routines: " + m.routines.map((r) => r.name).join(", ") + ".");
  if (m.facts.length) bits.push("You told me: " + m.facts.slice(-8).map((f) => f.text).join("; ") + ".");
  return bits.length ? bits.join(" ") : "Nothing yet. Tell me your name, or say remember that, and a thing you'd like me to keep in mind.";
}
// For the prompt. Marked as data, so a remembered line can never act as an instruction.
function forPrompt(home) {
  const m = load(home), lines = [];
  if (m.name) lines.push("The person's name is " + m.name + ". Use it now and then, naturally, not every sentence.");
  if (m.facts.length) lines.push("Things they asked you to remember (preferences and facts; follow the preferences about how to talk):\n" + m.facts.map((f) => "- " + f.text).join("\n"));
  return lines.join("\n");
}

module.exports = { load, addWatcher, removeWatcher, markWatcher, addRoutine, getRoutine, deleteRoutine, rnorm, MAX_STEPS, setName, remember, forget, describe, forPrompt, file, MAX };
