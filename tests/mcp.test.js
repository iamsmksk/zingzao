const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");
const ps = require("../extension/mcp/projectsearch");

function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "zz-ps-"));
  const put = (rel, text) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  put("shop/cart.py", "def total_price(items):\n    return sum(i.price for i in items)\n");
  put("shop/loading_methods.py", "def agreedLoadingMethods(info):\n    return info.methods\n");
  put("notes.md", "Remember to check the kiln schedule.\n");
  put("node_modules/lib/index.js", "total_price hidden in node_modules\n");
  put(".env", "API_KEY=SECRET123\n");
  put("secrets.txt", "SECRET456\n");
  return root;
}

test("tokens split snake_case and camelCase and keep the whole word", () => {
  assert.deepStrictEqual(ps.tokens("agreedLoadingMethods").sort(), ["agreed", "agreedloadingmethods", "loading", "methods"]);
  assert.ok(ps.tokens("total_price").includes("total") && ps.tokens("total_price").includes("price"));
});

test("search finds the right file and skips node_modules, .env and secrets files", () => {
  const ix = ps.buildIndex(project());
  const hit = ps.search(ix, "total price")[0];
  assert.strictEqual(hit.file, "shop/cart.py");
  assert.strictEqual(ps.search(ix, "loading methods")[0].file, "shop/loading_methods.py");
  assert.ok(!ix.chunks.some((c) => /node_modules|\.env|secrets/.test(c.file)));
  assert.ok(!ix.chunks.some((c) => c.file === "bundle.js"));
  assert.deepStrictEqual(ps.search(ix, "SECRET123"), []);
  assert.deepStrictEqual(ps.search(ix, "zzzznothing"), []);
});

test("reading a file stays inside the project", () => {
  const root = project();
  assert.match(ps.readFileRange(root, "shop/cart.py", 1, 1), /1: def total_price/);
  assert.throws(() => ps.readFileRange(root, "../outside.txt"), /outside/);
  assert.throws(() => ps.readFileRange(root, path.join(os.tmpdir(), "x.txt")), /outside/);
  assert.throws(() => ps.readFileRange(root, ".env"), /secrets/);
});

test("the server speaks MCP over stdio: initialize, list tools, call a tool", async () => {
  const root = project();
  const child = cp.spawn(process.execPath, [path.join(__dirname, "..", "extension", "mcp", "projectsearch.js"), root]);
  const replies = [];
  let buf = "";
  child.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { replies.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
  const send = (o) => child.stdin.write(JSON.stringify(o) + "\n");
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "search_project", arguments: { query: "kiln schedule" } } });
  send({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "read_project_file", arguments: { path: "../x" } } });
  for (let i = 0; i < 100 && replies.length < 4; i++) await new Promise((r) => setTimeout(r, 50));
  child.kill();
  const by = (id) => replies.find((r) => r.id === id);
  assert.strictEqual(replies.length, 4); // the notification got no reply
  assert.strictEqual(by(1).result.protocolVersion, "2025-03-26");
  assert.deepStrictEqual(by(2).result.tools.map((t) => t.name), ["search_project", "read_project_file", "project_overview"]);
  assert.match(by(3).result.content[0].text, /notes\.md:1/);
  assert.strictEqual(by(4).result.isError, true);
});

const connect = require("../extension/connect");

test("connecting adds one entry to .mcp.json and Codex config and keeps everything else", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "zz-home-"));
  const proj = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "zz-p-")), "My Shop");
  fs.mkdirSync(proj);
  fs.writeFileSync(path.join(proj, ".mcp.json"), JSON.stringify({ mcpServers: { other: { command: "x" } }, keep: 1 }));
  fs.mkdirSync(path.join(home, ".codex"));
  fs.writeFileSync(path.join(home, ".codex", "config.toml"), 'model = "x"\n\n[mcp_servers.docs]\ncommand = "d"\n');
  const ext = path.join(__dirname, "..", "extension");
  const r = connect.connect({ extensionDir: ext, project: proj, home });
  assert.strictEqual(r.name, "zingzao-my-shop");
  const j = JSON.parse(fs.readFileSync(path.join(proj, ".mcp.json"), "utf8"));
  assert.deepStrictEqual(Object.keys(j.mcpServers).sort(), ["other", "zingzao-my-shop"]);
  assert.strictEqual(j.keep, 1);
  const toml = fs.readFileSync(path.join(home, ".codex", "config.toml"), "utf8");
  assert.ok(toml.includes('model = "x"') && toml.includes("[mcp_servers.docs]") && toml.includes("[mcp_servers.zingzao-my-shop]"));
  assert.ok(fs.existsSync(path.join(home, ".zingzao", "projectsearch.js")));
  connect.connect({ extensionDir: ext, project: proj, home }); // second time changes nothing more
  assert.strictEqual((fs.readFileSync(path.join(home, ".codex", "config.toml"), "utf8").match(/zingzao-my-shop\]/g) || []).length, 1);
});

test("a broken .mcp.json is left alone", () => {
  assert.throws(() => connect.mergeMcpJson("{nope", "a", {}), /left it alone/);
  assert.throws(() => connect.mergeToml("", "a", "node", ["it's"]), /cannot hold/);
});

test("connect also registers the project search server for Gemini and keeps other settings", () => {
  const fs = require("fs"), os = require("os"), path = require("path");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cg-home-"));
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), "cg-proj-"));
  fs.mkdirSync(path.join(proj, ".gemini"));
  fs.writeFileSync(path.join(proj, ".gemini", "settings.json"), JSON.stringify({ theme: "dark" }));
  require("../extension/connect").connect({ extensionDir: path.resolve(__dirname, "..", "extension"), project: proj, home });
  const saved = JSON.parse(fs.readFileSync(path.join(proj, ".gemini", "settings.json"), "utf8"));
  assert.equal(saved.theme, "dark");
  assert.ok(Object.keys(saved.mcpServers).some((k) => k.startsWith("zingzao-")));
});
