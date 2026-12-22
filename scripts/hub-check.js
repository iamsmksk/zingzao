// The real hub page in headless Edge, its messages bridged to the real hubpanel.js with a stub editor.
const Module = require("module"), fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");
const root = ""+process.env.ZINGZAO_REPO+"", out = process.argv[2];
const top = fs.mkdtempSync(path.join(os.tmpdir(), "swclick-")), proj = ""+process.env.BIGDEMO_DIR+"/flask";
let handler; const toPage = [];
const vscode = {
  ViewColumn: {}, ProgressLocation: {}, Uri: { file: (f) => f }, commands: { executeCommand: async () => {} },
  window: { createWebviewPanel: () => ({ webview: { postMessage: (m) => toPage.push(m), onDidReceiveMessage: (h) => (handler = h) } }),
    showWarningMessage: async (what, o, ...labels) => { console.log("  dialog:", what, "|", String((o && o.detail) || "").replace(/\s+/g, " "), "| buttons:", labels.join(" / ")); return labels.includes("Practice agents") ? "Practice agents" : labels[0]; },
    showQuickPick: async (items, o) => { console.log('  picker:', items.map((i) => i.label + ' [' + i.description + ']').join(' | ')); return items.find((i) => i.label === global.__pick) || items[0]; },
    showInformationMessage: async (m) => { (global.__msgs = global.__msgs || []).push(m); console.log("  message:", m); }, withProgress: (o, f) => f() },
  workspace: { isTrusted: false, workspaceFolders: [{ uri: { fsPath: proj } }] },
};
const orig = Module._load; Module._load = function (r, ...a) { return r === "vscode" ? vscode : orig.call(this, r, ...a); };
process.env.ZING_SWARM_DELAY = "0.8"; process.env.ZING_SWARM_RETRY_WAIT = "0"; process.env.ZING_SWARM_WORK = path.join(top, "swarm-work");
const hp = require(root + "/extension/hubpanel"), demo = require(root + "/extension/demo"), swarm = require(root + "/extension/swarm");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let edge;
const finish = (code) => { swarm.stopAll(); if (edge) edge.kill(); process.exit(code); };
setTimeout(() => { console.log("timeout"); finish(2); }, 1500000);
(async () => {
  hp.open({ subscriptions: [] }, { agentId: () => "claude", agentLabel: () => "Claude Code", sendToAgent: async (id, o) => { console.log("  CHAT to", id, "::", o.text); global.__chat = o.text; } });
  let html = hp.page("n0").replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, "")
    .replace("const vscode = acquireVsCodeApi();", "window.__out = []; const vscode = { postMessage(m) { window.__out.push(m); } };")
    .replace("</style>", "body{background:#1e1e1e;color:#ccc;font-family:Segoe UI;--vscode-editor-background:#1e1e1e;--vscode-button-background:#0e639c;--vscode-button-foreground:#fff;--vscode-button-secondaryBackground:#3a3d41;--vscode-button-secondaryForeground:#ddd;--vscode-input-background:#2d2d2d;--vscode-input-foreground:#ddd;--vscode-textLink-foreground:#3794ff}</style>");
  const file = path.join(top, "hub.html"); fs.writeFileSync(file, html);
  edge = cp.spawn("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", ["--headless", "--disable-gpu", "--remote-debugging-port=9461", "--user-data-dir=" + path.join(top, "edge"), "--window-size=1400,1100", "--no-first-run", "file:///" + file.replace(/\\/g, "/")], { stdio: "ignore" });
  let target;
  for (let i = 0; i < 30 && !target; i++) { await sleep(500); try { target = (await (await fetch("http://127.0.0.1:9461/json/list")).json()).find((t) => t.type === "page" && /hub.html/.test(t.url)); } catch (_) {} }
  const ws = new WebSocket(target.webSocketDebuggerUrl); let n = 0; const pending = new Map();
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const call = (method, params = {}) => new Promise((ok) => { const id = ++n; pending.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => (await call("Runtime.evaluate", { expression, returnByValue: true })).result.result.value;
  let running = true;
  (async () => { while (running) {
    const msgs = JSON.parse((await js("JSON.stringify(window.__out.splice(0))")) || "[]");
    for (const m of msgs) Promise.resolve(handler(m));
    while (toPage.length) await js("window.dispatchEvent(new MessageEvent('message', { data: " + JSON.stringify(toPage.shift()) + " }))");
    await sleep(150);
  } })();
  const until = async (what, expr, ms = 40000) => { for (let t = 0; t < ms; t += 300) { if (await js(expr)) return console.log("ok  " + what); await sleep(300); } console.log("FAILED waiting for: " + what + "\n" + (await js("document.getElementById('list').innerText"))); finish(1); };
  const click = (label) => js(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.startsWith(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`);
  const type = (sel, text) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(text)}; e.dispatchEvent(new Event('input')); return true; })()`);
  const shot = async (name) => { const s = await call("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(out, name), Buffer.from(s.result.data, "base64")); };
  await until("hub loaded", "typeof data !== 'undefined' && data");
  const text = (sel) => js(`(() => [...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.innerText.replace(/\\s+/g, ' ').trim()).join(' || '))()`);
  fs.mkdirSync(out, { recursive: true });
  await click("Board"); await sleep(2500);
  console.log("BOARD cards:", (await text(".tk")).slice(0, 1800));
  await shot("1-board.png");
  const ids = JSON.parse(await js("JSON.stringify([...document.querySelectorAll('.tk .tid')].map((e) => e.textContent))"));
  console.log("card ids on board:", ids.length, ids.join(" "));
  // Details of the recurring card
  const card0 = ids.includes("flask-72j") ? "flask-72j" : ids[0];
  await js("(() => { const t = [...document.querySelectorAll('.tk')].find((x) => x.querySelector('.tid').textContent === " + JSON.stringify(card0) + "); t.querySelector('.ttl').click(); })()"); await sleep(2000);
  console.log("DETAILS (" + card0 + "):", (await js("document.body.innerText")).replace(/\s+/g, " ").slice(0, 1800));
  await shot("2-details.png");
  await click("Harness"); await sleep(2000);
  console.log("HARNESS:", (await js("document.body.innerText")).replace(/\s+/g, " ").slice(0, 1500));
  await shot("3-harness.png");
  await click("Agent swarm"); await sleep(2500);
  console.log("SWARM:", (await js("document.body.innerText")).replace(/\s+/g, " ").slice(0, 1500));
  await shot("4-swarm.png");
  for (const tab of ["Skills", "MCP", "Memory", "Beads"]) { if (await click(tab)) { await sleep(1200); console.log("TAB " + tab + " ->", (await js("document.body.innerText")).replace(/\s+/g, " ").slice(0, 300)); } else console.log("TAB " + tab + " not found"); }
  finish(0);
})().catch((e) => { console.log("ERR", e.stack || e.message); finish(1); });
