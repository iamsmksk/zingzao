// MCP servers from the hub: add one to a project, remove it, and let agents use it on one task.
// An MCP server is a program that runs on this computer with the person's own rights, outside the test sandbox. So nothing runs unless the person
// approved that exact command here. The approval is kept in the ZingZao folder (outside any project) as a fingerprint, so a project folder cannot bring its own.
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { writeFile } = require("./safewrite");

const NAME = /^[A-Za-z0-9_-]{1,40}$/;
const MAX_PER_TASK = 4;

// A short list of well-known servers. Each needs Node (npx) or uv (uvx) installed. Checked by hand; the package names are the maker's own.
const CATALOG = [
  { id: "context7", about: "Looks up the current documentation of a library, so agents stop guessing old APIs.", needs: "node", cmd: ["npx", "-y", "@upstash/context7-mcp"] },
  { id: "sequential-thinking", about: "Lets an agent work through a hard problem in written steps before it answers.", needs: "node", cmd: ["npx", "-y", "@modelcontextprotocol/server-sequential-thinking"] },
  { id: "fetch", about: "Reads a web page and gives the agent its text.", needs: "uv", cmd: ["uvx", "mcp-server-fetch"] },
  { id: "memory", about: "A small notebook the agents can write to and read from (a file on this computer).", needs: "node", cmd: ["npx", "-y", "@modelcontextprotocol/server-memory"] },
  { id: "codegraph", about: "A map of your code (who calls what, what a change would break), kept on this computer. Index the project first: npx -y @colbymchenry/codegraph init --local-only. Anonymous usage stats are switched off here.", needs: "node", cmd: ["npx", "-y", "@colbymchenry/codegraph", "serve", "--mcp", "--no-telemetry"] },
  { id: "playwright", about: "Opens a real browser to click through a page. Heavier, and it browses the web.", needs: "node", cmd: ["npx", "@playwright/mcp@latest"] },
];

// On Windows an npx server must be started through cmd /c, or Claude Code cannot launch it.
function launcher(cmd, platform = process.platform) {
  return platform === "win32" && ["npx", "npm"].includes(cmd[0]) ? { command: "cmd", args: ["/c", ...cmd] } : { command: cmd[0], args: cmd.slice(1) };
}

function parseLine(text) {
  const out = []; let cur = "", q = false, any = false;
  for (const ch of String(text)) {
    if (ch === '"') { q = !q; any = true; }
    else if (/\s/.test(ch) && !q) { if (cur || any) out.push(cur); cur = ""; any = false; }
    else cur += ch;
  }
  if (q) throw new Error("A quote was not closed.");
  if (cur || any) out.push(cur);
  return out;
}

// What the person typed for a server they add themselves: a web address, or a command line. Never a shell line: no pipes, no &&.
function fromText(text, platform = process.platform) {
  const t = String(text || "").trim();
  if (!t || t.length > 400 || /[\r\n]/.test(t)) throw new Error("Write one line, up to 400 letters.");
  if (/^https:\/\/\S+$/.test(t)) return { type: "http", url: t };
  if (/^http:\/\//i.test(t)) throw new Error("Use an https:// address.");
  if (/[|&;<>`$]/.test(t)) throw new Error("Write the command as it would start the server, with no pipes, && or other shell symbols.");
  const cmd = parseLine(t);
  if (!cmd.length || !cmd[0]) throw new Error("Write the command that starts the server.");
  return { type: "stdio", ...launcher(cmd, platform), env: {} };
}

const projectFile = (root) => path.join(root, ".mcp.json");
function readJson(file) { try { const v = JSON.parse(fs.readFileSync(file, "utf8")); return v && typeof v === "object" ? v : null; } catch (_) { return null; } }

// Every server Claude Code knows here, with its full definition (the hub's own list never shows secrets; this one is for running them).
function definitions(home, root) {
  const found = new Map();
  const take = (servers, where, file) => { for (const [name, def] of Object.entries(servers && typeof servers === "object" ? servers : {})) if (NAME.test(name) && def && typeof def === "object" && !found.has(name)) found.set(name, { name, where, file, def }); };
  if (root) take((readJson(projectFile(root)) || {}).mcpServers, "this project (.mcp.json)", projectFile(root));
  const claude = readJson(path.join(home, ".claude.json")) || {};
  if (root && claude.projects) { const mine = Object.entries(claude.projects).find(([p]) => path.resolve(p).toLowerCase() === path.resolve(root).toLowerCase()); if (mine) take(mine[1].mcpServers, "Claude, this project", path.join(home, ".claude.json")); }
  take(claude.mcpServers, "Claude, all projects", path.join(home, ".claude.json"));
  return [...found.values()];
}

// What the person sees before approving: the command or the address, never the secret values.
function describe(def) {
  if (def.url) return String(def.url);
  return [def.command, ...(Array.isArray(def.args) ? def.args : [])].filter((x) => typeof x === "string").join(" ");
}
const fingerprint = (def) => crypto.createHash("sha256").update(JSON.stringify({
  type: def.type || (def.url ? "http" : "stdio"), command: def.command || "", args: Array.isArray(def.args) ? def.args : [], url: def.url || "", env: Object.keys(def.env || {}).sort(),
})).digest("hex").slice(0, 24);

const approvalsFile = (home) => path.join(home || os.homedir(), ".zingzao", "approved-mcp.json");
function approvals(home) { const d = readJson(approvalsFile(home)); return d && Array.isArray(d.approved) ? d.approved : []; }
function approve(home, def) {
  const f = fingerprint(def), list = approvals(home);
  if (list.includes(f)) return;
  fs.mkdirSync(path.dirname(approvalsFile(home)), { recursive: true });
  writeFile(approvalsFile(home), JSON.stringify({ approved: [...list, f].slice(-200) }));
}
const isApproved = (home, def) => approvals(home).includes(fingerprint(def));

// Adds a server to the project's own .mcp.json. Refuses a name that is taken, and never touches the person's other files.
function add(root, name, def) {
  if (!NAME.test(String(name))) throw new Error("Use letters, numbers, - and _ for the name (up to 40).");
  const file = projectFile(root), cur = readJson(file) || {};
  const servers = cur.mcpServers && typeof cur.mcpServers === "object" ? cur.mcpServers : {};
  if (servers[name]) throw new Error("This project already has a server called " + name + ".");
  writeFile(file, JSON.stringify({ ...cur, mcpServers: { ...servers, [name]: def } }, null, 2) + "\n");
}
function remove(root, name) {
  const file = projectFile(root), cur = readJson(file);
  if (!cur || !cur.mcpServers || !cur.mcpServers[name]) throw new Error("This project's .mcp.json has no server called " + String(name).slice(0, 40) + ".");
  const { [name]: _gone, ...rest } = cur.mcpServers;
  writeFile(file, JSON.stringify({ ...cur, mcpServers: rest }, null, 2) + "\n");
}

// The config a run hands to Claude Code. Every chosen server must exist and be approved as it is now (a changed command needs approval again).
function forRun(home, root, names) {
  const want = [...new Set(Array.isArray(names) ? names : [])];
  if (want.length > MAX_PER_TASK) throw new Error("A task can use up to " + MAX_PER_TASK + " MCP servers.");
  const have = new Map(definitions(home, root).map((d) => [d.name, d]));
  const mcpServers = {};
  for (const n of want) {
    const d = have.get(n);
    if (!NAME.test(String(n)) || !d) throw new Error("The MCP server " + String(n).slice(0, 40) + " chosen for this task is no longer installed. Pick another one in the task's Details, or clear it.");
    if (!isApproved(home, d.def)) throw new Error("The MCP server " + n + " has changed or was never approved on this computer. Open the task's Details and tick it again to approve it.");
    mcpServers[n] = d.def;
  }
  return { mcpServers };
}

// ---- from a GitHub link
// Only public files from raw.githubusercontent.com are read, for a repository name that passed the same check the skills installer uses.
async function fetchRaw(url) {
  if (!/^https:\/\/raw\.githubusercontent\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/HEAD\/[A-Za-z0-9_.\/-]+$/.test(url)) throw new Error("Not a GitHub file address.");
  const res = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "follow" });
  if (!res.ok) throw new Error("not found (" + res.status + ")");
  return (await res.text()).slice(0, 400000);
}

// The first server that a README's JSON example shows, in Claude Code's, VS Code's or Cursor's shape. Secret values are blanked: only their names are kept.
function fromReadme(text) { return allFromReadme(text)[0] || null; }
// Every server a README's JSON examples show (a repository that lists many servers).
function allFromReadme(text) {
  const out = [];
  for (const m of String(text || "").matchAll(/```(?:json|jsonc|json5)?[^\n]*\n([\s\S]*?)```/g)) {
    let obj; try { obj = JSON.parse(m[1]); } catch (_) { continue; }
    const servers = obj && (obj.mcpServers || obj.servers || (obj.mcp && obj.mcp.servers));
    if (!servers || typeof servers !== "object") continue;
    for (const [name, d] of Object.entries(servers)) {
      if (!d || typeof d !== "object") continue;
      const env = Object.fromEntries(Object.keys(d.env && typeof d.env === "object" ? d.env : {}).map((k) => [k, ""]));
      if (typeof d.url === "string" && /^https:\/\//.test(d.url)) out.push({ name, def: { type: d.type === "sse" ? "sse" : "http", url: d.url } });
      else if (typeof d.command === "string" && d.command && !/[|&;<>`$\r\n]/.test(d.command) && (d.args === undefined || (Array.isArray(d.args) && d.args.every((x) => typeof x === "string")))) out.push({ name, def: { type: "stdio", command: d.command, args: d.args || [], env } });
    }
  }
  return out.filter((x, i) => out.findIndex((y) => y.name === x.name) === i).slice(0, 60);
}

// ---- sources: GitHub repositories the person added, like a skills marketplace. Only the repository name is kept.
const sourcesFile = (home) => path.join(home || os.homedir(), ".zingzao", "mcp-sources.json");
function sources(home) { const d = readJson(sourcesFile(home)); return d && Array.isArray(d.repos) ? d.repos.filter((r) => typeof r === "string" && require("./hub").normalizeRepo(r) === r) : []; }
function addSource(home, input) {
  const repo = require("./hub").normalizeRepo(input);
  if (!repo) throw new Error("Paste a GitHub link, or write it as owner/repo, for example upstash/context7.");
  const list = sources(home);
  if (list.includes(repo)) throw new Error(repo + " is already in your list of sources.");
  if (list.length >= 20) throw new Error("You can keep up to 20 sources. Remove one first.");
  fs.mkdirSync(path.dirname(sourcesFile(home)), { recursive: true });
  writeFile(sourcesFile(home), JSON.stringify({ repos: [...list, repo] }));
  return repo;
}
function removeSource(home, repo) {
  const list = sources(home);
  if (!list.includes(repo)) throw new Error("That source is not in your list.");
  writeFile(sourcesFile(home), JSON.stringify({ repos: list.filter((r) => r !== repo) }));
}
// The servers one source offers: the README's examples, or a .mcp.json / mcp.json / servers.json file at its top.
async function listSource(repo, fetchText = fetchRaw) {
  const norm = require("./hub").normalizeRepo(repo);
  if (!norm) throw new Error("Not a GitHub repository name.");
  const base = "https://raw.githubusercontent.com/" + norm + "/HEAD/";
  const get = (f) => fetchText(base + f).catch(() => "");
  const found = [];
  for (const f of [".mcp.json", "mcp.json", "servers.json"]) {
    let j = null; try { j = JSON.parse(await get(f)); } catch (_) {}
    if (j) found.push(...allFromReadme("```json\n" + JSON.stringify(j && !j.mcpServers && !j.servers ? { mcpServers: j } : j) + "\n```"));
  }
  found.push(...allFromReadme((await get("README.md")) || (await get("readme.md"))));
  const seen = new Set();
  return found.map((x) => ({ ...x, name: cleanName(x.name), def: x.def.type === "stdio" ? { ...x.def, ...launcherFor(x.def) } : x.def })).filter((x) => !seen.has(x.name) && seen.add(x.name));
}

function cleanName(raw) { const n = String(raw || "").toLowerCase().replace(/^mcp[-_]server[-_]|[-_]mcp$|^mcp[-_]/g, "").replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40); return n || "server"; }

async function fromGithub(input, fetchText = fetchRaw) {
  const repo = require("./hub").normalizeRepo(input);
  if (!repo) throw new Error("Paste a GitHub link, or write it as owner/repo, for example upstash/context7.");
  const base = "https://raw.githubusercontent.com/" + repo + "/HEAD/";
  const get = (f) => fetchText(base + f).catch(() => "");
  const readme = (await get("README.md")) || (await get("readme.md"));
  const hit = fromReadme(readme);
  if (hit) return { repo, name: cleanName(hit.name === "mcp" || hit.name === "server" ? repo.split("/")[1] : hit.name), def: hit.def.type === "stdio" ? { ...hit.def, ...launcherFor(hit.def) } : hit.def, source: "the README's own example" };
  let pkg = null; try { pkg = JSON.parse(await get("package.json")); } catch (_) {}
  if (pkg && typeof pkg.name === "string" && pkg.bin && /^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(pkg.name)) return { repo, name: cleanName(pkg.name.split("/").pop()), def: { type: "stdio", ...launcher(["npx", "-y", pkg.name]), env: {} }, source: "its package.json (a Node program)" };
  const py = await get("pyproject.toml"), pm = /^\[project\][^[]*?^name\s*=\s*"([A-Za-z0-9._-]+)"/ms.exec(py);
  if (pm) return { repo, name: cleanName(pm[1]), def: { type: "stdio", ...launcher(["uvx", pm[1]]), env: {} }, source: "its pyproject.toml (a Python program)" };
  throw new Error("I could not find how to start a server in " + repo + ". Open its page, find the command it says to use, and add it with \"Type a command\".");
}
// A README may say "npx" on its own; on Windows that has to go through cmd /c.
function launcherFor(def) { return def.command === "npx" || def.command === "npm" ? launcher([def.command, ...(def.args || [])]) : {}; }

const have = (exe) => { const ext = process.platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""]; return (process.env.PATH || "").split(path.delimiter).some((d) => ext.some((e) => { try { return fs.statSync(path.join(d, exe + e)).isFile(); } catch (_) { return false; } })); };
const catalog = () => CATALOG.map((c) => ({ id: c.id, about: c.about, needs: c.needs, ready: have(c.needs === "uv" ? "uvx" : "npx"), line: c.cmd.join(" ") }));
const catalogDef = (id) => { const c = CATALOG.find((x) => x.id === id); if (!c) throw new Error("That server is not in the list."); return { type: "stdio", ...launcher(c.cmd), env: {} }; };

module.exports = { sources, addSource, removeSource, listSource, allFromReadme, fromGithub, fromReadme, cleanName, NAME, MAX_PER_TASK, CATALOG, catalog, catalogDef, launcher, fromText, definitions, describe, fingerprint, approve, isApproved, add, remove, forRun };
