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
    return [{ name: prefix + (info.name || name), description: info.description || "", source }];
  });
}

function listSkills(home, cwd) {
  const found = [
    ...skillsIn(path.join(home, ".claude", "skills"), "your skills"),
    ...(cwd ? skillsIn(path.join(cwd, ".claude", "skills"), "this project") : []),
  ];
  const plugins = (json(path.join(home, ".claude", "plugins", "installed_plugins.json")) || {}).plugins || {};
  for (const [id, installs] of Object.entries(plugins)) {
    const plugin = id.split("@")[0];
    for (const install of [].concat(installs).slice(0, 1)) {
      if (install && install.installPath) found.push(...skillsIn(path.join(install.installPath, "skills"), plugin, plugin + ":"));
    }
  }
  const seen = new Set();
  return found.filter((s) => !seen.has(s.name) && seen.add(s.name)).slice(0, 400);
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

const listChats = (home, cwd) => (cwd ? [...claudeChats(home, cwd), ...codexChats(home, cwd)] : []);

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

async function snapshot(home, cwd) {
  return { skills: listSkills(home, cwd), codexSkills: listCodexSkills(home, cwd), mcp: listMcp(home, cwd), chats: listChats(home, cwd), beads: await listBeads(cwd), memory: memoryInstalled(home) };
}

module.exports = { listCodexSkills, workerPort, memory, projectKey, listSkills, listMcp, listChats, listBeads, memoryInstalled, promptFor, openUrl, snapshot, describeServer };
