// The person's own swarm agents: one markdown file each in <project>/.zing/agents. No vscode here.
//
//   ---
//   role: builder            brainstormer, builder, bugfixer or reviewer
//   skills: tdd, ui-kit      names from the hub's Skills tab
//   join: yes                takes part in every swarm run
//   ---
//   What this agent's job is, in plain words.
const fs = require("fs");
const path = require("path");

const ROLES = ["brainstormer", "builder", "bugfixer", "reviewer"];
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const dirOf = (root) => path.join(root, ".zing", "agents");
const fileOf = (root, name) => {
  if (!NAME.test(name)) throw new Error("An agent's name can use letters, numbers, spaces and dashes (40 at most).");
  return path.join(dirOf(root), name + ".md");
};

function parse(name, text) {
  text = text.replace(/\r\n/g, "\n");
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  // A file without the header is a reviewer that joins: that is what these files meant in 0.38.
  if (!m) return { name, role: "reviewer", skills: [], join: true, job: text.trim() };
  const head = {};
  for (const line of m[1].split("\n")) { const kv = line.match(/^(role|skills|join):\s*(.*)$/); if (kv) head[kv[1]] = kv[2].trim(); }
  return { name, role: ROLES.includes(head.role) ? head.role : "reviewer", skills: (head.skills || "").split(",").map((s) => s.trim()).filter(Boolean), join: head.join === "yes", job: text.slice(m[0].length).trim() };
}

const format = (a) => ["---", "role: " + a.role, "skills: " + a.skills.join(", "), "join: " + (a.join ? "yes" : "no"), "---", a.job, ""].join("\n");

function list(root) {
  let names = [];
  try { names = fs.readdirSync(dirOf(root)).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).filter((n) => NAME.test(n)); } catch (_) {}
  return names.sort().map((n) => parse(n, fs.readFileSync(fileOf(root, n), "utf8")));
}

function save(root, input) {
  const name = String(input.name || "").trim().toLowerCase().replace(/\s+/g, "-");
  const file = fileOf(root, name);
  if (!ROLES.includes(input.role)) throw new Error("Choose where this agent works: brainstormer, builder, bug fixer or reviewer.");
  const job = String(input.job || "").trim();
  if (!job) throw new Error("Describe the agent's job first.");
  if (job.length > 8000) throw new Error("That job description is too long (8000 characters at most). Put long instructions in a skill.");
  const skills = [...new Set((Array.isArray(input.skills) ? input.skills : []).map(String))];
  if (skills.length > 8) throw new Error("Eight skills at most for one agent.");
  if (skills.some((s) => !s.trim() || /[,\r\n]/.test(s))) throw new Error("One of the skill names is not valid.");
  if (fs.existsSync(file)) throw new Error("You already have an agent called " + name + ". Pick another name, or edit that one.");
  const agent = { name, role: input.role, skills, join: input.join === true, job };
  fs.mkdirSync(dirOf(root), { recursive: true });
  fs.writeFileSync(file, format(agent));
  return agent;
}

function setJoin(root, name, join) {
  const file = fileOf(root, name);
  fs.writeFileSync(file, format({ ...parse(name, fs.readFileSync(file, "utf8")), join: join === true }));
}

// Used by Improve: the same agent, with a new job.
function setJob(root, name, job) {
  job = String(job || "").trim();
  if (!job) throw new Error("Describe the agent's job first.");
  if (job.length > 8000) throw new Error("That job description is too long (8000 characters at most).");
  const file = fileOf(root, name);
  fs.writeFileSync(file, format({ ...parse(name, fs.readFileSync(file, "utf8")), job }));
}

function remove(root, name) { fs.unlinkSync(fileOf(root, name)); }

// What a run needs: the agents taking part, with each skill name turned into where that skill is on disk.
function forRun(root, home, solo, names = null) {
  const all = list(root);
  (names || []).forEach((n) => { if (!all.some((a) => a.name === n)) throw new Error("A step is given to the agent " + n + ", but there is no agent with that name under My agents."); });
  const chosen = names ? all.filter((a) => names.includes(a.name)) : solo ? all.filter((a) => a.name === solo) : all.filter((a) => a.join);
  if (solo && !chosen.length) throw new Error("There is no agent called " + solo + " in this folder.");
  let installed = null;
  return {
    solo: solo || null,
    agents: chosen.map((a) => ({
      ...a,
      skills: a.skills.map((s) => {
        installed = installed || require("./hub").listSkills(home, root);
        const found = installed.find((x) => x.name === s);
        if (!found || !found.file) throw new Error("The agent " + a.name + " uses the skill " + s + ", which is not installed on this computer. Edit the agent or install the skill.");
        return { name: s, path: found.file };
      }),
    })),
  };
}

module.exports = { ROLES, list, save, setJoin, setJob, remove, forRun, fileOf };
