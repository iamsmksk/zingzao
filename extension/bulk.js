// Do one thing to several Board cards at once. Each card is checked by the same rules as doing it by hand,
// so a card that is not allowed is skipped with its reason and the others still go through.
const cardmeta = require("./cardmeta");

const ACTIONS = ["priority", "snooze", "hold", "release"];

// deps.find(id) -> { x: card, col: column id } | null.
function apply(root, deps, ids, action, value) {
  if (!ACTIONS.includes(action)) throw new Error("That is not something I can do to several cards.");
  ids = [...new Set((Array.isArray(ids) ? ids : []).filter((i) => typeof i === "string"))].slice(0, 100);
  if (!ids.length) throw new Error("Pick at least one card first.");
  if (action === "priority") cardmeta.validate({ priority: String(value) });
  const done = [], skipped = [];
  for (const id of ids) {
    const at = deps.find(id);
    const skip = (why) => skipped.push({ id, why });
    if (!at) { skip("it is no longer on the Board"); continue; }
    try {
      if (action === "priority") { cardmeta.set(root, id, { priority: String(value) }); done.push(id); }
      else if (action === "snooze") {
        if (at.col !== "todo") { skip("only a task waiting to be started can be snoozed"); continue; }
        cardmeta.snooze(root, id, String(value)); done.push(id);
      } else if (action === "hold") {
        if (at.col !== "todo") { skip("only a task waiting to be started can be put on hold"); continue; }
        cardmeta.hold(root, id); done.push(id);
      } else if (action === "release") {
        if (!(at.x.held || at.x.parked || at.x.snoozed)) { skip("it is not on hold or snoozed"); continue; }
        cardmeta.release(root, id); done.push(id);
      }
    } catch (e) { skip(String(e.message).slice(0, 120)); }
  }
  return { done, skipped };
}

module.exports = { apply, ACTIONS };
