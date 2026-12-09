#!/usr/bin/env node
// ZingZao project search: a small MCP server (no packages needed) that lets Claude Code, Codex or any MCP client
// search the text files of one folder. It ranks by word match (BM25), not by AI embeddings, so it needs no model,
// no download and nothing leaves your computer. It only reads files inside the folder it was started for.
const fs = require("fs");
const path = require("path");

const SKIP_DIRS = new Set([".git", "node_modules", "__pycache__", ".venv", "venv", "dist", "build", ".idea", ".next", "target", ".mypy_cache", ".pytest_cache", ".beads"]);
const TEXT = new Set([".py", ".js", ".ts", ".tsx", ".jsx", ".json", ".md", ".txt", ".toml", ".yaml", ".yml", ".html", ".css", ".java", ".c", ".h", ".cpp", ".cs", ".go", ".rs", ".rb", ".php", ".sh", ".bat", ".ps1", ".sql", ".csv", ".ini", ".cfg", ".rst", ".tex"]);
const LIMITS = { files: 12000, fileBytes: 300000, chunkLines: 40, results: 8 };
const SECRET_NAME = /(^|[\\/])(\.env[^\\/]*|.*\.(pem|key|pfx|p12)|id_rsa[^\\/]*|credentials[^\\/]*|secrets?[^\\/]*)$/i;

// "loadingMethods", "loading_methods" and "LOADING-METHODS" all become loading + methods, and the whole word is kept too.
function tokens(text) {
  const out = [];
  for (const word of String(text).match(/[A-Za-z0-9_]+/g) || []) {
    const lower = word.toLowerCase();
    if (lower.length > 1) out.push(lower);
    const parts = word.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[_\s]+/).map((p) => p.toLowerCase()).filter((p) => p.length > 1);
    if (parts.length > 1) out.push(...parts);
  }
  return out;
}

function listFiles(root) {
  const found = [];
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (found.length >= LIMITS.files) return;
      const full = path.join(dir, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full); continue; }
      if (!e.isFile() || !TEXT.has(path.extname(e.name).toLowerCase()) || SECRET_NAME.test(full)) continue;
      found.push(full);
    }
  };
  walk(root);
  return found;
}

function buildIndex(root) {
  const chunks = [];
  for (const file of listFiles(root)) {
    let text;
    try { if (fs.statSync(file).size > LIMITS.fileBytes) continue; text = fs.readFileSync(file, "utf8"); } catch { continue; }
    if (text.includes("\u0000")) continue;
    if (/\.min\.(js|css)$/i.test(file) || text.split("\n").some((l) => l.length > 1500)) continue; // minified or generated: no use to a person or an agent
    const lines = text.split(/\r?\n/);
    for (let start = 0; start < lines.length; start += LIMITS.chunkLines) {
      const body = lines.slice(start, start + LIMITS.chunkLines).join("\n");
      if (!body.trim()) continue;
      const rel = path.relative(root, file).split(path.sep).join("/");
      const toks = tokens(rel + " " + body);
      const tf = new Map();
      for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
      chunks.push({ file: rel, line: start + 1, end: Math.min(lines.length, start + LIMITS.chunkLines), body, tf, len: toks.length });
    }
  }
  const df = new Map();
  for (const c of chunks) for (const t of c.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const avg = chunks.reduce((s, c) => s + c.len, 0) / (chunks.length || 1);
  return { root, chunks, df, avg, files: new Set(chunks.map((c) => c.file)).size };
}

function search(index, query, limit = LIMITS.results) {
  const words = [...new Set(tokens(query))];
  const n = index.chunks.length;
  const scored = [];
  for (const c of index.chunks) {
    let score = 0;
    for (const w of words) {
      const f = c.tf.get(w);
      if (!f) continue;
      const idf = Math.log(1 + (n - index.df.get(w) + 0.5) / (index.df.get(w) + 0.5));
      score += idf * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (c.len / index.avg))));
    }
    if (score > 0) scored.push({ c, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, Math.min(Math.max(1, limit | 0), 20))
    .map(({ c, score }) => ({ file: c.file, line: c.line, end: c.end, score: Math.round(score * 100) / 100, text: c.body.length > 1800 ? c.body.slice(0, 1800) + "\n..." : c.body }));
}

// Read part of one file, but never outside the folder (no "..", no absolute paths, no links out).
function readFileRange(root, rel, from = 1, to = from + 79) {
  const full = path.resolve(root, String(rel));
  const inside = path.relative(root, full);
  if (!inside || inside.startsWith("..") || path.isAbsolute(inside)) throw new Error("That path is outside the project.");
  if (SECRET_NAME.test(full)) throw new Error("That file may hold secrets, so it is not served.");
  if (fs.realpathSync(full).toLowerCase().indexOf(fs.realpathSync(root).toLowerCase()) !== 0) throw new Error("That path is outside the project.");
  if (fs.statSync(full).size > LIMITS.fileBytes) throw new Error("That file is too large to read here.");
  const lines = fs.readFileSync(full, "utf8").split(/\r?\n/);
  const a = Math.max(1, from | 0), b = Math.min(lines.length, Math.max(a, to | 0), a + 199);
  return `${inside.split(path.sep).join("/")} lines ${a}-${b} of ${lines.length}\n` + lines.slice(a - 1, b).map((l, i) => `${a + i}: ${l}`).join("\n");
}

const TOOLS = [
  { name: "search_project", description: "Search the text and code files of this project and return the best matching snippets with file and line numbers. Use words that appear in the code or notes.", inputSchema: { type: "object", properties: { query: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 20 } }, required: ["query"] } },
  { name: "read_project_file", description: "Read a line range (at most 200 lines) from one file of this project, by path relative to the project folder.", inputSchema: { type: "object", properties: { path: { type: "string" }, from: { type: "integer", minimum: 1 }, to: { type: "integer", minimum: 1 } }, required: ["path"] } },
  { name: "project_overview", description: "How many files were indexed and the folders they are in.", inputSchema: { type: "object", properties: {} } },
];

function handle(state, msg) {
  const reply = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id: msg.id, error: { code, message } });
  if (msg.id === undefined) return null; // notifications get no reply
  switch (msg.method) {
    case "initialize": return reply({ protocolVersion: (msg.params && msg.params.protocolVersion) || "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "zingzao-project-search", version: "1.0.0" } });
    case "ping": return reply({});
    case "tools/list": return reply({ tools: TOOLS });
    case "tools/call": {
      const { name, arguments: args = {} } = msg.params || {};
      const text = (t) => reply({ content: [{ type: "text", text: t }] });
      try {
        if (name === "search_project") {
          if (typeof args.query !== "string" || !args.query.trim()) return reply({ isError: true, content: [{ type: "text", text: "Give a query." }] });
          const hits = search(state.index(), args.query, args.limit);
          return text(hits.length ? hits.map((h) => `${h.file}:${h.line}-${h.end} (score ${h.score})\n${h.text}`).join("\n\n---\n\n") : "No matches. Try other words from the code.");
        }
        if (name === "read_project_file") return text(readFileRange(state.root, args.path, args.from, args.to));
        if (name === "project_overview") {
          const ix = state.index();
          const dirs = {}; for (const f of ix.chunks.map((c) => c.file)) { const d = f.includes("/") ? f.split("/")[0] : "."; dirs[d] = (dirs[d] || 0) + 1; }
          return text(`${ix.files} files indexed under ${ix.root}\nTop folders (chunks): ${Object.entries(dirs).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([d, c]) => `${d} ${c}`).join(", ")}`);
        }
        return fail(-32602, "Unknown tool: " + name);
      } catch (err) {
        return reply({ isError: true, content: [{ type: "text", text: String(err.message || err) }] });
      }
    }
    default: return fail(-32601, "Method not found: " + msg.method);
  }
}

function serve(root, input = process.stdin, output = process.stdout) {
  const dir = path.resolve(root);
  let cached = null, built = 0;
  // Rebuilt at most once a minute, so edits show up without re-reading every file on every question.
  const state = { root: dir, index: () => { if (!cached || Date.now() - built > 60000) { cached = buildIndex(dir); built = Date.now(); } return cached; } };
  let buf = "";
  input.setEncoding("utf8");
  input.on("data", (chunk) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
      if (!line) continue;
      let msg; try { msg = JSON.parse(line); } catch { output.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n"); continue; }
      const out = handle(state, msg);
      if (out) output.write(JSON.stringify(out) + "\n");
    }
  });
}

module.exports = { tokens, buildIndex, search, readFileRange, handle, serve };

if (require.main === module) {
  const root = process.argv[2];
  if (!root || !fs.existsSync(root)) { process.stderr.write("Usage: node projectsearch.js <project folder>\n"); process.exit(2); }
  serve(root);
}
