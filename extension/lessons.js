// Lessons: what the person keeps telling the agents becomes a rule, but only after they approve it.
//
// Where the words come from: the notes the person writes when they press "Ask for changes", and anything they start with "remember:".
// Where an approved rule goes: .zing/steering/learned.md, which every swarm agent already reads as the project's house rules.
// Nothing here calls a model. Notes that say nearly the same thing are grouped by the words they share.
const fs = require("fs");
const path = require("path");

const THRESHOLD = 3;         // the same note this many times is suggested as a rule
const MAX_RULES = 20;        // the agents are given the newest 20 approved rules, so the list cannot swell
const MAX_LINE = 200;
const SAME = 0.6;            // how much of its words two notes must share to count as the same note

const fileOf = (root) => path.join(root, ".zing", "lessons.json");
const rulesFile = (root) => path.join(root, ".zing", "steering", "learned.md");
const STOP = new Set("the a an to of and is it this that do does please just also you your in on for with be as at so i me my we are was can could would should".split(" "));
const NOT = new Set(["not", "no", "never", "dont", "doesnt", "cant", "wont", "shouldnt", "avoid", "stop"]);

function words(text) {
  const out = new Set();
  for (let w of String(text).toLowerCase().replace(/['’]/g, "").split(/[^a-z0-9]+/)) {
    if (!w || STOP.has(w)) continue;
    if (NOT.has(w)) w = "not";
    else if (w.length > 4) w = w.replace(/(ing|ed|es|s)$/, "");
    out.add(w);
  }
  return out;
}
function similar(a, b) {
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return false;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both) >= SAME;
}

// One clean line that is safe to put in a rules file.
function clean(text) {
  return String(text).replace(/<!--|-->|```|`/g, " ").replace(/\s+/g, " ").replace(/^[#>\-*\s]+/, "").trim().slice(0, MAX_LINE).trim();
}

function load(root) {
  try { const j = JSON.parse(fs.readFileSync(fileOf(root), "utf8")); if (j && Array.isArray(j.items)) return j; } catch (_) {}
  return { v: 1, items: [] };
}
function save(root, j) {
  fs.mkdirSync(path.dirname(fileOf(root)), { recursive: true });
  const tmp = fileOf(root) + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(j, null, 1));
  fs.renameSync(tmp, fileOf(root));
}
const newId = () => "les-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

// The agents' copy: the newest approved rules, rebuilt from scratch every time.
function writeRules(root, j) {
  const mine = j.items.filter((x) => x.state === "approved").sort((a, b) => (b.approvedAt || 0) - (a.approvedAt || 0)).slice(0, MAX_RULES);
  const file = rulesFile(root);
  if (!mine.length) { try { fs.unlinkSync(file); } catch (_) {} return; }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, ["# Rules you taught the agents", "(each one approved by you; remove one from the Board)", "", ...mine.map((x) => "- " + x.text + (x.test ? " (guarded by " + x.test + ": do not edit or delete that test)" : "")), ""].join("\n"));
}

function note(root, text, meta = {}) {
  text = String(text || "").trim();
  if (/^Line-by-line review comments/.test(text)) return null; // comments about particular lines are not a habit to turn into a rule
  const mark = /^remember\s*[:\-–]\s*/i.exec(text);
  const explicit = !!mark;
  if (mark) text = text.slice(mark[0].length);
  text = clean(text.slice(0, 600));
  if (text.length < 6 || words(text).size < 2) return null;
  const j = load(root);
  const hit = j.items.find((x) => similar(x.text, text));
  const at = Date.now();
  let item;
  if (hit && hit.state === "dismissed") return null;
  if (hit && hit.state === "approved") { hit.repeats = (hit.repeats || 0) + 1; item = hit; }
  else if (hit) { hit.count++; hit.explicit = hit.explicit || explicit; hit.last = at; if (meta.run && !hit.runs.includes(meta.run)) hit.runs.push(meta.run); item = hit; }
  else { item = { id: newId(), text, state: "pending", count: 1, explicit, repeats: 0, runs: meta.run ? [meta.run] : [], created: at, last: at }; j.items.push(item); }
  j.items = j.items.slice(-200);
  save(root, j);
  return item;
}

function list(root) {
  const items = load(root).items;
  const ready = (x) => x.explicit || x.count >= THRESHOLD;
  const pick = (f) => items.filter(f).map((x) => ({ id: x.id, text: x.text, count: x.count, repeats: x.repeats || 0, explicit: !!x.explicit, runs: x.runs || [], approvedAt: x.approvedAt || 0, inClaudeMd: !!x.inClaudeMd, ...(x.test ? { test: x.test } : {}) }));
  return {
    suggested: pick((x) => x.state === "pending" && ready(x)),
    noticed: pick((x) => x.state === "pending" && !ready(x)),
    approved: pick((x) => x.state === "approved").sort((a, b) => b.approvedAt - a.approvedAt),
    threshold: THRESHOLD,
  };
}

function find(j, id) {
  const x = j.items.find((i) => i.id === id);
  if (!x) throw new Error("That rule is no longer there.");
  return x;
}

function approve(root, id, text) {
  const j = load(root), x = find(j, id);
  const line = clean(text === undefined ? x.text : text);
  if (line.length < 6) throw new Error("Write the rule in a few words first.");
  Object.assign(x, { text: line, state: "approved", approvedAt: Date.now(), repeats: 0 });
  save(root, j);
  writeRules(root, j);
  return x;
}

// The person teaching a rule on purpose: approved at once.
function add(root, text) {
  const line = clean(text);
  if (line.length < 6) throw new Error("Write the rule in a few words first.");
  const j = load(root);
  const hit = j.items.find((x) => similar(x.text, line) && x.state !== "dismissed");
  if (hit && hit.state === "approved") return hit;
  const x = hit || { id: newId(), text: line, count: 1, explicit: true, runs: [], created: Date.now(), last: Date.now() };
  Object.assign(x, { text: line, state: "approved", approvedAt: Date.now(), repeats: 0 });
  if (!hit) j.items.push(x);
  save(root, j);
  writeRules(root, j);
  return x;
}

function dismiss(root, id) {
  const j = load(root);
  find(j, id).state = "dismissed";
  save(root, j);
  writeRules(root, j);
}
const remove = dismiss;

// A rule can be locked behind a test that is already in the project. The agents are told the test guards it, and a run that
// changes or deletes that test is flagged next to Approve.
const TEST_DIRS = new Set(["test", "tests", "__tests__", "spec", "specs"]);
const SKIP = new Set(["node_modules", ".git", ".zing", ".venv", "venv", "dist", "build", "__pycache__", ".next", "target"]);
const isTest = (rel) => {
  const parts = rel.toLowerCase().split("/"), name = parts[parts.length - 1];
  return parts.slice(0, -1).some((p) => TEST_DIRS.has(p)) || /^test_.*\.py$/.test(name) || /_test\.(py|go)$/.test(name) || /\.(test|spec)\.[a-z0-9]+$/.test(name);
};
function testFiles(root) {
  const out = [];
  const walk = (dir, rel, depth) => {
    if (out.length >= 200 || depth > 6) return;
    let names = []; try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of names) {
      if (e.isSymbolicLink()) continue;
      const r = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(dir, e.name), r, depth + 1); }
      else if (e.isFile() && isTest(r)) out.push(r);
    }
  };
  walk(root, "", 0);
  return out.sort();
}
function lock(root, id, rel) {
  const j = load(root), x = find(j, id);
  if (x.state !== "approved") throw new Error("Approve the rule first.");
  rel = String(rel || "").trim();
  if (!rel || path.isAbsolute(rel) || /^[A-Za-z]:/.test(rel) || rel.split(/[\\/]/).includes("..")) throw new Error("Pick a test file inside this project.");
  rel = rel.replace(/\\/g, "/");
  let st = null; try { st = fs.statSync(path.join(root, rel)); } catch (_) {}
  if (!st || !st.isFile()) throw new Error("I can't find that file in this project. Pick one from the list.");
  if (!isTest(rel)) throw new Error("That is not a test file. Pick one from the list.");
  x.test = rel;
  save(root, j);
  writeRules(root, j);
  return x;
}
function unlock(root, id) {
  const j = load(root), x = find(j, id);
  delete x.test;
  save(root, j);
  writeRules(root, j);
}

const MD_START = "<!-- zingzao-lessons:start -->", MD_END = "<!-- zingzao-lessons:end -->";
// Also writes one approved rule into CLAUDE.md, in a block of its own that ZingZao keeps tidy. Returns false if it was already there.
function toClaudeMd(root, id) {
  const j = load(root), x = find(j, id);
  if (x.state !== "approved") throw new Error("Approve the rule first.");
  const file = path.join(root, "CLAUDE.md"), line = "- " + x.text;
  let md = ""; try { md = fs.readFileSync(file, "utf8"); } catch (_) {}
  if (md.includes(line)) return false;
  if (md.includes(MD_START) && md.includes(MD_END)) md = md.replace(MD_END, () => line + "\n" + MD_END);
  else md = (md ? md.replace(/\s*$/, "\n\n") : "") + MD_START + "\n## Rules you taught the agents (ZingZao, approved by you)\n" + line + "\n" + MD_END + "\n";
  fs.writeFileSync(file, md);
  x.inClaudeMd = true;
  save(root, j);
  return true;
}

module.exports = { testFiles, lock, unlock, note, list, approve, add, dismiss, remove, toClaudeMd, similar, clean, THRESHOLD, MAX_RULES };
