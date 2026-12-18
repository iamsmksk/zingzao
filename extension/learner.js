// What the learner struggles with, kept in progress/ so any agent can read it.
const fs = require("fs");
const path = require("path");

const STEPS = [1, 3, 7, 14, 30];
const files = (root) => ({ memory: path.join(root, "progress", "learner-memory.json"), queue: path.join(root, "progress", "review-queue.md") });
const today = () => new Date().toLocaleDateString("en-CA");
const addDays = (date, n) => new Date(Date.parse(date + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const read = (file) => { try { return fs.readFileSync(file, "utf8"); } catch { return ""; } };

function load(root) {
  const file = files(root).memory;
  const text = read(file);
  if (!text) return [];
  try { return JSON.parse(text).events; } catch { fs.renameSync(file, file + ".bad"); return []; }
}

function rows(root) {
  return read(files(root).queue).split("\n").filter((l) => l.startsWith("|") && !l.includes("---"))
    .map((line) => ({ line, cells: line.split("|").slice(1, -1).map((c) => c.trim()) }))
    .filter((r) => r.cells.length === 7 && r.cells[0] !== "Item");
}

function due(root, date = today()) {
  return rows(root).filter((r) => r.cells[6] !== "cleared" && r.cells[4] <= date)
    .map((r) => ({ item: r.cells[0], pattern: r.cells[1], next: r.cells[4] }));
}

function writeRow(root, old, cells) {
  const file = files(root).queue;
  const line = `| ${cells.join(" | ")} |`;
  const text = read(file);
  fs.writeFileSync(file, old ? text.replace(old, () => line) : text.replace(/\n*$/, "\n") + line + "\n");
}

function record(root, event, date = today()) {
  const events = load(root);
  events.push({ date, ...event });
  fs.mkdirSync(path.dirname(files(root).memory), { recursive: true });
  require("./safewrite").writeFile(files(root).memory, JSON.stringify({ events: events.slice(-2000) }, null, 1));
  if (event.type === "watched" && !rows(root).some((r) => r.cells[0] === event.item)) {
    writeRow(root, null, [event.item, event.pattern || "-", "watched the tutor solve it", date, addDays(date, 1), 1, "open"]);
  }
  if (event.type !== "run") return;
  const row = rows(root).find((r) => r.cells[0] === event.item);
  const mine = events.filter((e) => e.item === event.item);
  const solved = event.passed === event.total;
  if (row && solved && event.hidden && row.cells[6] !== "cleared" && row.cells[4] <= date) {
    const alone = !mine.some((e) => e.type === "hint" && e.rung >= 3 && e.date === date);
    const cells = [...row.cells];
    const step = STEPS.indexOf(Number(cells[5]));
    if (alone && Number(cells[5]) >= 30) cells[6] = "cleared";
    else {
      cells[5] = alone ? STEPS[step + 1] : 1;
      cells[4] = addDays(date, Number(cells[5]));
    }
    writeRow(root, row.line, cells);
  } else if (!row && !solved && mine.filter((e) => e.type === "run" && e.passed < e.total).length >= 4) {
    writeRow(root, null, [event.item, event.pattern || "-", "many failed runs", date, addDays(date, 1), 1, "open"]);
  }
}

// Struggle score per pattern: failures and hints count against, successes count for.
function summary(root) {
  const events = load(root);
  const score = {};
  for (const e of events) {
    if (!e.pattern) continue;
    let s = 0;
    if (e.type === "run") s = e.passed === e.total ? -1 : 1;
    else if (e.type === "hint") s = e.rung >= 3 ? 2 : 1;
    else if ("right" in e) s = e.right ? -1 : 1;
    score[e.pattern] = (score[e.pattern] || 0) + s;
  }
  const weak = Object.keys(score).filter((p) => score[p] > 0).sort((a, b) => score[b] - score[a]).slice(0, 3);
  const notes = events.filter((e) => e.note).slice(-6).map((e) => `${e.type}: ${e.note}`);
  const text = `Weak patterns: ${weak.join(", ") || "none yet"}. Recent tutor notes: ${notes.join(" | ") || "none"}`;
  return { events: events.length, weak, text };
}

function suggest(root, items, date = today()) {
  const first = due(root, date)[0];
  if (first && items.some((i) => i.id === first.item)) return { item: first.item, why: "due for review" };
  for (const pattern of summary(root).weak) {
    const found = items.find((i) => i.pattern === pattern && !i.solved);
    if (found) return { item: found.id, why: `practise ${pattern}` };
  }
  const next = items.find((i) => !i.solved);
  return next ? { item: next.id, why: "next unsolved" } : null;
}

module.exports = { due, record, summary, suggest, load };
