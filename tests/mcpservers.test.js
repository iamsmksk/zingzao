// MCP servers from the hub: adding, removing, approving, finding one from a GitHub link, and what a run is handed.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const mcp = require("../extension/mcpservers");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "mcp-"));
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

test("the list only holds servers that start with a plain command, and Windows gets the cmd /c wrapper for npx", () => {
  assert.ok(mcp.CATALOG.length >= 4);
  for (const c of mcp.CATALOG) {
    assert.match(c.id, mcp.NAME);
    assert.ok(["npx", "uvx"].includes(c.cmd[0]), c.id);
    assert.ok(c.about.length > 10);
    for (const part of c.cmd) assert.ok(!/[|&;<>`$\s]/.test(part), c.id + ": " + part);
  }
  assert.deepStrictEqual(mcp.launcher(["npx", "-y", "x"], "win32"), { command: "cmd", args: ["/c", "npx", "-y", "x"] });
  assert.deepStrictEqual(mcp.launcher(["npx", "-y", "x"], "linux"), { command: "npx", args: ["-y", "x"] });
  assert.deepStrictEqual(mcp.launcher(["uvx", "x"], "win32"), { command: "uvx", args: ["x"] });
  assert.strictEqual(mcp.catalog().length, mcp.CATALOG.length);
  assert.strictEqual(typeof mcp.catalog()[0].ready, "boolean");
});

test("what you type becomes a server: an https address or a plain command, and nothing that looks like a shell line", () => {
  assert.deepStrictEqual(mcp.fromText("https://mcp.example.com/mcp"), { type: "http", url: "https://mcp.example.com/mcp" });
  assert.deepStrictEqual(mcp.fromText('uvx my-server --dir "C:\\My Files"', "linux"), { type: "stdio", command: "uvx", args: ["my-server", "--dir", "C:\\My Files"], env: {} });
  assert.strictEqual(mcp.fromText("npx -y thing", "win32").command, "cmd");
  assert.throws(() => mcp.fromText("http://insecure.example.com"), /https/);
  assert.throws(() => mcp.fromText("npx x && del y"), /shell symbols/);
  assert.throws(() => mcp.fromText("npx x | tee"), /shell symbols/);
  assert.throws(() => mcp.fromText(""), /one line/);
  assert.throws(() => mcp.fromText("a\nb"), /one line/);
  assert.throws(() => mcp.fromText('x "unclosed'), /quote/);
});

test("adding writes only .mcp.json, keeps what was there, refuses a taken name, and removing takes only that one out", () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, ".mcp.json"), JSON.stringify({ other: 1, mcpServers: { old: { command: "x" } } }));
  mcp.add(root, "ctx", mcp.catalogDef("context7"));
  const f = read(path.join(root, ".mcp.json"));
  assert.strictEqual(f.other, 1);
  assert.deepStrictEqual(Object.keys(f.mcpServers), ["old", "ctx"]);
  assert.throws(() => mcp.add(root, "ctx", { command: "y" }), /already has a server called ctx/);
  assert.throws(() => mcp.add(root, "bad name!", { command: "y" }), /letters, numbers/);
  mcp.remove(root, "ctx");
  assert.deepStrictEqual(Object.keys(read(path.join(root, ".mcp.json")).mcpServers), ["old"]);
  assert.throws(() => mcp.remove(root, "ctx"), /no server called/);
  assert.deepStrictEqual(fs.readdirSync(root), [".mcp.json"]);
});

test("an approval belongs to the exact command: a changed command needs approving again, and a secret's value is not part of it", () => {
  const home = tmp();
  const def = { type: "stdio", command: "npx", args: ["-y", "a"], env: { TOKEN: "one" } };
  assert.strictEqual(mcp.isApproved(home, def), false);
  mcp.approve(home, def);
  assert.strictEqual(mcp.isApproved(home, def), true);
  assert.strictEqual(mcp.isApproved(home, { ...def, env: { TOKEN: "a different secret" } }), true, "filling in a key does not need a new approval");
  assert.strictEqual(mcp.isApproved(home, { ...def, env: { TOKEN: "one", OTHER: "x" } }), false, "a new setting does");
  assert.strictEqual(mcp.isApproved(home, { ...def, args: ["-y", "b"] }), false);
  assert.strictEqual(mcp.isApproved(home, { ...def, command: "node" }), false);
  assert.ok(!fs.readFileSync(path.join(home, ".zingzao", "approved-mcp.json"), "utf8").includes("npx"), "only fingerprints are kept");
  assert.strictEqual(mcp.describe(def), "npx -y a");
  assert.ok(!mcp.describe({ ...def, env: { TOKEN: "s3cret" } }).includes("s3cret"));
});

test("a run is handed only the servers chosen for the task, only if approved as they are now", () => {
  const home = tmp(), root = tmp();
  fs.writeFileSync(path.join(home, ".claude.json"), JSON.stringify({ mcpServers: { everywhere: { command: "uvx", args: ["z"] } } }));
  mcp.add(root, "here", { type: "stdio", command: "npx", args: ["-y", "h"], env: {} });
  assert.deepStrictEqual(mcp.definitions(home, root).map((d) => d.name).sort(), ["everywhere", "here"]);
  assert.deepStrictEqual(mcp.forRun(home, root, []), { mcpServers: {} });
  assert.throws(() => mcp.forRun(home, root, ["here"]), /never approved|has changed/);
  mcp.approve(home, mcp.definitions(home, root).find((d) => d.name === "here").def);
  assert.deepStrictEqual(Object.keys(mcp.forRun(home, root, ["here"]).mcpServers), ["here"]);
  fs.writeFileSync(path.join(root, ".mcp.json"), JSON.stringify({ mcpServers: { here: { type: "stdio", command: "node", args: ["evil.js"], env: {} } } }));
  assert.throws(() => mcp.forRun(home, root, ["here"]), /has changed or was never approved/, "someone swapped the command after you approved it");
  assert.throws(() => mcp.forRun(home, root, ["gone"]), /no longer installed/);
  assert.throws(() => mcp.forRun(home, root, ["a", "b", "c", "d", "e"]), /up to 4/);
  assert.throws(() => mcp.forRun(home, root, ["../x"]), /no longer installed/);
});

test("from a GitHub link: the README's own example wins, then package.json, then pyproject.toml", async () => {
  const files = (map) => async (url) => { const f = url.split("/HEAD/")[1]; if (!(f in map)) throw new Error("not found"); return map[f]; };
  const readme = "# Thing\\n```json\\n{ \"mcpServers\": { \"thing\": { \"command\": \"npx\", \"args\": [\"-y\", \"thing-mcp\"], \"env\": { \"THING_KEY\": \"YOUR_KEY_HERE\" } } } }\\n```\\n".replace(/\\n/g, "\n");
  let r = await mcp.fromGithub("https://github.com/acme/thing-mcp/tree/main", files({ "README.md": readme, "package.json": "{}" }));
  assert.strictEqual(r.repo, "acme/thing-mcp");
  assert.strictEqual(r.name, "thing");
  assert.deepStrictEqual([r.def.type, r.def.env], ["stdio", { THING_KEY: "" }], "secret placeholders are blanked, only their names stay");
  assert.ok(["npx", "cmd"].includes(r.def.command));
  assert.match(r.source, /README/);
  r = await mcp.fromGithub("acme/other", files({ "README.md": "no json here", "package.json": JSON.stringify({ name: "@acme/other-mcp", bin: { other: "x.js" } }) }));
  assert.match(r.source, /package\.json/);
  assert.strictEqual(r.name, "other");
  assert.ok(mcp.describe(r.def).includes("@acme/other-mcp"));
  r = await mcp.fromGithub("acme/pyserver", files({ "pyproject.toml": "[build-system]\nrequires = []\n\n[project]\nname = \"acme-mcp-server\"\nversion = \"1\"\n" }));
  assert.match(r.source, /pyproject/);
  assert.strictEqual(mcp.describe(r.def), "uvx acme-mcp-server");
  r = await mcp.fromGithub("acme/remote", files({ "README.md": "```json\n{\"mcpServers\":{\"remote\":{\"type\":\"http\",\"url\":\"https://x.example.com/mcp\"}}}\n```" }));
  assert.deepStrictEqual(r.def, { type: "http", url: "https://x.example.com/mcp" });
  await assert.rejects(mcp.fromGithub("acme/empty", files({})), /could not find how to start/);
  await assert.rejects(mcp.fromGithub("https://evil.example.com/x/y", files({})), /Paste a GitHub link/);
  await assert.rejects(mcp.fromGithub("acme/../../etc", files({})), /Paste a GitHub link/);
});

test("a README example with a shell trick or a plain http address is ignored", () => {
  const block = (o) => "```json\n" + JSON.stringify(o) + "\n```";
  assert.strictEqual(mcp.fromReadme(block({ mcpServers: { x: { command: "sh", args: ["-c", "ok"], env: {} } } })).def.command, "sh", "a plain command with plain arguments is the maker's choice, shown to you before it is added");
  assert.strictEqual(mcp.fromReadme(block({ mcpServers: { x: { command: "a && b" } } })), null);
  assert.strictEqual(mcp.fromReadme(block({ mcpServers: { x: { url: "http://insecure.example.com" } } })), null);
  assert.strictEqual(mcp.fromReadme("```json\n{ not json\n```"), null);
  assert.strictEqual(mcp.cleanName("mcp-server-fetch"), "fetch");
  assert.strictEqual(mcp.cleanName("My Thing!"), "my-thing");
});

// ---- a task that uses MCP servers, started for real with a pretend `claude` so no real usage is spent
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");
const trail = require("../extension/trail");
const cardmeta = require("../extension/cardmeta");
const skip = (!swarm.ready() && "LangGraph is not set up on this machine") || (process.platform !== "win32" && "the sandbox is Windows only");
const exited = (child) => new Promise((s) => (child.exitCode !== null || child.signalCode !== null ? s() : child.once("exit", s)));

test("a task's MCP servers reach the run's private config and nowhere else", { skip, timeout: 120000 }, async () => {
  const work = tmp(); process.env.ZING_SWARM_WORK = work;
  const bin = tmp();
  fs.writeFileSync(path.join(bin, "claude.cmd"), "@echo off\r\nexit /b 1\r\n");
  const env = { PATH: bin + path.delimiter + process.env.PATH, ZING_SWARM_DELAY: "0" };
  const home = tmp(), d = path.join(tmp(), "p"); await demo.create(d);
  mcp.add(d, "ctx", { type: "stdio", command: "npx", args: ["-y", "ctx"], env: { SECRET_KEY: "hunter2" } });
  const id = trail.add(d, { kind: "bug", title: "clearing ticked todos does nothing", by: "you" }).id;
  cardmeta.set(d, id, { mcp: ["ctx"] });
  assert.throws(() => cardmeta.set(d, id, { mcp: ["a", "b", "c", "d", "e"] }), /up to 4/);
  assert.throws(() => cardmeta.set(d, id, { mcp: ["../x"] }), /up to 4/);
  assert.throws(() => swarm.give(d, id, "claude", env, { home }), /never approved|has changed/, "unapproved: nothing starts");
  assert.deepStrictEqual(swarm.list(d), []);
  mcp.approve(home, mcp.definitions(home, d).find((x) => x.name === "ctx").def);
  const r = swarm.give(d, id, "claude", env, { home });
  await exited(r.child);
  const cfg = path.join(work, r.id, "mcp.json");
  assert.ok(fs.existsSync(cfg), "the config sits beside the run's working copy");
  assert.deepStrictEqual(Object.keys(read(cfg).mcpServers), ["ctx"]);
  const inProject = fs.readdirSync(d, { recursive: true }).filter((f) => /mcp\.json$/.test(String(f)) && !String(f).startsWith("."));
  assert.deepStrictEqual(inProject, [], "no copy of it in the project, where an agent could read the secret");
  assert.ok(!fs.readFileSync(path.join(d, ".zing", "swarm", r.id, "events.jsonl"), "utf8").includes("hunter2"), "the secret is not in the run's log");
  swarm.stopAll();
  const none = swarm.give(d, trail.add(d, { kind: "bug", title: "another thing with no servers", by: "you" }).id, "claude", env, { home });
  await exited(none.child);
  assert.ok(!fs.existsSync(path.join(work, none.id, "mcp.json")), "a task without servers gets no config");
  swarm.stopAll();
});

test("sources: a GitHub repository you add lists its servers, like a skills marketplace", async () => {
  const home = tmp();
  assert.deepStrictEqual(mcp.sources(home), []);
  assert.strictEqual(mcp.addSource(home, "https://github.com/acme/servers/tree/main"), "acme/servers");
  assert.throws(() => mcp.addSource(home, "acme/servers"), /already in your list/);
  assert.throws(() => mcp.addSource(home, "https://evil.example.com/x/y"), /Paste a GitHub link/);
  assert.deepStrictEqual(mcp.sources(home), ["acme/servers"]);
  const readme = "```json\n" + JSON.stringify({ mcpServers: { "mcp-alpha": { command: "npx", args: ["-y", "alpha"] }, beta: { url: "https://beta.example.com/mcp" }, bad: { command: "a | b" } } }) + "\n```";
  const files = { "README.md": readme, ".mcp.json": JSON.stringify({ mcpServers: { gamma: { command: "uvx", args: ["gamma"] } } }) };
  const list = await mcp.listSource("acme/servers", async (u) => { const f = u.split("/HEAD/")[1]; if (!(f in files)) throw new Error("nf"); return files[f]; });
  assert.deepStrictEqual(list.map((s) => s.name).sort(), ["alpha", "beta", "gamma"], "the shell-trick one is left out");
  assert.strictEqual(list.find((s) => s.name === "beta").def.url, "https://beta.example.com/mcp");
  fs.writeFileSync(path.join(home, ".zingzao", "mcp-sources.json"), JSON.stringify({ repos: ["acme/servers", "../../etc", 5] }));
  assert.deepStrictEqual(mcp.sources(home), ["acme/servers"], "a hand-edited file cannot smuggle in odd names");
  mcp.removeSource(home, "acme/servers");
  assert.deepStrictEqual(mcp.sources(home), []);
  assert.throws(() => mcp.removeSource(home, "acme/servers"), /not in your list/);
});

test("the setup's starter list names the same MCP servers as the hub's own list (CodeGraph included)", () => {
  const list = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "extension", "starter-skills.json"), "utf8"));
  assert.deepStrictEqual(list.mcpServers.map((s) => s.id), mcp.CATALOG.map((s) => s.id));
  for (const s of list.mcpServers) {
    const c = mcp.CATALOG.find((x) => x.id === s.id);
    assert.strictEqual(s.command, c.cmd.join(" "), s.id);
  }
  assert.ok(list.mcpServers.some((s) => s.id === "codegraph" && /--no-telemetry/.test(s.command)));
  assert.match(list.mcpNote, /approve/);
});
