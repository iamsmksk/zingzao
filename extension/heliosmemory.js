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
    return { name: String(j.name || "").slice(0, 40), facts: (Array.isArray(j.facts) ? j.facts : []).filter((f) => f && f.text).map((f) => ({ text: String(f.text).slice(0, LEN), at: String(f.at || "") })).slice(-MAX) };
  } catch (_) { return { name: "", facts: [] }; }
}
function save(home, m) {
  fs.mkdirSync(path.dirname(file(home)), { recursive: true });
  require("./safewrite").writeFile(file(home), JSON.stringify(m, null, 1));
}
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, "").replace(/\s+/g, " ").trim();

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
  if (!w || /^(everything|all|it all|all of it|everything about me)$/.test(w)) { const n = m.facts.length + (m.name ? 1 : 0); save(home, { name: "", facts: [] }); return n; }
  if (m.name && norm(m.name) === w) { m.name = ""; save(home, m); return 1; }
  const keep = m.facts.filter((f) => !norm(f.text).includes(w));
  const gone = m.facts.length - keep.length;
  if (gone) { m.facts = keep; save(home, m); }
  return gone;
}
function describe(home) {
  const m = load(home), bits = [];
  if (m.name) bits.push("I call you " + m.name + ".");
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

module.exports = { load, setName, remember, forget, describe, forPrompt, file, MAX };
