// No duplicate cards: a new task with the same title as one that is still open gives back the one that is already there.
// Idea from the idempotency key in Hermes Kanban. The title is compared without capitals, extra spaces or end punctuation.
const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").replace(/[\s.!?:;,]+$/g, "").trim();

// columns: what the Board shows. Cards in Done are finished, so the same title there is a new task, not a duplicate.
function findOpen(columns, title) {
  const want = norm(title);
  if (!want) return null;
  for (const col of columns || []) {
    if (col.id === "done") continue;
    for (const x of col.cards || []) if (norm(x.title) === want) return { id: x.id, title: x.title, column: col.id };
  }
  return null;
}

module.exports = { norm, findOpen };
