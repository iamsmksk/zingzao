// Helios's alarms and timers: a small file in the person's own folder, so they survive closing ZingZao.
// They can only ring while ZingZao is open (see due()), and an alarm that was missed is reported, not rung hours late.
const fs = require("fs");
const os = require("os");
const path = require("path");

const LATE = 15 * 60000;       // rings if at most this late; after that it counts as missed
const MAX = 20;
const file = (home) => path.join(home || os.homedir(), ".zingzao", "helios", "alarms.json");

function load(home) {
  try { const a = JSON.parse(fs.readFileSync(file(home), "utf8")); return Array.isArray(a) ? a.filter((x) => x && x.id && !isNaN(Date.parse(x.at))) : []; } catch (_) { return []; }
}
function save(home, list) {
  fs.mkdirSync(path.dirname(file(home)), { recursive: true });
  require("./safewrite").writeFile(file(home), JSON.stringify(list, null, 1));
}
const sorted = (l) => l.slice().sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

function add(home, a, now = new Date()) {
  const list = load(home);
  if (list.length >= MAX) throw new Error("That is a lot of alarms already (" + MAX + "). Cancel some first.");
  if (!(Date.parse(a.at) > now.getTime())) throw new Error("That time has already passed.");
  const item = { id: "al-" + now.getTime().toString(36) + Math.random().toString(36).slice(2, 5), at: new Date(a.at).toISOString(), kind: a.kind === "timer" ? "timer" : "alarm", label: String(a.label || "").slice(0, 140), wake: !!a.wake, len: Number(a.len) > 0 ? Number(a.len) : 0 };
  list.push(item);
  save(home, list);
  return item;
}
const list = (home) => sorted(load(home));
function cancel(home, id) {
  const l = load(home), keep = id ? l.filter((x) => x.id !== id) : [];
  save(home, keep);
  return l.length - keep.length;
}

// What is due now. Anything that rang or was missed is taken off the list so it never rings twice.
function due(home, now = new Date()) {
  const l = load(home), t = now.getTime(), ring = [], missed = [], keep = [];
  for (const x of l) {
    const at = Date.parse(x.at);
    if (at > t) keep.push(x);
    else if (t - at <= LATE) ring.push(x);
    else missed.push(x);
  }
  if (ring.length || missed.length) save(home, keep);
  return { ring: sorted(ring), missed: sorted(missed) };
}
function snooze(home, item, ms, now = new Date()) {
  return add(home, { at: new Date(now.getTime() + ms).toISOString(), kind: item.kind, label: item.label, wake: item.wake, len: item.len }, now);
}
const next = (home) => list(home)[0] || null;

module.exports = { add, list, cancel, due, snooze, next, load, file, LATE, MAX };
