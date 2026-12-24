// Builds the harness demo project: a tiny todo page developed through the real loop, with a real trail.
// The history is staged by this script (by = "demo"), but the hash chain is genuine and the gate really runs
// `node --test`: first it fails on a real bug, then it passes after the fix.
const fs = require("fs");
const path = require("path");
const trail = require("./trail");

const SRC = path.join(__dirname, "demo");
const defaultDir = (home) => path.join(home, "Documents", "zingzao-harness-demo");

function haveNode() {
  try { require("child_process").execFileSync("node", ["--version"], { timeout: 4000, stdio: "ignore", windowsHide: true, shell: process.platform === "win32" }); return true; } catch (_) { return false; }
}

const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

async function create(dir) {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error("That folder already exists and is not empty: " + dir);
  if (!haveNode()) throw new Error("The demo needs Node.js on your PATH (nodejs.org). Agents and the gate use it to run .zing/trail.js and the tests.");
  fs.mkdirSync(dir, { recursive: true });
  fs.cpSync(SRC, dir, { recursive: true, filter: (p) => path.basename(p) !== "todo.js" || path.dirname(p) !== SRC });
  const finalJs = fs.readFileSync(path.join(SRC, "todo.js"), "utf8");
  const buggyJs = finalJs.replace("done: !todo.done", "done: true");
  if (buggyJs === finalJs) throw new Error("demo source changed: the bug marker is missing");
  const put = (js) => fs.writeFileSync(path.join(dir, "todo.js"), js);
  const by = "demo", log = (kind, title, o = {}) => trail.add(dir, { kind, title, by, ...o });

  trail.setup(dir);
  const cfg = trail.config(dir);
  cfg.loop = { goal: "Build a small todo page whose logic is covered by tests", stopWhen: "the tests gate passes and an independent review passes", maxRounds: 3, tokenBudget: null };
  fs.writeFileSync(path.join(dir, ".zing", "harness.json"), JSON.stringify(cfg, null, 2) + "\n");
  trail.installHooks(dir);

  // plan
  trail.setStage(dir, "plan", by);
  log("idea", "A plain HTML page with all rules in one small module", { text: "Keep the rules in todo.js so they can be tested without a browser; the page only draws.", node: "plan" });
  log("research", "Build list items with textContent, not innerHTML", { text: "textContent inserts text without parsing it as HTML, so typed text cannot inject markup. Chosen for the page.", sources: ["https://developer.mozilla.org/en-US/docs/Web/API/Node/textContent"], confidence: "high", node: "plan" });
  log("memory", "Earlier lesson: keep logic out of the page", { text: "Example reference. In real use this points at a claude-mem note or an earlier chat you relied on.", refs: ["mem:demo-example"], node: "plan" });
  log("decision", "Logic in todo.js, the page only draws", { text: "Chosen over putting everything in index.html: testable with node --test, and the page stays tiny.", refs: ["IDEA-0001", "RES-0001", "MEM-0001"], node: "plan" });
  // Each spec part is a plan item with a contract: what proves it, which gate, which files it may touch. It passes only when the proof exists.
  [["Add a todo", ["adding text creates an open item", "empty text is refused"], ["todo.js", "tests/**"], "tests"],
   ["Mark a todo done or not done", ["toggling twice returns to not done"], ["todo.js", "tests/**"], "tests"],
   ["Remove a todo", ["removing an id leaves the others"], ["todo.js", "tests/**"], "tests"],
   ["Show the list in a web page", ["the page shows, adds, ticks and removes items in a browser"], ["index.html"], null]]
    .forEach(([t, acceptance, files, gate]) => trail.addPlanItem(dir, { title: t, text: "Part of the todo page spec.", by, contract: { acceptance, files, ...(gate ? { gate } : {}) } }));

  // build, with a bug. Two agents work here: "builder" builds, "reviewer" checks later. Each takes items with a claim first.
  trail.setStage(dir, "build", by);
  ["SPC-0001", "SPC-0002", "SPC-0003", "SPC-0004"].forEach((id) => trail.claim(dir, id, "builder"));
  log("question", "Where should the todos be saved?", { text: "The spec does not say. Blocks nothing yet: the page keeps them in memory for now.", by: "builder", node: "build" });
  trail.answer(dir, "QST-0001", "Example answer (written by the demo): memory only for now, a follow-up can add localStorage.", "you");
  log("lookup", "How the tests run in this folder", { text: "The gate named tests runs node --test (see harness.json). Node picks up tests/*.test.js.", refs: ["file:.zing/harness.json", "file:tests/todo.test.js"], node: "build" });
  put(buggyJs);
  log("impl", "todo.js: add, toggle and remove, with tests", { by: "builder", text: "Written test first. First version of toggle.", refs: ["id:SPC-0001", "id:SPC-0002", "id:SPC-0003", "file:todo.js", "file:tests/todo.test.js", "skill:mattpocock-skills:tdd"], node: "build" });

  // verify fails, bug logged, fix
  trail.setStage(dir, "verify", by);
  const first = await trail.runGate(dir, "tests", "builder");
  log("bug", "Toggle only ever sets done to true", { by: "builder", text: "Found by the tests gate: ticking an item twice should untick it, but done stayed true.", refs: ["GATE-0001", "file:todo.js"], node: "build" });
  trail.setStage(dir, "build", by);
  put(finalJs);
  log("impl", "Fix toggle: flip done instead of setting it", { by: "builder", text: "done: !todo.done", refs: ["BUG-0001", "id:SPC-0002", "file:todo.js"], node: "build" });
  trail.setStage(dir, "verify", by);
  const second = await trail.runGate(dir, "tests", "builder");
  if (first.ok || !second.ok) throw new Error("The demo gate did not behave as expected (first " + (first.ok ? "passed" : "failed") + ", second " + (second.ok ? "passed" : "failed") + "). Check that Node.js is 20 or newer.");
  trail.setStatus(dir, "BUG-0001", "fixed", "GATE-0002 passes", by);

  // the page, reviews, follow-ups
  trail.setStage(dir, "build", by);
  log("impl", "index.html: the page that calls todo.js", { by: "builder", text: "Draws the list with textContent; click toggles, x removes.", refs: ["id:SPC-0004", "file:index.html", "RES-0001"], node: "build" });
  log("followup", "Save the todos to localStorage", { by: "builder", text: "A reload empties the list today.", from: "IMP-0003", due: inDays(7), node: "build" });
  ["SPC-0001", "SPC-0002", "SPC-0003", "SPC-0004"].forEach((id) => trail.release(dir, id, "builder", "built and handed over"));
  trail.setStage(dir, "verify", by);
  const proof = await trail.runGate(dir, "tests", "reviewer");  // a passing review needs a gate run after the last change
  if (!proof.ok) throw new Error("The demo gate failed before the review.");
  trail.claim(dir, "IMP-0002", "reviewer", "review"); trail.claim(dir, "IMP-0003", "reviewer", "review");
  log("review", "SPC-0001 to SPC-0003 are covered by tests: pass", { text: "Each part has a test that ran and passed in GATE-0002 (add, empty text, toggle both ways, remove).", by: "reviewer", verdict: "pass", refs: ["GATE-0002", "id:SPC-0001", "id:SPC-0002", "id:SPC-0003", "file:tests/todo.test.js"], node: "verify" });
  log("review", "SPC-0004 the page works in a browser: fail", { text: "No test opens index.html. It was checked by reading only, so this part is not proven.", by: "reviewer", verdict: "fail", refs: ["IMP-0003", "file:index.html"], node: "verify" });
  log("followup", "Open index.html in a browser and click through it", { by: "reviewer", text: "Add, tick, untick, remove.", from: "REV-0002", due: inDays(3), node: "verify" });

  log("question", "Is a manual click-through enough for the page, or do you want a browser test?", { text: "Left open on purpose, so you can see an open question in the hub and in ACTIVE.md.", by: "reviewer", node: "verify" });
  trail.release(dir, "IMP-0002", "reviewer", "reviewed"); trail.release(dir, "IMP-0003", "reviewer", "reviewed");

  // log, learn
  trail.setStage(dir, "log", by);
  log("knowledge", "Project knowledge map written", { refs: ["file:docs/project-knowledge/index.md", "file:docs/project-knowledge/capabilities/todo-list.md", "file:docs/project-knowledge/intent-ledger.md"] });
  log("knowledge", "Explainer: what happens when a todo is ticked", { refs: ["file:.onboard/toggle-todo.md"] });
  trail.setStage(dir, "learn", by);
  trail.checkpoint(dir, "end", by);
  return { dir, entries: trail.verify(dir).count, gates: [first.ok, second.ok] };
}

module.exports = { create, defaultDir, haveNode, SRC };
