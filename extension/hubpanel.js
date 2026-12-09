// The agent hub as one editor tab: your claude-mem memory, skills, chats, MCP servers and beads.
// Data is read here in the extension and handed to the page; the page can only ask for a few named actions.
const vscode = require("vscode");
const os = require("os");
const hub = require("./hub");

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function page(nonce) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);margin:0;padding:0 20px 40px}
header{position:sticky;top:0;background:var(--vscode-editor-background);padding:14px 0 8px;z-index:2}
h1{font-size:18px;margin:0 0 10px;color:var(--vscode-textLink-foreground)}
.tabs{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
button{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);border:0;padding:6px 12px;border-radius:4px;cursor:pointer;font:inherit}
button:hover{filter:brightness(1.2)}
button.on{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}
input{background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border,#444);padding:6px 8px;border-radius:4px;font:inherit;min-width:240px}
.bar{display:flex;gap:8px;margin:10px 0;align-items:center;flex-wrap:wrap}
.who{margin-left:auto;opacity:.8}
.row{padding:9px 10px;border-bottom:1px solid var(--vscode-panel-border,#333);display:flex;gap:10px;align-items:flex-start}
.row .t{flex:1;min-width:0}.row b{display:block}.row small{opacity:.7;display:block;margin-top:2px;overflow-wrap:anywhere}
.tag{font-size:11px;opacity:.7;white-space:nowrap}
.empty{opacity:.7;padding:20px 4px}
pre{white-space:pre-wrap;background:var(--vscode-textBlockQuote-background);padding:10px;border-radius:4px}
</style></head><body>
<header><h1>ZingZao agent hub</h1>
<div class="tabs" id="tabs"></div>
<div class="bar"><input id="q" placeholder="Filter this list"><button id="search" title="Search claude-mem for this text">Search memory</button><button id="connect" title="Give Claude Code, Codex and Gemini a search tool for this project">Connect project search</button><button id="viewer">Open full claude-mem viewer</button><button id="refresh">Refresh</button><span class="who" id="agents"></span></div></header>
<div id="list"></div>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
let data = null, catalog = null, tab = "memory";
const TABS = [["memory","Memory"],["skills","Skills"],["chats","Chats"],["mcp","MCP"],["beads","Beads"],["find","Find skills"]];
const $ = (id) => document.getElementById(id);
const el = (tag, props, ...kids) => { const e = document.createElement(tag); Object.assign(e, props || {}); kids.forEach((k) => e.append(k)); return e; };
const when = (ms) => ms ? new Date(Number(ms)).toLocaleString() : "";
const row = (title, sub, tag, label, act) => el("div", { className: "row" }, el("div", { className: "t" }, el("b", { textContent: title }), el("small", { textContent: sub || "" })), el("span", { className: "tag", textContent: tag || "" }), act ? el("button", { textContent: label, onclick: act }) : "");
const send = (m) => vscode.postMessage(m);
function draw() {
  $("tabs").replaceChildren(...TABS.map(([id, name]) => el("button", { textContent: name + (data && data.counts ? " (" + data.counts[id] + ")" : ""), className: id === tab ? "on" : "", onclick: () => { tab = id; if (id === "find" && !catalog) send({ type: "catalog" }); draw(); } })));
  $("agents").replaceChildren(...(data ? [el("span", { textContent: "Sending to: " }), ...[["claude", "Claude Code"], ["codex", "Codex"], ["gemini", "Gemini"], ["cline", "Cline"]].map(([id, name]) => el("button", { textContent: name, className: id === data.agent ? "on" : "", title: "Send skills, notes and tasks to " + name, onclick: () => { data = null; catalog = null; draw(); send({ type: "agent", id }); if (tab === "find") send({ type: "catalog" }); } }))] : []));
  const codex = data && data.agent === "codex";
  const gemini = data && data.agent === "gemini";
  const cline = data && data.agent === "cline";
  const skills = data ? (codex ? data.codexSkills : gemini ? data.geminiSkills : cline ? [] : data.skills) : [];
  const list = $("list"); list.replaceChildren();
  if (!data) return list.append(el("div", { className: "empty", textContent: "Reading your agent setup…" }));
  const q = $("q").value.trim().toLowerCase();
  const keep = (...f) => !q || f.join(" ").toLowerCase().includes(q);
  const rows = [];
  if (tab === "memory") {
    if (!data.memory.up) rows.push(el("div", { className: "empty", textContent: "claude-mem is not running. It starts with a Claude Code chat; then press Refresh." }));
    if (data.memory.found) rows.push(el("pre", { textContent: data.memory.found }));
    data.memory.notes.filter((n) => keep(n.title, n.text)).forEach((n) => rows.push(row(n.title, n.text + " · " + when(n.when), n.type, "Use in chat", () => send({ type: "send", text: "Use this earlier note from claude-mem: " + n.title + " (observation #" + n.id + ")." }))));
    data.memory.sessions.filter((s) => keep(s.title)).forEach((s) => rows.push(row(s.title, s.count + " notes · " + when(s.when), "session")));
  }
  if (tab === "skills") rows.push(el("div", { className: "empty", textContent: cline
    ? "Cline has no skills of its own. Its instructions live in .clinerules files in your folder, which Cline reads by itself. Use the Memory, Chats and Beads tabs to send notes and tasks: the text goes to your clipboard and Cline opens; paste it into its chat. Pick the model (for example Gemini) in Cline's own settings."
    : gemini
    ? "These are Gemini CLI's own skills, extensions and custom commands. Use copies a line to your clipboard and opens Gemini in a terminal; paste it there. Skills you installed for Claude Code are not shown, because Gemini cannot run them."
    : codex
    ? "These are Codex's own skills. Use copies a sentence that names the skill to your clipboard and opens Codex; paste it into the chat and add what you want. Skills you installed for Claude Code are not shown here, because Codex cannot run them."
    : "Press Use and the skill name lands in your Claude Code chat box. Press Enter there to run it, or add what you want after it, for example: /superpowers:brainstorming a login page. Skills from a plugin are written plugin:skill." }));
  if (tab === "skills") skills.filter((s) => keep(s.name, s.description)).forEach((s) => rows.push(row(s.name, s.description, s.source, "Use", () => send({ type: "send", text: s.slash ? "/" + s.name + " " : (codex || gemini) ? 'Use the "' + s.name + '" skill for this task: ' : "/" + s.name + " " }))));
  if (tab === "chats") data.chats.filter((c) => keep(c.title)).forEach((c) => rows.push(row(c.title, when(c.when), c.agent, "Open", () => send({ type: "chat", agent: c.agent, id: c.id }))));
  if (tab === "mcp") data.mcp.filter((m) => keep(m.name, m.where, m.runs)).forEach((m) => rows.push(row(m.name, m.runs ? "runs: " + m.runs : "", m.where, "Open config", () => send({ type: "file", file: m.file }))));
  if (tab === "beads") {
    if (data.beads === null) rows.push(el("div", { className: "empty", textContent: "No .beads folder in this project." }));
    (data.beads || []).filter((b) => keep(b.id, b.title)).forEach((b) => rows.push(row(b.id + "  " + b.title, "", b.status, "Work on it", () => send({ type: "send", text: "Work on bead " + b.id + ": " + b.title + ". Run \`bd show " + b.id + "\` first for the details." }))));
  }
  if (tab === "find") {
    rows.push(el("div", { className: "empty", textContent: cline
      ? "Cline does not install skills from here. Its model and MCP servers are set inside Cline (the plug icon in its panel)."
      : gemini
      ? "Gemini CLI gets new skills and commands from extensions, which are GitHub repositories. Extensions can run commands on your computer, so add only ones you trust. Start a new Gemini chat afterwards."
      : codex
      ? "Codex's curated skills (from github.com/openai/skills). Install adds the skill to ~/.codex/skills; start a new Codex chat to use it."
      : "Plugins from the marketplaces your Claude Code already has. Install runs claude plugin install; start a new Claude Code chat afterwards. Plugins can include commands and hooks that run on your computer, so install only ones you trust." }));
    if (gemini) rows.push(el("div", { className: "bar" }, el("button", { textContent: "Install a Gemini extension (GitHub owner/repo)", onclick: () => send({ type: "geminiext" }) })));
    if (!codex && !gemini && !cline) rows.push(el("div", { className: "bar" }, el("button", { textContent: "Add a marketplace (GitHub owner/repo)", onclick: () => send({ type: "market" }) }), el("button", { textContent: "Install my usual skills", title: "Sets up the whole starter list on this computer", onclick: () => send({ type: "starter" }) })));
    if (gemini || cline) { /* no list to browse */ } else if (catalog === null) rows.push(el("div", { className: "empty", textContent: "Loading the list…" }));
    else if (catalog.error) rows.push(el("div", { className: "empty", textContent: catalog.error }));
    else catalog.items.filter((c) => keep(c.name, c.description, c.market)).slice(0, 150).forEach((c) => rows.push(row(c.name, c.description, c.market, c.installed ? "Installed" : "Install", c.installed ? null : () => send({ type: "install", name: c.name, market: c.market }))));
  }
  if (!rows.length) rows.push(el("div", { className: "empty", textContent: "Nothing here yet." }));
  list.append(...rows);
}
$("q").oninput = draw;
$("refresh").onclick = () => { data = null; catalog = null; draw(); send({ type: "load" }); if (tab === "find") send({ type: "catalog" }); };
$("search").onclick = () => { data = null; draw(); send({ type: "load", query: $("q").value.trim() }); };
$("connect").onclick = () => send({ type: "connect" });
$("viewer").onclick = () => send({ type: "viewer" });
window.addEventListener("message", (e) => { if (e.data.kind === "catalog") catalog = e.data; else data = e.data; draw(); });
draw(); send({ type: "load" });
</script></body></html>`;
}

function open(context, deps) {
  const { sendToAgent, agentId, agentLabel, setAgent, openAgentChat } = deps;
  const panel = vscode.window.createWebviewPanel("zingHub", "Agent hub", vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  const nonce = require("crypto").randomBytes(16).toString("hex");
  panel.webview.html = page(nonce);
  const home = os.homedir();
  const cwd = (vscode.workspace.workspaceFolders || [])[0] ? vscode.workspace.workspaceFolders[0].uri.fsPath : null;

  const load = async (query) => {
    const [snap, memory] = await Promise.all([hub.snapshot(home, cwd), hub.memory(home, query)]);
    const counts = { memory: memory.notes.length + memory.sessions.length, skills: (agentId() === "codex" ? snap.codexSkills : agentId() === "gemini" ? snap.geminiSkills : agentId() === "cline" ? [] : snap.skills).length, chats: snap.chats.length, mcp: snap.mcp.length, beads: (snap.beads || []).length };
    panel.webview.postMessage({ ...snap, memory, counts, agent: agentId(), agentLabel: agentLabel() });
  };

  const catalog = async () => {
    try {
      const items = agentId() === "codex" ? await hub.codexCatalog(home) : hub.claudeCatalog(home);
      panel.webview.postMessage({ kind: "catalog", items: items || [], error: items === null ? "Codex's skill installer was not found in ~/.codex. Open Codex once, then press Refresh." : null });
    } catch (err) {
      panel.webview.postMessage({ kind: "catalog", items: [], error: "Could not read the list (" + String(err.message).slice(0, 120) + "). Codex's list needs the internet and Python." });
    }
  };

  // Installing changes your agent setup, so it always asks first and says what will happen.
  const confirm = (what, detail, label = "Install") => vscode.window.showWarningMessage(what, { modal: true, detail }, label).then((a) => a === label);
  const work = (title, fn) => vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title }, fn);

  panel.webview.onDidReceiveMessage(async (m) => {
    try {
      if (m.type === "load") return await load(typeof m.query === "string" ? m.query.slice(0, 200) : "");
      if (m.type === "agent" && (m.id === "claude" || m.id === "codex" || m.id === "gemini" || m.id === "cline")) { await setAgent(m.id); return await load(""); }
      if (m.type === "catalog") return ["gemini", "cline"].includes(agentId()) ? undefined : await catalog();
      if (m.type === "geminiext" && agentId() === "gemini") {
        const source = await vscode.window.showInputBox({ title: "Install a Gemini extension", prompt: "GitHub owner/repo or the repository link", placeHolder: "owner/repo", validateInput: (v) => (hub.normalizeRepo(v) ? null : "Use owner/repo or paste the GitHub link") });
        const repo = source && hub.normalizeRepo(source);
        if (!repo || !(await confirm(`Install the Gemini extension ${repo}?`, "An extension can add skills, commands and MCP servers that run on your computer. Install only repositories you trust.", "Install"))) return;
        const out = await work("Installing extension…", () => hub.installGeminiExtension(repo));
        vscode.window.showInformationMessage("ZingZao: " + out + " Start a new Gemini chat to use it.");
        return await load("");
      }
      if (m.type === "market" && agentId() === "claude") {
        const source = await vscode.window.showInputBox({ title: "Add a plugin marketplace", prompt: "GitHub owner/repo or the repository link, for example garrytan/gstack", placeHolder: "garrytan/gstack", validateInput: (v) => (hub.normalizeRepo(v) ? null : "Use owner/repo (like garrytan/gstack) or paste the GitHub link") });
        const repo = source && hub.normalizeRepo(source);
        if (!repo || !(await confirm(`Add the marketplace ${repo}?`, "This lets Claude Code list plugins from that GitHub repository. Nothing is installed yet. Add only repositories you trust.", "Add"))) return;
        const out = await work("Adding marketplace…", () => hub.addMarketplace(repo));
        vscode.window.showInformationMessage("ZingZao: " + out);
        return await catalog();
      }
      if (m.type === "starter" && agentId() === "claude") {
        const list = hub.starterList();
        const NL = String.fromCharCode(10);
        const lines = [...list.plugins.map((p) => "• " + p.name + " (" + p.about + ")"), ...(list.specKit ? ["• Spec Kit skills (needs uv)"] : [])].join(NL);
        const detail = "These plugins will be installed for Claude Code, from the sources in ZingZao's starter list. Skills can include commands and hooks that run on your computer, so continue only if you trust them." + NL + NL + lines + NL + NL + "Anything already installed is skipped.";
        if (!(await confirm("Install the usual skills on this computer?", detail, "Install all"))) return;
        const results = await work("Installing the starter skills…", () => hub.installStarter(home, () => {}));
        const bad = results.filter((r) => !r.ok);
        const after = results.some((r) => r.label === "Plugin gstack" && r.ok) ? " gstack still needs its setup: start a Claude Code chat and run /gstack:gstack-setup (needs Git and Bun)." : "";
        vscode.window.showInformationMessage("ZingZao: " + (results.length - bad.length) + " of " + results.length + " steps done." + (bad.length ? " Problems: " + bad.map((r) => r.label + " (" + r.note + ")").join("; ") + "." : "") + after + " Start a new Claude Code chat to use the skills.");
        return await catalog();
      }
      if (m.type === "install" && typeof m.name === "string" && typeof m.market === "string") {
        const codex = agentId() === "codex";
        const listed = (codex ? await hub.codexCatalog(home) : hub.claudeCatalog(home)) || [];
        if (!listed.some((c) => c.name === m.name && c.market === m.market)) return; // only things the list itself offered
        if (!(await confirm(`Install ${m.name} for ${codex ? "Codex" : "Claude Code"}?`, `Source: ${m.market}. A skill is a set of instructions your agent will follow${codex ? "" : ", and a plugin can also add commands and hooks that run on your computer"}. Install only what you trust.`))) return;
        const out = await work(`Installing ${m.name}…`, () => (codex ? hub.installCodex(m.name, home) : hub.installClaude(m.name, m.market)));
        vscode.window.showInformationMessage(`ZingZao: ${m.name} installed. Start a new chat to use it. ${out}`.slice(0, 300));
        await catalog();
        return await load("");
      }
      if (m.type === "send" && typeof m.text === "string") return await sendToAgent(agentId(), { text: m.text.slice(0, 2000) });
      if (m.type === "chat" && (m.agent === "claude" || m.agent === "codex" || m.agent === "gemini") && typeof m.id === "string") return await openAgentChat(m.agent, m.id);
      if (m.type === "connect") return await vscode.commands.executeCommand("zing.connectSearch");
      if (m.type === "viewer") return await vscode.env.openExternal(vscode.Uri.parse(`http://127.0.0.1:${hub.workerPort(home)}/`));
      if (m.type === "file" && typeof m.file === "string") {
        // Only a config file the hub itself listed may be opened.
        const known = (await hub.snapshot(home, cwd)).mcp.map((s) => s.file);
        if (known.includes(m.file)) return await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(m.file));
      }
    } catch (err) {
      vscode.window.showInformationMessage("ZingZao hub: " + err.message);
    }
  });
  return panel;
}

module.exports = { open, esc };
