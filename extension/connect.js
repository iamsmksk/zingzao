// Registering the project search server with Claude Code (the project's .mcp.json), Codex (~/.codex/config.toml) and Gemini (.gemini/settings.json).
// Both edits only add one named entry and leave everything else as it was.
const fs = require("fs");
const os = require("os");
const path = require("path");

const slug = (dir) => "zingzao-" + (path.basename(dir).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project");

// Returns the new .mcp.json text, or throws if the file is not JSON we can safely extend.
function mergeMcpJson(text, name, entry) {
  let data = {};
  if (text && text.trim()) {
    try { data = JSON.parse(text); } catch { throw new Error(".mcp.json is not valid JSON, so I left it alone."); }
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error(".mcp.json has an unexpected shape, so I left it alone.");
  }
  data.mcpServers = { ...(data.mcpServers || {}), [name]: entry };
  return JSON.stringify(data, null, 2) + "\n";
}

// TOML literal strings ('...') take backslashes as they are, so Windows paths need no escaping.
function mergeToml(text, name, command, args) {
  for (const v of [command, ...args]) if (/['\r\n]/.test(v)) throw new Error("That path has a character Codex's config cannot hold safely.");
  const header = `[mcp_servers.${name}]`;
  if ((text || "").split(/\r?\n/).some((l) => l.trim() === header)) return null; // already there
  const block = `${header}\ncommand = '${command}'\nargs = [${args.map((a) => `'${a}'`).join(", ")}]\n`;
  return (text && !text.endsWith("\n") ? text + "\n" : text || "") + (text ? "\n" : "") + block;
}

// The server is copied to a fixed place so the entries keep working after the extension updates.
function installServer(extensionDir, home = os.homedir()) {
  const target = path.join(home, ".zingzao", "projectsearch.js");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(extensionDir, "mcp", "projectsearch.js"), target);
  return target;
}

function connect({ extensionDir, project, home = os.homedir(), claude = true, codex = true, gemini = true }) {
  const script = installServer(extensionDir, home);
  const name = slug(project);
  const done = [];
  if (claude) {
    const file = path.join(project, ".mcp.json");
    const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    fs.writeFileSync(file, mergeMcpJson(before, name, { command: "node", args: [script, project] }));
    done.push(`Claude Code: ${file}`);
  }
  if (codex) {
    const file = path.join(home, ".codex", "config.toml");
    const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    const after = mergeToml(before, name, "node", [script, project]);
    if (after !== null) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, after); }
    done.push(`Codex: ${file}${after === null ? " (already connected)" : ""}`);
  }
  if (gemini) {
    // Gemini reads the same mcpServers shape from the project's .gemini/settings.json. Other settings in the file are kept.
    const file = path.join(project, ".gemini", "settings.json");
    const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, mergeMcpJson(before, name, { command: "node", args: [script, project] }));
    done.push(`Gemini: ${file}`);
  }
  return { name, script, done };
}

module.exports = { slug, mergeMcpJson, mergeToml, installServer, connect };
