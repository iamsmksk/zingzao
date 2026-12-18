// Workflows: a person's own chain of agent steps, one JSON file each in <project>/.zing/workflows.
// swarm/swarm.py compiles a workflow into a LangGraph graph when it is run. No vscode here.
const fs = require("fs");
const path = require("path");

const TYPES = ["tryout", "think", "prototype", "build", "team", "test", "check", "ask"];
const WRITES = ["prototype", "build", "team"];
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const slug = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, "-");
const dirOf = (root) => path.join(root, ".zing", "workflows");
const fileOf = (root, name) => {
  if (!NAME.test(name)) throw new Error("A workflow's name can use letters, numbers, spaces and dashes (40 at most).");
  return path.join(dirOf(root), name + ".json");
};

function validate(input) {
  const name = slug(input && input.name);
  if (!NAME.test(name)) throw new Error("Give the workflow a name, using letters, numbers, spaces and dashes (40 at most).");
  const raw = Array.isArray(input.steps) ? input.steps : [];
  if (!raw.length) throw new Error("A workflow needs at least one step.");
  if (raw.length > 12) throw new Error("Keep a workflow to 12 steps or fewer. Split it into two workflows.");
  let written = false;
  const steps = raw.map((s, i) => {
    const at = "Step " + (i + 1) + ": ";
    if (!s || !TYPES.includes(s.type)) throw new Error(at + "choose what kind of step it is.");
    const what = String(s.do || "").trim().slice(0, 2000), agent = String(s.agent || "").trim();
    if (!what && s.type !== "test") throw new Error(at + "say what should happen in it.");
    if (s.type === "check" && !written) throw new Error(at + "there is nothing to check yet. Put a prototype or build step before it.");
    written = written || WRITES.includes(s.type);
    return { type: s.type, do: what, agent: ["test", "ask"].includes(s.type) ? "" : agent, ...(s.together ? { together: true } : {}) };
  });
  checkTogether(steps);
  return { name, steps };
}

// Only steps that cannot trip over each other may run at the same time: agents that only read (think, check),
// the tests, or prototypes, which each get their own copy.
const family = (s) => (["check", "test"].includes(s.type) ? "check" : s.type);
function checkTogether(steps) {
  let first = 0;
  steps.forEach((s, i) => {
    const at = "Step " + (i + 1) + ": ";
    if (!s.together) { first = i; return; }
    if (i === 0) throw new Error(at + "there is no step above it to run at the same time as.");
    const f = family(steps[first]);
    if (!["think", "prototype", "check"].includes(f) || family(s) !== f) throw new Error(at + "this can't run at the same time as the step above. Checks and tests can run together, so can think steps, and so can prototypes.");
    if (i - first >= 3) throw new Error(at + "3 steps at the same time is the most. Untick it and it will run after them.");
    if (s.type === "test" && steps.slice(first, i).some((x) => x.type === "test")) throw new Error(at + "the tests only need to run once.");
  });
  steps.forEach((s, i) => {
    if (s.type !== "prototype" || !s.together) return;
    const next = steps.slice(i + 1).find((x) => !x.together);
    if (!next || next.type !== "ask") throw new Error((next ? "Step " + (steps.indexOf(next) + 1) + ": " : "") + "prototypes that race need a You step straight after them, so you can pick the one to keep.");
  });
}

function list(root) {
  let names = [];
  try { names = fs.readdirSync(dirOf(root)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).filter((n) => NAME.test(n)); } catch (_) {}
  return names.sort().flatMap((n) => { try { return [get(root, n)]; } catch (_) { return []; } });
}

function get(root, name) {
  return validate({ ...JSON.parse(fs.readFileSync(fileOf(root, name), "utf8")), name });
}

function save(root, input, opts = {}) {
  const wf = validate(input), file = fileOf(root, wf.name);
  if (fs.existsSync(file) && !opts.replace) throw new Error("You already have a workflow called " + wf.name + ". Pick another name.");
  fs.mkdirSync(dirOf(root), { recursive: true });
  require("./safewrite").writeFile(file, JSON.stringify(wf, null, 2) + "\n");
  return wf;
}

function remove(root, name) { fs.unlinkSync(fileOf(root, name)); }

const s = (type, what) => ({ type, do: what, agent: "" });
const also = (type, what) => ({ ...s(type, what), together: true });
const TEMPLATES = [
  { name: "try-before-building", steps: [
    s("tryout", "Will the riskiest part of this idea work in this project? Test that part for real."),
    s("build", "Build it properly, using what the try-out found. Add tests."),
    s("test", ""),
    s("check", "Is it correct, and is nothing that used to work broken?"),
  ] },
  { name: "prototype-then-integrate", steps: [
    s("prototype", "Build the smallest working prototype of the idea, something I can open and try."),
    s("check", "Does the prototype actually do what was asked for?"),
    s("ask", "Try the prototype. Continue to put it into the project, ask for changes, or stop here."),
    s("build", "Integrate the approved prototype into the project properly, following how the project is already built. Add tests."),
    s("test", ""),
    s("check", "Is the integration correct, and is nothing that used to work broken?"),
  ] },
  { name: "race-two-ideas", steps: [
    s("prototype", "Build the simplest, plainest working version of the idea, something I can open and try."),
    also("prototype", "Build a more ambitious working version of the idea, with nicer design, something I can open and try."),
    s("ask", "Try both and pick the one you like."),
    s("build", "Integrate the prototype I picked into the project properly, following how the project is already built. Add tests."),
    s("test", ""),
    also("check", "Is the integration correct, and is nothing that used to work broken?"),
    also("check", "Is it safe? Look for user input shown as HTML, secrets in code, and anything else risky."),
  ] },
  { name: "fix-a-bug", steps: [
    s("think", "Find the cause of the bug. Name the file and line, and explain it simply. Do not fix it yet."),
    s("build", "Write a test that shows the bug, then fix the cause."),
    s("test", ""),
    s("check", "Is the cause fixed, and not just the symptom hidden? Were any tests weakened?"),
  ] },
  { name: "big-job", steps: [
    s("team", "Make the change everywhere it is needed, split between builders. Add or update tests."),
    s("test", ""),
    s("check", "Was it done everywhere, the same way, and is nothing that used to work broken?"),
  ] },
  { name: "just-try-an-idea", steps: [
    s("prototype", "Build a quick throwaway prototype of the idea."),
    s("ask", "Try it. Ask for changes as many times as you like, or finish."),
  ] },
];

module.exports = { TYPES, TEMPLATES, validate, list, get, save, remove };
