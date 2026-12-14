const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const hub = require("../extension/hub");

function fixture() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "zz-hub-"));
  const cwd = path.join(home, "work", "repo");
  const put = (rel, text) => { const f = path.join(home, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
  fs.mkdirSync(path.join(cwd, ".claude", "skills", "local-one"), { recursive: true });
  fs.writeFileSync(path.join(cwd, ".claude", "skills", "local-one", "SKILL.md"), '---\nname: "local-one"\ndescription: "Project skill"\n---\nbody');
  put(".claude/skills/plan-it/SKILL.md", '---\nname: plan-it\ndescription: Plan work\n---\n');
  const plug = path.join(home, "plugins", "sp", "1.0");
  put("plugins/sp/1.0/skills/brainstorming/SKILL.md", "---\nname: brainstorming\ndescription: Think first\n---\n");
  put("plugins/pk/2.0/skills/engineering/tdd/SKILL.md", ["---", "name: tdd", "description: Test first", "---", ""].join(String.fromCharCode(10)));
  put(".claude/plugins/installed_plugins.json", JSON.stringify({ plugins: { "pk@market": [{ installPath: path.join(home, "plugins", "pk", "2.0") }], "sp@market": [{ installPath: plug }], "claude-mem@x": [{ installPath: "none" }] } }));
  put(".claude.json", JSON.stringify({
    mcpServers: { freecad: { command: "C:\\bin\\uvx.exe", args: ["--token", "SECRET-ARG"], env: { KEY: "SECRET-ENV" } }, web: { url: "https://api.example.com/mcp?key=SECRET-URL", headers: { Authorization: "SECRET-HEADER" } } },
    projects: { [cwd]: { mcpServers: { mine: { command: "node" } } } },
  }));
  fs.writeFileSync(path.join(cwd, ".mcp.json"), JSON.stringify({ mcpServers: { shared: { command: "npx" } } }));
  put(".codex/config.toml", '[mcp_servers.docs]\ncommand = "codex-docs"\nargs = ["--key", "SECRET-TOML"]\n\n[other]\nx = 1\n');
  const key = hub.projectKey(cwd);
  const line = (o) => JSON.stringify(o) + "\n";
  put(`.claude/projects/${key}/aaaa.jsonl`, line({ type: "user", isMeta: true, message: { content: "meta" } }) + line({ type: "user", message: { content: "<command-name>/clear</command-name>" } }) + line({ type: "user", message: { content: [{ type: "text", text: "Fix the  cart total\nplease" }] } }));
  put(`.claude/projects/${key}/bbbb.jsonl`, line({ type: "user", message: { content: "Older chat" } }));
  const old = new Date(Date.now() - 86400000);
  fs.utimesSync(path.join(home, ".claude/projects", key, "bbbb.jsonl"), old, old);
  put(".codex/sessions/2026/12/09/rollout-1.jsonl", line({ type: "session_meta", payload: { id: "1", cwd } }) + line({ type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "Codex asked this" }] } }));
  put(".codex/sessions/2026/12/09/rollout-2.jsonl", line({ type: "session_meta", payload: { id: "2", cwd: "C:\\somewhere\\else" } }));
  return { home, cwd };
}

test("skills come from your folder, the project and plugins, with plugin names in front", () => {
  const { home, cwd } = fixture();
  const names = hub.listSkills(home, cwd).map((s) => s.name).sort();
  assert.deepStrictEqual(names, ["local-one", "pk:tdd", "plan-it", "sp:brainstorming"]);
  assert.strictEqual(hub.listSkills(home, cwd).find((s) => s.name === "plan-it").description, "Plan work");
});

test("MCP servers are listed from Claude, the project and Codex without any secret", () => {
  const { home, cwd } = fixture();
  const servers = hub.listMcp(home, cwd);
  assert.deepStrictEqual(servers.map((s) => s.name).sort(), ["docs", "freecad", "mine", "shared", "web"]);
  assert.strictEqual(servers.find((s) => s.name === "freecad").runs, "uvx");
  assert.strictEqual(servers.find((s) => s.name === "web").runs, "api.example.com");
  assert.strictEqual(servers.find((s) => s.name === "docs").runs, "codex-docs");
  assert.ok(!JSON.stringify(servers).includes("SECRET"));
});

test("chats are this folder's, newest first, titled by what you typed first", () => {
  const { home, cwd } = fixture();
  const chats = hub.listChats(home, cwd);
  assert.deepStrictEqual(chats.filter((c) => c.agent === "claude").map((c) => [c.id, c.title]), [["aaaa", "Fix the cart total please"], ["bbbb", "Older chat"]]);
  assert.deepStrictEqual(chats.filter((c) => c.agent === "codex").map((c) => c.title), ["Codex asked this"]);
});

test("no folder, no chats", () => {
  assert.deepStrictEqual(hub.listChats(fs.mkdtempSync(path.join(os.tmpdir(), "zz-")), null), []);
});

test("beads need a .beads folder, and read the ready list from bd", async () => {
  const { cwd } = fixture();
  assert.strictEqual(await hub.listBeads(cwd), null);
  fs.mkdirSync(path.join(cwd, ".beads"));
  let args;
  const fake = (cmd, a, opts, cb) => { args = [cmd, ...a]; cb(null, JSON.stringify([{ id: "bd-1", title: "Add  totals", status: "open" }, { nope: 1 }])); };
  assert.deepStrictEqual(await hub.listBeads(cwd, fake), [{ id: "bd-1", title: "Add totals", status: "open" }]);
  assert.deepStrictEqual(args.slice(0, 3), ["bd", "list", "--ready"]);
  assert.deepStrictEqual(await hub.listBeads(cwd, (c, a, o, cb) => cb(new Error("no bd"))), []);
});

test("claude-mem is found from the plugin list", () => {
  const { home } = fixture();
  assert.strictEqual(hub.memoryInstalled(home), true);
  assert.strictEqual(hub.memoryInstalled(fs.mkdtempSync(path.join(os.tmpdir(), "zz-"))), false);
});

test("the link that opens a Claude chat carries the chat and the typed text", () => {
  const url = hub.openUrl("vscodium", { session: "abc", prompt: hub.promptFor.skill("sp:brainstorming") });
  assert.strictEqual(url, "vscodium://anthropic.claude-code/open?session=abc&prompt=%2Fsp%3Abrainstorming+");
  assert.strictEqual(hub.openUrl("vscodium", { prompt: "x".repeat(5000) }).length < 2200, true);
  assert.match(hub.promptFor.bead("bd-1", "Add totals"), /Work on bead bd-1: Add totals\./);
});

test("the claude-mem port comes from worker.pid, else the default", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "zz-mem-"));
  assert.strictEqual(hub.workerPort(home), 37777);
  fs.mkdirSync(path.join(home, ".claude-mem"));
  fs.writeFileSync(path.join(home, ".claude-mem", "worker.pid"), JSON.stringify({ pid: 1, port: 37703 }));
  assert.strictEqual(hub.workerPort(home), 37703);
});

test("memory reports the worker as down instead of failing", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "zz-mem-"));
  fs.mkdirSync(path.join(home, ".claude-mem"));
  fs.writeFileSync(path.join(home, ".claude-mem", "worker.pid"), JSON.stringify({ port: 1 }));
  const m = await hub.memory(home);
  assert.strictEqual(m.up, false);
  assert.deepStrictEqual(m.notes, []);
});

test("Codex skills come from its folders and enabled plugins only", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "zz-cx-"));
  const nl = String.fromCharCode(10);
  const put = (rel, text) => { const f = path.join(home, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  const skill = (n) => ["---", "name: " + n, "description: d " + n, "---", ""].join(nl);
  put(".codex/skills/.system/imagegen/SKILL.md", skill("imagegen"));
  put(".codex/skills/mine/SKILL.md", skill("mine"));
  put(".agents/skills/shared/SKILL.md", skill("shared"));
  put(".codex/plugins/cache/mk/superpowers/1.0/skills/brainstorming/SKILL.md", skill("brainstorming"));
  put(".codex/plugins/cache/mk/superpowers/2.0/skills/brainstorming/SKILL.md", skill("brainstorming"));
  put(".codex/plugins/cache/mk/pdf/1.0/skills/pdf/SKILL.md", skill("pdf"));
  put(".codex/config.toml", ['[plugins."pdf@mk"]', "enabled = false", "", '[plugins."superpowers@mk"]', "enabled = true", ""].join(nl));
  const names = hub.listCodexSkills(home, null).map((s) => s.name).sort();
  assert.deepStrictEqual(names, ["imagegen", "mine", "shared", "superpowers:brainstorming"]);
  assert.strictEqual(hub.promptFor.codexSkill("superpowers:brainstorming"), 'Use the "superpowers:brainstorming" skill for this task: ');
});

test("the catalog lists marketplace plugins and marks the installed ones first", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "zz-cat-"));
  const put = (rel, text) => { const f = path.join(home, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  put(".claude/plugins/marketplaces/mk/.claude-plugin/marketplace.json", JSON.stringify({ plugins: [{ name: "zeta", description: "Last  one" }, { name: "alpha", description: "A" }, { name: "bad name; rm -rf" }] }));
  put(".claude/plugins/installed_plugins.json", JSON.stringify({ plugins: { "zeta@mk": [{}] } }));
  const cat = hub.claudeCatalog(home);
  assert.deepStrictEqual(cat.map((c) => [c.name, c.installed]), [["zeta", true], ["alpha", false]]);
  assert.strictEqual(cat[0].description, "Last one");
});

test("installs run the real commands with checked names only", async () => {
  const calls = [];
  const fake = (cmd, args, opts, cb) => { calls.push([cmd, ...args]); cb(null, "done  ok", ""); };
  assert.strictEqual(await hub.installClaude("tdd", "mk", fake), "done ok");
  await hub.addMarketplace("mattpocock/skills", fake);
  await hub.installCodex("figma", "C:\home", fake);
  assert.deepStrictEqual(calls[0], ["claude", "plugin", "install", "tdd@mk"]);
  assert.deepStrictEqual(calls[1], ["claude", "plugin", "marketplace", "add", "mattpocock/skills"]);
  assert.deepStrictEqual(calls[2].slice(-3), ["--repo", "openai/skills", "--path"].length ? ["openai/skills", "--path", "skills/.curated/figma"] : []);
  for (const bad of ["a b", "x;y", "$(id)", "..", "a&&b", ""]) {
    await assert.rejects(hub.installClaude(bad, "mk", fake), /not allowed/);
    await assert.rejects(hub.installCodex(bad, "h", fake), /not allowed/);
  }
  for (const bad of ["owner", "o/r; x", "https://evil.example/x/y", "a/b/c", "https://github.com/a"]) await assert.rejects(hub.addMarketplace(bad, fake), /owner\/repo/);
  assert.strictEqual(calls.length, 3);
  await assert.rejects(hub.installClaude("tdd", "mk", (c, a, o, cb) => cb(new Error("x"), "", "Plugin not found")), /Plugin not found/);
});

test("the Codex catalog is null without its installer and reads the installer's JSON otherwise", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "zz-cxc-"));
  assert.strictEqual(await hub.codexCatalog(home), null);
  const dir = path.join(home, ".codex", "skills", ".system", "skill-installer", "scripts");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "list-skills.py"), "");
  const fake = (c, a, o, cb) => cb(null, JSON.stringify([{ name: "figma", installed: false }, { name: "bad name", installed: true }]));
  assert.deepStrictEqual(await hub.codexCatalog(home, fake), [{ name: "figma", market: "openai/skills", description: "", installed: false }]);
});

test("a GitHub link, a clone address or plain owner/repo all give the same repo", () => {
  for (const ok of ["garrytan/gstack", "  garrytan/gstack  ", "https://github.com/garrytan/gstack", "https://github.com/garrytan/gstack/", "https://github.com/garrytan/gstack.git", "http://www.github.com/garrytan/gstack/tree/main/docs", "git@github.com:garrytan/gstack.git", "github.com/garrytan/gstack?tab=readme#install"]) assert.strictEqual(hub.normalizeRepo(ok), "garrytan/gstack", ok);
  for (const bad of ["", "gstack", "garrytan/gstack; rm -rf x", "https://evil.example/garrytan/gstack", "$(id)/x"]) assert.strictEqual(hub.normalizeRepo(bad), null, bad);
});

test("slash commands (Spec Kit style) are listed next to skills", () => {
  const fs = require("fs"), os = require("os"), path = require("path");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "hubcmd-"));
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), "hubproj-"));
  fs.mkdirSync(path.join(proj, ".claude", "commands"), { recursive: true });
  fs.writeFileSync(path.join(proj, ".claude", "commands", "speckit.specify.md"), "---\ndescription: Write a spec\n---\nbody");
  const found = require("../extension/hub.js").listSkills(home, proj).find((s) => s.name === "speckit.specify");
  assert.ok(found);
  assert.equal(found.description, "Write a spec");
});

test("Gemini skills, commands, extension skills, MCP servers and chats are read", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "gem-home-"));
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), "gem-proj-"));
  const w = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
  w(path.join(home, ".gemini", "skills", "tidy", "SKILL.md"), "---\nname: tidy\ndescription: Tidy code\n---\n");
  w(path.join(home, ".gemini", "commands", "git", "commit.toml"), 'description = "Commit well"\nprompt = "x"\n');
  w(path.join(home, ".gemini", "extensions", "sec", "skills", "audit", "SKILL.md"), "---\nname: audit\ndescription: Audit\n---\n");
  w(path.join(proj, ".gemini", "settings.json"), JSON.stringify({ mcpServers: { demo: { command: "node", args: ["secret-arg"], env: { KEY: "secret" } } } }));
  const names = hub.listGeminiSkills(home, proj);
  assert.ok(names.find((s) => s.name === "tidy" && !s.slash));
  const cmd = names.find((s) => s.name === "git:commit");
  assert.ok(cmd && cmd.slash && cmd.description === "Commit well");
  assert.ok(names.find((s) => s.name === "sec:audit"));
  const mcp = hub.listMcp(home, proj).find((m) => m.name === "demo");
  assert.ok(mcp && mcp.runs === "node" && !JSON.stringify(mcp).includes("secret"));
  const hash = require("crypto").createHash("sha256").update(path.resolve(proj)).digest("hex");
  w(path.join(home, ".gemini", "tmp", hash, "chats", "session-1.json"), JSON.stringify({ messages: [{ type: "user", content: "fix my loop" }] }));
  const chat = hub.listChats(home, proj).find((c) => c.agent === "gemini");
  assert.ok(chat && chat.title === "fix my loop");
});

test("Gemini extension install only takes a checked GitHub repo", async () => {
  const calls = [];
  const run = (cmd, args, opts, cb) => { calls.push([cmd, args]); cb(null, "ok", ""); };
  await assert.rejects(hub.installGeminiExtension("x; rm -rf /", run));
  await hub.installGeminiExtension("https://github.com/owner/repo.git", run);
  assert.deepEqual(calls[0], ["gemini", ["extensions", "install", "https://github.com/owner/repo", "--consent"]]);
});

test("starter list: names are checked, installed plugins skipped, one failure does not stop the rest", async () => {
  const list = hub.starterList();
  assert.ok(list.marketplaces.includes("garrytan/gstack"));
  assert.ok(list.plugins.some((p) => p.name === "agent-skills" && p.market === "addy-agent-skills"));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "starter-"));
  fs.mkdirSync(path.join(home, ".claude", "plugins"), { recursive: true });
  fs.writeFileSync(path.join(home, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ plugins: { "superpowers@claude-plugins-official": [{}] } }));
  const calls = [];
  const run = (cmd, args, opts, cb) => {
    calls.push([cmd, ...args].join(" "));
    if (cmd === "claude" && args.includes("thedotmack/claude-mem")) return cb(new Error("offline"), "", "offline");
    if (args[0] === "--version") return cb(new Error("none"), "", "");
    cb(null, "ok", "");
  };
  const results = await hub.installStarter(home, () => {}, run);
  assert.ok(results.find((r) => r.label === "Plugin superpowers" && r.note === "already installed"));
  assert.ok(results.find((r) => r.label === "Marketplace thedotmack/claude-mem" && !r.ok));
  assert.ok(calls.includes("claude plugin install agent-skills@addy-agent-skills"));
  assert.ok(!calls.some((c) => c.includes("install superpowers")));
  assert.ok(results.find((r) => r.label === "Spec Kit" && !r.ok && /uv/.test(r.note)));
});

test("starter list: skill folders are validated, own skills are installed and refreshed only while ours", () => {
  const list = hub.starterList();
  assert.ok(list.skillFolders.length >= 4 && list.skillFolders.every((f) => !f.path.includes("..")));
  assert.ok(list.plugins.some((p) => p.name === "foundry-research"));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "own-"));
  const first = hub.installOwnSkills(home);
  assert.ok(first.includes(".claude/skills/zing-harness") && first.includes(".agents/skills/zing-research"));
  assert.deepStrictEqual(hub.installOwnSkills(home), []);
  const mine = path.join(home, ".claude", "skills", "zing-harness", "SKILL.md");
  fs.writeFileSync(mine, "my own version");
  assert.deepStrictEqual(hub.installOwnSkills(home), []);
  assert.strictEqual(fs.readFileSync(mine, "utf8"), "my own version");
});
