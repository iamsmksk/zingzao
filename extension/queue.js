// "Do these in order": tasks ticked on the Board, given to the agents one at a time.
// The next one starts only after you approved the last. Anything else (you turned it down, it failed) pauses the queue.
const fs = require("fs");
const path = require("path");

const fileOf = (root) => path.join(root, ".zing", "swarm", "queue.json");
function get(root) {
  try {
    const q = JSON.parse(fs.readFileSync(fileOf(root), "utf8"));
    return q && Array.isArray(q.items) && ["claude", "practice"].includes(q.runner) ? q : null;
  } catch (_) { return null; }
}
function clear(root) { try { fs.unlinkSync(fileOf(root)); } catch (_) {} }
function save(root, q) {
  if (!q.items.length && !q.current) return clear(root);
  const dir = path.dirname(fileOf(root));
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(path.join(dir, ".gitignore"))) fs.writeFileSync(path.join(dir, ".gitignore"), "*\n");
  require("./safewrite").writeFile(fileOf(root), JSON.stringify(q, null, 1));
}
function set(root, ids, runner) {
  save(root, { runner, items: [...new Set(ids.map(String))].slice(0, 20), current: "", ticket: "", paused: "" });
}
function resume(root) {
  const q = get(root);
  if (q) save(root, { ...q, paused: "" });
}

function tick(root, deps) {
  let q = get(root);
  if (!q || q.paused) return;
  if (deps.busy && deps.busy(root)) return; // an agent improvement is trying runs in this folder
  deps.settle(root);
  const runs = deps.list(root);
  if (q.current) {
    const r = runs.find((x) => x.id === q.current);
    if (r && ["starting", "running", "waiting"].includes(r.status)) return;
    const ok = r && ["deployed", "undone"].includes(r.status);
    q = { ...q, items: q.items.filter((id) => id !== q.ticket), current: "", ticket: "" };
    if (!ok && q.items.length) q.paused = r && r.status === "rejected" ? "You turned down the last one, so I stopped here." : "The last one didn’t work out, so I stopped here.";
    save(root, q);
    if (q.paused || !q.items.length) return;
  }
  if (runs.some((r) => ["starting", "running", "waiting"].includes(r.status))) return;
  // Near the plan's limit the queue waits for you instead of starting a run that may stop part-way.
  const near = deps.limitHigh ? deps.limitHigh(q.runner) : "";
  if (near) return save(root, { ...q, paused: "I stopped before the next one. " + near });
  const next = q.items.find((id) => deps.ready(root, id));
  if (!next) return save(root, { ...q, paused: "The tasks left are waiting for other tasks, or are no longer open." });
  try { const run = deps.give(root, next, q.runner); save(root, { ...q, current: run.id, ticket: next }); }
  catch (e) { save(root, { ...q, paused: "I couldn’t start the next one: " + e.message }); }
}

// The real thing tick() works with.
function deps(home) {
  const swarm = require("./swarm"), beads = require("./beads"), trail = require("./trail"), kanban = require("./kanban");
  const find = (root, id) => {
    if (!/^[A-Z]+-\d{4,}$/.test(id) && beads.enabled(root)) return beads.list(root).find((b) => b.id === id && b.status === "open" && !b.blockedBy.length && !b.holder) || null;
    const e = trail.get(root, id);
    return e && ["open", ""].includes(trail.states(root)[id] || "") ? e : null;
  };
  return {
    limitHigh: (runner) => (runner === "claude" ? require("./usage").warning(home) : ""),
    list: swarm.list, settle: swarm.settle, busy: require("./improve").busy,
    ready: (root, id) => {
      if (!find(root, id)) return false;
      let m = {}; try { m = require("./cardmeta").get(root, id); } catch (_) {}
      return !kanban.holdReason(swarm.list(root).filter((r) => r.ticket === id), m);
    },
    give: (root, id, runner) => {
      const t = find(root, id);
      return swarm.give(root, id, runner, {}, { home, quick: kanban.suggest(t.title, t.text).mode === "quick" });
    },
  };
}

module.exports = { get, set, resume, clear, tick, deps };
