// Builds the harness demo project: a tiny todo page developed through the real loop, with a real trail.
// The history is staged by this script (by = "demo"), but the hash chain is genuine and the gate really runs
// `node --test tests`: first it fails on a real bug, then it passes after the fix.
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
  ["Add a todo", "Mark a todo done or not done", "Remove a todo", "Show the list in a web page"].forEach((t) => log("spec", t, { text: "Part of the todo page spec.", node: "plan" }));

  // build, with a bug
  trail.setStage(dir, "build", by);
  log("lookup", "How the tests run in this folder", { text: "The gate named tests runs node --test tests (see harness.json). Node picks up tests/*.test.js.", refs: ["file:.zing/harness.json", "file:tests/todo.test.js"], node: "build" });
  put(buggyJs);
  log("impl", "todo.js: add, toggle and remove, with tests", { text: "Written test first. First version of toggle.", refs: ["id:SPC-0001", "id:SPC-0002", "id:SPC-0003", "file:todo.js", "file:tests/todo.test.js", "skill:mattpocock-skills:tdd"], node: "build" });

  // verify fails, bug logged, fix
  trail.setStage(dir, "verify", by);
  const first = await trail.runGate(dir, "tests", by);
  log("bug", "Toggle only ever sets done to true", { text: "Found by the tests gate: ticking an item twice should untick it, but done stayed true.", refs: ["GATE-0001", "file:todo.js"], node: "build" });
  trail.setStage(dir, "build", by);
  put(finalJs);
  log("impl", "Fix toggle: flip done instead of setting it", { text: "done: !todo.done", refs: ["BUG-0001", "id:SPC-0002", "file:todo.js"], node: "build" });
  trail.setStage(dir, "verify", by);
  const second = await trail.runGate(dir, "tests", by);
  if (first.ok || !second.ok) throw new Error("The demo gate did not behave as expected (first " + (first.ok ? "passed" : "failed") + ", second " + (second.ok ? "passed" : "failed") + "). Check that Node.js is 20 or newer.");
  trail.setStatus(dir, "BUG-0001", "fixed", "GATE-0002 passes", by);

  // the page, reviews, follow-ups
  trail.setStage(dir, "build", by);
  log("impl", "index.html: the page that calls todo.js", { text: "Draws the list with textContent; click toggles, x removes.", refs: ["id:SPC-0004", "file:index.html", "RES-0001"], node: "build" });
  log("followup", "Save the todos to localStorage", { text: "A reload empties the list today.", from: "IMP-0003", due: inDays(7), node: "build" });
  trail.setStage(dir, "verify", by);
  log("review", "SPC-0001 to SPC-0003 are covered by tests: pass", { text: "Each part has a test that ran and passed in GATE-0002 (add, empty text, toggle both ways, remove).", verdict: "pass", refs: ["GATE-0002", "file:tests/todo.test.js"], node: "verify" });
  log("review", "SPC-0004 the page works in a browser: fail", { text: "No test opens index.html. It was checked by reading only, so this part is not proven.", verdict: "fail", refs: ["IMP-0003", "file:index.html"], node: "verify" });
  log("followup", "Open index.html in a browser and click through it", { text: "Add, tick, untick, remove.", from: "REV-0002", due: inDays(3), node: "verify" });

  // log, learn
  trail.setStage(dir, "log", by);
  log("knowledge", "Project knowledge map written", { refs: ["file:docs/project-knowledge/index.md", "file:docs/project-knowledge/capabilities/todo-list.md", "file:docs/project-knowledge/intent-ledger.md"] });
  log("knowledge", "Explainer: what happens when a todo is ticked", { refs: ["file:.onboard/toggle-todo.md"] });
  trail.setStage(dir, "learn", by);
  trail.checkpoint(dir, "end", by);
  return { dir, entries: trail.verify(dir).count, gates: [first.ok, second.ok] };
}

module.exports = { create, defaultDir, haveNode, SRC };
