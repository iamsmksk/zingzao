// Drives real ZingZao swarm runs against the Flask clone. usage: node bigdemo.js <name> <agents,comma|-> <model|-> <map:1|0> "<goal>"
const path = require("path"), fs = require("fs"), os = require("os");
const Module = require("module"), orig = Module._load;
Module._load = function (r, ...a) { return r === "vscode" ? {} : orig.call(this, r, ...a); };
const root = process.env.ZINGZAO_REPO; // the zingzao repo folder
const BASE = process.env.BIGDEMO_DIR; // the folder holding flask/, venv/ and work/
const swarm = require(root + "/extension/swarm");
const FLASK = BASE + "/flask";
const [name, agentsArg, model, map, goal, extraJson] = process.argv.slice(2);
const extra = extraJson ? JSON.parse(extraJson) : {};
const env = { ZING_SWARM_WORK: BASE + "/work", PYTHONPATH: "src", ZING_SWARM_DELAY: "0" };
const home = fs.mkdtempSync(path.join(os.tmpdir(), "bd-home-"));
const opts = { home, ...(agentsArg !== "-" ? { cardAgents: agentsArg.split(",") } : {}), ...(model !== "-" ? { cardModel: model } : {}), ...extra };
if (extra.mcpSetup) {
  const m = require(root + "/extension/mcpservers");
  const def = { command: "node", args: [BASE + "/mcp-motto.js"] };
  try { m.add(FLASK, extra.mcpSetup, def); } catch (e) { console.log("add:", e.message); }
  m.approve(home, def);
  delete extra.mcpSetup; Object.assign(opts, extra);
}
const r = swarm.start(FLASK, goal, "claude", env, opts);
console.log(name, "started", r.id);
const seen = new Set(); const t0 = Date.now();
const iv = setInterval(() => {
  const x = swarm.read(FLASK, r.id);
  for (const a of x.agents || []) { const k = a.agent + ":" + a.status; if (!seen.has(k)) { seen.add(k); console.log(((Date.now() - t0) / 1000).toFixed(0) + "s", a.agent, a.status); } }
  if (x.status === "waiting" && process.env.APPROVE === "1" && !global.approved) {
    global.approved = true;
    const ap = x.approval || {};
    console.log("WAITING for approval. files:", JSON.stringify(ap.files), "\nreview:", ap.review, "\ntests:", JSON.stringify(ap.tests && { ran: ap.tests.ran, cmd: ap.tests.command, out: (ap.tests.output || "").slice(-200) }), "\nchecks:", JSON.stringify(ap.checks));
    fs.writeFileSync(path.join(__dirname, "bd-" + name + ".diff"), x.diff || "");
    swarm.decide(FLASK, r.id, "approve", "", env);
    return;
  }
  if ([...(process.env.APPROVE === "1" ? [] : ["waiting"]), "answered", "finished", "gave-up", "failed", "stopped", "deployed", "rejected"].includes(x.status)) {
    clearInterval(iv);
    console.log("STATUS", x.status, "cost", JSON.stringify(x.cost), "draft", x.draft || "", "error", x.error || "");
    fs.writeFileSync(path.join(__dirname, "bd-" + name + ".json"), JSON.stringify({ id: r.id, ...x }, null, 1));
    console.log((x.answer || x.summary || "").slice(0, 1800));
    swarm.stopAll(); setTimeout(() => process.exit(0), 500);
  }
}, 2000);
setTimeout(() => { console.log("TIMEOUT"); swarm.stopAll(); process.exit(1); }, 540000);
