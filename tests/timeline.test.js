// The run timeline: what happened, in order, with each round's change and what the agents' tools did.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const swarm = require("../extension/swarm");
const trail = require("../extension/trail");
const demo = require("../extension/demo");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "timeline-"));
const jl = (a) => a.map((x) => JSON.stringify(x)).join("\n") + "\n";
function fakeRun(root, id, events, trace, diffs = {}) {
  const dir = path.join(root, ".zing", "swarm", id);
  fs.mkdirSync(path.join(dir, "trace"), { recursive: true });
  fs.writeFileSync(path.join(dir, "events.jsonl"), jl(events));
  if (trace) fs.writeFileSync(path.join(dir, "trace.jsonl"), jl(trace));
  for (const [n, t] of Object.entries(diffs)) fs.writeFileSync(path.join(dir, "trace", n), t);
}

test("the timeline puts events, tool calls and snapshots in time order, in plain words", () => {
  const d = tmp();
  fakeRun(d, "run-aaaaaa", [
    { t: 10, type: "agent-start", agent: "builder", title: "Builder" },
    { t: 14, type: "agent-end", agent: "builder", status: "done", summary: "Added clearDone" },
    { t: 15, type: "snapshot", agent: "builder", file: "01-builder.diff", files: [{ file: "todo.js", change: "modified" }], added: 3, removed: 1 },
    { t: 20, type: "tests", ok: false, tail: "1 failing" },
    { t: 25, type: "cost", agent: "builder", usd: 0.1, total: 0.1 },
  ], [
    { t: 11, agent: "builder", kind: "call", tool: "Read", input: { file_path: "todo.js" } },
    { t: 12, agent: "builder", kind: "result", tool: "Read", error: false, text: "function clearDone" },
    { t: 13, agent: "builder", kind: "result", tool: "Edit", error: true, text: "File not found" },
  ], { "01-builder.diff": "--- before/todo.js\n+++ after/todo.js\n" });
  const tl = swarm.timeline(d, "run-aaaaaa");
  assert.deepStrictEqual(tl.map((x) => x.kind), ["start", "call", "result", "result", "end", "snapshot", "tests", "cost"]);
  assert.strictEqual(tl[1].text, "Read todo.js");
  assert.strictEqual(tl[3].bad, true);
  assert.match(tl[5].text, /todo\.js/);
  assert.match(tl[5].text, /\+3 -1/);
  assert.strictEqual(tl[5].diff, "01-builder.diff");
  assert.match(tl[6].text, /fail/i);
  assert.match(swarm.snapshotDiff(d, "run-aaaaaa", "01-builder.diff"), /after\/todo\.js/);
});

test("a snapshot can only be read by its own plain file name", () => {
  const d = tmp();
  fakeRun(d, "run-aaaaaa", [], null, { "01-builder.diff": "x" });
  for (const bad of ["../events.jsonl", "01-builder.diff/../../events.jsonl", "..\\x", "/etc/passwd", "nope.txt", "01-builder.diff\0"]) assert.throws(() => swarm.snapshotDiff(d, "run-aaaaaa", bad), /snapshot/i);
  assert.throws(() => swarm.snapshotDiff(d, "../run-aaaaaa", "01-builder.diff"), /run/i);
});

test("a run with no trace files still has a timeline", () => {
  const d = tmp();
  fakeRun(d, "run-bbbbbb", [{ t: 1, type: "agent-start", agent: "planner", title: "Planner" }], null);
  assert.strictEqual(swarm.timeline(d, "run-bbbbbb").length, 1);
  assert.deepStrictEqual(swarm.timeline(d, "run-missing"), []);
});

test("a real practice run records a diff for the builder and the fix, and the timeline shows them", { skip: (!swarm.ready() && "LangGraph is not set up") || (process.platform !== "win32" && "the sandbox is Windows only"), timeout: 200000 }, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const a = trail.add(d, { kind: "bug", title: "no clear", text: "Add clearDone, with a test.", by: "you" }).id;
  const env = { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0", ZING_SWARM_LOOK: "0" };
  const one = swarm.give(d, a, "practice", env, { quick: true });
  for (let i = 0; i < 400 && swarm.read(d, one.id).status !== "waiting"; i++) await new Promise((x) => setTimeout(x, 300));
  const tl = swarm.timeline(d, one.id);
  const snaps = tl.filter((x) => x.kind === "snapshot");
  assert.ok(snaps.length >= 1, "no snapshots: " + tl.map((x) => x.kind).join());
  assert.match(swarm.snapshotDiff(d, one.id, snaps[0].diff), /todo\.js|clear/);
  assert.ok(tl.some((x) => x.kind === "tests"));
  swarm.decide(d, one.id, "reject", "", env);
  for (let i = 0; i < 100 && swarm.read(d, one.id).status !== "rejected"; i++) await new Promise((x) => setTimeout(x, 300));
});
