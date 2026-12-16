// One board over everything a project has to do: harness tickets, beads tasks and what the swarm is doing with them.
// Nothing is stored here. The columns are worked out each time from where the truth already is.
const COLUMNS = [["todo", "To do"], ["blocked", "Blocked"], ["doing", "Being worked on"], ["waiting", "Waiting for you"], ["done", "Done"]];

function columns(src) {
  const out = Object.fromEntries(COLUMNS.map(([id]) => [id, []]));
  const runs = src.runs || [], claims = (src.claims || []).filter((c) => c.role === "build");
  const place = (card, holder, blockedBy, done) => {
    const waiting = runs.find((r) => r.ticket === card.id && r.status === "waiting");
    const working = runs.find((r) => r.ticket === card.id && ["starting", "running"].includes(r.status));
    if (done) return out.done.push(card);
    if (waiting) return out.waiting.push({ ...card, run: waiting.id, note: "the agents are finished and want your answer" });
    if (working) return out.doing.push({ ...card, run: working.id, note: "the agents are on it" });
    if (holder) return out.doing.push({ ...card, note: holder === "swarm" ? "the agents have it" : holder + " is on it" });
    if (blockedBy && blockedBy.length) return out.blocked.push({ ...card, note: "waiting for: " + blockedBy.join(", ") });
    out.todo.push({ ...card, give: true });
  };
  const held = (id) => (claims.find((c) => c.target === id) || {}).by || "";
  const work = src.work || {};
  (work.bugs || []).forEach((b) => place({ id: b.id, title: b.title, kind: "bug" }, held(b.id), null, false));
  (work.followups || []).forEach((f) => place({ id: f.id, title: f.title, kind: "follow-up" }, held(f.id), null, false));
  ((src.plan || {}).items || []).forEach((p) => place({ id: p.id, title: p.title, kind: "plan" }, held(p.id), null, p.passes || p.closed));
  const beads = src.beads || [], name = (id) => (beads.find((b) => b.id === id) || { title: id }).title;
  beads.forEach((b) => place({ id: b.id, title: b.title, kind: "beads" }, b.status === "in_progress" ? b.holder || "someone" : "", b.blockedBy.map(name), b.status === "closed"));
  out.done = out.done.slice(0, 30);
  return COLUMNS.map(([id, title]) => ({ id, title, cards: out[id] }));
}

module.exports = { columns };
