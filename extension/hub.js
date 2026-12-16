// The agent hub reads what your coding agents already have (skills, MCP servers, chats, beads) so you can
// point at them from one place. It only reads, and it never returns secrets: MCP env values, tokens and arguments stay out.
const fs = require("fs");
const path = require("path");
const cp = require("child_process");

const LIMIT = 60;
const read = (file) => { try { return fs.readFileSync(file, "utf8"); } catch { return null; } };
const json = (file) => { try { return JSON.parse(read(file)); } catch { return null; } };
const dirs = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; } };

// Claude Code names a project's chat folder after its path, with every other character turned into "-".
const projectKey = (dir) => String(dir).replace(/[^A-Za-z0-9]/g, "-");

function header(text) {
  const out = {};
  const block = String(text || "").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!block) return out;
  for (const line of block[1].split(/\r?\n/)) {
    const m = line.match(/^(name|description):\s*(.*)$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "").trim().slice(0, 220);
  }
  return out;
}

// A skill is a folder holding SKILL.md. Some collections group them (skills/engineering/tdd), so look a few levels down
// and stop descending once a folder is itself a skill.
function skillsIn(dir, source, prefix = "", depth = 0) {
  return dirs(dir).flatMap((name) => {
    const sub = path.join(dir, name);
    const text = read(path.join(sub, "SKILL.md"));
    if (text === null) return depth < 3 && name !== "node_modules" ? skillsIn(sub, source, prefix, depth + 1) : [];
    const info = header(text);
    return [Object.defineProperty({ name: prefix + (info.name || name), description: info.description || "", source }, "file", { value: sub })];
  });
}

// Slash commands are single .md files (Spec Kit writes /speckit.* there). They run the same way as skills: "/name ".
function commandsIn(dir, source, prefix = "") {
  let files = [];
  try { files = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return files.filter((f) => f.isFile() && /\.md$/i.test(f.name)).map((f) => {
    const name = f.name.replace(/\.md$/i, "");
    return Object.defineProperty({ name: prefix + name, description: header(read(path.join(dir, f.name))).description || "", source }, "file", { value: path.join(dir, f.name) });
  });
}

function listSkills(home, cwd) {
  const found = [
    ...skillsIn(path.join(home, ".claude", "skills"), "your skills"),
    ...(cwd ? skillsIn(path.join(cwd, ".claude", "skills"), "this project") : []),
    ...(cwd ? commandsIn(path.join(cwd, ".claude", "commands"), "this project (commands)") : []),
    ...commandsIn(path.join(home, ".claude", "commands"), "your commands"),
  ];
  const plugins = (json(path.join(home, ".claude", "plugins", "installed_plugins.json")) || {}).plugins || {};
  for (const [id, installs] of Object.entries(plugins)) {
    const plugin = id.split("@")[0];
    for (const install of [].concat(installs).slice(0, 1)) {
      if (install && install.installPath) {
        found.push(...skillsIn(path.join(install.installPath, "skills"), plugin, plugin + ":"));
        found.push(...commandsIn(path.join(install.installPath, "commands"), plugin + " (commands)", plugin + ":"));
      }
    }
  }
  const seen = new Set();
  return found.filter((s) => !seen.has(s.name) && seen.add(s.name)).slice(0, 600);
}

// Never keep arguments, environment or headers: they hold keys. Only the command name, or the host of a web server.
function describeServer(server) {
  if (!server || typeof server !== "object") return "";
  if (server.url) { try { return new URL(server.url).host; } catch { return "web"; } }
  return server.command ? path.basename(String(server.command)).replace(/\.(cmd|exe|bat)$/i, "") : "";
}

// Codex keeps skills in ~/.codex/skills, ~/.agents/skills, the project's .agents/skills and in each enabled plugin's cache folder.
function listCodexSkills(home, cwd) {
  const found = [
    ...skillsIn(path.join(home, ".codex", "skills"), "your Codex skills"),
    ...skillsIn(path.join(home, ".agents", "skills"), "your skills (shared)"),
    ...(cwd ? skillsIn(path.join(cwd, ".agents", "skills"), "this project") : []),
  ];
  const cache = path.join(home, ".codex", "plugins", "cache");
  // A plugin is off when its [plugins."name@market"] block says enabled = false.
  const off = new Set();
  let current = null;
  for (const line of (read(path.join(home, ".codex", "config.toml")) || "").split(/\r?\n/)) {
    const head = line.match(/^\[plugins\."([^"]+)"\]\s*$/);
    if (head) { current = head[1]; continue; }
    if (/^\[/.test(line)) { current = null; continue; }
    if (current && /^\s*enabled\s*=\s*false/.test(line)) off.add(current);
  }
  for (const market of dirs(cache)) {
    for (const plugin of dirs(path.join(cache, market))) {
      if (off.has(plugin + "@" + market)) continue;
      const newest = dirs(path.join(cache, market, plugin)).sort().pop();
      if (newest) found.push(...skillsIn(path.join(cache, market, plugin, newest, "skills"), plugin, plugin + ":"));
    }
  }
  const seen = new Set();
  return found.filter((s) => !seen.has(s.name) && seen.add(s.name)).slice(0, 400);
}

// Gemini CLI: skills (folders with SKILL.md) live in ~/.gemini/skills, ~/.agents/skills, the project's .gemini/skills and
// .agents/skills, and inside each installed extension. Custom commands are .toml files; a folder becomes "folder:name".
function geminiCommandsIn(dir, source, prefix = "", depth = 0) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return entries.flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return depth < 3 ? geminiCommandsIn(full, source, prefix + e.name + ":", depth + 1) : [];
    if (!e.isFile() || !/\.toml$/i.test(e.name)) return [];
    const desc = (read(full) || "").match(/^\s*description\s*=\s*"([^"\n]*)"/m);
    return [{ name: prefix + e.name.replace(/\.toml$/i, ""), description: desc ? desc[1].slice(0, 220) : "", source, slash: true }];
  });
}

function listGeminiSkills(home, cwd) {
  const g = path.join(home, ".gemini");
  const found = [
    ...skillsIn(path.join(g, "skills"), "your Gemini skills"),
    ...skillsIn(path.join(home, ".agents", "skills"), "your skills (shared)"),
    ...(cwd ? skillsIn(path.join(cwd, ".gemini", "skills"), "this project") : []),
    ...(cwd ? skillsIn(path.join(cwd, ".agents", "skills"), "this project") : []),
    ...geminiCommandsIn(path.join(g, "commands"), "your Gemini commands"),
    ...(cwd ? geminiCommandsIn(path.join(cwd, ".gemini", "commands"), "this project (commands)") : []),
  ];
  for (const ext of dirs(path.join(g, "extensions"))) {
    found.push(...skillsIn(path.join(g, "extensions", ext, "skills"), ext, ext + ":"));
    found.push(...geminiCommandsIn(path.join(g, "extensions", ext, "commands"), ext + " (commands)"));
  }
  const seen = new Set();
  return found.filter((x) => !seen.has(x.name) && seen.add(x.name)).slice(0, 600);
}

function listMcp(home, cwd) {
  const out = [];
  const add = (servers, where, file) => {
    for (const [name, server] of Object.entries(servers || {})) out.push({ name, where, runs: describeServer(server), file });
  };
  const claude = json(path.join(home, ".claude.json")) || {};
  add(claude.mcpServers, "Claude, all projects", path.join(home, ".claude.json"));
  const mine = cwd && claude.projects ? Object.entries(claude.projects).find(([p]) => path.resolve(p).toLowerCase() === path.resolve(cwd).toLowerCase()) : null;
  if (mine) add(mine[1].mcpServers, "Claude, this project", path.join(home, ".claude.json"));
  if (cwd) add((json(path.join(cwd, ".mcp.json")) || {}).mcpServers, "this project (.mcp.json)", path.join(cwd, ".mcp.json"));
  add((json(path.join(home, ".gemini", "settings.json")) || {}).mcpServers, "Gemini, all projects", path.join(home, ".gemini", "settings.json"));
  if (cwd) add((json(path.join(cwd, ".gemini", "settings.json")) || {}).mcpServers, "Gemini, this project", path.join(cwd, ".gemini", "settings.json"));
  const codex = path.join(home, ".codex", "config.toml");
  let current = null;
  for (const line of (read(codex) || "").split(/\r?\n/)) {
    const head = line.match(/^\[mcp_servers\.("?)([^\]".]+)\1\]\s*$/);
    if (head) { current = { name: head[2], where: "Codex", runs: "", file: codex }; out.push(current); continue; }
    if (/^\[/.test(line)) { current = null; continue; }
    const kv = current && line.match(/^(command|url)\s*=\s*"([^"]*)"/);
    if (kv) current.runs = kv[1] === "url" ? describeServer({ url: kv[2] }) : describeServer({ command: kv[2] });
  }
  return out;
}

const textOf = (content) => {
  if (typeof content === "string") return content;
  return (Array.isArray(content) ? content : []).map((c) => (c && (c.text || c.input_text)) || "").join(" ");
};
const plain = (s) => String(s).replace(/\s+/g, " ").trim();

function titleOf(file) {
  let head = "";
  try {
    const fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(200000);
    head = buf.toString("utf8", 0, fs.readSync(fd, buf, 0, buf.length, 0));
    fs.closeSync(fd);
  } catch { return ""; }
  for (const line of head.split("\n")) {
    let row; try { row = JSON.parse(line); } catch { continue; }
    const message = row.type === "user" ? row.message : row.payload && row.payload.role === "user" ? row.payload : null;
    if (!message || row.isMeta) continue;
    const text = plain(textOf(message.content));
    if (text && !/^<(command-|local-command|system-reminder|environment_context|user_instructions)/.test(text)) return text.slice(0, 90);
  }
  return "";
}

function claudeChats(home, cwd) {
  const dir = path.join(home, ".claude", "projects", projectKey(cwd));
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl")); } catch { return []; }
  return files.map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t).slice(0, 12)
    .map(({ f, t }) => ({ agent: "claude", id: f.replace(/\.jsonl$/, ""), title: titleOf(path.join(dir, f)) || "(no text yet)", when: t }));
}

function codexChats(home, cwd) {
  const root = path.join(home, ".codex", "sessions");
  const files = [];
  const walk = (dir, depth) => {
    let entries = []; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory() && depth < 4) walk(full, depth + 1);
      else if (e.isFile() && e.name.endsWith(".jsonl")) files.push({ full, t: fs.statSync(full).mtimeMs });
    }
  };
  walk(root, 0);
  const same = (p) => p && path.resolve(String(p)).toLowerCase() === path.resolve(cwd).toLowerCase();
  const out = [];
  for (const { full, t } of files.sort((a, b) => b.t - a.t).slice(0, 80)) {
    let meta = null;
    try { meta = JSON.parse((read(full) || "").split("\n", 1)[0]); } catch { /* skip */ }
    if (meta && same(meta.payload && meta.payload.cwd)) out.push({ agent: "codex", id: path.basename(full, ".jsonl"), title: titleOf(full) || "(no text yet)", when: t });
    if (out.length >= 8) break;
  }
  return out;
}

// Gemini CLI keeps a project's chats in ~/.gemini/tmp/<sha256 of the project path>/chats. The file format is not documented,
// so read it defensively: a file we cannot understand is still listed, just without a title.
function geminiChats(home, cwd) {
  const hash = require("crypto").createHash("sha256").update(path.resolve(cwd)).digest("hex");
  const dir = path.join(home, ".gemini", "tmp", hash, "chats");
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => /\.jsonl?$/.test(f)); } catch { return []; }
  return files.map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t).slice(0, 8).map(({ f, t }) => {
    let title = "";
    try {
      const text = read(path.join(dir, f)) || "";
      const rows = f.endsWith(".jsonl") ? text.split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }) : ((JSON.parse(text) || {}).messages || []);
      const first = rows.find((m) => m && (m.type === "user" || m.role === "user"));
      title = first ? plain(textOf(first.content || first.parts || first.text || "")).slice(0, 90) : "";
    } catch { /* unreadable: no title */ }
    return { agent: "gemini", id: f.replace(/\.jsonl?$/, ""), title: title || "(chat)", when: t };
  });
}

const listChats = (home, cwd) => (cwd ? [...claudeChats(home, cwd), ...codexChats(home, cwd), ...geminiChats(home, cwd)] : []);

// Open beads that are ready to work on. Needs the `bd` tool and a .beads folder in the project.
function listBeads(cwd, run = cp.execFile) {
  return new Promise((resolve) => {
    if (!cwd || !fs.existsSync(path.join(cwd, ".beads"))) return resolve(null);
    run("bd", ["list", "--ready", "--json", "--brief", "-n", "15"], { cwd, timeout: 8000, windowsHide: true, shell: process.platform === "win32" }, (err, stdout) => {
      if (err) return resolve([]);
      let rows = []; try { const data = JSON.parse(stdout); rows = Array.isArray(data) ? data : data.issues || []; } catch { /* none */ }
      resolve(rows.filter((r) => r && r.id).slice(0, 15).map((r) => ({ id: String(r.id), title: plain(r.title || "").slice(0, 100), status: r.status || "" })));
    });
  });
}

function memoryInstalled(home) {
  const plugins = (json(path.join(home, ".claude", "plugins", "installed_plugins.json")) || {}).plugins || {};
  return Object.keys(plugins).some((id) => id.startsWith("claude-mem"));
}

// What we may put into a chat box: one line a person would type, never more than a short paragraph.
const promptFor = {
  skill: (name) => `/${name} `,
  geminiSkill: (name) => `Use the "${name}" skill for this task: `,
  geminiCommand: (name) => `/${name} `,
  codexSkill: (name) => `Use the "${name}" skill for this task: `,
  bead: (id, title) => `Work on bead ${id}: ${title}. Run \`bd show ${id}\` first for the details.`,
};

function openUrl(scheme, { session, prompt }) {
  const q = new URLSearchParams();
  if (session) q.set("session", session);
  if (prompt) q.set("prompt", String(prompt).slice(0, 2000));
  return `${scheme}://anthropic.claude-code/open?${q}`;
}


// claude-mem keeps a small local web service. Its port is in worker.pid; 37777 is the documented default.
function workerPort(home) {
  const info = json(path.join(home, ".claude-mem", "worker.pid"));
  return info && Number.isInteger(info.port) ? info.port : 37777;
}

async function memory(home, query) {
  const base = `http://127.0.0.1:${workerPort(home)}`;
  const get = async (p) => { const r = await fetch(base + p, { signal: AbortSignal.timeout(4000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
  try {
    const one = (s, n) => plain(s || "").slice(0, n);
    const [obs, sess] = await Promise.all([get("/api/observations?limit=40"), get("/api/sessions?limit=20")]);
    let found = null;
    if (query) found = (await get("/api/search?query=" + encodeURIComponent(query) + "&limit=15")).content.map((c) => c.text || "").join(String.fromCharCode(10)).slice(0, 6000);
    return {
      up: true, url: base + "/", found,
      notes: (obs.items || []).map((o) => ({ id: o.id, type: o.type, title: one(o.title, 120), text: one(o.subtitle || o.narrative, 220), when: o.created_at_epoch })),
      sessions: (sess.sessions || []).map((s) => ({ id: s.content_session_id, title: one(s.summary_title || s.first_prompt, 140), count: s.item_count, when: s.started_at_epoch })),
    };
  } catch { return { up: false, url: base + "/", notes: [], sessions: [], found: null }; }
}

// ---- Finding and installing skills ----
// Names that go to a command line are checked first, so nothing typed or listed can add extra commands.
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const SAFE_REPO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,60}\/[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const exec = (run, cmd, args, opts = {}) => new Promise((resolve, reject) =>
  run(cmd, args, { timeout: 240000, windowsHide: true, shell: process.platform === "win32", maxBuffer: 4000000, ...opts }, (err, stdout, stderr) =>
    err ? reject(new Error(plain((stderr || stdout || err.message).toString()).slice(-300))) : resolve(plain(String(stdout)).slice(-300))));

// Every plugin the marketplaces you already added offer, with whether it is installed.
function claudeCatalog(home) {
  const base = path.join(home, ".claude", "plugins", "marketplaces");
  const have = new Set(Object.keys((json(path.join(home, ".claude", "plugins", "installed_plugins.json")) || {}).plugins || {}));
  const out = [];
  for (const market of dirs(base)) {
    const list = (json(path.join(base, market, ".claude-plugin", "marketplace.json")) || {}).plugins || [];
    for (const p of list) {
      if (!p || !SAFE.test(String(p.name))) continue;
      out.push({ name: p.name, market, description: plain(p.description || "").slice(0, 200), installed: have.has(p.name + "@" + market) });
    }
  }
  return out.sort((a, b) => Number(b.installed) - Number(a.installed) || a.name.localeCompare(b.name));
}

const installerDir = (home) => path.join(home, ".codex", "skills", ".system", "skill-installer", "scripts");

// Codex's own installer script lists the curated skills (it reads GitHub, so this needs the internet).
async function codexCatalog(home, run = cp.execFile) {
  const script = path.join(installerDir(home), "list-skills.py");
  if (!fs.existsSync(script)) return null;
  const raw = await new Promise((resolve, reject) => run("python", [script, "--format", "json"], { timeout: 60000, windowsHide: true, maxBuffer: 4000000 }, (e, o) => (e ? reject(e) : resolve(o))));
  return (JSON.parse(raw) || []).filter((s) => s && SAFE.test(String(s.name))).map((s) => ({ name: s.name, market: "openai/skills", description: "", installed: !!s.installed }));
}

function installClaude(name, market, run = cp.execFile) {
  if (!SAFE.test(name) || !SAFE.test(market)) return Promise.reject(new Error("That plugin name is not allowed."));
  return exec(run, "claude", ["plugin", "install", `${name}@${market}`]);
}

// Accepts "owner/repo", a github.com link (with or without .git, a trailing slash or /tree/...) or git@github.com:owner/repo.
function normalizeRepo(input) {
  let s = String(input || "").trim();
  s = s.replace(/^git@github\.com:/i, "").replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "");
  s = s.split(/[?#]/)[0].replace(/\/(?:tree|blob)\/.*$/, "").replace(/\/+$/, "").replace(/\.git$/i, "");
  return SAFE_REPO.test(s) ? s : null;
}

function addMarketplace(input, run = cp.execFile) {
  const source = normalizeRepo(input);
  if (!source) return Promise.reject(new Error("Use the GitHub form owner/repo, for example garrytan/gstack, or paste the repository link."));
  return exec(run, "claude", ["plugin", "marketplace", "add", source]);
}

// Gemini extensions come from a GitHub repository. Only a checked owner/repo reaches the command line.
function installGeminiExtension(input, run = cp.execFile) {
  const repo = normalizeRepo(input);
  if (!repo) return Promise.reject(new Error("Use the GitHub form owner/repo, for example google-gemini/gemini-cli-security, or paste the repository link."));
  return exec(run, "gemini", ["extensions", "install", `https://github.com/${repo}`, "--consent"]);
}

// The starter list (extension/starter-skills.json) is what a new computer needs to match this one. Every name is checked
// before it reaches a command line, and one failing step never stops the others.
function starterList() {
  const list = json(path.join(__dirname, "starter-skills.json")) || {};
  return {
    marketplaces: (list.marketplaces || []).filter((r) => SAFE_REPO.test(r)),
    plugins: (list.plugins || []).filter((p) => p && SAFE.test(p.name) && SAFE.test(p.market)),
    specKit: list.specKit === true,
    skillFolders: (list.skillFolders || []).filter((f) => f && SAFE.test(f.name) && SAFE_REPO.test(f.repo) && /^[A-Za-z0-9._/-]*$/.test(f.path || "") && !String(f.path || "").includes("..")),
  };
}

// ZingZao's own skills (harness loop, cited research) live in extension/skills. They are copied to the folders Claude Code
// and Gemini read, and refreshed only while the copy still carries our marker, so a skill you edited yourself is left alone.
function installOwnSkills(home) {
  const src = path.join(__dirname, "skills"), out = [];
  for (const name of dirs(src)) {
    const text = fs.readFileSync(path.join(src, name, "SKILL.md"), "utf8");
    for (const base of [".claude", ".agents"]) {
      const to = path.join(home, base, "skills", name);
      let cur = null; try { cur = fs.readFileSync(path.join(to, "SKILL.md"), "utf8"); } catch (_) {}
      if (cur === text || (cur !== null && !cur.includes("zingzao-managed"))) continue;
      fs.mkdirSync(to, { recursive: true });
      fs.writeFileSync(path.join(to, "SKILL.md"), text);
      out.push(base + "/skills/" + name);
    }
  }
  return out;
}

// A skill that lives inside someone's GitHub repository rather than a plugin marketplace: clone shallowly, copy its folder.
async function installSkillFolder(home, f, run = cp.execFile) {
  const targets = [".claude", ".agents"].map((b) => path.join(home, b, "skills", f.name));
  if (targets.every((t) => fs.existsSync(t))) return "already installed";
  const scratch = fs.mkdtempSync(path.join(require("os").tmpdir(), "zing-skill-"));
  try {
    await exec(run, "git", ["clone", "--depth", "1", "https://github.com/" + f.repo + ".git", scratch + path.sep + "r"]);
    const from = path.join(scratch, "r", f.path || "");
    if (!fs.existsSync(path.join(from, "SKILL.md"))) throw new Error("no SKILL.md found at " + f.repo + "/" + (f.path || ""));
    let added = 0;
    for (const to of targets) {
      if (fs.existsSync(to)) continue;
      fs.cpSync(from, to, { recursive: true, filter: (p) => path.basename(p) !== ".git" });
      added++;
    }
    return "copied to " + added + " folder" + (added === 1 ? "" : "s");
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

function haveCommand(name, run = cp.execFile) {
  return new Promise((resolve) => run(name, ["--version"], { timeout: 15000, windowsHide: true, shell: process.platform === "win32" }, (err) => resolve(!err)));
}

// Spec Kit installs per project, but its skills can be listed everywhere: make them once from a scratch project.
async function installSpecKit(home, run = cp.execFile) {
  if (!(await haveCommand("uv", run))) throw new Error("Spec Kit needs uv (https://docs.astral.sh/uv/). Install uv, then try again.");
  if (!(await haveCommand("specify", run))) {
    await exec(run, "uv", ["tool", "install", "specify-cli", "--from", "git+https://github.com/github/spec-kit.git"]);
  }
  const scratch = fs.mkdtempSync(path.join(require("os").tmpdir(), "zing-speckit-"));
  try {
    await exec(run, "specify", ["init", "spk", "--integration", "claude", "--non-interactive", "--ignore-agent-tools"], { cwd: scratch });
    const from = path.join(scratch, "spk", ".claude", "skills");
    const to = path.join(home, ".claude", "skills");
    fs.mkdirSync(to, { recursive: true });
    let added = 0;
    for (const name of dirs(from).filter((n) => /^speckit-[a-z-]+$/.test(n))) {
      if (!fs.existsSync(path.join(to, name))) { fs.cpSync(path.join(from, name), path.join(to, name), { recursive: true }); added++; }
    }
    return `${added} Spec Kit skills added`;
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

async function installStarter(home, onStep = () => {}, run = cp.execFile) {
  const list = starterList();
  const have = new Set(Object.keys((json(path.join(home, ".claude", "plugins", "installed_plugins.json")) || {}).plugins || {}));
  const results = [];
  const step = async (label, fn) => {
    onStep(label);
    try { results.push({ label, ok: true, note: await fn() }); } catch (err) { results.push({ label, ok: false, note: String(err.message || err).slice(0, 200) }); }
  };
  for (const repo of list.marketplaces) await step(`Marketplace ${repo}`, () => addMarketplace(repo, run));
  for (const p of list.plugins) {
    if (have.has(`${p.name}@${p.market}`)) { results.push({ label: `Plugin ${p.name}`, ok: true, note: "already installed" }); continue; }
    await step(`Plugin ${p.name}`, () => installClaude(p.name, p.market, run));
  }
  if (list.specKit) await step("Spec Kit", () => installSpecKit(home, run));
  for (const f of list.skillFolders) await step("Skill " + f.name, () => installSkillFolder(home, f, run));
  await step("ZingZao skills", async () => { const done = installOwnSkills(home); return done.length ? "wrote " + done.length + " copies" : "up to date"; });
  return results;
}

function installCodex(name, home, run = cp.execFile) {
  if (!SAFE.test(name)) return Promise.reject(new Error("That skill name is not allowed."));
  return exec(run, "python", [path.join(installerDir(home), "install-skill-from-github.py"), "--repo", "openai/skills", "--path", `skills/.curated/${name}`], { shell: false });
}

async function snapshot(home, cwd) {
  return { skills: listSkills(home, cwd), codexSkills: listCodexSkills(home, cwd), geminiSkills: listGeminiSkills(home, cwd), mcp: listMcp(home, cwd), chats: listChats(home, cwd), beads: await listBeads(cwd), memory: memoryInstalled(home) };
}

module.exports = { installOwnSkills, installSkillFolder, normalizeRepo, claudeCatalog, codexCatalog, installClaude, installCodex, addMarketplace, listCodexSkills, listGeminiSkills, installGeminiExtension, starterList, installStarter, workerPort, memory, projectKey, listSkills, listMcp, listChats, listBeads, memoryInstalled, promptFor, openUrl, snapshot, describeServer };
