// The agent hub as one editor tab: your claude-mem memory, skills, chats, MCP servers and beads.
// Data is read here in the extension and handed to the page; the page can only ask for a few named actions.
const vscode = require("vscode");
const os = require("os");
const hub = require("./hub");
const suggest = require("./whereto");
const beads = require("./beads");
const queue = require("./queue");
const recur = require("./recur");
const dupes = require("./dupes");
const checks = require("./checks");
const bulk = require("./bulk");
const lessons = require("./lessons");
const improve = require("./improve");
const guard = require("./guard");
const skilltune = require("./skilltune");
const kanban = require("./kanban");
const cardmeta = require("./cardmeta");
const diffview = require("./diffview"); const gitbranch = require("./gitbranch");
const snippets = require("./snippets");
const trail = require("./trail");
const demo = require("./demo");
const fs = require("fs");
const path = require("path");
const swarm = require("./swarm");
const mcp = require("./mcpservers");
const DRAFT_PRESETS = { ideas: ["brainstorm"], plan: ["brainstorm", "planner"], spec: ["brainstorm", "planner", "spec"] };
const myagents = require("./myagents");
const workflows = require("./workflows");
let board = null; // the local REST server and board, started by the Open the board button

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function page(nonce) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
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
select{background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border,#444);padding:6px;border-radius:4px;font:inherit}
.hstat{padding:6px 2px}.ok{color:#4caf50}.bad{color:#f44336}
svg text{fill:var(--vscode-foreground,#ccc);font:12px var(--vscode-font-family)}
svg .sub{opacity:.65;font-size:10px}
.node{fill:var(--vscode-button-secondaryBackground,#3a3d41);stroke:var(--vscode-panel-border,#666);stroke-width:1;cursor:pointer}
.node.sel{stroke:#e6a700;stroke-width:2}
.node.cur{stroke:var(--vscode-textLink-foreground,#3794ff);stroke-width:3}
.node.good{fill:#142D24}.node.good:not(.sel):not(.cur){stroke:#39775A}.node.good ~ text{fill:#e6f0ea}.node.fail{fill:#2D1618}.node.fail:not(.sel):not(.cur){stroke:#7A3B40}.node.fail ~ text{fill:#f0e4e5}
.edge{stroke:var(--vscode-foreground,#ccc);opacity:.55;fill:none;stroke-width:1.5}
.chip{padding:3px 9px;font-size:12px}
.kan{display:grid;grid-template-columns:repeat(5,minmax(165px,1fr));gap:8px;overflow-x:auto;margin:10px 0}.kan .col{background:rgba(127,127,127,.07);border-radius:8px;padding:6px;min-height:90px}.kan .col>.ch{display:flex;align-items:center;gap:7px;margin:2px 4px 8px}.kan .ch .dot{width:8px;height:8px;border-radius:50%;background:#8b949e;flex:none}.kan .ch strong{font-weight:700;font-size:13px}.kan .ch .n{margin-left:auto;min-width:22px;height:22px;padding:0 6px;box-sizing:border-box;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;background:rgba(127,127,127,.25)}.kan .ch .n.zero{opacity:.45}.kan .col.doing .dot{background:#3794ff}.kan .col.waiting .dot{background:#e6a700}.kan .col.done .dot{background:#4fb286}.kan .col.blocked .dot{background:#e5534b}.kan .col .none{opacity:.5;font-size:12px;text-align:center;padding:14px 4px}
.kan .tk{border:1px solid var(--vscode-panel-border,#555);border-left:3px solid #8b949e;border-radius:8px;padding:8px 9px;margin-top:7px;background:var(--vscode-editor-background,#1e1e1e);box-shadow:0 1px 2px rgba(0,0,0,.25);transition:box-shadow .15s}.kan .tk:hover{box-shadow:0 3px 8px rgba(0,0,0,.35)}.kan .tk .ttl{display:block;font-weight:600;line-height:1.3}.kan .tk .meta{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-top:5px}.kan .tk .chip{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11px;background:rgba(127,127,127,.2)}.kan .tk .chip.prio-critical{background:#7A2B30;color:#ffd7d9}.kan .tk .chip.prio-high{background:#6b4f12;color:#ffe3a3}.kan .tk .chip.prio-low{opacity:.6}.kan .tk .chip.late{background:#7A2B30;color:#ffd7d9}
.kan .tk[draggable=true]{cursor:grab}.kan .col.over{outline:2px dashed #3794ff;outline-offset:-3px}.kan .tk .ttl{cursor:pointer}.kan .tk .lnk{background:none;border:0;padding:0;margin:0;color:var(--vscode-textLink-foreground,#3794ff);cursor:pointer;font-size:11px}.kan .tk .age{font-size:11px;opacity:.6}
.fbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0}.fbar label{display:flex;gap:5px;align-items:center}.fbar select{width:auto}
.drawer{position:fixed;top:0;right:0;bottom:0;width:min(400px,92vw);overflow:auto;box-sizing:border-box;padding:14px 16px;background:var(--vscode-editor-background,#1e1e1e);border-left:1px solid var(--vscode-panel-border,#555);box-shadow:-6px 0 18px rgba(0,0,0,.4);z-index:20;display:flex;flex-direction:column;gap:10px}
.drawer .chip{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11px;background:rgba(127,127,127,.2)}.drawer .meta{display:flex;flex-wrap:wrap;gap:5px;align-items:center}.drawer .tid{font-family:var(--vscode-editor-font-family,monospace);font-size:11px;opacity:.6}.drawer h3{margin:0}.drawer .x{align-self:flex-end}.drawer ul{margin:0;padding-left:18px}.drawer textarea,.drawer input,.drawer select{box-sizing:border-box;width:100%}.drawer .row2{display:grid;grid-template-columns:1fr 1fr;gap:8px}.drawer .note{border-left:3px solid #8886;padding:2px 8px}.drawer .note small{opacity:.65;display:block}.drawer .det{white-space:pre-wrap;opacity:.9}
.rv{border:1px solid #8883;border-radius:8px;padding:8px 10px;margin:8px 0}.rv .rvf{font-weight:600;margin:8px 0 3px}.rv .rvh{opacity:.55;font-size:11px;font-family:var(--vscode-editor-font-family,monospace)}
.rv .rvl{display:flex;gap:8px;font-family:var(--vscode-editor-font-family,monospace);font-size:12px;cursor:pointer;white-space:pre-wrap;word-break:break-all}.rv .rvl.add{background:rgba(63,185,80,.16)}.rv .rvl.del{background:rgba(248,81,73,.16)}.rv .rvl:hover{outline:1px solid #3794ff88}.rv .rvl .n{width:3.5em;text-align:right;opacity:.6;flex:none}
.rv .rvc{margin:2px 0 6px 4.5em;border-left:3px solid #e6a700;padding:3px 8px;white-space:pre-wrap}.rv .rvc textarea{width:100%;box-sizing:border-box}
.kan .tk .chip.unlock{background:rgba(79,178,134,.2);color:#7fd1ab}.kan .tk .tid{font-family:var(--vscode-editor-font-family,monospace);font-size:11px;opacity:.6}.kan .tk .tnote{display:block;opacity:.7;font-size:.9em;margin-top:4px}.kan .tk small{display:block;opacity:.65;margin-top:3px}.kan .tk button{margin:6px 4px 0 0;padding:3px 8px;font-size:12px}
.shots{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0}.shots figure{margin:0;flex:1 1 240px}.shots img{width:100%;border:1px solid #8884;border-radius:6px;background:#fff}.shots figcaption{opacity:.8;margin-bottom:3px}
.alarm{border:1px solid #7A3B40;background:#2D1618;color:#f0e6e6;border-radius:8px;padding:8px 10px;margin:6px 0}
.idea{border:1px solid #8883;border-radius:8px;padding:10px;margin:8px 0}.idea textarea,.idea input{width:100%;box-sizing:border-box;margin:6px 0}.idea .q{margin-top:10px}.idea .t{display:flex;gap:6px;align-items:center}
.kan .tk progress{width:100%;height:6px;accent-color:#3794ff}.kan .tk img{width:100%;border-radius:4px;background:#fff;border:1px solid #8884}
.kan .tk .why{color:#e08b90}.kan .tk .sum{opacity:.85;font-size:.9em;max-height:6.5em;overflow:auto}
.kan .tk input[type=checkbox],.kan .tk input[type=radio]{width:auto;min-width:0;max-width:none;flex:none;margin:2px 0 0;padding:0}
.kan .tk .bdpick{display:flex;flex-direction:column;gap:6px;border-top:1px solid #8883;padding-top:6px}.kan .tk .bdpick label{display:flex;gap:6px;align-items:flex-start;text-align:left}.kan .tk .bdpick label small{display:block}
.kan .tk textarea,.kan .tk select{width:100%;box-sizing:border-box}.kan .tk .tick{display:flex;gap:6px;align-items:center;font-size:.85em;opacity:.85}
.lesn{border:1px solid #8883;border-radius:8px;padding:8px 10px;margin:8px 0}.lesn summary{cursor:pointer}.lesn .lrow{display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap}.lesn .lrow input[type=text]{flex:1;min-width:200px}.lesn small{opacity:.8}
.imp{border:1px solid #8883;border-radius:8px;padding:10px 12px;margin:8px 0;display:flex;flex-direction:column;gap:8px}.imp progress{width:100%}.imp .two{display:grid;grid-template-columns:1fr 1fr;gap:8px}.imp .job{white-space:pre-wrap;border:1px solid #8883;border-radius:6px;padding:6px 8px;max-height:14em;overflow:auto;font-size:.9em}.imp textarea{width:100%;box-sizing:border-box}.imp .ok{color:#6fcf97}.imp .no{color:#e08b90}
.qbar{border:1px solid #8883;border-radius:8px;padding:8px 10px;margin:8px 0;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.kan .col.waiting .tk{border-color:#e6a700}.kan .col.doing .tk{border-color:#3794ff}.kan .col.done .tk{background:#142D24;border-color:#39775A;color:#e6f0ea}.kan .col.blocked .tk{border-style:dashed;border-left-style:solid;border-left-color:#e5534b;opacity:.85}
.versions{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}.versions .card{margin:6px 0;border-color:var(--vscode-panel-border,#555)}.versions .card.here{border-color:#39775A}.versions .big{font-size:15px}
.try{border-color:#39775A}.try select{margin:4px 6px 0 0}
.node.missing{stroke-dasharray:4 3;opacity:.75}
.warn{color:#e6a700}.row.bad{color:#f44336}
.edge.dyn{stroke-dasharray:5 4}
.meterbg{fill:var(--vscode-panel-border,#555)}.meterok{fill:#4caf50}.meterwarn{fill:#e6a700}.meterbad{fill:#f44336}
.node.work{fill:#3794ff55;stroke:#3794ff;stroke-width:2.5;animation:pulse 1.2s infinite}
.node.wait{fill:#e6a70066;stroke:#e6a700;stroke-width:2.5;animation:pulse 1.2s infinite}
@keyframes pulse{50%{stroke-opacity:.25}}
textarea{background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border,#444);padding:8px;border-radius:4px;font:inherit;width:100%;box-sizing:border-box;min-height:64px}
.log{font-family:var(--vscode-editor-font-family,monospace);font-size:12px;max-height:220px;overflow:auto;margin:6px 0 0}
.diff{max-height:340px;overflow:auto;font-family:var(--vscode-editor-font-family,monospace);font-size:12px}
.card{border:1px solid #e6a700;border-radius:6px;padding:10px 12px;margin:12px 0}
.form{border:1px solid var(--vscode-panel-border,#444);border-radius:6px;padding:12px;margin:10px 0;display:flex;flex-direction:column;gap:10px}
.form label{font-weight:600}
.form input[type=checkbox]{min-width:0}
.pick{max-height:190px;overflow:auto;border:1px solid var(--vscode-input-border,#444);border-radius:4px;padding:4px 8px}
.pick label{display:flex;gap:8px;align-items:baseline;font-weight:400;padding:3px 0}
.pick small{opacity:.65}
h3{font-size:14px;margin:22px 0 4px}
.steprow{display:flex;gap:6px;align-items:center}
.steprow input{flex:1;min-width:120px}
.steprow select{max-width:190px}
.steprow b{width:20px}
.steprow.par{padding-left:26px;font-size:12px;opacity:.85}
.steprow.par input{flex:none;min-width:0}
</style></head><body>
<header><h1>ZingZao agent hub</h1>
<div class="tabs" id="tabs"></div>
<div class="bar"><input id="q" placeholder="Filter this list"><button id="search" title="Search claude-mem for this text">Search memory</button><button id="connect" title="Give Claude Code, Codex and Gemini a search tool for this project">Connect project search</button><button id="viewer">Open full claude-mem viewer</button><button id="refresh">Refresh</button><span class="who" id="agents"></span></div></header>
<div id="list"></div>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
let data = null, catalog = null, tab = "memory", loadError = "";
const TABS = [["swarm","Agent swarm"],["board","Board"],["harness","Harness"],["how","How it works"],["memory","Memory"],["skills","Skills"],["chats","Chats"],["mcp","MCP"],["beads","Beads"],["find","Find skills"]];
const $ = (id) => document.getElementById(id);
const el = (tag, props, ...kids) => { const e = document.createElement(tag); Object.assign(e, props || {}); kids.forEach((k) => e.append(k)); return e; };
const when = (ms) => ms ? new Date(Number(ms)).toLocaleString() : "";
// A saved note or entry can become a Board task, or ride along as a note on a task that is already there (the agents read a task's notes).
const toBoard = (r, title, text) => {
  r.append(el("button", { textContent: "Make a task", title: "Put this on the Board as a new task. You can then give it to the agents.", onclick: () => send({ type: "x-task", title, text }) }),
    el("button", { textContent: "Add to a task as a note", title: "Pick a task on the Board. The agents read its notes when they work on it.", onclick: () => send({ type: "x-note", text }) }));
  return r;
};
const row = (title, sub, tag, label, act) => el("div", { className: "row" }, el("div", { className: "t" }, el("b", { textContent: title }), el("small", { textContent: sub || "" })), el("span", { className: "tag", textContent: tag || "" }), act ? el("button", { textContent: label, onclick: act }) : "");
const send = (m) => vscode.postMessage(m);
let mcpCat = null, mcpSources = [];
const NS = "http://www.w3.org/2000/svg";
const sv = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v)); if (text) e.textContent = text; return e; };
let hkind = "", selNode = "", howSel = "";
const DOT = { ok: "● ", partial: "◐ ", missing: "○ " };
const ask = (text) => send({ type: "send", text });
function graph(h) {
  const nodes = h.config.nodes || [], pos = {}, STEP = 160;
  nodes.forEach((n, i) => { pos[n.id] = 10 + i * STEP; });
  const g = sv("svg", { viewBox: "0 0 " + (20 + nodes.length * STEP) + " 200", width: "100%", height: "200", role: "img" });
  const mk = sv("marker", { id: "ah", viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto-start-reverse" });
  mk.append(sv("path", { d: "M0 0L10 5L0 10z", fill: "currentColor", opacity: ".6" }));
  const defs = sv("defs", {}); defs.append(mk); g.append(defs);
  (h.config.edges || []).forEach(([a, b, kind]) => {
    if (pos[a] === undefined || pos[b] === undefined) return;
    const x1 = pos[a] + 65, x2 = pos[b] + 65, d = pos[b] - pos[a];
    let path;
    if (d === STEP) path = "M" + (pos[a] + 130) + " 95L" + pos[b] + " 95";
    else if (d < -STEP) path = "M" + x1 + " 120Q" + ((x1 + x2) / 2) + " 195 " + x2 + " 122";
    else path = "M" + x1 + " 70Q" + ((x1 + x2) / 2) + " " + (d < 0 ? 15 : 5) + " " + x2 + " 68";
    g.append(sv("path", { d: path, class: "edge" + (kind === "dynamic" ? " dyn" : ""), "marker-end": "url(#ah)" }));
  });
  nodes.forEach((n) => {
    const x = pos[n.id], last = h.lastBy[n.id];
    const gates = n.type === "gate" ? Object.values(h.lastGate) : [];
    const cls = "node" + (n.id === selNode ? " sel" : "") + (n.id === h.stage ? " cur" : "") + (gates.length ? (gates.every(Boolean) ? " good" : " fail") : "");
    const grp = sv("g", {});
    grp.append(sv("title", {}, (n.hint || "") + (last ? " | last: " + last.id + " " + last.title : "") + " | click for details (dashed arrows are routed by the agent, solid ones are fixed checks)"));
    grp.append(sv("rect", { x, y: 70, width: 130, height: 50, rx: 6, class: cls }));
    grp.append(sv("text", { x: x + 65, y: 92, "text-anchor": "middle" }, n.label));
    grp.append(sv("text", { x: x + 65, y: 108, "text-anchor": "middle", class: "sub" }, n.type + (last ? " · " + last.id : "")));
    grp.onclick = () => { selNode = n.id; draw(); };
    g.append(grp);
  });
  return g;
}
const MAP = [
  { id: "you", x: 10, y: 150, label: "You", sub: "ask, steer, approve", text: "You ask for work, press buttons in the hub, mark things done and approve what runs. The hub and the files cost the model no tokens: they exist for you." },
  { id: "agent", x: 170, y: 150, label: "Agent", sub: "any coding agent", text: "Whichever coding agent is open on the right. It starts by reading the rules block and ACTIVE.md, does the work, and logs outcomes through trail.js." },
  { id: "rules", x: 170, y: 20, label: "Rules block", sub: "CLAUDE / AGENTS / GEMINI.md", keys: ["CLAUDE.md", "AGENTS.md", "GEMINI.md"] },
  { id: "hooks", x: 330, y: 20, label: "Hooks", sub: ".claude/settings.json", keys: [".claude/settings.json"] },
  { id: "skills", x: 490, y: 20, label: "Skills", sub: "zing-harness, research", keys: [".claude/skills/zing-harness/SKILL.md", ".claude/skills/zing-research/SKILL.md"] },
  { id: "trailjs", x: 330, y: 150, label: "trail.js", sub: "add, list, gate, verify", keys: [".zing/trail.js"] },
  { id: "jsonl", x: 490, y: 150, label: "trail.jsonl", sub: "the record, hash-chained", keys: [".zing/trail/trail.jsonl"] },
  { id: "active", x: 650, y: 100, label: "ACTIVE.md", sub: "read first, capped", keys: [".zing/ACTIVE.md"] },
  { id: "trailmd", x: 650, y: 200, label: "TRAIL.md + more", sub: "index, full text per kind", keys: [".zing/TRAIL.md", ".zing/trail/bug.md", ".zing/trail/decision.md"] },
  { id: "harness", x: 330, y: 280, label: "harness.json", sub: "graph, gates, loop cap", keys: [".zing/harness.json"] },
  { id: "know", x: 170, y: 280, label: "Knowledge docs", sub: "project-knowledge, .onboard", keys: ["docs/project-knowledge/index.md", "docs/codebase/ARCHITECTURE.md", ".onboard/INDEX.md", ".context/index.md"] },
  { id: "mem", x: 10, y: 280, label: "Memory", sub: "claude-mem, outside", text: "Your claude-mem notes and earlier chats live outside this folder. The trail never copies them: an entry points at them with mem: or chat: references, so you can see which memory an agent relied on." },
];
const WIRES = [["you", "agent", "asks"], ["rules", "agent", "read at start"], ["hooks", "agent", "brief at start"], ["skills", "agent", "on demand"], ["agent", "trailjs", "logs, looks up"], ["trailjs", "jsonl", "appends"], ["jsonl", "active", "renders"], ["jsonl", "trailmd", "renders"], ["harness", "trailjs", "gates, cap"], ["know", "agent", "read before code"], ["mem", "agent", "mem: refs"]];
function wiring(files) {
  const here = (keys) => (keys || []).some((k) => files.some((f) => f.rel === k && f.exists));
  const g = sv("svg", { viewBox: "0 0 800 340", width: "100%", height: "340", role: "img" });
  const mk = sv("marker", { id: "ah2", viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto-start-reverse" });
  mk.append(sv("path", { d: "M0 0L10 5L0 10z", fill: "currentColor", opacity: ".6" }));
  const defs = sv("defs", {}); defs.append(mk); g.append(defs);
  const by = {}; MAP.forEach((n) => { by[n.id] = n; });
  WIRES.forEach(([a, b, label]) => {
    const A = by[a], B = by[b], pt = (n, tx, ty) => { const cx = n.x + 65, cy = n.y + 22, dx = tx - cx, dy = ty - cy, k = Math.max(Math.abs(dx) / 65, Math.abs(dy) / 22) || 1; return [cx + dx / k, cy + dy / k]; };
    const [x1, y1] = pt(A, B.x + 65, B.y + 22), [ex, ey] = pt(B, A.x + 65, A.y + 22);
    g.append(sv("path", { d: "M" + x1 + " " + y1 + "L" + ex + " " + ey, class: "edge", "marker-end": "url(#ah2)" }));
    g.append(sv("text", { x: (x1 + ex) / 2, y: (y1 + ey) / 2 - 4, "text-anchor": "middle", class: "sub" }, label));
  });
  MAP.forEach((n) => {
    const ok = n.keys ? here(n.keys) : null;
    const grp = sv("g", {});
    grp.append(sv("rect", { x: n.x, y: n.y, width: 130, height: 44, rx: 6, class: "node" + (n.id === howSel ? " sel" : "") + (ok === true ? " good" : ok === false ? " missing" : "") }));
    grp.append(sv("text", { x: n.x + 65, y: n.y + 19, "text-anchor": "middle" }, n.label + (ok === true ? " ✓" : "")));
    grp.append(sv("text", { x: n.x + 65, y: n.y + 34, "text-anchor": "middle", class: "sub" }, n.sub));
    grp.onclick = () => { howSel = n.id; draw(); };
    g.append(grp);
  });
  return g;
}
function drawHow(rows, keep) {
  const hw = data.how || { files: [], timeline: [] };
  rows.push(el("div", { className: "empty", textContent: "How the pieces connect. Boxes with a tick exist in this folder; click any box to see what it is. Dashed outline means it is not set up here yet." }));
  rows.push(wiring(hw.files));
  const sel = MAP.find((n) => n.id === howSel);
  if (sel) {
    const fs2 = hw.files.filter((f) => (sel.keys || []).includes(f.rel));
    rows.push(el("div", { className: "hstat" }, el("b", { textContent: sel.label + ": " }), el("span", { textContent: sel.text || (fs2.length ? "" : "Not set up in this folder yet.") })));
    fs2.forEach((f) => rows.push(row(f.label, f.what + " Written by: " + f.writer + ". Read by: " + f.reader + ". Cost: " + f.cost + ".", f.exists ? "here" : "not here", f.exists && f.isFile ? "Open" : "", f.exists && f.isFile ? () => send({ type: "f-open", path: f.abs }) : null)));
  }
  rows.push(el("div", { className: "empty", textContent: "A worked example: a small todo page built through the loop (plan, build, verify, log, learn), with a bug found by a real failing test, a fix, reviews, follow-ups and a knowledge map. Everything in this tab can be explored in it." }));
  rows.push(el("div", { className: "bar" },
    hw.demoExists ? el("button", { textContent: hw.isDemo ? "You are in the demo" : "Open the demo project", disabled: hw.isDemo, onclick: () => send({ type: "d-open" }) }) : el("button", { textContent: "Create the demo project", title: hw.demoPath, onclick: () => send({ type: "d-create" }) }),
    el("span", { className: "tag", textContent: hw.demoPath || "" })));
  rows.push(el("div", { className: "empty", textContent: "Files in this folder (what each is, who writes it, who reads it, what it costs the model)" }));
  hw.files.filter((f) => keep(f.rel, f.label, f.what)).forEach((f) => rows.push(row((f.exists ? "✓ " : "○ ") + f.label, f.what + " Written by: " + f.writer + ". Read by: " + f.reader + ". Cost: " + f.cost + ".", f.rel, f.exists && f.isFile ? "Open" : "", f.exists && f.isFile ? () => send({ type: "f-open", path: f.abs }) : null)));
  rows.push(el("div", { className: "empty", textContent: "The story of this folder: what happened in each loop step, in order. Plan decides, build changes, verify runs the gates and reviews, log records, learn keeps what is worth keeping." }));
  (hw.timeline || []).forEach((gp) => {
    rows.push(el("div", { className: "hstat" }, el("b", { textContent: gp.stage.toUpperCase() + (gp.round ? "  (round " + gp.round + ")" : "") })));
    gp.entries.forEach((e) => rows.push(el("div", { className: "hstat" + (e.verdict === "fail" || /FAILED/.test(e.title) ? " bad" : "") }, el("span", { textContent: "   " + e.id + "  " + e.title + (e.files.length ? "   [" + e.files.join(", ") + "]" : "") + (e.refs.filter((r) => !/^file:/.test(r)).length ? "   → " + e.refs.filter((r) => !/^file:/.test(r)).join(", ") : "") }))));
  });
  if (!(hw.timeline || []).length) rows.push(el("div", { className: "empty", textContent: "Nothing logged here yet. Set up the harness in the Harness tab, or open the demo." }));
}

function drawHarness(rows, keep) {
  const h = data.harness;
  if (!h || !h.enabled) {
    rows.push(el("div", { className: "empty", textContent: (h && h.reason ? h.reason + " " : "") + "The harness adds a loop (plan, build, verify, log, learn), checks you can run with one click, and a verifiable trail of bugs, research, ideas, implementation and memory references. Setting it up adds a .zing folder, and a short rules block to CLAUDE.md, AGENTS.md and GEMINI.md so your agents log as they work." }));
    if (h && h.reason !== "Open a folder first.") rows.push(el("div", { className: "bar" }, el("button", { textContent: "Set up the harness in this folder", onclick: () => send({ type: "h-setup" }) })));
    return;
  }
  const v = h.verify;
  rows.push(el("div", { className: "hstat" }, el("b", { textContent: "Loop: " }), el("span", { textContent: (h.stage || "not started") + " · round " + h.rounds + "   " }), el("b", { textContent: "Trail: " }), el("span", { className: v.ok ? "ok" : "bad", textContent: v.ok ? "verified, " + v.count + " entries, head " + v.head.slice(0, 10) + (v.dangling && v.dangling.length ? " (" + v.dangling.length + " dangling references)" : "") : "BROKEN at line " + v.problem.line + (v.problem.id ? " (" + v.problem.id + ")" : "") + ": " + v.problem.why })));
  const lp = h.loop || {};
  rows.push(el("div", { className: "hstat" }, el("b", { textContent: "Goal: " }), el("span", { textContent: lp.goal || "not written yet (set loop.goal in .zing/harness.json)" }), el("span", { className: h.rounds >= lp.maxRounds ? "bad" : "", textContent: "   Round " + h.rounds + " of " + lp.maxRounds + " · stops when: " + (lp.stopWhen || "") })));
  rows.push(graph(h));
  const nd = (h.config.nodes || []).find((n) => n.id === selNode);
  if (nd) {
    rows.push(el("div", { className: "hstat" }, el("b", { textContent: nd.label + ": " }), el("span", { textContent: (nd.type || "") + (nd.model ? " · model: " + nd.model : "") + ((nd.skills || []).length ? " · skills: " + nd.skills.join(", ") : "") + ((nd.reads || []).length ? " · reads: " + nd.reads.join(", ") : "") })));
    rows.push(el("div", { className: "bar" },
      el("button", { textContent: "Move the loop here", onclick: () => send({ type: "h-stage", stage: nd.id }) }),
      el("button", { textContent: "Send this node's brief to the agent", title: "Only this node's open items, a few lines", onclick: () => ask("Run node .zing/trail.js brief --node " + nd.id + " and use it as your starting context for this step.") }),
      el("button", { textContent: "Close", onclick: () => { selNode = ""; draw(); } })));
    h.entries.filter((e) => e.node === nd.id).slice(0, 3).forEach((e) => rows.push(row(e.id + "  " + e.title, new Date(e.ts).toLocaleString() + " · " + e.by, e.kind)));
  }
  const gates = h.config.gates || [];
  rows.push(el("div", { className: "bar" }, ...gates.map((g) => el("button", { textContent: "Run gate: " + (g.name || g.id), title: g.command, onclick: () => send({ type: "h-gate", id: g.id }) })), el("button", { textContent: "Verify trail", onclick: () => send({ type: "h-verify" }) }), el("button", { textContent: "Open TRAIL.md", onclick: () => send({ type: "h-open" }) }), el("button", { textContent: "Run the check", title: "No model: chain, overdue follow-ups, token budget, ACTIVE.md size", onclick: () => send({ type: "h-check" }) }), el("button", { textContent: "Refresh agent rules", title: "Re-copy the trail script and rules block", onclick: () => send({ type: "h-setup" }) })));
  if (!gates.length) rows.push(el("div", { className: "empty", textContent: "No gates yet. Add checks (like your test command) to the gates list in .zing/harness.json and they will show up as buttons." }));
  const kn = h.knowledge || [];
  rows.push(el("div", { className: "hstat" }, el("b", { textContent: "Project knowledge: " }), el("span", { textContent: kn.length ? kn.join(", ") : "no map yet" })));
  rows.push(el("div", { className: "bar" },
    el("button", { textContent: "Map this codebase", title: "Your agent builds docs/project-knowledge with evidence", onclick: () => ask('Use the maintaining-codebase-knowledge skill in Bootstrap mode on this folder. If it is not available, use acquire-codebase-knowledge. Then log each document you created: node .zing/trail.js add knowledge "<title>" --ref <file path> --by <your name>') }),
    el("button", { textContent: "Explain a feature", title: "A file-cited explainer saved under .onboard", onclick: () => ask('Use the explain-codebase skill to explain the part of this project I name next, saving it under .onboard. Log it: node .zing/trail.js add knowledge "<title>" --ref .onboard/<slug>.md --by <your name>. The part I want explained: ') }),
    el("button", { textContent: "Research with citations", title: "Perplexity-style answer with a source for every claim, logged to the trail", onclick: () => ask("Use the zing-research skill to research this, with a source link for every claim, and log it to the trail. The question: ") }),
    el("button", { textContent: "Review independently", title: "A reviewer checks each requirement against evidence", onclick: () => ask("Act as an independent reviewer of the latest work. Check each requirement against evidence (test output, file and line), and log one review entry per requirement: node .zing/trail.js add review '<requirement>: <result>' --verdict pass|fail --ref <ids> --by <your name>.") }),
    h.hooks ? el("span", { className: "tag", textContent: "Claude Code hook installed" }) : el("button", { textContent: "Add the Claude Code hook", title: "Every new chat starts with the trail brief", onclick: () => send({ type: "h-hooks" }) }),
    h.pushGate === "on" ? el("span", { className: "tag", textContent: "Push gate on" }) : h.pushGate === "off" ? el("button", { textContent: "Add a push gate", title: "Run the gates before every git push and block it if one fails", onclick: () => send({ type: "h-pushgate" }) }) : el("span", { className: "tag", textContent: h.pushGate === "other" ? "Push gate: another pre-push hook exists" : "Push gate: not a git repo" })));
  rows.push(el("div", { className: "empty", textContent: "Harness check (the nine parts of an agent harness, and what it can prove)" }));
  (h.audit || []).forEach((a) => rows.push(el("div", { className: "hstat " + (a.status === "ok" ? "ok" : a.status === "missing" ? "bad" : "") }, el("b", { textContent: DOT[a.status] + a.name + ": " }), el("span", { textContent: a.detail }))));
  if ((h.repeats || []).length) {
    rows.push(el("div", { className: "empty", textContent: "Seen more than once (turn each into a test, lint rule or agent rule)" }));
    h.repeats.forEach((r) => rows.push(row(r.what + " x" + r.count, r.ids.join(", "), "repeat", "Fix for good", () => ask("This keeps happening: " + r.what + " (" + r.ids.join(", ") + "). Propose one durable fix (a test, a lint rule, or a line in the agent rules) and ask me before adding it."))));
  }
  const c = h.cost || {};
  rows.push(el("div", { className: "hstat " + (c.state === "over" ? "bad" : c.state === "warn" ? "warn" : "") }, el("b", { textContent: "Token cost: " }), el("span", { textContent: "logged " + (c.logged || 0) + " tokens in " + (c.withTokens || 0) + " of " + (c.entries || 0) + " entries (self-reported by agents) · " + (c.budget ? "this round " + c.round + " of " + c.budget : "no loop budget set (loop.tokenBudget in harness.json)") + " · every session starts with ACTIVE.md about " + (c.activeTokens || 0) + " tokens (cap 700) plus the rules block about " + (c.rulesTokens || 0) })));
  if (c.budget) {
    const m = sv("svg", { viewBox: "0 0 100 6", width: "100%", height: "6", preserveAspectRatio: "none" });
    m.append(sv("rect", { x: 0, y: 0, width: 100, height: 6, class: "meterbg" }), sv("rect", { x: 0, y: 0, width: Math.min(100, Math.round(100 * c.round / c.budget)), height: 6, class: c.state === "over" ? "meterbad" : c.state === "warn" ? "meterwarn" : "meterok" }));
    rows.push(m);
  }
  const w = h.work || { specs: [], coverage: { done: 0, total: 0 }, followups: [], bugs: [], lookups: [] };
  rows.push(el("div", { className: "empty", textContent: "Work: spec coverage " + w.coverage.done + "/" + w.coverage.total + " implemented · " + w.followups.length + " open follow-ups · " + w.bugs.length + " open bugs · " + w.lookups.length + " recent code lookups" }));
  const pl = h.plan || { items: [], total: 0, passed: 0, next: null };
  rows.push(el("div", { className: "empty", textContent: "Plan: " + pl.passed + " of " + pl.total + " items pass. An item passes only with an implementation, a passing gate and a review from a different agent. Add one with: node .zing/trail.js plan add 'title' --accept 'what proves it' --gate tests --files 'src/**'" }));
  pl.items.forEach((x) => { const r = row((x.passes ? "✓ " : "○ ") + x.id + "  " + x.title, "accept: " + x.contract.acceptance.join(" | ") + (x.contract.files ? " · files: " + x.contract.files.join(", ") : "") + (x.passes ? "" : " · missing: " + x.why.join("; ")), x.holder ? "held by " + x.holder : x.passes ? "passes" : "open"); if (!x.passes && !x.holder && !x.closed) r.append(el("button", { className: "on", textContent: "Give to agents", title: "The agent swarm takes this, works on it in a copy, and asks you to approve", onclick: () => send({ type: "h-give", id: x.id }) }), el("button", { textContent: "Give to chat", title: "Sends this item with its contract to your agent in chat", onclick: () => ask("Take plan item " + x.id + " (" + x.title + "). Run node .zing/trail.js claim " + x.id + " --by <your name>, then build it to its contract: " + x.contract.acceptance.join("; ") + (x.contract.files ? ". Only touch: " + x.contract.files.join(", ") : "") + ". Prove it with the gate" + (x.contract.gate ? " " + x.contract.gate : "") + ", then release the claim.") })); rows.push(r); });
  (h.instincts || []).forEach((i) => { const r = row("Habit: " + i.suggestion, "seen by a hook, confidence " + i.confidence + (i.promoted ? " · already in the rules" : ""), i.kind); if (!i.promoted) r.append(el("button", { textContent: "Add to rules", title: "Writes this line into CLAUDE.md, AGENTS.md and GEMINI.md", onclick: () => send({ type: "h-promote", key: i.key }) })); r.append(el("button", { textContent: "Dismiss", onclick: () => send({ type: "h-dismiss", key: i.key }) })); rows.push(r); });
  rows.push(el("div", { className: "bar" },
    el("button", { textContent: "Open the board in a browser", title: "A local page and REST API for this folder (this computer only, needs a token)", onclick: () => send({ type: "h-board" }) }),
    el("button", { textContent: "Compact the trail", title: "One digest entry for older work; nothing is deleted", onclick: () => send({ type: "h-compact" }) }),
    el("button", { textContent: "Export contracts (JSON + Pydantic)", title: "Writes .zing/contracts for Python or other tools", onclick: () => send({ type: "h-contracts" }) }),
    h.observeHook ? el("span", { className: "tag", textContent: "Learning habits" }) : el("button", { textContent: "Learn habits (Claude Code hook)", title: "Counts repeated edits and failing commands, never arguments", onclick: () => send({ type: "h-observe" }) }),
    el("span", { className: "tag", textContent: h.telemetry ? "Traces: on" : "Traces: off (set telemetry.otlp in harness.json)" })));
  rows.push(el("div", { className: "empty", textContent: "Agents: " + (h.claims || []).length + " claims · " + (h.worktrees || []).length + " workspaces · " + (h.questions || []).length + " questions for you. Several agents can work at once: each takes items with a claim, and each can have its own workspace (a git worktree) so they never edit the same files." }));
  (h.questions || []).forEach((q) => { const r = row(q.id + "  " + q.title, (q.text || "") + " Asked by " + q.by, "needs you", "Answer", () => send({ type: "h-answer", id: q.id })); r.classList.add("bad"); rows.push(r); });
  (h.claims || []).forEach((c) => rows.push(row(c.id + "  " + c.by + " has " + c.target, c.role === "review" ? "reviewing (a different agent than the builder)" : "building", c.role, "Release", () => send({ type: "h-release", id: c.id }))));
  (h.worktrees || []).forEach((w) => { const r = row("Workspace: " + w.name, w.branch + " · " + w.changes + " uncommitted · " + w.ahead + " commit(s) not merged into this branch · " + w.dir, "worktree", "Remove", () => send({ type: "h-wt-rm", name: w.name })); r.append(el("button", { textContent: "Merge", title: "Needs a claim, a passing review from a different agent and passing gates", disabled: !w.ahead, onclick: () => send({ type: "h-wt-merge", name: w.name }) })); rows.push(r); });
  rows.push(el("div", { className: "bar" }, h.enforce && h.guardHook ? el("span", { className: "tag", textContent: "Rules enforced (Claude Code)" }) : el("button", { textContent: "Enforce the rules", title: "Claude Code can then only edit after claiming an item; reviewers cannot edit; workspaces stay inside their folder", onclick: () => send({ type: "h-enforce" }) }), h.worktrees && h.pushGate !== "no-git" ? el("button", { textContent: "Start an agent", title: "Pick a role and an agent: it gets its own workspace and opens with its instructions ready", onclick: () => send({ type: "h-wt-add" }) }) : el("span", { className: "tag", textContent: "Agent workspaces need a git repository with a commit" })));
  const mark = (x, state) => () => send({ type: "h-status", id: x.id, state });
  const giveTo = (r, id) => {
    const held = (h.claims || []).find((c) => c.target === id && c.role === "build");
    r.append(held ? el("span", { className: "tag", textContent: held.by === "swarm" ? "the agents are on it" : held.by + " is on it" }) : el("button", { className: "on", textContent: "Give to agents", title: "The agent swarm takes this, works on it in a copy, and asks you to approve", onclick: () => send({ type: "h-give", id }) }));
    return r;
  };
  w.specs.filter((x) => x.open && !x.implemented).forEach((x) => rows.push(row(x.id + "  " + x.title, "no implementation entry yet", "spec", "Mark done", mark(x, "done"))));
  w.followups.forEach((f) => { const r = giveTo(row(f.id + "  " + f.title, (f.due ? "due " + f.due + (f.overdue ? " OVERDUE" : "") : "no due date") + " · from " + f.from, "follow-up", "Mark done", mark(f, "done")), f.id); if (f.overdue) r.classList.add("bad"); rows.push(r); });
  w.bugs.forEach((b) => rows.push(giveTo(row(b.id + "  " + b.title, "open", "bug", "Mark fixed", mark(b, "fixed")), b.id)));
  w.lookups.forEach((l) => rows.push(toBoard(row(l.id + "  " + l.title, (l.refs || []).join(", "), "lookup", "Use in chat", () => ask("Look at lookup entry " + l.id + " first (node .zing/trail.js show " + l.id + ") before searching the code again.")), l.title, l.title + (l.text ? String.fromCharCode(10) + l.text : "") + " (trail entry " + l.id + ")")));
  const wrapE = (e, r) => (["bug", "followup"].includes(e.kind) ? r : toBoard(r, e.title, e.title + (e.text ? String.fromCharCode(10) + e.text : "") + " (trail entry " + e.id + ")"));
  const sk = h.skills || { used: [], idle: [], never: 0 };
  rows.push(el("div", { className: "empty", textContent: "Skills seen in the trail: " + (sk.used.length ? sk.used.map((x) => x.name + " x" + x.uses).join(", ") : "none yet (agents log them with --ref skill:<name>)") + " · " + sk.never + " installed skills never referenced" + (sk.idle.length ? " · idle over 30 days: " + sk.idle.map((x) => x.name).join(", ") : "") }));
  const kindSel = el("select", {}, ...Object.entries(h.kinds).map(([k, name]) => el("option", { value: k, textContent: name })));
  const title = el("input", { placeholder: "Short title" }), text = el("input", { placeholder: "Details (optional, 400 words max)" });
  const refs = el("input", { placeholder: "Refs, comma separated (file:a.py, BUG-0001, mem:12)" }), from = el("input", { placeholder: "From ID (follow-up)" }), due = el("input", { placeholder: "Due YYYY-MM-DD" });
  rows.push(el("div", { className: "bar" }, kindSel, title, text));
  rows.push(el("div", { className: "bar" }, refs, from, due, el("button", { textContent: "Add to trail", onclick: () => { if (title.value.trim()) send({ type: "h-add", kind: kindSel.value, title: title.value, text: text.value, refs: refs.value.split(",").map((x) => x.trim()).filter(Boolean), from: from.value.trim(), due: due.value.trim() }); } })));
  rows.push(el("div", { className: "bar" }, ...[["", "All"], ...Object.entries(h.kinds)].map(([k, name]) => el("button", { className: "chip" + (hkind === k ? " on" : ""), textContent: name + (k ? " (" + (h.counts[k] || 0) + ")" : " (" + h.total + ")"), onclick: () => { hkind = k; draw(); } }))));
  h.entries.filter((e) => (!hkind || e.kind === hkind) && keep(e.id, e.title, e.text, e.by, e.kind, (e.refs || []).join(" "), (e.sources || []).join(" "))).slice(0, 120).forEach((e) => rows.push(wrapE(e, row(e.id + "  " + e.title, new Date(e.ts).toLocaleString() + " · " + e.by + ((e.refs || []).length ? " · refs: " + e.refs.join(", ") : "") + ((e.sources || []).length ? " · sources: " + e.sources.join(" ") : "") + (e.verdict ? " · verdict: " + e.verdict : "") + (e.confidence ? " · confidence: " + e.confidence : "") + (e.rev ? " · rev " + e.rev : "") + (e.text ? " · " + e.text.slice(0, 140) : ""), e.kind + (h.states && h.states[e.id] ? " · " + h.states[e.id] : ""), "Use in chat", () => send({ type: "send", text: "Look at trail entry " + e.id + " first (run: node .zing/trail.js show " + e.id + ") and use it for this task." })))));
}
let swRev = { run: "", comments: [], open: "", draft: "", message: "" };
let sw = null, swJson = "", swRun = "", swAgent = "", swGoal = "", swRunner = "claude", swNew = false, swNote = "";
const SW_NODES = [
  ["brainstorm-simple", "Brainstormer", "simplest way", 10, 20], ["brainstorm-user", "Brainstormer", "the user", 10, 100], ["brainstorm-risk", "Brainstormer", "risks", 10, 180],
  ["planner", "Planner", "makes the tasks", 215, 100], ["builder", "Builder", "writes the code", 420, 100], ["tester", "Tester", "runs your tests", 625, 100],
  ["bugfixer", "Bug fixer", "fixes failures", 625, 230], ["reviewer", "Reviewer", "fresh eyes", 830, 100], ["you", "You", "approve or reject", 830, 230], ["deployer", "Deployer", "copies it in", 625, 330]];
const SW_EDGES = ["M160 45 C190 45 190 115 213 120", "M160 125 L213 125", "M160 205 C190 205 190 135 213 130", "M365 125 L418 125", "M570 125 L623 125", "M775 125 L828 125",
  "M680 150 L680 228", "M720 228 L720 152", "M880 150 C860 215 820 245 777 250", "M930 150 L930 228", "M828 262 L777 262", "M880 280 C860 330 830 355 777 355"];
function swLast(run, id) { const all = run.agents.filter((a) => a.agent === id); return all[all.length - 1]; }
function swClass(run, id) {
  if (!run) return "node";
  if (id === "you") return run.status === "waiting" ? "node wait" : run.status === "deployed" ? "node good" : run.status === "rejected" ? "node fail" : "node";
  const a = swLast(run, id);
  if (!a) return "node missing";
  if (a.status === "working") return "node work";
  if (a.status !== "done" || a.summary.indexOf("Tests fail") === 0 || a.summary.indexOf("Changes requested") === 0) return "node fail";
  return "node good";
}
let swTry = { note: "", model: "", skill: "", adv: false }, swTold = { key: "", text: "" }, swToldOpen = "";
const SW_AGAIN = { "brainstorm-simple": "brainstorm", "brainstorm-user": "brainstorm", "brainstorm-risk": "brainstorm", planner: "planner", builder: "builder", bugfixer: "bugfixer", reviewer: "reviewer" };
const SW_AFTER = { brainstorm: "All three brainstormers and everyone after them run again.", planner: "The brainstormers keep their ideas. The planner and everyone after it run again.", builder: "The plan stays the same. The builder and everyone after it run again.", bugfixer: "The builder's code stays as it was. The bug fixer and everyone after it run again.", reviewer: "The code stays exactly the same. Only the reviewer runs again." };
function swTryPanel(run) {
  const node = SW_NODES.find((n) => n[0] === swAgent), name = node ? node[1] + " (" + node[2] + ")" : swAgent;
  const key = run.id + " " + swAgent, box = el("div", { className: "card try" }, el("b", { textContent: name }));
  if (!SW_AGAIN[swAgent]) {
    box.append(el("div", { className: "hstat", textContent: swAgent === "tester" ? "The tester is not an AI: it only runs your test command, so there is nothing to tell it. To change what gets tested, try the builder again." : "The deployer is not an AI: it only copies approved files into your project." }));
    return box;
  }
  if (swLast(run, swAgent)) {
    const d = el("details", {}, el("summary", { textContent: "What it was told, word for word" }), el("pre", { className: "diff", textContent: swTold.key === key ? swTold.text || "Nothing was saved for this agent." : "Reading…" }));
    d.open = swToldOpen === key;
    d.ontoggle = () => {
      if (d.open) { swToldOpen = key; if (swTold.key !== key) send({ type: "s-told", id: run.id, agent: swAgent }); }
      else if (swToldOpen === key) swToldOpen = "";
    };
    box.append(d);
  }
  const why = ["starting", "running"].indexOf(run.status) >= 0 ? "You can try this agent again as soon as the agents have finished."
    : run.status === "deployed" ? "This version is already in your project. Press Undo this run first, then you can try this agent again."
    : run.points.indexOf(SW_AGAIN[swAgent]) < 0 ? (swAgent === "bugfixer" ? "The bug fixer was not needed in this run, so there is nothing to try again here." : "This run has no saved starting point for this agent (it may be from before this update). Run the task once more and you can try it from here.") : "";
  if (why) { box.append(el("div", { className: "hstat", textContent: why })); return box; }
  const note = el("textarea", { value: swTry.note, placeholder: "What should be different? For example: keep it simple, I am a beginner" });
  note.oninput = () => { swTry.note = note.value; };
  const model = el("select", {}, ...[["", "Same model"], ["haiku", "Haiku: fastest"], ["sonnet", "Sonnet: balanced"], ["opus", "Opus: strongest"]].map(([v, t]) => el("option", { value: v, textContent: t })));
  model.value = swTry.model; model.onchange = () => { swTry.model = model.value; };
  const names = ((data && data.skills) || []).map((x) => x.name);
  const skill = el("select", {}, el("option", { value: "", textContent: "No extra skill" }), ...names.map((x) => el("option", { value: x, textContent: x })));
  skill.value = swTry.skill; skill.onchange = () => { swTry.skill = skill.value; };
  const adv = el("details", {}, el("summary", { textContent: "Advanced: model and skill for this agent" }), el("div", {}, model, skill));
  adv.open = swTry.adv; adv.ontoggle = () => { swTry.adv = adv.open; };
  box.append(el("div", { className: "hstat", textContent: "Try this step again differently. " + SW_AFTER[SW_AGAIN[swAgent]] + " This version is kept, so you can compare the two." }), note, adv,
    el("div", { className: "bar" },
      el("button", { className: "on", textContent: "Try again", onclick: () => send({ type: "s-whatif", id: run.id, agent: swAgent, note: swTry.note, model: swTry.model, skill: swTry.skill }) }),
      el("button", { textContent: "Run it again unchanged", title: "AI answers a little differently every time. This shows you how much changes by luck alone.", onclick: () => send({ type: "s-whatif", id: run.id, agent: swAgent, again: true }) })));
  return box;
}
// What happened in a run, step by step, with the change after each round and what the tools did. Loaded only when opened.
let bdSelMode = false, bdSel = [];
const swTl = {}, swTlOpen = {}, swTlDiff = {}, swTlAll = {}, swTlAsked = {};
function swTimeline(run) {
  const box = el("details", {}, el("summary", { textContent: "Run timeline: what happened, step by step" }));
  box.open = !!swTlOpen[run.id];
  // Only a real change by the person counts. A box that is drawn already open can fire its toggle event by itself, and answering that would
  // ask again, redraw, and fire again without end, so the page would never hold still long enough to click.
  box.ontoggle = () => { if (box.open === !!swTlOpen[run.id]) return; swTlOpen[run.id] = box.open; if (box.open) { swTlAsked[run.id] = true; send({ type: "s-timeline", id: run.id }); } };
  if (!box.open) return box;
  const items = swTl[run.id];
  if (!items) {
    if (!swTlAsked[run.id]) { swTlAsked[run.id] = true; send({ type: "s-timeline", id: run.id }); }
    return (box.append(el("small", { textContent: "Loading…" })), box);
  }
  const quiet = !swTlAll[run.id];
  const shown = items.filter((x) => !quiet || !["call", "result"].includes(x.kind));
  box.append(el("small", { textContent: "Each step in order. The change after each round is saved, so you can see which round it went wrong in." }),
    el("button", { textContent: "Refresh", onclick: () => send({ type: "s-timeline", id: run.id }) }),
    el("label", {}, el("input", { type: "checkbox", checked: !quiet, onchange: (ev) => { swTlAll[run.id] = ev.target.checked; draw(); } }), el("span", { textContent: " Show every tool call and what it returned" })));
  const start = (items[0] || {}).t || 0;
  shown.forEach((x) => {
    const row = el("div", { className: "hstat" + (x.bad ? " bad" : x.kind === "snapshot" ? " warn" : "") }, el("small", { textContent: "+" + Math.max(0, Math.round(x.t - start)) + "s  " }), el("b", { textContent: (x.agent ? x.agent + ": " : "") }), el("span", { textContent: x.text }));
    if (x.diff) {
      const key = run.id + "/" + x.diff;
      row.append(el("button", { textContent: swTlDiff[key] ? "Hide the change" : "See the change", onclick: () => { if (swTlDiff[key]) { delete swTlDiff[key]; draw(); } else send({ type: "s-snapshot", id: run.id, file: x.diff }); } }));
      if (swTlDiff[key]) row.append(el("pre", { className: "log", textContent: swTlDiff[key] }));
    }
    box.append(row);
  });
  return box;
}
function swVersions(run) {
  const of = (x) => (x.whatif ? x.whatif.root : x.id);
  const all = sw.runs.filter((x) => of(x) === of(run)).sort((a, b) => (a.started || 9e12) - (b.started || 9e12));
  if (all.length < 2) return "";
  return el("div", {}, el("h3", { textContent: "Compare the versions" }),
    el("div", { className: "versions" }, ...all.map((x, i) => {
      const w = x.whatif, t = x.agents.filter((a) => a.agent === "tester").pop();
      const what = !w ? "What the agents made first" : (w.note ? '"' + w.note + '"' : w.model || w.skill ? "" : "nothing changed, run again") + (w.model ? "  · model: " + w.model : "") + (w.skill ? "  · skill: " + w.skill.name : "");
      const c = el("div", { className: "card" + (x.id === run.id ? " here" : "") },
        el("b", { textContent: i ? "Try " + i + ": " + ((SW_NODES.find((n) => n[0] === w.agent) || [0, w.agent])[1]) : "Original" }),
        el("div", { className: "hstat", textContent: what }),
        el("div", { className: "hstat" + (x.status === "waiting" ? " warn" : x.status === "deployed" ? " ok" : ""), textContent: x.status === "waiting" ? "Ready for you to decide" : SW_STATUS[x.status] || x.status }));
      if (x.stats) c.append(el("div", { className: "hstat big", textContent: "+" + x.stats.added + " lines,  -" + x.stats.removed + " lines" }));
      if (t && t.summary) c.append(el("div", { className: "hstat", textContent: t.summary }));
      if (x.stats && x.stats.review) c.append(el("div", { className: "hstat", textContent: "Reviewer: " + x.stats.review }));
      if (x.stats) c.append(el("details", {}, el("summary", { textContent: "See the code" }), el("pre", { className: "diff", textContent: x.stats.diff || "(no changes)" })));
      const bar = el("div", { className: "bar" });
      if (x.status === "waiting" && x.approval && x.approval.kind === "final") bar.append(el("button", { className: "on", textContent: "Keep this", title: "Adds this version to your project and turns the others down", onclick: () => send({ type: "s-decide", id: x.id, action: "approve" }) }));
      if (x.id !== run.id) bar.append(el("button", { textContent: "Look", onclick: () => { swNew = false; swRun = x.id; draw(); } }));
      c.append(bar);
      return c;
    })),
    el("small", { textContent: "Keep one and the others are turned down by themselves. One try can look better by luck, so if it is close, use Run it again unchanged." }));
}
let bdata = null, bdJson = "", bdForm = { title: "", text: "", after: "", priority: "", due: "" };
let gr = { step: "", idea: "", qs: [], ans: [], tasks: [], error: "" };
function drawIdea() {
  const box = el("div", { className: "idea" });
  const add = (...x) => box.append(...x);
  const cancel = el("button", { textContent: "Start over", onclick: () => { gr = { step: "", idea: gr.idea, qs: [], ans: [], tasks: [], error: "" }; draw(); } });
  if (gr.error) add(el("div", { className: "hstat warn", textContent: gr.error }));
  if (gr.step === "") {
    const t = el("textarea", { value: gr.idea, rows: 2, placeholder: "For example: I want a notes app" });
    t.oninput = () => { gr.idea = t.value; };
    add(el("b", { textContent: "Have an idea, but not the tasks?" }), el("div", { className: "tag", textContent: "Say it in your own words. Claude asks you a few questions, then splits it into small tasks for this board." }), t,
      el("div", { className: "bar" }, el("button", { className: "on", textContent: "Ask me questions", onclick: () => { if (!gr.idea.trim()) return; gr.step = "asking"; gr.error = ""; send({ type: "b-grill", idea: gr.idea }); draw(); } })));
  } else if (gr.step === "asking" || gr.step === "splitting" || gr.step === "putting") {
    add(el("b", { textContent: { asking: "Thinking of what to ask you…", splitting: "Splitting it into tasks…", putting: "Putting them on the board…" }[gr.step] }), el("div", { className: "tag", textContent: "This takes about half a minute." }));
  } else if (gr.step === "answer") {
    add(el("b", { textContent: "A few questions first. Pick an answer, or write your own." }));
    gr.qs.forEach((q, i) => {
      const own = el("input", { value: gr.ans[i] || "", placeholder: "Your answer" });
      own.oninput = () => { gr.ans[i] = own.value; };
      add(el("div", { className: "q" }, el("div", { textContent: (i + 1) + ". " + q.q }),
        el("div", { className: "bar" }, ...q.options.map((o) => el("button", { textContent: o, className: gr.ans[i] === o ? "on" : "", onclick: () => { gr.ans[i] = o; draw(); } }))), own));
    });
    add(el("div", { className: "bar" }, el("button", { className: "on", textContent: "Make the tasks", onclick: () => { gr.step = "splitting"; gr.error = ""; send({ type: "b-grill", idea: gr.idea, answers: gr.qs.map((q, i) => ({ q: q.q, a: (gr.ans[i] || "").trim() || "You decide." })) }); draw(); } }), cancel));
  } else {
    add(el("b", { textContent: "Here are the tasks. Change any wording, or remove what you don't want." }));
    gr.tasks.forEach((task, i) => {
      const name = el("input", { value: task.title });
      name.oninput = () => { task.title = name.value; };
      const waits = task.after.map((n) => gr.tasks[n]).filter(Boolean).map((x) => x.title);
      add(el("div", { className: "q" }, el("div", { className: "t" }, name, el("button", { textContent: "Remove", onclick: () => {
        gr.tasks.splice(i, 1);
        gr.tasks.forEach((x) => { x.after = x.after.filter((n) => n !== i).map((n) => n > i ? n - 1 : n); });
        draw();
      } })), el("small", { textContent: (waits.length ? "Waits for: " + waits.join(", ") + ". " : "Can start right away. ") + (task.text || "") })));
    });
    add(el("div", { className: "bar" }, el("button", { className: "on", textContent: "Put these on the board", onclick: () => { if (!gr.tasks.length || gr.tasks.some((x) => !x.title.trim())) return; gr.step = "putting"; gr.error = ""; send({ type: "b-grill-put", tasks: gr.tasks }); draw(); } }), cancel));
  }
  return box;
}
let bdPick = null, bdTicks = [], bdAsk = {}, lsText = {}, lsAdd = "", lsOpen = null, bdDetail = null, bdFilter = { who: "", prio: "" }, bdMsg = "", bdNoteText = {}, snName = "", snText = "";
// Lock a rule behind a test that is already in the project, so changing that test is flagged next to Approve.
function lockRow(x) {
  if (x.test) return el("div", { className: "lrow" }, el("small", { textContent: "Locked behind " + x.test + ". A run that changes or deletes it is flagged next to Approve." }),
    el("button", { textContent: "Unlock", onclick: () => send({ type: "l-unlock", id: x.id }) }));
  const files = (bdata.lessons && bdata.lessons.testFiles) || [];
  if (!files.length) return el("small", { textContent: "No test files found in this project to lock it behind. Ask the agents to write one, then it can be locked." });
  const sel = el("select", {}, el("option", { value: "", textContent: "Lock it behind a test…" }), ...files.map((f) => el("option", { value: f, textContent: f })));
  sel.onchange = () => { if (sel.value) send({ type: "l-lock", id: x.id, test: sel.value }); };
  return el("div", { className: "lrow" }, sel);
}
function bdLessons() {
  const L = bdata.lessons;
  if (!L) return "";
  const box = el("details", { className: "lesn" });
  box.open = lsOpen === null ? L.suggested.length > 0 : lsOpen;
  box.ontoggle = () => { lsOpen = box.open; };
  box.append(el("summary", {}, el("b", { textContent: "What you have taught the agents" }),
    el("small", { textContent: "   " + (L.suggested.length ? L.suggested.length + (L.suggested.length === 1 ? " new rule to look at · " : " new rules to look at · ") : "") + L.approved.length + " in use" })));
  box.append(el("small", { textContent: "When you ask for changes, ZingZao keeps your words. Say the same thing " + L.threshold + " times, or start with remember:, and it suggests a rule. Nothing reaches the agents until you approve it." }));
  L.suggested.forEach((x) => {
    const t = el("input", { type: "text", value: lsText[x.id] === undefined ? x.text : lsText[x.id] });
    t.oninput = () => { lsText[x.id] = t.value; };
    box.append(el("div", { className: "lrow" }, el("small", { textContent: x.explicit ? "You said remember" : "You said this " + x.count + " times" }), t,
      el("button", { className: "on", textContent: "Approve", onclick: () => send({ type: "l-approve", id: x.id, text: t.value }) }),
      el("button", { textContent: "No thanks", onclick: () => send({ type: "l-dismiss", id: x.id }) })));
  });
  L.approved.forEach((x) => box.append(el("div", { className: "lrow" }, el("span", { textContent: "✓ " + x.text }),
    x.repeats ? el("small", { className: "no", textContent: "you have still had to say this " + x.repeats + (x.repeats === 1 ? " time since" : " times since") }) : "",
    el("button", { textContent: x.inClaudeMd ? "In CLAUDE.md" : "Also add to CLAUDE.md", disabled: x.inClaudeMd, onclick: () => send({ type: "l-claude", id: x.id }) }),
    el("button", { textContent: "Remove", onclick: () => send({ type: "l-remove", id: x.id }) }),
    lockRow(x))));
  if (L.noticed.length) {
    box.append(el("small", { textContent: "Asked for once or twice so far:" }));
    L.noticed.forEach((x) => box.append(el("div", { className: "lrow" }, el("small", { textContent: x.text + "  (" + x.count + "×)" }),
      el("button", { textContent: "Make it a rule now", onclick: () => send({ type: "l-approve", id: x.id, text: x.text }) }),
      el("button", { textContent: "Forget it", onclick: () => send({ type: "l-dismiss", id: x.id }) }))));
  }
  const add = el("input", { type: "text", value: lsAdd, placeholder: "Teach a rule yourself, for example: keep it to one file" });
  add.oninput = () => { lsAdd = add.value; };
  box.append(el("div", { className: "lrow" }, add, el("button", { textContent: "Teach this rule", onclick: () => { const v = lsAdd.trim(); if (!v) return; lsAdd = ""; send({ type: "l-add", text: v }); } })));
  return box;
}
// What parallel builders mean for one task, in plain words, with a cost preview from the person's own runs.
// The agents a task can choose from, in the order they run. Presets fill the ticks in one click.
const BD_AGENTS = [["brainstorm", "Brainstormers", "3 agents suggest different approaches"], ["debate", "Debate", "the brainstormers answer each other"], ["planner", "Planner", "turns the ideas into a plan"], ["spec", "Spec writer", "writes a short spec: goal, rules, how we know it is done"], ["builder", "Builder", "changes files, in a copy of your project"], ["tester", "Tester", "runs your test command in a sandbox, no AI"], ["fixer", "Bug fixer", "fixes what the tester or reviewer finds"], ["reviewer", "Reviewer", "checks the change against the goal"]];
const BD_PRESETS = [["Everyone (the usual team)", []], ["Brainstorm only", ["brainstorm"]], ["Brainstorm and plan", ["brainstorm", "planner"]], ["Draft a spec", ["brainstorm", "planner", "spec"]], ["Test and fix", ["tester", "fixer"]], ["Plan, build, test", ["planner", "builder", "tester"]]];
function bdAgentCalls(list, x) {
  const has = (a) => list.includes(a), r = (x && x.rounds) || 2;
  let n = (has("brainstorm") ? 3 : 0) + (has("debate") ? 3 : 0) + (has("planner") ? 1 : 0) + (has("spec") ? 1 : 0) + (has("builder") ? (x && x.builders > 1 ? x.builders + 1 : 1) : 0) + (has("reviewer") ? 1 : 0);
  const more = has("fixer") ? " and up to " + r + " more if the tester or reviewer finds something" : "";
  return n + " Claude " + (n === 1 ? "call" : "calls") + more + (has("tester") ? ". The tester runs your own test command and costs nothing" : "");
}
function agentsBox(x) {
  const list = x.agents || [];
  const sets = (next) => send({ type: "c-set", id: x.id, agents: next });
  const preset = el("select", {}, el("option", { value: "-", textContent: "Quick choice…" }), ...BD_PRESETS.map(([t], i) => el("option", { value: String(i), textContent: t })));
  preset.onchange = () => { if (preset.value !== "-") sets(BD_PRESETS[Number(preset.value)][1]); };
  const boxes = BD_AGENTS.map(([id, name, about]) => {
    const on = !list.length || list.includes(id);
    const b = el("input", { type: "checkbox", checked: list.length ? list.includes(id) : id !== "debate" && id !== "spec" });
    b.onchange = () => {
      const now = BD_AGENTS.map(([k]) => k).filter((k) => (k === id ? b.checked : (list.length ? list.includes(k) : k !== "debate" && k !== "spec")));
      sets(now.length === BD_AGENTS.length - 2 && !now.includes("debate") && !now.includes("spec") ? [] : now);
    };
    return el("label", { className: "bdck", title: about }, b, el("span", { textContent: " " + name + " " }), el("small", { textContent: about }));
  });
  const full = !list.length;
  const writes = full || list.includes("builder") || list.includes("fixer");
  return el("div", { className: "bdmcp" }, preset, ...boxes,
    el("small", { className: "why", textContent: (full ? "The usual team: brainstormers, planner, builder, tester, bug fixer and reviewer, then you approve. Tick or untick to choose your own. " : "Your choice: " + bdAgentCalls(list, x) + ". ") + (writes ? "Anything that changes files works in a copy and waits for your approval." : "Nothing here can change your files: the answer shows in the Agent swarm tab, where you can save it or carry on in chat.") + " Used by the full team only, not by one agent, a short team or a workflow." }));
}
function skillsBox(x) {
  const have = ((bdata && bdata.skills) || []).slice(0, 300);
  const cur = [...new Set([...(x.skills || []), ...(x.skill ? [x.skill] : [])])];
  if (!have.length && !cur.length) return el("small", { className: "why", textContent: "No skills are installed yet. Find some in the Skills tab." });
  const names = [...new Set([...cur, ...have])];
  const search = el("input", { type: "text", placeholder: "Search skills…" });
  const list = el("div", { className: "bdmcp" });
  const draw = () => list.replaceChildren(...names.filter((n) => !search.value || n.toLowerCase().includes(search.value.toLowerCase()) || cur.includes(n)).slice(0, 60).map((n) => {
    const b = el("input", { type: "checkbox", checked: cur.includes(n) });
    b.onchange = () => send({ type: "c-set", id: x.id, skills: b.checked ? [...cur, n] : cur.filter((k) => k !== n) });
    return el("label", { className: "bdck" }, b, el("span", { textContent: " " + n }));
  }));
  search.oninput = draw; draw();
  return el("div", {}, names.length > 8 ? search : "", list, el("small", { className: "why", textContent: "Up to 4. Each one is copied into the agents' working copy, and they are told to use it." }));
}
function mcpBox(x) {
  const have = (bdata && bdata.mcpServers) || [];
  if (!have.length) return el("small", { className: "why", textContent: "No MCP servers are installed for this project yet." });
  return el("div", { className: "bdmcp" }, ...have.map((s) => {
    const box = el("input", { type: "checkbox", checked: (x.mcp || []).includes(s.name) });
    box.onchange = () => send({ type: "c-mcp", id: x.id, name: s.name, on: box.checked });
    return el("label", { className: "bdck" }, box, el("span", { textContent: " " + s.name + (s.approved ? "" : " (not approved yet)") }));
  }));
}
function bdBuildersNote(n) {
  if (!n || n < 2) return "";
  const bc = (bdata && bdata.buildCost) || {};
  let text = "The plan is split into up to " + n + " pieces. Each piece is built in its own copy of the project, at the same time. A piece that needs another piece's result waits for it. Then the pieces are put together and the tests and review run on the whole thing, as usual. That is one extra Claude call to split, plus one call per piece: at most " + (n + 1) + " calls for building, instead of 1.";
  if (bc.perCall) text += " In your last " + bc.runs + (bc.runs === 1 ? " run" : " runs") + " a single builder call cost about $" + bc.perCall.toFixed(2) + ", so building could cost up to about $" + ((n + 1) * bc.perCall).toFixed(2) + " instead of about $" + bc.perCall.toFixed(2) + ". The review and the fixing cost the same as before.";
  else text += " ZingZao has no earlier runs to estimate the price from yet. Each piece costs about as much as a smaller builder call.";
  return text + " If two pieces that run together change the same file, the later one is done again on top of the first.";
}
function bdPicker(x) {
  const p = bdPick, box = el("div", { className: "bdpick" });
  const opt = (mode, label, about, extra) => {
    const r = el("input", { type: "radio", name: "who", checked: p.mode === mode });
    r.onchange = () => { p.mode = mode; draw(); };
    box.append(el("label", {}, r, el("span", {}, el("b", { textContent: label }), el("small", { textContent: about ? "  " + about : "" }))));
    if (extra && p.mode === mode) box.append(extra);
  };
  const choose = (key, names) => {
    if (names.indexOf(p[key]) < 0) p[key] = names[0];
    const s = el("select", {}, ...names.map((n) => el("option", { value: n, textContent: n })));
    s.value = p[key];
    s.onchange = () => { p[key] = s.value; };
    return s;
  };
  box.append(el("b", { textContent: "Who should do this?" }));
  opt("auto", "Let ZingZao pick", (x.pick.mode === "quick" ? "Short team: " : "Full team: ") + x.pick.why);
  opt("team", "Full team", "brainstorm, plan, build, test, review");
  opt("quick", "Short team", "build, test, review");
  opt("ideas", "Only brainstorm ideas", "3 brainstormers, nothing is built");
  opt("plan", "Only draft a plan", "brainstorm and plan, nothing is built");
  opt("spec", "Only draft a spec", "brainstorm, plan and write a spec, nothing is built");
  if ((bdata.agents || []).length) opt("agent", "One of my agents", "", choose("agent", bdata.agents));
  if ((bdata.workflows || []).length) opt("workflow", "One of my workflows", "", choose("workflow", bdata.workflows));
  const kind = p.mode === "auto" ? x.pick.mode : p.mode;
  if (["ideas", "plan", "spec"].includes(kind)) box.append(el("small", { className: "why", textContent: "This uses about " + ({ ideas: "3", plan: "4", spec: "5" })[kind] + " Claude calls" + (kind === "ideas" ? " (and 3 more with the debate switched on)" : "") + " and changes nothing in your files. The answer shows in the Agent swarm tab, where you can save it as a file or carry on in your chat. The task stays in To do." }));
  if (["team", "quick", "full"].includes(kind) && x.builders) box.append(el("small", { className: "why", textContent: "Parallel building is on for this task: " + bdBuildersNote(x.builders) }));
  if (["team", "quick", "full"].includes(kind)) box.append(el("small", { className: "why", textContent: kind === "quick" ? "This uses about 3 Claude calls (builder, tester, reviewer), plus more if the tests fail." : "This uses about 7 Claude calls (3 brainstormers, planner, builder, tester, reviewer), plus more if the tests fail, and 3 more with the debate switched on." }));
  const note = el("textarea", { value: p.note, rows: 2, placeholder: x.failed ? "What should they do differently this time?" : "Anything they should know? For example: keep it simple, don't touch the colours" });
  note.oninput = () => { p.note = note.value; };
  box.append(note, snipPick(note), el("div", { className: "bar" },
    el("button", { className: "on", textContent: "Start", onclick: () => { send({ type: "h-give", id: x.id, stay: true, how: { mode: p.mode === "auto" ? x.pick.mode : p.mode, agent: p.agent, workflow: p.workflow, note: p.note } }); } }),
    el("button", { textContent: "Cancel", onclick: () => { bdPick = null; draw(); } })));
  return box;
}
function bdCard(c, x) {
  const t = el("div", { className: "tk" }, el("span", { className: "ttl", textContent: x.title }),
    el("div", { className: "meta" }, el("span", { className: "chip", textContent: x.kind }), el("span", { className: "tid", textContent: x.id }),
      ...(x.priority && x.priority !== "medium" ? [el("span", { className: "chip prio-" + x.priority, textContent: x.priority })] : []),
      ...(x.due ? [el("span", { className: "chip" + (x.late ? " late" : ""), textContent: (x.late ? "overdue " : "due ") + bdDate(x.due) })] : []),
      ...(x.woke ? [el("span", { className: "chip", textContent: "back from snooze" })] : []),
      ...(x.snoozed ? [el("span", { className: "chip", textContent: "snoozed to " + bdDate(x.snoozed) })] : []),
      ...(x.unlocks ? [el("span", { className: "chip unlock", textContent: "unlocks " + x.unlocks })] : []),
      ...(x.notes ? [el("span", { className: "chip", textContent: x.notes + (x.notes === 1 ? " note" : " notes") })] : []),
      el("button", { className: "lnk", textContent: "Details", onclick: () => { bdDetail = x.id; draw(); } })),
    ...(x.age || x.who ? [el("small", { className: "age", textContent: [x.who ? "with " + x.who : "", x.age ? "on the board " + x.age : ""].filter(Boolean).join(" · ") })] : []),
    ...(x.note ? [el("small", { className: "tnote", textContent: x.note })] : []));
  const see = (label, on) => el("button", { className: on ? "on" : "", textContent: label, onclick: () => { tab = "swarm"; swNew = false; swRun = x.run; draw(); } });
  t.querySelector(".ttl").onclick = () => { bdDetail = x.id; draw(); };
  if (bdSelMode) {
    const pick = el("input", { type: "checkbox", checked: bdSel.includes(x.id), title: "Pick this card" });
    pick.onchange = () => { bdSel = bdSel.filter((i) => i !== x.id); if (pick.checked) bdSel.push(x.id); draw(); };
    t.prepend(el("label", { className: "tick" }, pick, el("span", { textContent: bdSel.includes(x.id) ? "picked" : "pick" })));
  }
  if (c.id !== "waiting") { t.draggable = true; t.ondragstart = (ev) => { ev.dataTransfer.setData("text/plain", x.id); ev.dataTransfer.effectAllowed = "move"; }; }
  if (x.held) t.append(el("button", { className: "on", textContent: "Let it go", onclick: () => send({ type: "c-unblock", id: x.id }) }));
  if (x.snoozed) t.append(el("button", { className: "on", textContent: "Bring it back now", onclick: () => send({ type: "c-unblock", id: x.id }) }));
  if (x.parked) { t.append(el("button", { className: "on", textContent: "Let it try again", onclick: () => send({ type: "c-unblock", id: x.id }) })); if (x.run) t.append(see("See what happened")); }
  if (x.cost) t.append(el("small", { textContent: x.cost }));
  if (x.failed) t.append(el("small", { className: "why", textContent: x.failed }));
  if (x.progress) t.append(el("progress", { max: 100, value: x.progress.pct }), el("b", { textContent: x.progress.pct + "%" }), el("small", { textContent: x.progress.label }),
    el("small", {}, el("span", { textContent: "step " + x.progress.step + " of " + x.progress.of }), x.progress.since ? el("span", { className: "since", textContent: "" }) : ""), see("Watch"));
  if (x.progress && x.progress.since) t.querySelector(".since").dataset.since = x.progress.since;
  if (x.review) {
    const v = x.review;
    if (v.image) t.append(el("img", { src: v.image, alt: "What it looks like: " + x.title }));
    if (v.summary) t.append(el("div", { className: "sum", textContent: v.summary }));
    v.warns.forEach((w) => t.append(el("small", { className: "why", textContent: w })));
    t.append(el("small", { textContent: v.files + (v.files === 1 ? " file will change" : " files will change") }));
    if (v.stale) t.append(el("button", { className: "on", textContent: "Merge it for me", title: "The agents do this task again on your folder as it is now", onclick: () => send({ type: "s-merge", id: x.run }) }));
    else t.append(el("button", { className: "on", textContent: v.approve, onclick: () => send({ type: "s-decide", id: x.run, action: "approve" }) }));
    if (bdAsk[x.run] === undefined) t.append(el("button", { textContent: "Ask for changes", onclick: () => { bdAsk[x.run] = ""; draw(); } }));
    else {
      const a = el("textarea", { value: bdAsk[x.run], rows: 2, placeholder: "What should they change?" });
      a.oninput = () => { bdAsk[x.run] = a.value; };
      t.append(a, snipPick(a), el("button", { textContent: "Send it back", onclick: () => { const note = (bdAsk[x.run] || "").trim(); if (!note) return; delete bdAsk[x.run]; send({ type: "s-decide", id: x.run, action: "revise", note }); draw(); } }),
        el("button", { textContent: "Cancel", onclick: () => { delete bdAsk[x.run]; draw(); } }));
    }
    t.append(see("See everything"));
  } else if (x.run && !x.progress && !x.give) t.append(see("Look and decide", true));
  if (x.give) {
    if (bdPick && bdPick.id === x.id) t.append(bdPicker(x));
    else {
      t.append(el("button", { className: "on", textContent: x.failed ? "Try again differently" : "Give to agents", onclick: () => { bdPick = { id: x.id, mode: "auto", agent: "", workflow: "", note: "" }; draw(); } }));
      if (x.failed && x.run) t.append(see("See what happened"));
      if (x.kind !== "plan") t.append(el("button", { textContent: "I did it", onclick: () => send({ type: "b-done", id: x.id, kind: x.kind }) }));
      if (!bdata.queue) {
        const n = bdTicks.indexOf(x.id), box = el("input", { type: "checkbox", checked: n >= 0 });
        box.onchange = () => { bdTicks = bdTicks.filter((i) => i !== x.id); if (box.checked) bdTicks.push(x.id); draw(); };
        t.append(el("label", { className: "tick" }, box, el("span", { textContent: n >= 0 ? "number " + (n + 1) + " in the queue" : "add to a queue" })));
      }
    }
  }
  return t;
}
const BD_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function bdDate(s) { const p = String(s).split("-"); return BD_MONTHS[+p[1] - 1] + " " + +p[2]; }
function bdFind(id) { for (const c of bdata.columns) for (const x of c.cards) if (x.id === id) return { card: x, col: c.id }; return null; }
function bdSay(t) { bdMsg = t; draw(); setTimeout(() => { if (bdMsg === t) { bdMsg = ""; if (tab === "board") draw(); } }, 5000); }
function bdDrop(to, ev) {
  ev.preventDefault();
  const id = ev.dataTransfer.getData("text/plain"), at = id && bdata ? bdFind(id) : null;
  if (!at || at.col === to) return;
  if (to === "doing" && at.card.give) { bdPick = { id, mode: "auto", agent: "", workflow: "", note: "" }; draw(); return; }
  if (["done", "blocked", "todo"].includes(to)) { send({ type: "c-move", id, to }); return; }
  bdSay("The agents move cards in and out of that column by themselves. To start one, drop it on Being worked on, or press Give to agents.");
}
// A command that runs every time the task comes due, with no AI. Only a failure brings the task back, and the agents join only if asked.
function bdCheck(x) {
  const cmd = el("input", { value: x.checkCmd || "", placeholder: "For example: npm test (leave empty for no check)" });
  const out = [el("b", { textContent: "Check it with no AI" }), cmd,
    el("div", { className: "bar" }, el("button", { textContent: "Save check", title: "You will be asked to approve the exact command", onclick: () => send({ type: "c-check-set", id: x.id, cmd: cmd.value }) }),
      ...(x.checkCmd ? [el("button", { textContent: "Run it now", onclick: () => send({ type: "c-check-run", id: x.id }) })] : []))];
  out.push(el("small", { textContent: "Instead of agents, ZingZao runs this command each time the task comes due, here on your computer. If it passes, the task stays done and nothing is spent. If it fails, the task comes back with the output, and the agents are started only if you switched on Start it by itself." }));
  if (x.checkCmd && x.checkOk === false) out.push(el("small", { className: "why", textContent: "This command is not approved on this computer yet, so it will not run. Press Save check to approve it." }));
  (x.checks || []).slice().reverse().forEach((c) => {
    out.push(el("div", { className: "hstat" + (c.ok ? " ok" : " bad"), title: c.tail || "" }, el("small", { textContent: new Date(c.at).toLocaleString() + "  " }), el("span", { textContent: c.ok ? "passed (" + c.secs + "s)" : "failed, exit " + c.code + " (" + c.secs + "s)" })));
    if (!c.ok && c.tail) out.push(el("pre", { className: "log", textContent: c.tail }));
  });
  return out;
}
function bdDrawer() {
  const at = bdDetail && bdata ? bdFind(bdDetail) : null;
  if (!at) return "";
  const x = at.card, col = bdata.columns.find((c) => c.id === at.col);
  const prio = el("select", {}, ...["critical", "high", "medium", "low"].map((p) => el("option", { value: p, textContent: p.charAt(0).toUpperCase() + p.slice(1) })));
  prio.value = x.priority || "medium";
  prio.onchange = () => send({ type: "c-set", id: x.id, priority: prio.value });
  const due = el("input", { type: "date", value: x.due || "" });
  due.onchange = () => send({ type: "c-set", id: x.id, due: due.value });
  const NL = String.fromCharCode(10);
  const done = el("textarea", { rows: 3, value: (x.doneWhen || []).join(NL), placeholder: "One line for each thing that must be true when it is finished", readOnly: !!x.fromPlan });
  const only = el("input", { value: (x.onlyFiles || []).join(", "), placeholder: "For example: todo.js, tests/*.js (leave empty for any file)", readOnly: !!x.fromPlan });
  const mustNot = el("textarea", { rows: 2, value: (x.mustNot || []).join(NL), placeholder: "One line for each thing that must not change or break" });
  const stopWhen = el("textarea", { rows: 2, value: (x.stopWhen || []).join(NL), placeholder: "One line for each case where they should stop and ask you" });
  mustNot.onchange = () => send({ type: "c-set", id: x.id, mustNot: mustNot.value });
  stopWhen.onchange = () => send({ type: "c-set", id: x.id, stopWhen: stopWhen.value });
  const modelSel = el("select", {}, ...[["", "The usual (see the model settings)"], ["haiku", "Haiku (quickest, uses least)"], ["sonnet", "Sonnet"], ["opus", "Opus (thinks hardest, uses most)"]].map(([v, t]) => el("option", { value: v, textContent: t })));
  modelSel.value = x.model || "";
  modelSel.onchange = () => send({ type: "c-set", id: x.id, model: modelSel.value });
  const repSel = el("select", {}, ...[["", "Never (the usual)"], ["1", "Every day"], ["2", "Every 2 days"], ["7", "Every week"], ["14", "Every 2 weeks"], ["30", "Every 30 days"]].map(([v, t]) => el("option", { value: v, textContent: t })));
  if (x.repeatEvery && ![...repSel.options].some((o) => o.value === String(x.repeatEvery))) repSel.append(el("option", { value: String(x.repeatEvery), textContent: "Every " + x.repeatEvery + " days" }));
  repSel.value = x.repeatEvery ? String(x.repeatEvery) : "";
  repSel.onchange = () => send({ type: "c-set", id: x.id, repeatEvery: repSel.value });
  const repAgent = el("select", {}, el("option", { value: "", textContent: "The usual team" }), ...(bdata.agents || []).map((n) => el("option", { value: n, textContent: "Only my agent: " + n })));
  repAgent.value = x.repeatAgent || "";
  repAgent.onchange = () => send({ type: "c-set", id: x.id, repeatAgent: repAgent.value });
  const repAuto = el("input", { type: "checkbox", checked: !!x.repeatAuto });
  repAuto.onchange = () => send({ type: "c-set", id: x.id, repeatAuto: repAuto.checked });
  const debateBox = el("input", { type: "checkbox", checked: !!x.debate });
  debateBox.onchange = () => send({ type: "c-set", id: x.id, debate: debateBox.checked });
  const roundsSel = el("select", {}, ...[["", "The usual: 2 rounds"], ["1", "1 round"], ["3", "3 rounds"], ["4", "4 rounds"], ["5", "5 rounds"], ["6", "6 rounds (the most)"]].map(([v, t]) => el("option", { value: v, textContent: t })));
  roundsSel.value = x.rounds && x.rounds !== 2 ? String(x.rounds) : "";
  roundsSel.onchange = () => send({ type: "c-set", id: x.id, rounds: roundsSel.value });
  const buildSel = el("select", {}, ...[["", "One builder (the usual)"], ["3", "Up to 3 builders at the same time (suggested)"], ["2", "Up to 2 builders"], ["4", "Up to 4 builders"], ["5", "Up to 5 builders"], ["6", "Up to 6 builders (the most)"]].map(([v, t]) => el("option", { value: v, textContent: t })));
  buildSel.value = x.builders ? String(x.builders) : "";
  buildSel.onchange = () => send({ type: "c-set", id: x.id, builders: buildSel.value });
  const skillSel = el("select", {}, el("option", { value: "", textContent: "None" }), ...((bdata && bdata.skills) || []).concat(x.skill && !((bdata && bdata.skills) || []).includes(x.skill) ? [x.skill] : []).map((n) => el("option", { value: n, textContent: n })));
  skillSel.value = x.skill || "";
  skillSel.onchange = () => send({ type: "c-set", id: x.id, skill: skillSel.value });
  if (!x.fromPlan) { done.onchange = () => send({ type: "c-set", id: x.id, doneWhen: done.value }); only.onchange = () => send({ type: "c-set", id: x.id, onlyFiles: only.value }); }
  const draft = el("textarea", { rows: 3, value: bdNoteText[x.id] || "", placeholder: "Write a note. The agents read it the next time they work on this." });
  draft.oninput = () => { bdNoteText[x.id] = draft.value; };
  const draftPick = snipPick(draft);
  const d = el("div", { className: "drawer", role: "dialog", "aria-label": "Task details" },
    el("button", { className: "x", textContent: "Close", onclick: () => { bdDetail = null; draw(); } }),
    el("h3", { textContent: x.title }),
    el("div", { className: "meta" }, el("span", { className: "chip", textContent: x.kind }), el("span", { className: "tid", textContent: x.id }), el("span", { className: "chip", textContent: col ? col.title : "" }),
      ...(x.who ? [el("span", { className: "chip", textContent: "with " + x.who })] : [])),
    ...(x.age ? [el("small", { textContent: "On the board for " + x.age + "." })] : []),
    ...(x.text ? [el("div", { className: "det", textContent: x.text })] : [el("small", { textContent: "No more details were written for this task." })]),
    ...(x.note ? [el("small", { textContent: x.note })] : []),
    ...(x.failed ? [el("small", { className: "why", textContent: x.failed })] : []),
    el("div", { className: "row2" }, el("label", {}, el("small", { textContent: "Priority" }), prio), el("label", {}, el("small", { textContent: "Due" }), due)),
    el("b", { textContent: "Done when" }), done,
    el("b", { textContent: "Files for the agents to look at first" }),
    ...(x.attached || []).map((f) => el("div", { className: "bar" }, el("span", { textContent: f }), el("button", { textContent: "Remove", onclick: () => send({ type: "c-detach", id: x.id, file: f }) }))),
    el("div", { className: "bar" }, el("button", { textContent: "Attach a file...", title: "Pick a file from this project, for example a screenshot or a document", onclick: () => send({ type: "c-attach", id: x.id }) })),
    el("small", { textContent: "Up to 8. The files stay where they are, and the agents are told to read them first. Files that look like passwords or keys are refused." }),
    el("b", { textContent: "Only change these files" }), only,
    ...(x.fromPlan ? [el("small", { textContent: "These come from the plan item, so they are changed in the plan." })] : [el("small", { textContent: "The agents are told both. If they change other files, the review warns you. Your tests still decide if it works." })]),
    el("b", { textContent: "Must not change or break" }), mustNot,
    el("b", { textContent: "Stop and ask me if" }), stopWhen,
    el("small", { textContent: "They are told these too. For the second one they stop and put the question to you instead of guessing." }),
    el("b", { textContent: "Claude model for this task" }), modelSel,
    el("b", { textContent: "Builders" }), buildSel,
    el("small", { textContent: x.builders ? bdBuildersNote(x.builders) : "One builder does the whole job. For a big job that touches several separate parts, several builders can each take a piece. Real Claude agents only, in the full or short team (not one agent or a workflow, which has its own Team build step)." }),
    el("b", { textContent: "Which agents work on this task" }), agentsBox(x),
    el("b", { textContent: "MCP servers for this task" }), mcpBox(x),
    el("small", { textContent: "Extra tools the agents may use on this task only. Add servers in the MCP tab. The first time you tick one, ZingZao shows its command and asks. Real Claude agents only." }),
    el("b", { textContent: "How many rounds to keep trying" }), roundsSel,
    el("small", { textContent: "When the tests or the review say no, the agents fix it and check again, this many times. They stop sooner if a round changed nothing, so a stuck task does not burn more usage." }),
    el("b", { textContent: "Let the brainstormers debate" }),
    el("label", {}, debateBox, el("span", { textContent: " The three brainstormers answer each other before the plan is made" })),
    el("small", { textContent: "Off by default. Adds three Claude calls and shows in the plan where they disagreed. Full team only (not the short team, one agent or a workflow)." }),
    el("b", { textContent: "Repeat this task" }), repSel,
    ...(x.repeatEvery ? [el("small", { textContent: "Next time it comes back: " + bdDate(x.repeatNext) + ", once it is done." }), el("b", { textContent: "Who does it" }), repAgent,
      el("label", {}, repAuto, el("span", { textContent: " Start it by itself when it comes back" })),
      el("small", { textContent: "Off by default. When on, the agents start it without you, only while ZingZao is open, with real Claude usage (the spending limits still stop it). What they make still waits for your approval." })] : [el("small", { textContent: "Off. When you pick a time, the task goes back to To do by itself after it is done." })]),
    ...(x.repeatEvery ? bdCheck(x) : []),
    el("b", { textContent: "Skills for this task" }), skillsBox(x),
    el("small", { textContent: "Use these for a task that needs more thinking, or special know-how. Real agents only. This model beats the settings for each job." }),
    el("b", { textContent: "What happened so far" }),
    (x.history || []).length ? el("ul", {}, ...x.history.map((h) => el("li", { textContent: (h.at ? new Date(h.at * 1000).toLocaleString() + ": " : "") + h.text }))) : el("small", { textContent: "The agents have not worked on this yet." }),
    el("b", { textContent: "Notes" }),
    ...(x.noteList || []).map((n) => el("div", { className: "note" }, el("small", { textContent: n.by + " · " + new Date(n.at).toLocaleString() }), el("span", { textContent: n.text }))),
    draft, draftPick,
    el("button", { className: "on", textContent: "Add note", onclick: () => { const text = (bdNoteText[x.id] || "").trim(); if (!text) return; bdNoteText[x.id] = ""; send({ type: "c-note", id: x.id, text }); } }));
  if (x.give) d.append(el("button", { className: "on", textContent: "Give to agents", onclick: () => { bdPick = { id: x.id, mode: "auto", agent: "", workflow: "", note: "" }; bdDetail = null; draw(); } }),
    el("button", { textContent: "Put on hold", onclick: () => send({ type: "c-hold", id: x.id }) }));
  if (x.held || x.parked || x.snoozed) d.append(el("button", { className: "on", textContent: x.parked ? "Let it try again" : x.snoozed ? "Bring it back now" : "Let it go", onclick: () => send({ type: "c-unblock", id: x.id }) }));
  if (x.give) {
    const day = el("input", { type: "date", title: "The card comes back by itself on this day" });
    d.append(el("b", { textContent: "Snooze until" }), el("div", { className: "bar" }, day, el("button", { textContent: "Snooze", onclick: () => { if (day.value) send({ type: "c-snooze", id: x.id, date: day.value }); } })),
      el("small", { textContent: "It moves to Blocked and is not given to the agents, or the queue, until that day. Then it is back in To do by itself." }));
  }
  return d;
}
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && bdDetail) { bdDetail = null; draw(); } });
function bdBulk() {
  const bar = el("div", { className: "bar" });
  const mode = el("button", { className: bdSelMode ? "on" : "", textContent: bdSelMode ? "Done picking" : "Pick several cards", title: "Tick cards, then change them all at once", onclick: () => { bdSelMode = !bdSelMode; if (!bdSelMode) bdSel = []; draw(); } });
  bar.append(mode);
  if (!bdSelMode) return bar;
  bar.append(el("small", { textContent: bdSel.length ? bdSel.length + " picked." : "Tick the cards you want to change." }));
  if (!bdSel.length) return bar;
  const go = (action, value) => send({ type: "c-bulk", ids: bdSel.slice(), action, value });
  const pr = el("select", { title: "Set the priority of every picked card" }, el("option", { value: "", textContent: "Set priority..." }), ...["critical", "high", "medium", "low"].map((p) => el("option", { value: p, textContent: p.charAt(0).toUpperCase() + p.slice(1) })));
  pr.onchange = () => { if (pr.value) go("priority", pr.value); };
  const day = el("input", { type: "date", title: "Snooze every picked card until this day" });
  bar.append(pr, day, el("button", { textContent: "Snooze", onclick: () => { if (day.value) go("snooze", day.value); } }),
    el("button", { textContent: "Put on hold", onclick: () => go("hold", "") }), el("button", { textContent: "Let go", title: "Take them off hold or snooze", onclick: () => go("release", "") }),
    el("button", { textContent: "Pick none", onclick: () => { bdSel = []; draw(); } }));
  return bar;
}
function bdFilters() {
  const names = [...new Set(bdata.columns.flatMap((c) => c.cards.map((x) => x.who)).filter(Boolean))].sort();
  const who = el("select", {}, el("option", { value: "", textContent: "Everyone" }), el("option", { value: "__none", textContent: "Nobody yet" }), ...names.map((n) => el("option", { value: n, textContent: n })));
  who.value = [...who.options].some((o) => o.value === bdFilter.who) ? bdFilter.who : "";
  who.onchange = () => { bdFilter.who = who.value; draw(); };
  const pr = el("select", {}, el("option", { value: "", textContent: "Any" }), ...["critical", "high", "medium", "low"].map((p) => el("option", { value: p, textContent: p.charAt(0).toUpperCase() + p.slice(1) })));
  pr.value = bdFilter.prio;
  pr.onchange = () => { bdFilter.prio = pr.value; draw(); };
  return el("div", { className: "fbar" }, el("label", {}, el("span", { textContent: "Who has it" }), who), el("label", {}, el("span", { textContent: "Priority" }), pr),
    ...(bdFilter.who || bdFilter.prio ? [el("button", { textContent: "Show everything", onclick: () => { bdFilter = { who: "", prio: "" }; draw(); } })] : []));
}
function snipPick(ta) {
  const items = (bdata && bdata.snippets) || [];
  if (!items.length) return "";
  const sel = el("select", { className: "snip", title: "Put one of your saved snippets into this box" }, el("option", { value: "", textContent: "Insert a snippet…" }), ...items.map((s, i) => el("option", { value: String(i), textContent: s.name, title: s.text })));
  sel.onchange = () => { const s = items[Number(sel.value)]; sel.value = ""; if (!s) return; ta.value = (ta.value ? ta.value.trimEnd() + " " : "") + s.text; ta.dispatchEvent(new Event("input")); ta.focus(); };
  return sel;
}
function bdSnippets() {
  const items = bdata.snippets || [];
  const name = el("input", { value: snName, placeholder: "A short name, for example: Beginner", maxLength: 30 });
  const text = el("textarea", { rows: 2, value: snText, placeholder: "The text, for example: Keep it simple, I am a beginner. Explain each step." , maxLength: 600 });
  name.oninput = () => { snName = name.value; }; text.oninput = () => { snText = text.value; };
  return el("details", { open: items.length === 0 && !!snName }, el("summary", { textContent: "Saved snippets (" + items.length + ")" }),
    el("small", { textContent: "Short pieces of text you use again, like a reminder to keep things simple. Pick one from Insert a snippet in any note box. The agents only get a snippet when you put it into a note or a task." }),
    ...items.map((s) => el("div", { className: "steprow" }, el("b", { textContent: s.name }), el("span", { textContent: "  " + s.text }), el("button", { textContent: "Remove", onclick: () => send({ type: "sn-remove", name: s.name }) }))),
    name, text, el("div", { className: "bar" }, el("button", { textContent: "Save snippet", onclick: () => { send({ type: "sn-add", name: name.value, text: text.value }); snName = ""; snText = ""; } })));
}
function bdRoles() {
  const jobs = [["planning", "Planning", "the planner and the three brainstormers"], ["building", "Building", "the builder and the bug fixer"], ["testing", "Testing", "the tester"], ["reviewing", "Reviewing", "the reviewers"]];
  const names = [["", "Same as now"], ["haiku", "Haiku (quickest, uses least)"], ["sonnet", "Sonnet (a good all-rounder)"], ["opus", "Opus (thinks hardest, uses most)"]];
  const have = (bdata.settings && bdata.settings.roleModels) || {};
  return el("details", {}, el("summary", { textContent: "Which Claude model each job uses" }),
    el("small", { textContent: "Think hard where it matters (planning, reviewing) and save usage on the routine parts (building, testing). Changes apply to the next run. Real agents only; the practice agents use no model. A task you re-run with its own model still uses that." }),
    ...jobs.map(([key, label, about]) => {
      const sel = el("select", {}, ...names.map(([v, t]) => el("option", { value: v, textContent: t })));
      sel.value = have[key] || "";
      sel.onchange = () => send({ type: "b-role", role: key, model: sel.value });
      return el("div", { className: "steprow", title: about }, el("span", { textContent: label + ": " }), sel, el("small", { textContent: "  " + about }));
    }));
}
function bdBudget() {
  const have = (bdata.settings && bdata.settings.budget) || {};
  const box = (key, label, about) => {
    const inp = el("input", { type: "number", min: "0", step: "0.5", value: have[key] ? String(have[key]) : "", placeholder: "no limit" });
    inp.onchange = () => send({ type: "b-budget", key, value: inp.value });
    return el("div", { className: "steprow" }, el("span", { textContent: label + " $ " }), inp, el("small", { textContent: "  " + about }));
  };
  return el("details", {}, el("summary", { textContent: "Spending limits" }),
    el("small", { textContent: "Real agents only. Amounts are what Claude Code itself estimates for each call, in dollars, so they are close but not an invoice. Leave a box empty for no limit. If your plan is a flat subscription, these are a guard against a stuck agent, not a bill." }),
    box("run", "Most one task may use:", "The agents stop and you can raise it and press Retry. Nothing is lost."),
    box("day", "Most all tasks may use in a day:", "No new task starts after this, until tomorrow or until you raise it."),
    el("small", { textContent: "Used today: about $" + Number(bdata.spentToday || 0).toFixed(2) }));
}
function bdParallel() {
  const two = bdata.settings && bdata.settings.parallel === 2;
  const sel = el("select", {}, el("option", { value: "1", textContent: "One task at a time" }), el("option", { value: "2", textContent: "Two tasks at once" }));
  sel.value = two ? "2" : "1";
  sel.onchange = () => send({ type: "b-setting", key: "parallel", value: Number(sel.value) });
  return el("div", { className: "steprow" }, el("span", { textContent: "How many tasks may the agents work on together: " }), sel,
    el("small", { textContent: "  Two at once is faster, but it uses more memory and twice the Claude usage. If two tasks change the same file, the second one cannot be approved and has to be given again. The queue always goes one at a time." }));
}
function bdQueue() {
  const q = bdata.queue;
  if (q) return el("div", { className: "qbar" },
    el("b", { textContent: "Queue: " + q.items.length + (q.items.length === 1 ? " task left." : " tasks left.") }),
    el("span", { className: q.paused ? "warn" : "", textContent: q.paused || "One at a time. The next starts when you approve the last." }),
    ...(q.paused ? [el("button", { className: "on", textContent: "Carry on", onclick: () => send({ type: "b-queue-resume" }) })] : []),
    el("button", { textContent: "Cancel the queue", onclick: () => send({ type: "b-queue-clear" }) }));
  if (!bdTicks.length) return "";
  return el("div", { className: "qbar" },
    el("b", { textContent: bdTicks.length + (bdTicks.length === 1 ? " task ticked." : " tasks ticked.") }),
    el("button", { className: "on", textContent: "Do these in order", onclick: () => send({ type: "b-queue", ids: bdTicks }) }),
    el("button", { textContent: "Clear", onclick: () => { bdTicks = []; draw(); } }));
}
setInterval(() => {
  document.querySelectorAll(".since[data-since]").forEach((s) => {
    const n = Math.max(0, Math.round(Date.now() / 1000 - s.dataset.since));
    s.textContent = " · " + (n < 60 ? n + "s" : Math.floor(n / 60) + "m " + (n % 60) + "s");
  });
}, 1000);
function drawBoard(rows) {
  if (!bdata) { rows.push(el("div", { className: "empty", textContent: "Reading your tasks…" })); return; }
  if (!bdata.folder) { rows.push(el("div", { className: "empty", textContent: "Open a folder first (File > Open Folder)." })); return; }
  if (bdata.error) rows.push(el("div", { className: "hstat warn", textContent: bdata.error }));
  rows.push(el("div", { className: "empty", textContent: bdata.beads ? "Everything this project has to do, in one place: bugs and follow-ups from the Harness, and your beads tasks. A task can wait for another one, and unlocks when that one is done." : "Everything this project has to do, in one place. These come from the Harness tab. Switch on beads to also have tasks that wait for each other." }));
  if (!bdata.beads) rows.push(el("div", { className: "bar" }, bdata.installed
    ? el("button", { textContent: "Set up beads in this folder", onclick: () => send({ type: "b-setup" }) })
    : el("span", { className: "tag", textContent: "Beads is not installed on this computer. In a terminal: npm install -g @beads/bd" })));
  rows.push(drawIdea());
  const title = el("input", { value: bdForm.title, placeholder: bdata.beads ? "New task, for example: add a dark mode switch" : "Something to fix, for example: the Add button does nothing" });
  title.oninput = () => { bdForm.title = title.value; };
  const text = el("input", { value: bdForm.text, placeholder: "Details for the agents (optional)" });
  text.oninput = () => { bdForm.text = text.value; };
  let after = "";
  if (bdata.beads) {
    const open = [].concat(...bdata.columns.filter((c) => c.id !== "done").map((c) => c.cards)).filter((c) => c.kind === "beads");
    after = el("select", {}, el("option", { value: "", textContent: "Can start right away" }), ...open.map((c) => el("option", { value: c.id, textContent: "Only after: " + c.title.slice(0, 50) })));
    after.value = open.some((c) => c.id === bdForm.after) ? bdForm.after : "";
    after.onchange = () => { bdForm.after = after.value; };
  }
  const prioNew = el("select", { title: "How important is it?" }, el("option", { value: "", textContent: "Priority: medium" }), ...["critical", "high", "low"].map((p) => el("option", { value: p, textContent: "Priority: " + p })));
  prioNew.value = bdForm.priority;
  prioNew.onchange = () => { bdForm.priority = prioNew.value; };
  const dueNew = el("input", { type: "date", value: bdForm.due, title: "Due date (optional)" });
  dueNew.onchange = () => { bdForm.due = dueNew.value; };
  rows.push(el("div", { className: "bar" }, title, text, after, prioNew, dueNew, el("button", { className: "on", textContent: bdata.beads ? "Add task" : "Add bug", onclick: () => { if (bdForm.title.trim()) send({ type: "b-add", title: bdForm.title, text: bdForm.text, after: bdata.beads ? bdForm.after : "", priority: bdForm.priority, due: bdForm.due }); } })));
  rows.push(bdLessons());
  rows.push(bdQueue());
  const q = $("q").value.trim().toLowerCase();
  rows.push(bdFilters());
  rows.push(bdBulk());
  if (bdMsg) rows.push(el("div", { className: "hstat warn", textContent: bdMsg }));
  const shown = (x) => (!q || (x.id + " " + x.title + " " + x.kind).toLowerCase().includes(q)) && (!bdFilter.who || (bdFilter.who === "__none" ? !x.who : x.who === bdFilter.who)) && (!bdFilter.prio || x.priority === bdFilter.prio);
  rows.push(el("div", { className: "kan" }, ...bdata.columns.map((c) => {
    const cards = c.cards.filter(shown);
    const col = el("div", { className: "col " + c.id },
      el("div", { className: "ch" }, el("span", { className: "dot" }), el("strong", { textContent: c.title }), el("span", { className: "n" + (cards.length ? "" : " zero"), textContent: String(cards.length), title: cards.length + (cards.length === 1 ? " task" : " tasks") })),
      ...(cards.length ? cards.map((x) => bdCard(c, x)) : [el("div", { className: "none", textContent: q || bdFilter.who || bdFilter.prio ? "No match" : "Nothing here" })]));
    col.ondragover = (ev) => { ev.preventDefault(); col.classList.add("over"); };
    col.ondragleave = () => col.classList.remove("over");
    col.ondrop = (ev) => { col.classList.remove("over"); bdDrop(c.id, ev); };
    return col;
  })));
  rows.push(bdDrawer());
  const flip = (key, label, about) => {
    const box = el("input", { type: "checkbox", checked: bdata.settings[key] === true });
    box.onchange = () => send({ type: "b-setting", key, value: box.checked });
    return el("label", { className: "steprow", title: about }, box, el("span", { textContent: label }), el("small", { textContent: "  " + about }));
  };
  rows.push(el("details", {}, el("summary", { textContent: "If your laptop struggles when agents run" }),
    flip("waitWhenBusy", "Wait for a quiet moment", "An agent does not start while memory or the processor is nearly full. It waits 5 minutes at most."),
    flip("testsOneAtATime", "Run tests one at a time", "If agents in several folders want to run tests together, they take turns."),
    bdParallel()));
  rows.push(bdRoles());
  rows.push(bdBudget());
  rows.push(bdSnippets());
}
function swChecks(run) {
  const out = [], c = run.approval.checks || {}, y = c.yours, l = c.look;
  if (run.stale && run.stale.length) out.push(el("div", { className: "alarm" }, el("button", { className: "on", textContent: "Merge it for me", onclick: () => send({ type: "s-merge", id: run.id }) }), el("b", { textContent: "Your folder changed since these agents started: " + run.stale.join(", ") + "." }),
    el("div", { textContent: "Approving would be refused, and nothing would be copied. Another task, or you, changed the same file. Press Merge it for me and the agents do the task again on your folder as it is now, keeping the other change." })));
  if ((c.guards || []).length) out.push(el("div", { className: "alarm" },
    el("b", { textContent: "Careful: the agents touched a test that guards one of your rules." }),
    el("ul", {}, ...c.guards.slice(0, 6).map((g) => el("li", { textContent: (g.change === "deleted" ? "Deleted " : "Changed ") + g.file + " (guards: " + g.rule + ")" }))),
    el("div", { textContent: "A rule is only as strong as its test. If you did not mean the rule to change, press Ask for changes and tell them to leave that test alone." })));
  if (y && y.status === "fail") out.push(el("div", { className: "alarm" },
    el("b", { textContent: "Careful: the agents changed your tests, and your tests as they were FAIL on their work." }),
    ...((y.broke || []).length ? [el("div", { textContent: "No longer working:" }), el("ul", {}, ...y.broke.map((n) => el("li", { textContent: n })))] : []),
    el("div", { textContent: "Changed: " + y.files.join(", ") }),
    el("div", { textContent: "If you asked for that behaviour to change, this can be fine. If not, press Ask for changes and tell them to keep it working." }),
    el("details", {}, el("summary", { textContent: "Show the test output" }), el("pre", { className: "log", textContent: y.output }))));
  else if (y && y.status === "pass") out.push(el("div", { className: "hstat ok", textContent: "The agents edited " + y.files.join(", ") + ". Your tests as they were still pass on their work." }));
  else if (y) out.push(el("div", { className: "hstat warn", textContent: "The agents changed " + y.files.join(", ") + ", and your own version could not be run against their work. " + y.output }));
  if (l && l.status === "ok" && l.images) {
    const shot = (key, label) => l.images[key] ? el("figure", {}, el("figcaption", { textContent: label }), el("img", { src: l.images[key], alt: label + ": " + l.page })) : "";
    out.push(el("b", { textContent: "What it looks like" }),
      el("div", { className: "shots" }, shot("before", "When the page opens"), shot("after", (l.did || []).length ? "After trying it" : "A moment later")),
      el("div", { className: "hstat", textContent: ((l.did || []).length ? "It " + l.did.join(", then ") + ". " : "") + "You should see: " + l.expect }));
    if ((l.missed || []).length) out.push(el("div", { className: "hstat warn", textContent: "These were not found on the page, so they could not be tried: " + l.missed.join(", ") }));
    if ((l.errors || []).length) out.push(el("div", { className: "hstat bad", textContent: "The page showed an error: " + l.errors.join(" | ") }));
  } else if (l && l.status !== "ok") out.push(el("div", { className: "hstat warn", textContent: "No picture of the page. " + (l.why || "") }));
  return out;
}
function swGraph(run) {
  const g = sv("svg", { viewBox: "0 0 990 395", width: "100%" });
  SW_EDGES.forEach((d) => g.append(sv("path", { d, class: "edge" })));
  SW_NODES.forEach(([id, name, sub, x, y]) => {
    const n = sv("g", {});
    n.append(sv("rect", { x, y, width: 150, height: 50, rx: 9, class: swClass(run, id) + (id === swAgent ? " sel" : "") }));
    n.append(sv("text", { x: x + 75, y: y + 22, "text-anchor": "middle" }, name));
    n.append(sv("text", { x: x + 75, y: y + 38, "text-anchor": "middle", class: "sub" }, sub));
    n.onclick = () => { swAgent = swAgent === id ? "" : id; draw(); };
    g.append(n);
  });
  return g;
}
const SW_STATUS = { starting: "Starting", running: "Agents are working", waiting: "Waiting for you", deployed: "Done: the changes are in your folder", answered: "Answered", finished: "Finished. Nothing was added to your project", undone: "Undone: your files are back as they were", rejected: "Rejected: nothing was changed", "gave-up": "The agents could not make it pass: nothing was changed", failed: "Failed", stopped: "Stopped" };
let swSolo = "", swForm = null;
const SW_ROLES = [["brainstormer", "Brainstormer: thinks and suggests, changes nothing"], ["builder", "Builder: writes the code"], ["bugfixer", "Bug fixer: fixes failing tests and your change requests"], ["reviewer", "Reviewer: checks the work, changes nothing"]];
const SW_ROLE_NAME = { brainstormer: "brainstormer", builder: "builder", bugfixer: "bug fixer", reviewer: "reviewer" };
function swAgentForm(rows) {
  const f = swForm;
  const name = el("input", { value: f.name, placeholder: "Name, for example: frontend builder" });
  name.oninput = () => { f.name = name.value; };
  const job = el("textarea", { value: f.job, placeholder: "Its job, in your own words. For example: You build web pages. Keep them simple, make them work on a phone, and explain your code in comments." });
  job.oninput = () => { f.job = job.value; };
  const role = el("select", {}, ...SW_ROLES.map(([v, t]) => el("option", { value: v, textContent: t })));
  role.value = f.role; role.onchange = () => { f.role = role.value; };
  const find = el("input", { value: f.find, placeholder: "Search your skills" });
  const pick = el("div", { className: "pick" }), count = el("span", { className: "tag" });
  const fill = () => {
    const q = f.find.trim().toLowerCase(), all = (data && data.skills) || [];
    count.textContent = f.skills.length ? "Chosen: " + f.skills.join(", ") : "None chosen (that is fine)";
    const hits = all.filter((s) => !q || (s.name + " " + s.description).toLowerCase().includes(q)).slice(0, 80);
    pick.replaceChildren(...hits.map((s) => {
      const box = el("input", { type: "checkbox", checked: f.skills.indexOf(s.name) >= 0 });
      box.onchange = () => { f.skills = f.skills.filter((x) => x !== s.name); if (box.checked) f.skills.push(s.name); fill(); };
      return el("label", {}, box, el("span", { textContent: s.name }), el("small", { textContent: (s.description || "").slice(0, 110) }));
    }));
    if (!all.length) pick.replaceChildren(el("small", { textContent: "Your skills have not loaded yet. Press Refresh." }));
  };
  find.oninput = () => { f.find = find.value; fill(); };
  fill();
  const join = el("input", { type: "checkbox", checked: f.join });
  join.onchange = () => { f.join = join.checked; };
  rows.push(el("div", { className: "form" },
    el("label", { textContent: "1. Name" }), name,
    el("label", { textContent: "2. Its job" }), job,
    el("label", { textContent: "3. Where it works" }), role,
    el("label", { textContent: "4. Skills it should use" }), find, pick, count,
    el("label", {}, join, el("span", { textContent: "  Join the swarm every time I deploy it" })),
    el("div", { className: "bar" },
      el("button", { className: "on", textContent: "Save agent", onclick: () => send({ type: "s-agent-save", agent: { name: f.name, job: f.job, role: f.role, skills: f.skills, join: f.join } }) }),
      el("button", { textContent: "Cancel", onclick: () => { swForm = null; draw(); } }))));
}
let swImp = null;
function swImprove(rows) {
  const name = swImp.name, st = ((sw.improve || {})[name]) || { phase: "idle" }, box = el("div", { className: "imp" });
  box.append(el("b", { textContent: "Improve " + name }));
  const close = el("button", { textContent: "Close", onclick: () => { swImp = null; draw(); } });
  const hist = (st.history || []);
  if (st.phase === "working") {
    box.append(el("progress", { max: st.of, value: st.step }), el("span", { textContent: st.say + " (" + Math.min(st.step + 1, st.of) + " of " + st.of + ")" }),
      el("small", { textContent: "Your project is not touched: every try runs on a copy and is turned down at the end. This takes a few minutes." }),
      el("div", { className: "bar" }, el("button", { textContent: "Stop", onclick: () => send({ type: "s-improve-stop", name }) })));
  } else if (st.phase === "done") {
    box.append(el("div", {}, el("b", { textContent: "The change it tried: " }), el("span", { textContent: st.hypothesis })));
    box.append(el("div", { className: st.verdict.keep ? "ok" : "no" }, el("b", { textContent: st.verdict.keep ? "I would keep it. " : "I would not keep it. " }), el("span", { textContent: st.verdict.why })));
    st.results.forEach((r) => {
      const who = r.winner === "new" ? "the changed version did better" : r.winner === "old" ? "the current version did better" : "no difference";
      box.append(el("div", {}, el("b", { textContent: r.task.split(String.fromCharCode(10))[0].slice(0, 90) }),
        el("div", { textContent: "Current: tests " + (r.before.passed ? "pass" : "fail") + " · Changed: tests " + (r.after.passed ? "pass" : "fail") + " · " + who }),
        r.why ? el("small", { textContent: r.why }) : ""));
    });
    box.append(el("div", { className: "two" },
      el("div", {}, el("small", { textContent: "Current job" }), el("div", { className: "job", textContent: st.oldJob })),
      el("div", {}, el("small", { textContent: "Changed job" }), el("div", { className: "job", textContent: st.newJob }))));
    box.append(el("div", { className: "bar" },
      el("button", { className: st.verdict.keep ? "on" : "", textContent: "Keep the changed version", onclick: () => send({ type: "s-improve-keep", name }) }),
      el("button", { className: st.verdict.keep ? "" : "on", textContent: "Throw it away", onclick: () => send({ type: "s-improve-drop", name }) })));
  } else if (st.phase === "error") {
    box.append(el("div", { className: "no", textContent: st.error }), el("div", { className: "bar" }, el("button", { className: "on", textContent: "Try again", onclick: () => send({ type: "s-improve-drop", name }) })));
  } else {
    if (!swImp.tasks) box.append(el("small", { textContent: "Looking for tasks you have really given the agents..." }));
    else {
      box.append(el("small", { textContent: "ZingZao runs this agent on up to 3 tasks, with its job as it is now. Then it makes one small change to the job and runs the same tasks again. A judge compares the results without knowing which is which." + (swImp.tasks.length ? " Pick the tasks:" : " You have not given the agents any tasks in this folder yet, so write one below.") }));
      swImp.tasks.forEach((t) => {
        const c = el("input", { type: "checkbox", checked: t.on });
        c.onchange = () => { t.on = c.checked; };
        box.append(el("label", { className: "tick" }, c, el("span", { textContent: t.text.split(String.fromCharCode(10))[0].slice(0, 110) })));
      });
      const own = el("textarea", { rows: 2, value: swImp.extra || "", placeholder: "Or write a task yourself, for example: add a function that clears the ticked todos, with a test" });
      own.oninput = () => { swImp.extra = own.value; };
      box.append(own, el("div", { className: "bar" }, el("button", { className: "on", textContent: "Try to improve it", onclick: () => {
        const chosen = swImp.tasks.filter((t) => t.on).map((t) => t.text);
        if ((swImp.extra || "").trim()) chosen.push(swImp.extra.trim());
        if (!chosen.length) return;
        send({ type: "s-improve-start", name, tasks: chosen.slice(0, 3) });
      } })));
    }
  }
  if (hist.length && st.phase !== "working") {
    box.append(el("small", { textContent: "Earlier versions of this agent:" }));
    hist.forEach((v) => box.append(el("div", { className: "lrow" }, el("small", { textContent: new Date(v.at).toLocaleString() + " · " + (v.why || "") + " · " + v.job.slice(0, 80) }),
      el("button", { textContent: "Go back to this one", onclick: () => send({ type: "s-improve-back", name, stamp: v.stamp }) }))));
  }
  box.append(close);
  rows.push(box);
}
function swAgents(rows) {
  rows.push(el("h3", { textContent: "My agents" }));
  if (swForm) return swAgentForm(rows);
  if (!sw.agents.length) rows.push(el("div", { className: "empty", textContent: "Make your own agents, with your own skills. Call one by itself, or have it join the swarm." }));
  sw.agents.forEach((a) => {
    const r = row(a.name, a.job.slice(0, 220) + (a.skills.length ? "  ·  skills: " + a.skills.join(", ") : ""), SW_ROLE_NAME[a.role] + (a.join ? " · in the swarm" : ""), "Run", () => { swSolo = a.name; swAgent = ""; draw(); window.scrollTo(0, 0); });
    r.append(el("button", { textContent: a.join ? "Leave the swarm" : "Join the swarm", onclick: () => send({ type: "s-agent-join", name: a.name, join: !a.join }) }),
      el("button", { textContent: "Edit", onclick: () => send({ type: "s-agent-edit", name: a.name }) }),
      ["builder", "bugfixer"].indexOf(a.role) >= 0 ? el("button", { textContent: "Improve", title: "Try one small change to its job and keep it only if the results are clearly better", onclick: () => { swImp = { name: a.name, tasks: null, extra: "" }; send({ type: "s-improve-open", name: a.name }); draw(); } }) : "",
      el("button", { textContent: "Delete", onclick: () => send({ type: "s-agent-delete", name: a.name }) }));
    rows.push(r);
  });
  rows.push(el("div", { className: "bar" }, el("button", { textContent: "New agent", onclick: () => { swForm = { name: "", job: "", role: "builder", skills: [], join: false, find: "" }; draw(); } })));
  if (swImp && sw.agents.some((a) => a.name === swImp.name)) swImprove(rows);
}
let swFlow = "", swEdit = null, swBusy = false;
const SW_STEP = { tryout: ["Try-out", "tests if it will work"], think: ["Think", "looks around and reports"], prototype: ["Prototype", "makes something to try"], build: ["Build", "changes your project"], team: ["Team build", "several builders at once"], test: ["Test", "runs your tests"], check: ["Check", "judges the work"], ask: ["You", "try it, then decide"] };
function swFlowClass(run, steps, i) {
  if (!run) return "node";
  const all = run.agents.filter((a) => a.agent === "step:" + i), a = all[all.length - 1];
  if (steps[i].type === "ask") {
    if (run.status === "waiting" && run.approval && run.approval.kind === "step" && run.approval.step === i) return "node wait";
    const later = run.agents.some((x) => Number(String(x.agent).split(":")[1]) > i);
    return later || ["deployed", "finished"].indexOf(run.status) >= 0 ? "node good" : "node missing";
  }
  if (!a) return "node missing";
  if (a.status === "working") return "node work";
  if (a.summary.indexOf("Needs to know:") === 0) return "node wait";
  if (a.status !== "done" || ["Tests fail", "Changes requested", "It won't work"].some((w) => a.summary.indexOf(w) === 0)) return "node fail";
  return "node good";
}
function swFlowGraph(steps, run) {
  const all = steps.map((x, i) => ({ i, type: x.type, sub: x.agent || SW_STEP[x.type][1], title: SW_STEP[x.type][0] }));
  const cols = [];
  all.forEach((n) => { if (steps[n.i].together && cols.length) cols[cols.length - 1].push(n); else cols.push([n]); });
  if (steps.some((x) => x.type === "build" || x.type === "team")) cols.push([{ type: "final", title: "You approve", sub: "then it is added" }]);
  const W = 160, H = 54, GAP = 42, PER = 5, LANE = 66;
  const tops = [];
  let total = 14;
  for (let r = 0; r * PER < cols.length; r++) {
    tops.push(total);
    total += Math.max.apply(null, cols.slice(r * PER, r * PER + PER).map((c) => c.length)) * LANE + 64;
  }
  const g = sv("svg", { viewBox: "0 0 " + (PER * (W + GAP)) + " " + total, width: "100%" });
  const at = (c, k) => [10 + (c % PER) * (W + GAP), tops[Math.floor(c / PER)] + k * LANE];
  cols.forEach((col, c) => {
    if (c + 1 < cols.length) col.forEach((_, k) => cols[c + 1].forEach((__, k2) => {
      const [x, y] = at(c, k), [nx, ny] = at(c + 1, k2);
      const same = Math.floor(c / PER) === Math.floor((c + 1) / PER);
      g.append(sv("path", { class: "edge", d: same
        ? "M" + (x + W) + " " + (y + 27) + " C" + (x + W + 21) + " " + (y + 27) + " " + (nx - 21) + " " + (ny + 27) + " " + (nx - 2) + " " + (ny + 27)
        : "M" + (x + W / 2) + " " + (y + H) + " C" + (x + W / 2) + " " + (y + 110) + " " + (nx + W / 2) + " " + (ny - 50) + " " + (nx + W / 2) + " " + (ny - 2) }));
    }));
    if (col.some((n) => ["check", "test", "ask"].indexOf(n.type) >= 0)) {
      let b = c - 1;
      while (b >= 0 && !cols[b].some((n) => ["prototype", "build", "team"].indexOf(n.type) >= 0)) b--;
      if (b >= 0) {
        const [x, y] = at(c, col.length - 1), [bx, by] = at(b, cols[b].length - 1);
        g.append(sv("path", { class: "edge dyn", d: "M" + (x + W / 2 - 14) + " " + (y + H) + " C" + (x + W / 2 - 14) + " " + (y + 104) + " " + (bx + W / 2 + 14) + " " + (by + 104) + " " + (bx + W / 2 + 14) + " " + (by + H + 2) }));
      }
    }
    col.forEach((n, k) => {
      const [x, y] = at(c, k);
      let cls = "node";
      if (n.type !== "final") cls = swFlowClass(run, steps, n.i);
      else if (run) cls = run.status === "waiting" && run.approval && run.approval.kind === "final" ? "node wait" : run.status === "deployed" ? "node good" : "node missing";
      g.append(sv("rect", { x, y, width: W, height: H, rx: 9, class: cls }));
      g.append(sv("text", { x: x + W / 2, y: y + 24, "text-anchor": "middle" }, (n.type === "final" ? "" : (n.i + 1) + ". ") + n.title));
      g.append(sv("text", { x: x + W / 2, y: y + 40, "text-anchor": "middle", class: "sub" }, String(n.sub).slice(0, 27)));
    });
  });
  return g;
}
function swEditor(rows) {
  const e = swEdit;
  const preview = el("div", {});
  const paint = () => preview.replaceChildren(e.steps.length ? swFlowGraph(e.steps, null) : el("small", { textContent: "Add a step and the graph appears here." }));
  const name = el("input", { value: e.name, placeholder: "Name, for example: idea to feature" });
  name.oninput = () => { e.name = name.value; };
  const say = el("textarea", { value: e.say, placeholder: "For example: make a prototype of my idea, let me try it, then add it to the app with tests and have someone check the security" });
  say.oninput = () => { e.say = say.value; };
  const list = e.steps.map((x, i) => {
    const kind = el("select", {}, ...Object.keys(SW_STEP).map((k) => el("option", { value: k, textContent: SW_STEP[k][0] + ": " + SW_STEP[k][1] })));
    kind.value = x.type; kind.onchange = () => { x.type = kind.value; draw(); };
    const what = el("input", { value: x.do, placeholder: x.type === "test" ? "(runs your test command)" : x.type === "ask" ? "What should it say to you here?" : "What should happen in this step?" });
    what.oninput = () => { x.do = what.value; };
    const who = el("select", {}, el("option", { value: "", textContent: "Any agent" }), ...sw.agents.map((a) => el("option", { value: a.name, textContent: a.name })));
    who.value = x.agent || ""; who.onchange = () => { x.agent = who.value; paint(); };
    if (["test", "ask"].indexOf(x.type) >= 0) who.disabled = true;
    const prev = e.steps[i - 1], fam = (t) => (t === "test" ? "check" : t);
    let par = null;
    if (x.together || (prev && fam(prev.type) === fam(x.type) && ["think", "prototype", "check"].indexOf(fam(x.type)) >= 0)) {
      const box = el("input", { type: "checkbox", checked: !!x.together });
      box.onchange = () => { x.together = box.checked; draw(); };
      par = el("label", { className: "steprow par" }, box, x.type === "prototype" ? "Race: make this at the same time as the one above, and I pick the best" : "Run at the same time as the step above");
    }
    const line = el("div", { className: "steprow" }, el("b", { textContent: (i + 1) + "." }), kind, what, who,
      el("button", { textContent: "↑", title: "Move up", disabled: i === 0, onclick: () => { e.steps.splice(i - 1, 0, e.steps.splice(i, 1)[0]); draw(); } }),
      el("button", { textContent: "↓", title: "Move down", disabled: i === e.steps.length - 1, onclick: () => { e.steps.splice(i + 1, 0, e.steps.splice(i, 1)[0]); draw(); } }),
      el("button", { textContent: "✕", title: "Remove", onclick: () => { e.steps.splice(i, 1); draw(); } }));
    return el("div", {}, line, par || "");
  });
  paint();
  rows.push(el("div", { className: "form" },
    el("label", { textContent: "Describe it, and Claude draws the steps (uses your plan)" }), say,
    el("div", { className: "bar" }, el("button", { textContent: swBusy ? "Drawing…" : "Draw it for me", disabled: swBusy, onclick: () => { if (!e.say.trim()) return; swBusy = true; send({ type: "s-flow-draft", text: e.say }); draw(); } })),
    el("label", { textContent: "Or start from one of these" }),
    el("div", { className: "bar" }, ...(sw.templates || []).map((t) => el("button", { textContent: t.name.split("-").join(" "), onclick: () => { e.name = e.name || t.name; e.steps = JSON.parse(JSON.stringify(t.steps)); draw(); } }))),
    el("label", { textContent: "The steps (change anything)" }), ...list,
    el("div", { className: "bar" }, el("button", { textContent: "Add a step", onclick: () => { e.steps.push({ type: "build", do: "", agent: "" }); draw(); } })),
    preview,
    el("small", { textContent: "Dotted arrows are where the work goes back to if a check, a test or you say no. Nothing reaches your files until you approve at the end." }),
    el("label", { textContent: "Name" }), name,
    el("div", { className: "bar" },
      el("button", { className: "on", textContent: "Save workflow", onclick: () => send({ type: "s-flow-save", workflow: { name: e.name, steps: e.steps }, replace: e.replace }) }),
      el("button", { textContent: "Cancel", onclick: () => { swEdit = null; swBusy = false; draw(); } }))));
}
function swFlows(rows) {
  rows.push(el("h3", { textContent: "Workflows" }));
  if (swEdit) return swEditor(rows);
  const busy = sw.runs.filter((r) => r.active).length >= (sw.maxParallel || 1) || !!sw.improveBusy;
  if (busy) rows.push(el("div", { className: "hstat warn", textContent: "A run above is still going or waiting for your answer. You can make workflows now; to run one, first approve, reject or stop that run." }));
  if (!sw.workflows.length) rows.push(el("div", { className: "empty", textContent: "Chain agents into your own process. For example: prototype an idea, check it, let you try it, then add it to your project with tests." }));
  sw.workflows.forEach((w) => {
    const r = row(w.name, w.steps.map((x) => SW_STEP[x.type][0] + (x.agent ? " (" + x.agent + ")" : "")).join("  →  "), w.steps.length + (w.steps.length === 1 ? " step" : " steps"), busy ? null : "Run", () => { swFlow = w.name; swSolo = ""; swAgent = ""; draw(); window.scrollTo(0, 0); });
    r.append(el("button", { textContent: "Edit", onclick: () => { swEdit = { name: w.name, steps: JSON.parse(JSON.stringify(w.steps)), say: "", replace: w.name }; draw(); } }),
      el("button", { textContent: "Delete", onclick: () => send({ type: "s-flow-delete", name: w.name }) }));
    rows.push(r);
  });
  rows.push(el("div", { className: "bar" }, el("button", { textContent: "New workflow", onclick: () => { swEdit = { name: "", steps: [], say: "", replace: "" }; draw(); } })));
}
// One row per agent that used Claude: what it is doing, what it has used, and buttons to pause, carry on or stop it.
function swAgents(run) {
  const rows = run.perAgent || [];
  if (!rows.length) return "";
  const tok = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "k" : String(n));
  const secs = (s) => (s >= 90 ? Math.round(s / 60) + " min" : Math.round(s) + " s");
  const STATE = { running: "working now", paused: "paused" };
  const box = el("div", { className: "agents" }, el("b", { textContent: "What each agent used" }));
  let usd = 0, tin = 0, tout = 0;
  rows.forEach((a) => {
    usd += a.usd; tin += a.tin; tout += a.tout;
    const line = el("div", { className: "hstat" },
      el("b", { textContent: a.agent + "  " }),
      el("span", { className: a.state === "paused" ? "warn" : a.state ? "ok" : "tag", textContent: (STATE[a.state] || "finished") + "   " }),
      el("small", { textContent: tok(a.tin) + " in, " + tok(a.tout) + " out, $" + a.usd.toFixed(2) + ", " + secs(a.secs) + (a.calls > 1 ? ", " + a.calls + " calls" : "") + "   " }));
    if (run.active && a.state) {
      line.appendChild(el("button", { textContent: a.state === "paused" ? "Carry on" : "Pause", title: a.state === "paused" ? "Let this agent carry on where it was" : "Freeze this agent until you press Carry on. Nothing is lost and nothing is used while it waits.", onclick: () => send({ type: "s-agent", id: run.id, agent: a.agent, action: a.state === "paused" ? "resume" : "pause" }) }));
      line.appendChild(el("button", { textContent: "Stop it", title: "End this agent now. The run stops here and keeps what is finished.", onclick: () => send({ type: "s-agent", id: run.id, agent: a.agent, action: "stop" }) }));
    }
    box.appendChild(line);
  });
  if (rows.length > 1) box.appendChild(el("small", { textContent: "Together: " + tok(tin) + " in, " + tok(tout) + " out, $" + usd.toFixed(2) + ". Claude Code reports the cost; tokens include what it read from its cache." }));
  return box;
}
function swStepCard(run) {
  const a = run.approval;
  const note = el("textarea", { value: swNote, placeholder: "Want something different? Say what, for example: make the button bigger" });
  note.oninput = () => { swNote = note.value; };
  if (a.options) return el("div", { className: "card" },
    el("b", { textContent: "Your turn: " + (a.title || "pick one") }),
    ...a.options.map((o, n) => el("div", { className: "card" },
      el("b", { textContent: "Option " + "ABC"[n] + ": " + o.title }),
      el("div", { className: "hstat", textContent: o.summary }),
      el("div", { className: "hstat", textContent: "Files: " + o.files.map((f) => f.file).join("   ·   ") }),
      el("details", {}, el("summary", { textContent: "See the code" }), el("pre", { className: "diff", textContent: o.diff })),
      el("div", { className: "bar" },
        el("button", { textContent: "Open " + "ABC"[n] + " to try it", onclick: () => send({ type: "s-folder", id: run.id, step: o.step }) }),
        el("button", { className: "on", textContent: "Use " + "ABC"[n], onclick: () => send({ type: "s-decide", id: run.id, action: "approve", pick: o.step }) }),
        el("button", { textContent: "Ask for changes to " + "ABC"[n], onclick: () => { send({ type: "s-decide", id: run.id, action: "revise", note: swNote, pick: o.step }); if (swNote.trim()) swNote = ""; } })))),
    el("label", { textContent: "To change one, write what you want here, then press its Ask for changes button" }),
    note,
    el("div", { className: "bar" }, el("button", { textContent: "Stop here", onclick: () => send({ type: "s-decide", id: run.id, action: "reject" }) })),
    el("small", { textContent: "This is saved. You can close ZingZao and come back to it another day." }));
  return el("div", { className: "card" },
    el("b", { textContent: "Your turn: " + (a.title || "have a look") }),
    el("div", { className: "hstat", textContent: a.review }),
    a.files.length ? el("div", { className: "hstat", textContent: "Files: " + a.files.map((f) => f.file).join("   ·   ") }) : "",
    a.files.length ? el("details", {}, el("summary", { textContent: "See the code" }), el("pre", { className: "diff", textContent: run.diff })) : "",
    (run.diffFiles || []).length ? swLineReview(run) : "",
    run.hasResult ? swBranchBar(run) : "",
    el("div", { className: "bar" }, el("button", { textContent: "Open the files to try them", onclick: () => send({ type: "s-folder", id: run.id }) })),
    note,
    el("div", { className: "bar" },
      el("button", { className: "on", textContent: "Continue", onclick: () => send({ type: "s-decide", id: run.id, action: "approve" }) }),
      el("button", { textContent: "Ask for changes", onclick: () => { send({ type: "s-decide", id: run.id, action: "revise", note: swNote }); if (swNote.trim()) swNote = ""; } }),
      el("button", { textContent: "Stop here", onclick: () => send({ type: "s-decide", id: run.id, action: "reject" }) })),
    el("small", { textContent: "This is saved. You can close ZingZao and come back to it another day." }));
}
function swBranchBar(run) {
  return el("div", { className: "bar" }, el("button", { textContent: "Save as a git branch", title: "Puts the agents' work on a new branch of your git project. Your folder and the branch you are on are not touched.", onclick: () => send({ type: "s-branch", id: run.id }) }),
    el("small", { textContent: " Optional. You can still approve it as usual." }));
}
function swLineReview(run) {
  if (swRev.run !== run.id) swRev = { run: run.id, comments: [], open: "", draft: "", message: "" };
  const keyOf = (f, l) => f.file + "|" + (l.kind === "del" ? "old" : "new") + "|" + (l.kind === "del" ? l.old : l.new);
  const box = el("div", { className: "rv" });
  run.diffFiles.forEach((f) => {
    box.append(el("div", { className: "rvf", textContent: f.file }));
    f.hunks.forEach((h) => {
      box.append(el("div", { className: "rvh", textContent: h.header }));
      h.lines.forEach((l) => {
        const key = keyOf(f, l), mine = swRev.comments.find((c) => c.key === key);
        const row = el("div", { className: "rvl " + l.kind, title: "Click to comment on this line" }, el("span", { className: "n", textContent: String(l.kind === "del" ? l.old : l.new) }), el("span", { textContent: (l.kind === "add" ? "+ " : l.kind === "del" ? "- " : "  ") + l.text }));
        row.onclick = () => { swRev.open = swRev.open === key ? "" : key; swRev.draft = mine ? mine.text : ""; draw(); };
        box.append(row);
        if (mine && swRev.open !== key) box.append(el("div", { className: "rvc" }, el("span", { textContent: mine.text }), el("button", { textContent: "Remove", onclick: () => { swRev.comments = swRev.comments.filter((c) => c.key !== key); draw(); } })));
        if (swRev.open === key) {
          const t = el("textarea", { rows: 2, value: swRev.draft, placeholder: "What should change on this line?" });
          t.oninput = () => { swRev.draft = t.value; };
          box.append(el("div", { className: "rvc" }, t,
            el("button", { className: "on", textContent: "Save comment", onclick: () => { const text = swRev.draft.trim(); swRev.comments = swRev.comments.filter((c) => c.key !== key); if (text) swRev.comments.push({ key, file: f.file, side: l.kind === "del" ? "old" : "new", line: l.kind === "del" ? l.old : l.new, text }); swRev.open = ""; draw(); } }),
            el("button", { textContent: "Cancel", onclick: () => { swRev.open = ""; draw(); } })));
        }
      });
    });
  });
  const msg = el("textarea", { rows: 2, value: swRev.message, placeholder: "Anything else to say with these comments? (optional)" });
  msg.oninput = () => { swRev.message = msg.value; };
  const n = swRev.comments.length;
  return el("details", { open: n > 0 || swRev.open !== "" }, el("summary", { textContent: "Review line by line" + (n ? " (" + n + (n === 1 ? " comment)" : " comments)") : "") }),
    el("small", { textContent: "Click a line to comment on it. The comments go back to the agents together." }), box, msg,
    el("div", { className: "bar" }, el("button", { className: "on", textContent: n ? "Send " + n + (n === 1 ? " comment" : " comments") + " back" : "Send my message back", onclick: () => { if (!n && !swRev.message.trim()) return; send({ type: "s-review", id: run.id, comments: swRev.comments.map((c) => ({ file: c.file, side: c.side, line: c.line, text: c.text })), message: swRev.message }); swRev = { run: run.id, comments: [], open: "", draft: "", message: "" }; } })));
}
function swQuestionCard(run) {
  const a = run.approval;
  const note = el("textarea", { value: swNote, placeholder: a.tryout ? "Or say what to try instead" : "Type your answer" });
  note.oninput = () => { swNote = note.value; };
  return el("div", { className: "card" },
    el("b", { textContent: a.tryout ? "The try-out found a problem. Nothing has been built yet." : "An agent has a question for you, and no other agent could answer it." }),
    el("div", { className: "hstat", textContent: a.question }),
    note,
    el("div", { className: "bar" },
      el("button", { className: "on", textContent: a.tryout ? "Try again with this" : "Send answer", onclick: () => { send({ type: "s-decide", id: run.id, action: "revise", note: swNote }); if (swNote.trim()) swNote = ""; } }),
      el("button", { textContent: a.tryout ? "Carry on anyway" : "Let the agent decide", onclick: () => send({ type: "s-decide", id: run.id, action: "approve" }) }),
      el("button", { textContent: "Stop here", onclick: () => send({ type: "s-decide", id: run.id, action: "reject" }) })));
}
function swHandoff(h) {
  const list = (label, items) => items.length ? [el("b", { textContent: label }), el("ul", {}, ...items.map((x) => el("li", { textContent: x })))] : [];
  return el("details", {}, el("summary", { textContent: "Handoff" + (h.unsure.length ? "  (not sure about " + h.unsure.length + (h.unsure.length === 1 ? " thing)" : " things)") : "") }),
    el("div", { className: "hstat", textContent: h.did }),
    ...(h.verified ? [el("b", { textContent: "How it checked" }), el("div", { textContent: h.verified })] : []),
    ...list("Files it touched", h.files), ...list("What it assumed", h.assumed), ...list("What it is not sure about", h.unsure), ...list("What is still risky", h.risks || []));
}
${suggest.toString()}
function swUse(name) {
  if (!sw.workflows.some((w) => w.name === name)) {
    const t = (sw.templates || []).find((x) => x.name === name);
    if (!t) return;
    send({ type: "s-flow-save", workflow: t, replace: "" });
    sw.workflows = sw.workflows.concat([t]);
  }
  swFlow = name; swSolo = ""; swAgent = ""; draw();
}
function swSuggest(box) {
  const s = suggest(swGoal);
  if (!s) return box.replaceChildren();
  const chat = el("button", { textContent: "Open in chat", className: s.to === "chat" ? "on" : "", onclick: () => send({ type: "send", text: swGoal.trim() }) });
  const use = s.to === "chat" || s.to === "swarm" ? "" : el("button", { className: "on", textContent: "Use " + s.name.toLowerCase(), onclick: () => swUse(s.to) });
  box.replaceChildren(el("div", { className: "hstat" }, el("b", { textContent: "Suggested: " + s.name + ". " }), el("span", { textContent: s.why })),
    s.to === "swarm" ? "" : el("div", { className: "bar" }, use, chat));
}
function drawSwarm(rows) {
  if (!sw) { rows.push(el("div", { className: "empty", textContent: "Looking for agent runs…" })); return; }
  if (!sw.folder) { rows.push(el("div", { className: "empty", textContent: "Open a folder first (File > Open Folder). The agents work on the folder you have open." })); return; }
  if (!sw.ready) {
    rows.push(el("div", { className: "empty", textContent: "The swarm runs on LangGraph, a Python library for coordinating agents. Set it up once; it goes into its own folder in your home directory and needs Python and the internet." }));
    rows.push(el("div", { className: "bar" }, el("button", { textContent: "Set up LangGraph", onclick: () => send({ type: "s-setup" }) })));
    return;
  }
  const active = sw.runs.find((r) => r.active);
  const working = sw.runs.find((r) => ["starting", "running"].indexOf(r.status) >= 0);
  const run = working || (swRun && sw.runs.find((r) => r.id === swRun)) || active || (swNew ? null : sw.runs[0]);
  if (!active) {
    if (swSolo && !sw.agents.some((a) => a.name === swSolo)) swSolo = "";
    if (swFlow && !sw.workflows.some((w) => w.name === swFlow)) swFlow = "";
    if (swFlow) rows.push(el("div", { className: "hstat" }, el("b", { textContent: "Running your workflow " + swFlow + ". " }), el("button", { textContent: "Back to the normal swarm", onclick: () => { swFlow = ""; draw(); } })));
    const goal = el("textarea", { value: swGoal, placeholder: swFlow ? "What is the idea or task? For example: a dark mode switch for the todo page" : swSolo ? "What should " + swSolo + " do?" : "What should the agents do? For example: add a button that clears all ticked todos, with a test" });
    if (swSolo) rows.push(el("div", { className: "hstat" }, el("b", { textContent: "Calling " + swSolo + " on its own. " }), el("button", { textContent: "Back to the whole swarm", onclick: () => { swSolo = ""; draw(); } })));
    const hint = el("div", { className: "suggest" }), plain = !swFlow && !swSolo;
    if (plain) swSuggest(hint);
    goal.oninput = () => { swGoal = goal.value; if (plain) swSuggest(hint); };
    const who = el("select", {}, el("option", { value: "claude", textContent: "Real agents (Claude Code, uses your plan)" }), el("option", { value: "practice", textContent: "Practice agents (free, scripted, for trying this out)" }));
    who.value = swRunner; who.onchange = () => { swRunner = who.value; };
    rows.push(goal, hint, el("div", { className: "bar" }, who, el("button", { className: "on", textContent: swFlow ? "Run " + swFlow : swSolo ? "Run " + swSolo : "Deploy the swarm", onclick: () => { swNew = false; swRun = ""; send({ type: "s-start", goal: swGoal, runner: swRunner, solo: swFlow ? "" : swSolo, workflow: swFlow }); } }), sw.isDemo && !swSolo && !swFlow ? el("button", { textContent: "Run the demo (free)", title: "Practice agents add a Clear done function to the demo todo app, hit a bug, fix it and wait for your approval", onclick: () => { swNew = false; swRun = ""; send({ type: "s-start", goal: "Add a clearDone function that removes every ticked todo, with a test", runner: "practice" }); } }) : ""));
  }
  if (!active) rows.push(el("div", { className: "bar" },
    el("span", { className: "tag", textContent: "Safety and rules:" }),
    el("button", { textContent: "Protected files", title: "Files and folders the agents never get to see or change", onclick: () => send({ type: "s-file", which: "protect" }) }),
    el("button", { textContent: "House rules", title: "Instructions every agent follows in this project", onclick: () => send({ type: "s-file", which: "rules" }) })));
  if (swForm) return swAgents(rows);
  if (swEdit) return swFlows(rows);
  rows.push(el("div", { className: "bar" },
    el("span", { className: "tag", textContent: "Workflows:" }),
    el("button", { textContent: "New workflow", onclick: () => { swEdit = { name: "", steps: [], say: "", replace: "" }; draw(); window.scrollTo(0, 0); } }),
    sw.workflows.length ? el("button", { textContent: "My workflows (" + sw.workflows.length + ")", onclick: () => { const h = Array.from(document.querySelectorAll("h3")).find((x) => x.textContent === "Workflows"); if (h) h.scrollIntoView(); } }) : ""));
  if (run) {
    rows.push(el("div", { className: "hstat" }, el("b", { className: run.status === "deployed" ? "ok" : ["failed", "gave-up"].indexOf(run.status) >= 0 ? "bad" : run.status === "waiting" ? "warn" : "", textContent: (SW_STATUS[run.status] || run.status) + "  " }), el("span", { textContent: run.goal + (run.runner === "practice" ? "  (practice agents)" : "") + (run.spent >= 0.005 ? "  (about $" + run.spent.toFixed(2) + " so far)" : "") })));
    if (run.error) rows.push(el("pre", { textContent: run.error }));
    rows.push(swAgents(run));
    if (run.ticket) rows.push(el("div", { className: "tag", textContent: "From " + run.ticket + " in the Harness tab. Approving closes it; rejecting puts it back in the list." }));
    if (run.memory) rows.push(el("details", {}, el("summary", { textContent: "What the agents were told about earlier runs" }), el("pre", { textContent: run.memory })));
    if (run.canRetry) rows.push(el("div", { className: "bar" },
      el("button", { className: "on", textContent: "Retry from where it stopped", onclick: () => send({ type: "s-retry", id: run.id }) }),
      el("span", { className: "tag", textContent: "The steps that already finished are kept." })));
    if (run.active) rows.push(el("div", { className: "bar" }, el("button", { textContent: "Stop the agents", onclick: () => send({ type: "s-stop", id: run.id }) })));
    if (!run.active && (run.canUndo || run.hasResult)) rows.push(el("div", { className: "bar" },
      run.canUndo ? el("button", { textContent: "Undo this run", title: "Puts your files back as they were before these changes were added", onclick: () => send({ type: "s-undo", id: run.id }) }) : "",
      run.canUndo ? el("button", { textContent: "Put one file back", title: "Pick one file the agents changed and put only that one back as it was", onclick: () => send({ type: "s-undo-file", id: run.id }) }) : "",
      run.hasResult ? el("button", { textContent: "See what the agents made", title: "Their files are kept, whether you approved them or not", onclick: () => send({ type: "s-results", id: run.id }) }) : ""));
    if (run.status === "waiting" && run.approval && run.approval.kind === "step") rows.push(swStepCard(run));
    if (run.status === "waiting" && run.approval && run.approval.kind === "question") rows.push(swQuestionCard(run));
    if (run.status === "waiting" && run.approval && run.approval.kind === "final") {
      const t = run.approval.tests, note = el("textarea", { value: swNote, placeholder: "Nearly right? Say what to change, for example: call it clearTicked instead" });
      note.oninput = () => { swNote = note.value; };
      rows.push(el("div", { className: "card" },
        el("b", { textContent: "The agents are finished and want to change " + run.approval.files.length + " file(s). Nothing has touched your folder yet." }),
        el("div", { className: "hstat", textContent: run.approval.files.map((f) => f.change + "  " + f.file).join("   ·   ") }),
        el("div", { className: "hstat", textContent: "Reviewer: " + run.approval.review }),
        t.ran ? el("details", {}, el("summary", { className: "ok", textContent: "Tests passed" + (t.sandboxed ? ", in a sandbox" : "") + ": " + t.command + "  (click to see the output)" }), el("pre", { className: "log", textContent: t.output })) : el("div", { className: "hstat warn", textContent: "Not tested. " + (t.output || "This folder has no test command.") + " Nothing was run to check this work. Read the changes carefully." }),
        ...(t.ran && (t.output || "").includes("could read files on this computer") ? [el("div", { className: "hstat warn", textContent: "These tests ran in the basic sandbox: they could not change your files, but they could read them and use the internet. Only tests that node runs directly are fully locked down so far." })] : []),
        ...swChecks(run),
        ...(run.approval.files.some((f) => f.change === "deleted") ? [el("div", { className: "hstat bad", textContent: "This will DELETE: " + run.approval.files.filter((f) => f.change === "deleted").map((f) => f.file).join(", ") })] : []),
        ...(run.approval.decisions.length ? [el("div", { className: "hstat" }, el("b", { textContent: "Decisions for you" }), el("ul", {}, ...run.approval.decisions.map((d) => el("li", { textContent: d }))))] : []),
        el("pre", { className: "diff", textContent: run.diff || "(no changes)" }),
        (run.diffFiles || []).length ? swLineReview(run) : "",
    run.hasResult ? swBranchBar(run) : "",
        note,
        el("div", { className: "bar" }, el("button", { className: "on", textContent: ((run.approval.checks || {}).yours || {}).status === "fail" ? "Approve anyway" : "Approve and deploy", onclick: () => send({ type: "s-decide", id: run.id, action: "approve" }) }), el("button", { textContent: "Ask for changes", onclick: () => { send({ type: "s-decide", id: run.id, action: "revise", note: swNote }); if (swNote.trim()) swNote = ""; } }), el("button", { textContent: "Reject", onclick: () => send({ type: "s-decide", id: run.id, action: "reject" }) }))));
    }
    if (run.answer) rows.push(el("pre", { textContent: run.answer }));
    if (run.draft && run.status === "answered") rows.push(el("div", { className: "bar" },
      el("button", { textContent: "Save as a file", title: "Saves it in docs/drafts in your project. If it came from a task, the file is attached to it, so the agents read it first next time.", onclick: () => send({ type: "s-draft", id: run.id, then: "save" }) }),
      el("button", { textContent: "Carry on in chat", title: "Saves it as a file, then tells your assistant to read it and talk it through with you", onclick: () => send({ type: "s-draft", id: run.id, then: "chat" }) })));
    rows.push(swTimeline(run));
    if (!run.workflow && !run.solo) rows.push(swVersions(run));
    if (run.workflow) rows.push(swFlowGraph(run.workflow.steps, run));
    else if (!run.solo) rows.push(swGraph(run), swAgent && swAgent !== "you" ? swTryPanel(run) : el("div", { className: "empty", textContent: "Click an agent to see what it was told, or to have it try its step again differently." }));
    const shown = run.agents.filter((a) => run.workflow || !swAgent || swAgent === "you" || a.agent === swAgent);
    if (swAgent && swAgent !== "you") rows.push(el("div", { className: "bar" }, el("button", { textContent: "Show all agents", onclick: () => { swAgent = ""; draw(); } })));
    shown.forEach((a) => {
      const last = a.log.length ? a.log[a.log.length - 1] : "";
      const r = row(a.title, a.status === "working" ? last || "thinking…" : a.summary, a.status + (a.end ? " · " + Math.max(1, Math.round(a.end - a.start)) + "s" : ""));
      if ((swAgent === a.agent || a.status === "working") && a.log.length) r.firstChild.append(el("pre", { className: "log", textContent: a.log.join(String.fromCharCode(10)) }));
      if (a.handoff) r.firstChild.append(swHandoff(a.handoff));
      rows.push(r);
    });
  } else {
    rows.push(swGraph(null));
  }
  swFlows(rows);
  swAgents(rows);
  if (!active && sw.runs.length) {
    rows.push(el("div", { className: "bar" }, el("button", { textContent: "New run", onclick: () => { swNew = true; swAgent = ""; draw(); } })));
    sw.runs.forEach((r) => rows.push(row(r.goal || r.id, (SW_STATUS[r.status] || r.status), r.runner, "Look", () => { swNew = false; swRun = r.id; swAgent = ""; draw(); })));
  }
}
setInterval(() => { if (tab === "swarm" || tab === "board") send({ type: "s-poll" }); }, 1200);
setInterval(() => { if (tab === "board" && !(document.activeElement && ["INPUT", "SELECT", "TEXTAREA"].indexOf(document.activeElement.tagName) >= 0)) send({ type: "b-load" }); }, 6000);
function draw() {
  $("tabs").replaceChildren(...TABS.map(([id, name]) => el("button", { textContent: name + (data && data.counts && data.counts[id] !== undefined ? " (" + data.counts[id] + ")" : ""), className: id === tab ? "on" : "", onclick: () => { tab = id; if (id === "find" && !catalog) send({ type: "catalog" }); if (id === "board") send({ type: "b-load" }); draw(); } })));
  $("agents").replaceChildren(...(data ? [el("span", { textContent: "Sending to: " }), ...[["claude", "Claude Code"], ["codex", "Codex"], ["gemini", "Gemini"], ["cline", "Cline"]].map(([id, name]) => el("button", { textContent: name, className: id === data.agent ? "on" : "", title: "Send skills, notes and tasks to " + name, onclick: () => { data = null; catalog = null; draw(); send({ type: "agent", id }); if (tab === "find") send({ type: "catalog" }); } }))] : []));
  const codex = data && data.agent === "codex";
  const gemini = data && data.agent === "gemini";
  const cline = data && data.agent === "cline";
  const skills = data ? (codex ? data.codexSkills : gemini ? data.geminiSkills : cline ? [] : data.skills) : [];
  const list = $("list"); list.replaceChildren();
  if (tab === "swarm") { const sr = []; drawSwarm(sr); return list.append(...sr); }
  if (tab === "board") { if (!bdata) send({ type: "b-load" }); const br = []; drawBoard(br); return list.append(...br); }
  if (loadError && !data) return list.append(el("div", { className: "empty", textContent: "The hub could not read your setup: " + loadError }), el("div", { className: "bar" }, el("button", { textContent: "Try again", onclick: () => { loadError = ""; draw(); send({ type: "load" }); } })));
  if (!data) return list.append(el("div", { className: "empty", textContent: "Reading your agent setup…" }));
  const q = $("q").value.trim().toLowerCase();
  const keep = (...f) => !q || f.join(" ").toLowerCase().includes(q);
  const rows = [];
  if (tab === "harness") drawHarness(rows, keep);
  if (tab === "how") drawHow(rows, keep);
  if (tab === "memory") {
    if (data.memory.loading) rows.push(el("div", { className: "empty", textContent: "Fetching your notes from claude-mem. The other tabs are ready." }));
    if (!data.memory.up) rows.push(el("div", { className: "empty", textContent: "claude-mem is not running. It starts with a Claude Code chat; then press Refresh." }));
    if (data.memory.found) rows.push(el("pre", { textContent: data.memory.found }));
    data.memory.notes.filter((n) => keep(n.title, n.text)).forEach((n) => rows.push(toBoard(row(n.title, n.text + " · " + when(n.when), n.type, "Use in chat", () => send({ type: "send", text: "Use this earlier note from claude-mem: " + n.title + " (observation #" + n.id + ")." })), n.title, n.title + String.fromCharCode(10) + (n.text || "") + " (claude-mem note #" + n.id + ")")));
    data.memory.sessions.filter((s) => keep(s.title)).forEach((s) => rows.push(row(s.title, s.count + " notes · " + when(s.when), "session")));
  }
  if (tab === "skills") rows.push(el("div", { className: "empty", textContent: cline
    ? "Cline has no skills of its own. Its instructions live in .clinerules files in your folder, which Cline reads by itself. Use the Memory, Chats and Beads tabs to send notes and tasks: the text goes to your clipboard and Cline opens; paste it into its chat. Pick the model (for example Gemini) in Cline's own settings."
    : gemini
    ? "These are Gemini CLI's own skills, extensions and custom commands. Use copies a line to your clipboard and opens Gemini in a terminal; paste it there. Skills you installed for Claude Code are not shown, because Gemini cannot run them."
    : codex
    ? "These are Codex's own skills. Use copies a sentence that names the skill to your clipboard and opens Codex; paste it into the chat and add what you want. Skills you installed for Claude Code are not shown here, because Codex cannot run them."
    : "Press Use and the skill name lands in your Claude Code chat box. Press Enter there to run it, or add what you want after it, for example: /superpowers:brainstorming a login page. Skills from a plugin are written plugin:skill." }));
  if (tab === "skills") skills.filter((s) => keep(s.name, s.description)).forEach((s) => {
    const r = row(s.name, s.description, s.source, "Use", () => send({ type: "send", text: s.slash ? "/" + s.name + " " : (codex || gemini) ? 'Use the "' + s.name + '" skill for this task: ' : "/" + s.name + " " }));
    // Only a skill you made in this project, and only when you press this: it is never done by itself.
    if (!codex && !gemini && !cline && s.source === "this project" && (data.tunable || []).indexOf(s.name) >= 0) {
      r.append(el("button", { textContent: "Tune from the trail", title: "Looks at what happened when this skill was used and suggests one small change. Nothing changes until you press Keep.", onclick: () => send({ type: "sk-tune", name: s.name }) }),
        el("button", { textContent: "Earlier versions", title: "Go back to how this skill was before a tuning", onclick: () => send({ type: "sk-back", name: s.name }) }));
    }
    rows.push(r);
  });
  if (tab === "chats") data.chats.filter((c) => keep(c.title)).forEach((c) => rows.push(row(c.title, when(c.when), c.agent, "Open", () => send({ type: "chat", agent: c.agent, id: c.id }))));
  if (tab === "mcp") {
    rows.push(el("div", { className: "empty", textContent: "MCP servers are extra tools an agent can use, like looking up library documentation or opening a browser. Each one is a program that runs on your computer with your own rights, so ZingZao shows you the exact command and asks before it adds one. Adding a server does not give it to any agent: you choose it per task, in the task's Details." }));
    rows.push(el("div", { className: "bar" },
      el("button", { textContent: "Add from a GitHub link", title: "Paste the link of an MCP server's GitHub page. ZingZao reads its README to find the start command and shows it to you first.", onclick: () => send({ type: "mcp-add", how: "github" }) }),
      el("button", { textContent: "Add a source (GitHub owner/repo)", title: "Like a skills marketplace: a GitHub page that lists MCP servers. Its servers then appear in this list.", onclick: () => send({ type: "mcp-source", do: "add" }) }),
      el("button", { textContent: "Type a command or web address", onclick: () => send({ type: "mcp-add", how: "text" }) })));
    if (mcpCat === null) { mcpCat = []; send({ type: "mcp-catalog" }); }
    mcpCat.filter((c) => keep(c.id, c.about)).forEach((c) => rows.push(row(c.id, c.about + (c.ready ? "" : " (needs " + (c.needs === "uv" ? "uv" : "Node.js") + " installed first)"), c.repo || "ready to add", "Add", () => send(c.repo ? { type: "mcp-add", how: "source", repo: c.repo, id: c.id } : { type: "mcp-add", how: "catalog", id: c.id }))));
    mcpSources.forEach((r) => rows.push(row(r, "A source you added. Its servers are in the list above.", "source", "Remove source", () => send({ type: "mcp-source", do: "remove", repo: r }))));
  }
  if (tab === "mcp") data.mcp.filter((m) => keep(m.name, m.where, m.runs)).forEach((m) => { const r = row(m.name, m.runs ? "runs: " + m.runs : "", m.where, "Open config", () => send({ type: "file", file: m.file })); r.append(el("button", { textContent: "Use in chat", title: "Tells your assistant to use this server for what you ask next", onclick: () => send({ type: "send", text: "Use the MCP server called " + m.name + " for this chat, where it helps. First tell me what it can do here, then ask me what I want to do with it." }) })); rows.push(r); });
  if (tab === "mcp") data.mcp.filter((m) => m.where === "this project (.mcp.json)" && keep(m.name)).forEach((m) => rows.push(row(m.name, "added in this project", "remove", "Remove", () => send({ type: "mcp-remove", name: m.name }))));
  if (tab === "beads") {
    if (data.beads === null) rows.push(el("div", { className: "empty", textContent: "Beads is a task list where one task can wait for another. It is not switched on in this folder yet." }), el("div", { className: "bar" }, el("button", { className: "on", textContent: "Set up beads in this folder", onclick: () => send({ type: "b-setup" }) })));
    else rows.push(el("div", { className: "empty", textContent: data.beads.length ? "Tasks you can start now. Tasks that are waiting for another one are on the Board." : "No task is ready to start. Add tasks on the Board, or finish the ones that others are waiting for." }), el("div", { className: "bar" }, el("button", { textContent: "Open the Board", onclick: () => { tab = "board"; send({ type: "b-load" }); draw(); } })));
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
window.addEventListener("message", (e) => {
  if (e.data.kind === "board") { const j = JSON.stringify(e.data); if (j === bdJson) return; bdJson = j; bdata = e.data; if (tab !== "board") return; const a = document.activeElement; if (a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && a.type !== "checkbox" && a.type !== "radio")) && $("list").contains(a)) return; return draw(); }
  if (e.data.kind === "improve-ideas") { if (swImp && swImp.name === e.data.name) { swImp.tasks = e.data.tasks.map((t) => ({ text: t, on: false })); swImp.tasks.slice(0, 2).forEach((t) => { t.on = true; }); if (tab === "swarm") draw(); } return; }
  if (e.data.kind === "board-given") { bdPick = null; bdTicks = []; if (tab === "board") draw(); return; }
  if (e.data.kind === "bulk-done") { bdSel = []; return; }
  if (e.data.kind === "board-added") { bdForm = { title: "", text: "", after: "", priority: "", due: "" }; return; }
  if (e.data.kind === "grill") {
    const d = e.data;
    if (d.error) { gr.error = d.error; gr.step = d.back; }
    else if (d.questions) { gr.qs = d.questions; gr.ans = []; gr.step = "answer"; }
    else if (d.tasks) { gr.tasks = d.tasks; gr.step = "tasks"; }
    else if (d.done) gr = { step: "", idea: "", qs: [], ans: [], tasks: [], error: "" };
    if (tab === "board") draw();
    return;
  }
  if (e.data.kind === "timeline") { const j = JSON.stringify(e.data.items); if (swTl[e.data.id + "#"] === j) return; swTl[e.data.id + "#"] = j; swTl[e.data.id] = e.data.items; return tab === "swarm" ? draw() : undefined; }
  if (e.data.kind === "snapshot") { const t = e.data.text || "(empty)"; if (swTlDiff[e.data.id + "/" + e.data.file] === t) return; swTlDiff[e.data.id + "/" + e.data.file] = t; return tab === "swarm" ? draw() : undefined; }
  if (e.data.kind === "swarm-told") { swTold = { key: e.data.key, text: e.data.text }; return draw(); }
  if (e.data.kind === "whatif-started") { swTry = { note: "", model: "", skill: "", adv: false }; swAgent = ""; swNew = false; swRun = e.data.run; return draw(); }
  if (e.data.kind === "goto") { tab = e.data.tab; swNew = false; swRun = e.data.run || ""; return draw(); }
  if (e.data.kind === "swarm-form-done") { swForm = null; swEdit = null; swBusy = false; return draw(); }
  if (e.data.kind === "swarm-draft") { swBusy = false; if (swEdit && e.data.workflow) { swEdit.steps = e.data.workflow.steps; swEdit.name = swEdit.name || e.data.workflow.name; } return draw(); }
  if (e.data.kind === "swarm") { const j = JSON.stringify(e.data); if (j === swJson) return; swJson = j; sw = e.data; if (tab !== "swarm") return; }
  else if (e.data.kind === "catalog") catalog = e.data;
  else if (e.data.kind === "mcp-reload") { mcpCat = null; draw(); }
  else if (e.data.kind === "mcp-catalog") { mcpCat = e.data.items; mcpSources = e.data.sources || []; }
  else if (e.data.kind === "load-error") loadError = e.data.message;
  else { data = e.data; loadError = ""; }
  draw();
});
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

  // Nothing waits for the slowest source. What was shown last time is drawn at once, the files on disk follow,
  // and claude-mem (a network call) fills in its notes whenever it answers.
  const saved = context.workspaceState, LAST = "zing.hub.last";
  let loads = 0, last = (saved && saved.get(LAST)) || null;
  const load = async (query) => {
    const mine = ++loads;
    if (mine === 1 && last && last.agent === agentId()) panel.webview.postMessage(last);
    if (cwd) { try { trail.refreshCopy(cwd); swarm.settle(cwd); } catch (_) {} }
    try {
      const asked = hub.memory(home, query);
      const snap = await hub.snapshot(home, cwd);
      snap.tunable = cwd ? skilltune.custom(cwd).map((x) => x.name) : [];   // skills you made in this project: the only ones that can be tuned
      const counts = { skills: (agentId() === "codex" ? snap.codexSkills : agentId() === "gemini" ? snap.geminiSkills : agentId() === "cline" ? [] : snap.skills).length, chats: snap.chats.length, mcp: snap.mcp.length, beads: (snap.beads || []).length };
      const harness = trail.snapshot(cwd, home);
      counts.harness = harness.enabled ? harness.total : 0;
      const demoPath = demo.defaultDir(home);
      const how = { files: cwd ? trail.files(cwd, home) : [], timeline: cwd ? trail.timeline(cwd) : [], demoPath, demoExists: fs.existsSync(path.join(demoPath, ".zing", "trail", "trail.jsonl")), isDemo: !!cwd && path.resolve(cwd).toLowerCase() === path.resolve(demoPath).toLowerCase() };
      counts.how = how.files.filter((f) => f.exists).length;
      const show = (memory) => {
        if (mine !== loads) return null; // a newer Refresh or search has taken over
        const m = { ...snap, harness, how, memory, counts: memory.loading ? counts : { ...counts, memory: memory.notes.length + memory.sessions.length }, agent: agentId(), agentLabel: agentLabel() };
        panel.webview.postMessage(m);
        return m;
      };
      show((last && last.memory && !query && last.memory) || { loading: true, up: true, notes: [], sessions: [], found: null });
      const done = show(await asked);
      if (done && !query) { last = done; if (saved) saved.update(LAST, done); }
    } catch (err) {
      if (mine === loads) panel.webview.postMessage({ kind: "load-error", message: String((err && err.message) || err).slice(0, 400) });
    }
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

  const settingsFile = path.join(home, ".zingzao", "settings.json");
  let skillMemo = { at: 0, names: [] };
  const skillNames = () => {
    if (Date.now() - skillMemo.at > 30000) { try { skillMemo = { at: Date.now(), names: hub.listSkills(home, cwd).filter((s) => s.file).map((s) => s.name).filter((n) => /^[A-Za-z0-9._:\- ]{1,80}$/.test(n)).slice(0, 300) }; } catch (_) { skillMemo = { at: Date.now(), names: [] }; } }
    return skillMemo.names;
  };
  const settings = () => { try { return JSON.parse(fs.readFileSync(settingsFile, "utf8")) || {}; } catch (_) { return {}; } };
  const columnsNow = () => {
    let tasks = [], error = "";
    if (beads.enabled(cwd)) { try { tasks = beads.list(cwd); } catch (e) { error = e.message; } }
    let h = {}; try { if (trail.config(cwd)) h = trail.snapshot(cwd, home); } catch (_) {}
    const make = () => kanban.columns({ work: h.work, plan: h.plan, claims: h.claims, runs: swarm.list(cwd), beads: tasks, meta: cardmeta.all(cwd), now: Date.now() });
    let columns = make();
    columns.forEach((c) => c.cards.forEach((x) => { if (x.checkCmd) x.checkOk = checks.isApproved(home, x.checkCmd); }));
    const fresh = columns.flatMap((c) => c.cards).filter((x) => !x.age).map((x) => x.id);
    if (fresh.length) { try { cardmeta.touch(cwd, fresh); columns = make(); } catch (_) {} }
    return { columns, error };
  };
  const mcpNames = () => { try { return mcp.definitions(home, cwd).map((d) => ({ name: d.name, approved: mcp.isApproved(home, d.def) })); } catch (_) { return []; } };
  const tlAsked = new Map();
  const postBoard = () => {
    const m = { kind: "board", skills: skillNames(), snippets: snippets.list(home), folder: !!cwd, installed: beads.installed(), beads: beads.enabled(cwd), error: "", columns: [], settings: settings(), spentToday: cwd ? swarm.spentToday(cwd) : 0, buildCost: cwd ? swarm.buildCost(cwd) : { perCall: null, runs: 0 }, mcpServers: cwd ? mcpNames() : [] };
    if (cwd) {
      try { swarm.settle(cwd); } catch (_) {}
      const now = columnsNow();
      m.error = now.error;
      m.columns = now.columns;
      m.agents = myagents.list(cwd).filter((a) => ["builder", "bugfixer"].includes(a.role)).map((a) => a.name);
      m.workflows = workflows.list(cwd).map((w) => w.name);
      m.queue = queue.get(cwd);
      m.lessons = { ...lessons.list(cwd), testFiles: lessons.list(cwd).approved.length ? lessons.testFiles(cwd) : [] };
    }
    panel.webview.postMessage(m);
  };
  let runsWere = "", wantTab = "", improveSignal = null;
  panel.zingGoto = (t) => { wantTab = t; panel.webview.postMessage({ kind: "goto", tab: t }); };
  const improveStates = () => Object.fromEntries(myagents.list(cwd).filter((a) => ["builder", "bugfixer"].includes(a.role)).map((a) => [a.name, { ...improve.status(cwd, a.name), history: improve.history(cwd, a.name).slice(0, 6) }]));
  const postSwarm = () => {
    if (cwd) { try { swarm.settle(cwd); if (vscode.workspace.isTrusted !== false) { queue.tick(cwd, queue.deps(home)); recur.tick(cwd, recur.deps(home)); } } catch (_) {} }
    const now = cwd ? JSON.stringify([queue.get(cwd), lessons.list(cwd), swarm.list(cwd).map((r) => [r.id, r.status, r.ticket, r.agents.map((a) => a.agent + a.status).join()])]) : "";
    if (now !== runsWere) { runsWere = now; postBoard(); }
    const demoPath = demo.defaultDir(home);
    panel.webview.postMessage({ kind: "swarm", folder: !!cwd, maxParallel: settings().parallel === 2 ? 2 : 1, ready: swarm.ready(), improve: cwd ? improveStates() : {}, improveBusy: !!cwd && improve.busy(cwd), runs: cwd ? swarm.list(cwd).filter((r) => !r.trial) : [], agents: cwd ? myagents.list(cwd) : [], workflows: cwd ? workflows.list(cwd) : [], templates: workflows.TEMPLATES, isDemo: !!cwd && path.resolve(cwd).toLowerCase() === path.resolve(demoPath).toLowerCase() });
  };

  panel.webview.onDidReceiveMessage(async (m) => {
    try {
      if (wantTab) { panel.webview.postMessage({ kind: "goto", tab: wantTab }); wantTab = ""; }
      if (m.type === "s-poll") return postSwarm();
      // Asked again within a second for the same run: ignore it. A page that keeps asking can never lock the hub this way.
      if (m.type === "s-timeline" && cwd && typeof m.id === "string") {
        const k = cwd + "|" + m.id, nowMs = Date.now();
        if (tlAsked.get(k) > nowMs - 1000) return;
        tlAsked.set(k, nowMs);
        panel.webview.postMessage({ kind: "timeline", id: m.id, items: swarm.timeline(cwd, m.id) }); return;
      }
      if (m.type === "s-snapshot" && cwd && typeof m.id === "string" && typeof m.file === "string") {
        let text = ""; try { text = swarm.snapshotDiff(cwd, m.id, m.file); } catch (e) { text = e.message; }
        panel.webview.postMessage({ kind: "snapshot", id: m.id, file: m.file, text }); return;
      }
      if (m.type === "l-approve" && cwd && typeof m.id === "string") { lessons.approve(cwd, m.id, typeof m.text === "string" ? m.text : undefined); return postBoard(); }
      if (m.type === "l-lock" && cwd && typeof m.id === "string" && typeof m.test === "string") { try { lessons.lock(cwd, m.id, m.test); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); } return postBoard(); }
      if (m.type === "l-unlock" && cwd && typeof m.id === "string") { try { lessons.unlock(cwd, m.id); } catch (_) {} return postBoard(); }
      if (m.type === "l-dismiss" && cwd && typeof m.id === "string") { lessons.dismiss(cwd, m.id); return postBoard(); }
      if (m.type === "l-remove" && cwd && typeof m.id === "string") { lessons.remove(cwd, m.id); return postBoard(); }
      if (m.type === "l-add" && cwd && typeof m.text === "string") { lessons.add(cwd, m.text); return postBoard(); }
      if (m.type === "l-claude" && cwd && typeof m.id === "string") {
        if (!(await confirm("Add this rule to CLAUDE.md?", "ZingZao adds one line to CLAUDE.md in this folder, in its own marked block, so Claude Code follows it too. You can delete it there at any time.", "Add it"))) return;
        lessons.toClaudeMd(cwd, m.id);
        return postBoard();
      }
      if (m.type === "sk-tune" && cwd && typeof m.name === "string") {
        if (vscode.workspace.isTrusted === false) return vscode.window.showInformationMessage("ZingZao: trust this folder first.");
        let ev;
        try { ev = skilltune.evidence(cwd, m.name); } catch (e) { return vscode.window.showWarningMessage("ZingZao: " + e.message); }
        const why = skilltune.enough(ev);
        if (why) return vscode.window.showInformationMessage("ZingZao: " + why);
        if (!(await confirm("Tune the skill " + m.name + "?", "I will send Claude the text of this skill and a short list of what happened when it was used (" + ev.uses.length + " uses, " + ev.trouble + " problems), with anything that looks like a password or key hidden. It suggests one small change. This uses your Claude plan.\n\nNothing changes until you press Keep, and the old version is saved so you can go back.", "Suggest a change"))) return;
        let p;
        try { p = await work("Reading what happened with " + m.name + "…", () => skilltune.propose(cwd, m.name, { ask: (prompt) => swarm.ask(prompt, {}) })); }
        catch (e) { return vscode.window.showWarningMessage("ZingZao: " + e.message); }
        vscode.commands.executeCommand("vscode.diff", vscode.Uri.file(path.join(cwd, ".claude", "skills", m.name, "SKILL.md")), vscode.Uri.file(skilltune.proposedFile(cwd, m.name)), m.name + ": now ↔ suggested");
        const lines = skilltune.changes(p.oldText, p.newText, 6).join("\n");
        const pick = await vscode.window.showInformationMessage("ZingZao: " + p.hypothesis + "\n" + lines, "Keep the change", "Throw it away");
        if (pick === "Keep the change") { try { skilltune.keep(cwd, m.name); vscode.window.showInformationMessage("ZingZao: " + m.name + " is tuned. Press Earlier versions to go back."); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); } }
        else skilltune.drop(cwd, m.name);
        return;
      }
      if (m.type === "sk-back" && cwd && typeof m.name === "string") {
        if (!skilltune.custom(cwd).some((x) => x.name === m.name)) return;
        const list = skilltune.history(cwd, m.name);
        if (!list.length) return vscode.window.showInformationMessage("ZingZao: " + m.name + " has not been tuned yet, so there is no earlier version.");
        const pick = await vscode.window.showQuickPick(list.slice(0, 10).map((v) => ({ label: new Date(v.at).toLocaleString(), description: v.why || "", stamp: v.stamp })), { title: "Go back to how " + m.name + " was before" });
        if (!pick) return;
        try { skilltune.back(cwd, m.name, pick.stamp); vscode.window.showInformationMessage("ZingZao: " + m.name + " is back to that version. The version you just left is saved too."); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return;
      }
      if (m.type === "s-improve-open" && cwd && typeof m.name === "string") return panel.webview.postMessage({ kind: "improve-ideas", name: m.name, tasks: improve.tasksFor(cwd, m.name) });
      if (m.type === "s-improve-stop" && cwd) { if (improveSignal) improveSignal.stopped = true; swarm.stopAll(); return postSwarm(); }
      if (m.type === "s-improve-keep" && cwd && typeof m.name === "string") { improve.keep(cwd, m.name); vscode.window.showInformationMessage("ZingZao: " + m.name + " now uses the changed job. Go back any time from the Improve panel."); return postSwarm(); }
      if (m.type === "s-improve-drop" && cwd && typeof m.name === "string") { improve.drop(cwd, m.name); return postSwarm(); }
      if (m.type === "s-improve-back" && cwd && typeof m.name === "string") {
        if (!(await confirm("Go back to an earlier version of " + m.name + "?", "Its job is replaced with that version. The one it has now is saved first, so you can come back.", "Go back"))) return;
        improve.back(cwd, m.name, String(m.stamp));
        return postSwarm();
      }
      if (m.type === "s-improve-start" && cwd && typeof m.name === "string" && Array.isArray(m.tasks)) {
        if (vscode.workspace.isTrusted === false) return vscode.window.showInformationMessage("ZingZao: trust this folder first. Improving runs agents and this folder's test command.");
        if (!swarm.ready()) return vscode.window.showInformationMessage("ZingZao: open the Agent swarm tab and press Set up LangGraph first.");
        if (improve.busy(cwd) || swarm.list(cwd).some((r) => r.active)) return vscode.window.showInformationMessage("ZingZao: agents are working in this folder right now. Wait for them to finish first.");
        const tasks = m.tasks.filter((t) => typeof t === "string" && t.trim()).slice(0, 3);
        const pick = await vscode.window.showWarningMessage("Try to improve " + m.name + "?", { modal: true, detail: "I will run " + m.name + " " + tasks.length * 2 + " times, on copies of your project: " + tasks.length + " with its job as it is now, then " + tasks.length + " with one small change to the job. Nothing is added to your project, and the job changes only if you press Keep.\n\nReal agents are Claude Code and use your plan. Practice agents are free and scripted." }, "Real agents", "Practice agents");
        if (pick !== "Real agents" && pick !== "Practice agents") return;
        improveSignal = { stopped: false };
        improve.run(cwd, m.name, improve.realDeps(cwd, { runner: pick === "Real agents" ? "claude" : "practice", env: {}, name: m.name, home }), { tasks, signal: improveSignal }).catch((e) => vscode.window.showWarningMessage("ZingZao: " + e.message)).then(() => postSwarm());
        return setTimeout(postSwarm, 400);
      }
      if (m.type === "b-queue" && cwd && Array.isArray(m.ids) && m.ids.length) {
        if (vscode.workspace.isTrusted === false) return vscode.window.showInformationMessage("ZingZao: trust this folder first. The swarm runs agents and this folder's test command.");
        if (!swarm.ready()) return vscode.window.showInformationMessage("ZingZao: open the Agent swarm tab and press Set up LangGraph first.");
        const pick = await vscode.window.showWarningMessage("Do these " + m.ids.length + " tasks in order?", { modal: true, detail: "The agents take them one at a time. Each one stops and waits for your approval, and the next starts only after you approve. If you turn one down or it doesn't work out, the queue stops.\n\nReal agents are Claude Code and use your plan. Practice agents are free and scripted." }, "Real agents", "Practice agents");
        if (pick !== "Real agents" && pick !== "Practice agents") return;
        queue.set(cwd, m.ids.filter((x) => typeof x === "string"), pick === "Real agents" ? "claude" : "practice");
        panel.webview.postMessage({ kind: "board-given" });
        postSwarm();
        return postBoard();
      }
      if (m.type === "b-queue-resume" && cwd) { queue.resume(cwd); postSwarm(); return postBoard(); }
      if (m.type === "b-queue-clear" && cwd) { queue.clear(cwd); return postBoard(); }
      if (m.type === "b-load") return postBoard();
      if (m.type === "sn-add" && typeof m.name === "string" && typeof m.text === "string") {
        try { snippets.add(home, m.name, m.text); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postBoard();
      }
      if (m.type === "sn-remove" && typeof m.name === "string") { snippets.remove(home, m.name); return postBoard(); }
      if (m.type === "b-budget" && (m.key === "run" || m.key === "day") && typeof m.value === "string") {
        const n = Number(m.value);
        if (m.value.trim() !== "" && !(n >= 0.01 && n <= 1000)) { vscode.window.showWarningMessage("ZingZao: a limit is between $0.01 and $1000 (leave it empty for no limit)."); return postBoard(); }
        const b = { ...(settings().budget || {}) };
        if (m.value.trim() === "") delete b[m.key]; else b[m.key] = Math.round(n * 100) / 100;
        fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
        require("./safewrite").writeFile(settingsFile, JSON.stringify({ ...settings(), budget: b }, null, 1));
        return postBoard();
      }
      if (m.type === "b-role" && ["planning", "building", "testing", "reviewing"].includes(m.role) && ["", "haiku", "sonnet", "opus"].includes(m.model)) {
        const roles = { ...(settings().roleModels || {}) };
        if (m.model) roles[m.role] = m.model; else delete roles[m.role];
        fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
        require("./safewrite").writeFile(settingsFile, JSON.stringify({ ...settings(), roleModels: roles }, null, 1));
        return postBoard();
      }
      if (m.type === "b-setting" && m.key === "parallel" && (m.value === 1 || m.value === 2)) {
        fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
        require("./safewrite").writeFile(settingsFile, JSON.stringify({ ...settings(), parallel: m.value }, null, 1));
        return postBoard();
      }
      if (m.type === "b-setting" && ["waitWhenBusy", "testsOneAtATime"].includes(m.key)) {
        fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
        require("./safewrite").writeFile(settingsFile, JSON.stringify({ ...settings(), [m.key]: m.value === true }, null, 1));
        return postBoard();
      }
      if (m.type === "b-setup" && cwd) {
        if (!(await confirm("Set up beads in this folder?", "This adds a .beads folder for your tasks, in beads' local-only mode: it stays on this computer and is kept out of git, so it is not pushed to GitHub." + (fs.existsSync(path.join(cwd, ".git")) ? "" : " This folder is not a git repository yet, and beads will make it one (git init)."), "Set up"))) return;
        await work("Setting up beads…", async () => beads.setup(cwd));
        try { trail.render(cwd); } catch (_) {}
        postBoard();
        return await load("");
      }
      if (m.type === "b-add" && cwd && typeof m.title === "string" && m.title.trim()) {
        const text = typeof m.text === "string" ? m.text : "";
        const extra = {};
        if (typeof m.priority === "string" && m.priority) extra.priority = m.priority;
        if (typeof m.due === "string" && m.due) extra.due = m.due;
        try { cardmeta.validate(extra); } catch (e) { return vscode.window.showWarningMessage("ZingZao: " + e.message); }
        const same = dupes.findOpen(columnsNow().columns, m.title);
        if (same) { vscode.window.showInformationMessage("ZingZao: that task is already on the Board: " + same.title + " (" + same.id + "). I did not add a second one."); panel.webview.postMessage({ kind: "board-added" }); return postBoard(); }
        let made = "";
        if (beads.enabled(cwd)) made = beads.create(cwd, { title: m.title, text, after: typeof m.after === "string" && m.after ? [m.after] : [] });
        else if (trail.config(cwd)) made = (trail.add(cwd, { kind: "bug", title: m.title, text, by: "you" }) || {}).id;
        else return vscode.window.showInformationMessage("ZingZao: set up beads here, or set up the harness in the Harness tab first. One of them keeps the list.");
        if (made && Object.keys(extra).length) { try { cardmeta.set(cwd, made, extra); } catch (_) {} }
        panel.webview.postMessage({ kind: "board-added" });
        return postBoard();
      }
      // A saved note or entry becomes a Board task, or a note on a task that is already there. The words are marked as possibly out of date.
      if (m.type === "x-task" && cwd && typeof m.title === "string" && typeof m.text === "string") {
        if (!beads.enabled(cwd) && !trail.config(cwd)) return vscode.window.showInformationMessage("ZingZao: set up beads here, or set up the harness in the Harness tab first. One of them keeps the list.");
        const title = await vscode.window.showInputBox({ title: "Make a task from this", prompt: "Name the task. The saved words go into its details as background that may be out of date.", value: m.title.slice(0, 140) });
        if (!title || !title.trim()) return;
        const same = dupes.findOpen(columnsNow().columns, title);
        if (same) return vscode.window.showInformationMessage("ZingZao: that task is already on the Board: " + same.title + " (" + same.id + "). I did not add a second one. You can add the note to it instead.");
        const text = "From a saved note (background only, it may be out of date, so check it first):\n" + m.text.slice(0, 1500);
        try {
          const made = beads.enabled(cwd) ? beads.create(cwd, { title: title.trim().slice(0, 140), text, after: [] }) : (trail.add(cwd, { kind: "bug", title: title.trim().slice(0, 140), text, by: "you" }) || {}).id;
          vscode.window.showInformationMessage("ZingZao: made task " + made + ". It is in To do on the Board.");
        } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postBoard();
      }
      if (m.type === "x-note" && cwd && typeof m.text === "string") {
        const cards = columnsNow().columns.filter((c) => ["todo", "blocked"].includes(c.id)).flatMap((c) => c.cards);
        if (!cards.length) return vscode.window.showInformationMessage("ZingZao: there is no task on the Board to add it to. Use Make a task instead.");
        const pick = await vscode.window.showQuickPick(cards.map((c) => ({ label: c.title, description: c.id, id: c.id })), { title: "Add this note to which task?", placeHolder: "The agents read a task's notes when they work on it" });
        if (!pick) return;
        try { cardmeta.addNote(cwd, pick.id, "Saved note, may be out of date: " + m.text, "note"); vscode.window.showInformationMessage("ZingZao: added to " + pick.description + ". The agents will see it."); }
        catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postBoard();
      }
      if (m.type === "b-grill" && cwd) {
        const has = Array.isArray(m.answers) && m.answers.length;
        try { panel.webview.postMessage({ kind: "grill", ...(await swarm.grill(cwd, { idea: m.idea, answers: m.answers })) }); }
        catch (e) { panel.webview.postMessage({ kind: "grill", error: e.message, back: has ? "answer" : "" }); }
        return;
      }
      if (m.type === "b-grill-put" && cwd && Array.isArray(m.tasks) && m.tasks.length) {
        const no = (why) => panel.webview.postMessage({ kind: "grill", error: why, back: "tasks" });
        if (!beads.installed()) return no("These tasks are kept by beads, which is not installed yet. In a terminal: npm install -g @beads/bd, then press the button again.");
        if (!beads.enabled(cwd)) {
          if (!(await confirm("Set up beads in this folder?", "Your tasks are kept in a .beads folder, in beads' local-only mode: it stays on this computer and is not pushed to GitHub." + (fs.existsSync(path.join(cwd, ".git")) ? "" : " This folder is not a git repository yet, and beads will make it one (git init)."), "Set up"))) return no("Nothing was added.");
          beads.setup(cwd);
          try { trail.render(cwd); } catch (_) {}
        }
        try { beads.plan(cwd, m.tasks.slice(0, 10).map((t) => ({ title: String(t.title || ""), text: String(t.text || ""), after: t.after }))); }
        catch (e) { postBoard(); return no(e.message); }
        panel.webview.postMessage({ kind: "grill", done: true });
        postBoard();
        return await load("");
      }
      if (m.type === "mcp-catalog") {
        const repos = mcp.sources(home), items = mcp.catalog();
        panel.webview.postMessage({ kind: "mcp-catalog", items, sources: repos });
        for (const repo of repos) {
          try { for (const s of await mcp.listSource(repo)) items.push({ id: s.name, about: mcp.describe(s.def).slice(0, 140), repo, ready: true }); }
          catch (e) { items.push({ id: repo, about: "Could not read this source (" + String(e.message).slice(0, 80) + ").", repo: "", ready: true }); }
        }
        return panel.webview.postMessage({ kind: "mcp-catalog", items, sources: repos });
      }
      if (m.type === "mcp-source" && ["add", "remove"].includes(m.do)) {
        try {
          if (m.do === "add") {
            const link = await vscode.window.showInputBox({ prompt: "A GitHub page that lists MCP servers: paste its link or write owner/repo", ignoreFocusOut: true });
            if (!link) return;
            const repo = mcp.addSource(home, link);
            vscode.window.showInformationMessage("ZingZao: added the source " + repo + ". Its servers are listed in the MCP tab.");
          } else mcp.removeSource(home, String(m.repo));
        } catch (e) { return vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return panel.webview.postMessage({ kind: "mcp-catalog", items: mcp.catalog(), sources: mcp.sources(home) }), panel.webview.postMessage({ kind: "mcp-reload" });
      }
      if (m.type === "mcp-add" && cwd && ["catalog", "github", "text", "source"].includes(m.how)) {
        let name, def, source = "";
        try {
          if (m.how === "source") {
            if (!mcp.sources(home).includes(String(m.repo))) throw new Error("That source is not in your list.");
            const hit = (await mcp.listSource(String(m.repo))).find((s) => s.name === String(m.id));
            if (!hit) throw new Error("That server is no longer listed in " + String(m.repo).slice(0, 60) + ".");
            name = hit.name; def = hit.def; source = m.repo + ", a source you added";
          } else if (m.how === "catalog") { def = mcp.catalogDef(String(m.id)); name = mcp.cleanName(String(m.id)); source = "ZingZao's own short list"; }
          else if (m.how === "github") {
            const link = await vscode.window.showInputBox({ prompt: "Paste the GitHub link of the MCP server (or owner/repo)", ignoreFocusOut: true });
            if (!link) return;
            const f = await mcp.fromGithub(link); name = f.name; def = f.def; source = f.repo + ", from " + f.source;
          } else {
            const line = await vscode.window.showInputBox({ prompt: "The command that starts the server, or its https:// web address", placeHolder: "npx -y some-mcp-server   or   https://example.com/mcp", ignoreFocusOut: true });
            if (!line) return;
            const nm = await vscode.window.showInputBox({ prompt: "A short name for it (letters, numbers, - and _)", ignoreFocusOut: true, validateInput: (v) => (mcp.NAME.test(v) ? null : "Use letters, numbers, - and _ (up to 40).") });
            if (!nm) return;
            def = mcp.fromText(line); name = nm; source = "what you typed";
          }
        } catch (e) { return vscode.window.showWarningMessage("ZingZao: " + e.message); }
        const keys = Object.keys(def.env || {});
        if (!(await confirm("Add the MCP server " + name + " to this project?", "It will run this on your computer, with your own rights, whenever an agent task that uses it starts:\n\n" + mcp.describe(def) + "\n\nFrom: " + source + (keys.length ? "\n\nIt asks for these settings, which you fill in yourself in .mcp.json: " + keys.join(", ") : "") + "\n\nAdd it only if you trust where it comes from. It is saved in this project's .mcp.json, and no agent can use it until you tick it on a task.", "Add it"))) return;
        try { mcp.add(cwd, name, def); mcp.approve(home, def); } catch (e) { return vscode.window.showWarningMessage("ZingZao: " + e.message); }
        vscode.window.showInformationMessage("ZingZao: added " + name + ". Tick it in a task's Details to let the agents use it.");
        return await load("");
      }
      if (m.type === "mcp-remove" && cwd && typeof m.name === "string") {
        if (!(await confirm("Remove the MCP server " + m.name.slice(0, 40) + "?", "It is taken out of this project's .mcp.json. Tasks that used it will ask you to choose another before they run.", "Remove"))) return;
        try { mcp.remove(cwd, m.name); } catch (e) { return vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return await load("");
      }
      if (m.type === "c-mcp" && cwd && typeof m.id === "string" && typeof m.name === "string") {
        try {
          const cur = (cardmeta.get(cwd, m.id).mcp || []).filter((n) => n !== m.name);
          if (m.on) {
            const d = mcp.definitions(home, cwd).find((x) => x.name === m.name);
            if (!d) throw new Error("That server is not installed any more.");
            if (!mcp.isApproved(home, d.def) && !(await confirm("Let agents use " + m.name + " on this task?", "It runs this on your computer, with your own rights:\n\n" + mcp.describe(d.def) + "\n\nFrom: " + d.where + "\n\nOnly the agents of this task get it, only while the task runs, and they may use no other tool because of it.", "Allow"))) return postBoard();
            mcp.approve(home, d.def);
            cur.push(m.name);
          }
          cardmeta.set(cwd, m.id, { mcp: cur });
        } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postBoard();
      }
      if (m.type === "c-set" && cwd && typeof m.id === "string") {
        try { cardmeta.set(cwd, m.id, { ...(typeof m.priority === "string" ? { priority: m.priority } : {}), ...(typeof m.due === "string" ? { due: m.due } : {}), ...(typeof m.doneWhen === "string" ? { doneWhen: m.doneWhen } : {}), ...(typeof m.onlyFiles === "string" ? { onlyFiles: m.onlyFiles } : {}), ...(typeof m.mustNot === "string" ? { mustNot: m.mustNot } : {}), ...(typeof m.stopWhen === "string" ? { stopWhen: m.stopWhen } : {}), ...(typeof m.model === "string" ? { model: m.model } : {}), ...(typeof m.rounds === "string" ? { rounds: m.rounds } : {}), ...(typeof m.builders === "string" ? { builders: m.builders } : {}), ...(Array.isArray(m.mcp) ? { mcp: m.mcp } : {}), ...(Array.isArray(m.skills) ? { skills: m.skills } : {}), ...(Array.isArray(m.agents) ? { agents: m.agents } : {}), ...(typeof m.repeatEvery === "string" ? { repeatEvery: m.repeatEvery } : {}), ...(typeof m.repeatAgent === "string" ? { repeatAgent: m.repeatAgent } : {}), ...(typeof m.repeatAuto === "boolean" ? { repeatAuto: m.repeatAuto } : {}), ...(typeof m.debate === "boolean" ? { debate: m.debate } : {}), ...(typeof m.skill === "string" ? { skill: m.skill } : {}) }); }
        catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postBoard();
      }
      if (m.type === "c-note" && cwd && typeof m.id === "string" && typeof m.text === "string") {
        try { cardmeta.addNote(cwd, m.id, m.text, "you"); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postBoard();
      }
      if (m.type === "c-hold" && cwd && typeof m.id === "string") {
        const at = columnsNow().columns.flatMap((c) => c.cards.map((x) => ({ x, col: c.id }))).find((e) => e.x.id === m.id);
        if (!at || at.col !== "todo") return vscode.window.showInformationMessage("ZingZao: only a task that is waiting to be started can be put on hold.");
        if (!(await confirm("Put " + at.x.id + " on hold?", at.x.title + "\n\nIt moves to Blocked. The agents, and the queue, will not pick it up until you let it go.", "Put on hold"))) return;
        try { cardmeta.hold(cwd, m.id); } catch (_) {}
        return postBoard();
      }
      if (m.type === "c-snooze" && cwd && typeof m.id === "string" && typeof m.date === "string") {
        const at = columnsNow().columns.flatMap((c) => c.cards.map((x) => ({ x, col: c.id }))).find((e) => e.x.id === m.id);
        if (!at || at.col !== "todo") return vscode.window.showInformationMessage("ZingZao: only a task that is waiting to be started can be snoozed.");
        try { cardmeta.snooze(cwd, m.id, m.date); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postBoard();
      }
      if (m.type === "c-check-set" && cwd && typeof m.id === "string" && typeof m.cmd === "string") {
        const cmd = m.cmd.trim();
        if (cmd) {
          const go = await confirm("Approve this check?", cmd + "\n\nThis command will run on your computer, in this folder, every time the task comes due, with no AI and no sandbox, using your normal rights. Only approve a command you wrote or understand.", "Approve");
          if (!go) return;
        }
        try { cardmeta.set(cwd, m.id, { checkCmd: cmd }); if (cmd) checks.approve(home, cmd); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postBoard();
      }
      if (m.type === "c-check-run" && cwd && typeof m.id === "string") {
        if (vscode.workspace.isTrusted === false) return vscode.window.showInformationMessage("ZingZao: trust this folder first. A check runs a command in it.");
        const res = await recur.runCheck(cwd, m.id, recur.deps(home));
        vscode.window.showInformationMessage(res ? (res.ok ? "ZingZao: the check passed (" + res.secs + "s)." : "ZingZao: the check failed (exit " + res.code + "). The task is back in To do with the output.") : "ZingZao: the check did not run. It needs to be approved first, or it is already running.");
        return postBoard();
      }
      if (m.type === "c-bulk" && cwd && Array.isArray(m.ids)) {
        const cols = columnsNow().columns, find = (id) => { for (const c of cols) for (const x of c.cards) if (x.id === id) return { x, col: c.id }; return null; };
        if (m.action === "hold" && !(await confirm("Put " + m.ids.length + " card(s) on hold?", "They move to Blocked. The agents, and the queue, will not pick them up until you let them go.", "Put on hold"))) return;
        try {
          const r = bulk.apply(cwd, { find }, m.ids, String(m.action), typeof m.value === "string" ? m.value : "");
          vscode.window.showInformationMessage("ZingZao: changed " + r.done.length + " card(s)." + (r.skipped.length ? " Skipped " + r.skipped.length + ": " + r.skipped.slice(0, 3).map((s) => s.id + " (" + s.why + ")").join("; ") + (r.skipped.length > 3 ? "; and more." : "") : ""));
          panel.webview.postMessage({ kind: "bulk-done" });
        } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postBoard();
      }
      if (m.type === "c-attach" && cwd && typeof m.id === "string") {
        const picked = await vscode.window.showOpenDialog({ canSelectMany: true, canSelectFiles: true, canSelectFolders: false, defaultUri: vscode.Uri.file(cwd), openLabel: "Attach", title: "Attach files from this project" });
        if (!picked || !picked.length) return;
        const rels = [];
        for (const u of picked) {
          const rel = path.relative(cwd, u.fsPath);
          if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) { vscode.window.showWarningMessage("ZingZao: " + path.basename(u.fsPath) + " is outside this project, so I did not attach it."); continue; }
          rels.push(rel.split(path.sep).join("/"));
        }
        for (const rel of rels) { try { cardmeta.attach(cwd, m.id, rel); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); } }
        return postBoard();
      }
      if (m.type === "c-detach" && cwd && typeof m.id === "string" && typeof m.file === "string") { try { cardmeta.detach(cwd, m.id, m.file); } catch (_) {} return postBoard(); }
      if (m.type === "c-unblock" && cwd && typeof m.id === "string") { try { cardmeta.release(cwd, m.id); } catch (_) {} return postBoard(); }
      if (m.type === "c-move" && cwd && typeof m.id === "string" && ["done", "blocked", "todo"].includes(m.to)) {
        const at = columnsNow().columns.flatMap((c) => c.cards.map((x) => ({ x, col: c.id }))).find((e) => e.x.id === m.id);
        const say = (t) => vscode.window.showInformationMessage("ZingZao: " + t);
        if (!at || at.col === m.to) return;
        if (m.to === "done") {
          if (!(at.col === "todo" || at.x.held || at.x.parked || at.x.snoozed) || at.x.kind === "plan") return say("only you can finish a task by hand, and only one that is ready to start or on hold. A task that waits for another one, or that the agents are on, cannot be finished from here. Plan items finish when their tests pass.");
          if (!(await confirm("Mark " + at.x.id + " as done?", at.x.title + "\n\nThis closes it as done by hand. Nobody has to do anything more.", "Mark as done"))) return;
          if (at.x.kind === "beads") beads.close(cwd, at.x.id, "you", "done by hand, dragged on the board");
          else if (/^(BUG|FUP)-[0-9]+$/.test(at.x.id)) trail.setStatus(cwd, at.x.id, at.x.id[0] === "B" ? "fixed" : "done", "dragged on the board", "you");
          return postBoard();
        }
        if (m.to === "blocked") {
          if (at.col !== "todo") return say("only a task that is waiting to be started can be put on hold.");
          if (!(await confirm("Put " + at.x.id + " on hold?", at.x.title + "\n\nIt moves to Blocked. The agents, and the queue, will not pick it up until you let it go.", "Put on hold"))) return;
          try { cardmeta.hold(cwd, at.x.id); } catch (_) {}
          return postBoard();
        }
        if (at.x.held || at.x.parked || at.x.snoozed) { try { cardmeta.release(cwd, at.x.id); } catch (_) {} return postBoard(); }
        return say(at.col === "blocked" ? "that task is waiting for other tasks. It moves back by itself when they are done." : "the agents are on that one. Stop them in the Agent swarm tab first.");
      }
      if (m.type === "b-done" && cwd && typeof m.id === "string") {
        if (m.kind === "beads") beads.close(cwd, m.id, "you", "done by hand, from the board");
        else if (/^(BUG|FUP)-[0-9]+$/.test(m.id)) trail.setStatus(cwd, m.id, m.id[0] === "B" ? "fixed" : "done", "from the board", "you");
        return postBoard();
      }
      if (m.type === "s-setup") {
        if (!(await confirm("Set up LangGraph?", "This creates a private Python environment in .zingzao/swarm-venv in your home folder and downloads langgraph and pydantic into it with pip. Nothing else on your computer is changed.", "Set up"))) return;
        await work("Setting up LangGraph (about a minute)…", () => swarm.install());
        return postSwarm();
      }
      if (m.type === "s-start" && cwd && typeof m.goal === "string") {
        if (vscode.workspace.isTrusted === false) return vscode.window.showInformationMessage("ZingZao: trust this folder first. The swarm runs agents and this folder's test command.");
        if (improve.busy(cwd)) return vscode.window.showInformationMessage("ZingZao: an agent improvement is running in this folder. Wait for it to finish, or stop it under My agents.");
        let gate = null;
        try { gate = (((trail.config(cwd) || {}).gates || []).find((g) => g.id === "tests") || ((trail.config(cwd) || {}).gates || [])[0] || null); } catch (_) {}
        const solo = typeof m.solo === "string" && m.solo ? myagents.list(cwd).find((a) => a.name === m.solo) : null;
        if (m.solo && !solo) return;
        const flow = typeof m.workflow === "string" && m.workflow ? workflows.list(cwd).find((w) => w.name === m.workflow) : null;
        if (m.workflow && !flow) return;
        const what = flow
          ? "Your workflow " + flow.name + " will run its " + flow.steps.length + " steps" + (m.runner === "claude" ? " with Claude Code agents, using your plan." : " with free, scripted practice agents.") + " They work in copies of this folder and have no terminal."
          : solo
          ? "Your agent " + solo.name + " will run on its own" + (m.runner === "claude" ? ", using your Claude plan." : ", as a free practice run.") + (["builder", "bugfixer"].includes(solo.role) ? " It edits a temporary copy of this folder." : " It only answers and changes nothing.")
          : m.runner === "claude"
          ? "Seven or more Claude Code agents will run one after another or in parallel, on your signed-in account. This uses your plan's usage. They can read this folder and edit a temporary copy of it; they have no terminal."
          : "Scripted practice agents will run. No model is called and nothing is used from your plan.";
        const writes = flow ? flow.steps.some((x) => ["build", "team", "test"].includes(x.type)) : !solo || ["builder", "bugfixer"].includes(solo.role);
        if (!(await confirm(flow ? "Run " + flow.name + "?" : solo ? "Run " + solo.name + "?" : "Deploy the agent swarm?", what + (writes ? (gate && gate.command ? " The tests run in a sandbox, with this command: " + gate.command : " No test command is set up, so nothing will be tested.") + " Your files do not change until you press Approve." : ""), solo || flow ? "Run" : "Deploy"))) return;
        const started = swarm.start(cwd, m.goal, m.runner, {}, { home, maxParallel: settings().parallel === 2 ? 2 : 1, solo: solo ? solo.name : null, workflow: flow ? flow.name : null });
        if (started.hiddenNote) vscode.window.showInformationMessage("ZingZao: " + started.hiddenNote);
        return postSwarm();
      }
      if (m.type === "s-decide" && cwd && typeof m.id === "string") {
        // Keeping a version that deletes files asks first, whichever button or card it came from.
        if (m.action === "approve") {
          let gone = [];
          try { const r = swarm.read(cwd, m.id); gone = guard.deletions(r.approval && r.approval.files); } catch (_) {}
          if (gone.length) { const q = guard.deleteQuestion(gone); if (!(await confirm(q.title, q.detail, q.label))) return postSwarm(); }
        }
        swarm.decide(cwd, m.id, String(m.action), typeof m.note === "string" ? m.note : "", {}, Number.isInteger(m.pick) ? m.pick : null); return postSwarm(); }
      if (m.type === "s-merge" && cwd && typeof m.id === "string") {
        try {
          if (vscode.workspace.isTrusted === false) throw new Error("Trust this folder first.");
          const r = swarm.read(cwd, m.id);
          if (!(r.stale || []).length) throw new Error("Nothing in your folder has changed under this run, so it can be approved as it is.");
          const real = r.runner === "claude";
          if (!(await confirm("Do this task again on your folder as it is now?", "The waiting version is turned down. The agents then do the task again from your folder as it is today, keeping the other change, and ask you again before anything is copied in." + (real ? " This uses Claude again." : " (These are the free practice agents.)"), "Merge it for me"))) return postSwarm();
          await work("Starting the merge…", async () => swarm.rebase(cwd, m.id, r.runner, {}, { home, maxParallel: settings().parallel === 2 ? 2 : 1 }));
        } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postSwarm();
      }
      if (m.type === "s-branch" && cwd && typeof m.id === "string") {
        try {
          if (vscode.workspace.isTrusted === false) throw new Error("Trust this folder first.");
          const r = swarm.read(cwd, m.id);
          if (!r.approval || !r.hasResult) throw new Error("That run has no finished work to save yet.");
          const out = gitbranch.save(cwd, r);
          const pick = await vscode.window.showInformationMessage("ZingZao: saved " + out.files.length + " file(s) on the new branch " + out.branch + ". Your folder and your current branch were not touched.", "Push it and open a pull request", "Not now");
          if (pick === "Push it and open a pull request") {
            if (!(await confirm("Send this branch to GitHub?", "This runs git push to your origin for the branch " + out.branch + ", then gh pr create. The branch, the files in it and the pull request text leave this computer and may be seen by anyone with access to the repository.", "Push and open"))) return postSwarm();
            await work("Pushing the branch…", async () => { gitbranch.push(cwd, out.branch); });
            const link = await work("Opening the pull request…", async () => gitbranch.pullRequest(cwd, out.branch, r));
            vscode.window.showInformationMessage("ZingZao: pull request opened: " + link);
          }
        } catch (e) { vscode.window.showWarningMessage("ZingZao: " + (e.stderr ? String(e.stderr).trim().split("\n").pop() : e.message)); }
        return postSwarm();
      }
      if (m.type === "s-review" && cwd && typeof m.id === "string" && Array.isArray(m.comments)) {
        try {
          const r = swarm.read(cwd, m.id);
          if (!r.approval || r.approval.kind !== "final") throw new Error("That run is not waiting for you to look at its work.");
          const comments = m.comments.slice(0, diffview.MAX_COMMENTS).map((c) => ({ file: String(c && c.file), side: c && c.side === "old" ? "old" : "new", line: c && Number.isInteger(c.line) ? c.line : 0, text: String((c && c.text) || "") }));
          swarm.decide(cwd, m.id, "revise", diffview.note(r.diffFiles || [], comments, typeof m.message === "string" ? m.message : ""), {}, null);
        } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postSwarm();
      }
      if (m.type === "s-told" && cwd && typeof m.id === "string" && typeof m.agent === "string") return panel.webview.postMessage({ kind: "swarm-told", key: m.id + " " + m.agent, text: swarm.told(cwd, m.id, m.agent) });
      if (m.type === "s-whatif" && cwd && typeof m.id === "string" && typeof m.agent === "string") {
        if (vscode.workspace.isTrusted === false) return vscode.window.showInformationMessage("ZingZao: trust this folder first. The swarm runs agents and this folder's test command.");
        const real = swarm.read(cwd, m.id).runner === "claude";
        const ask = m.again === true ? { agent: m.agent, again: true } : { agent: m.agent, note: typeof m.note === "string" ? m.note : "", model: typeof m.model === "string" ? m.model : "", skill: typeof m.skill === "string" ? m.skill : "" };
        if (!ask.again && !ask.note.trim() && !ask.model && !ask.skill) return vscode.window.showInformationMessage("ZingZao: write what should be different first, or press Run it again unchanged.");
        if (!(await confirm(ask.again ? "Run this step again, unchanged?" : "Try this step again differently?", (real ? "Claude Code agents will run again from this step, using your plan." : "Free, scripted practice agents will run again from this step.") + " They work in a copy. The version you have now is kept, and your files do not change until you press Keep this or Approve.", ask.again ? "Run again" : "Try again"))) return;
        const s = swarm.whatif(cwd, m.id, ask, {}, home);
        postSwarm();
        return panel.webview.postMessage({ kind: "whatif-started", run: s.id });
      }
      if (m.type === "s-retry" && cwd && typeof m.id === "string") { swarm.retry(cwd, m.id); return postSwarm(); }
      if (m.type === "s-undo" && cwd && typeof m.id === "string") {
        if (!(await confirm("Undo this run?", "The files these agents changed go back to how they were before you approved. If you have edited any of them since, nothing is touched. The agents' version stays saved.", "Undo"))) return;
        swarm.undo(cwd, m.id);
        return postSwarm();
      }
      if (m.type === "s-agent" && cwd && typeof m.id === "string" && typeof m.agent === "string" && typeof m.action === "string") {
        if (m.action === "stop" && !(await confirm("Stop " + m.agent + "?", "This agent ends now, and so does the run, right where it is. What already finished is kept, and Retry from where it stopped runs this agent again from its start.", "Stop it"))) return;
        try { swarm.agentControl(cwd, m.id, m.agent, m.action); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postSwarm();
      }
      if (m.type === "s-draft" && cwd && typeof m.id === "string" && ["save", "chat"].includes(m.then)) {
        let d; try { d = swarm.draftFile(cwd, m.id); } catch (e) { return vscode.window.showWarningMessage("ZingZao: " + e.message); }
        const word = { ideas: "ideas", plan: "plan", spec: "spec" }[d.kind];
        if (!(await confirm("Save the " + word + " as a file?", "It will be saved as " + d.rel + " in your project" + (m.then === "chat" ? ", and your assistant (" + agentLabel() + ") will be told to read it so you can talk it through." : ".") + (d.ticket ? " It is also attached to the task, so the agents read it first when they work on it." : "") + " Nothing else in your files changes.", "Save"))) return;
        try { d = swarm.saveDraft(cwd, m.id); } catch (e) { return vscode.window.showWarningMessage("ZingZao: " + e.message); }
        if (d.ticket) { try { cardmeta.attach(cwd, d.ticket, d.rel); } catch (e) { vscode.window.showInformationMessage("ZingZao: saved, but it could not be attached to the task: " + e.message); } }
        if (m.then === "chat") return await sendToAgent(agentId(), { text: "Please read " + d.rel + ". It is a " + word + " the ZingZao agents drafted for: " + d.goal.slice(0, 300) + ". Let's go through it together and decide what to do next." });
        return vscode.window.showInformationMessage("ZingZao: saved as " + d.rel + ".");
      }
      if (m.type === "s-undo-file" && cwd && typeof m.id === "string") {
        const list = swarm.changedFiles(cwd, m.id);
        if (!list.length) return vscode.window.showInformationMessage("ZingZao: this run has no files to put back.");
        const words = { agents: "the agents' version is in your project", back: "already as it was before", edited: "you have edited it since" };
        const pick = await vscode.window.showQuickPick(list.map((f) => ({ label: f.file, description: (f.isNew ? "new file, " : "") + words[f.state], f })), { placeHolder: "Which file should go back as it was before this run?" });
        if (!pick) return;
        if (pick.f.state === "back") return vscode.window.showInformationMessage("ZingZao: " + pick.f.file + " is already as it was before this run.");
        const lose = pick.f.state === "edited";
        const go = await confirm(lose ? "Throw away your own edits?" : "Put this file back?", lose
          ? pick.f.file + " has your own changes in it that came after the agents' work. Putting the old version back deletes those changes, and this can not be undone."
          : pick.f.file + (pick.f.isNew ? " was made by the agents, so it will be deleted." : " goes back to how it was before this run.") + " The other files stay as they are. The agents' version stays saved.", lose ? "Throw away my edits" : "Put it back");
        if (!go) return;
        try { swarm.undoFile(cwd, m.id, pick.f.file, { force: lose }); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return postSwarm();
      }
      if (m.type === "s-results" && cwd && typeof m.id === "string") return await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(swarm.read(cwd, m.id).resultDir));
      if (m.type === "s-flow-save" && cwd && m.workflow) {
        const same = typeof m.replace === "string" && m.replace && workflows.validate(m.workflow).name === m.replace;
        const w = workflows.save(cwd, m.workflow, { replace: same });
        if (typeof m.replace === "string" && m.replace && !same) workflows.remove(cwd, m.replace);
        vscode.window.showInformationMessage("ZingZao: the workflow " + w.name + " is saved.");
        panel.webview.postMessage({ kind: "swarm-form-done" });
        return postSwarm();
      }
      if (m.type === "s-flow-draft" && cwd && typeof m.text === "string") {
        let wf = null;
        try { wf = await swarm.draft(m.text, myagents.list(cwd)); } finally { panel.webview.postMessage({ kind: "swarm-draft", workflow: wf }); }
        return;
      }
      if (m.type === "s-flow-delete" && cwd && typeof m.name === "string") {
        if (!(await confirm("Delete the workflow " + m.name + "?", "This deletes its file in .zing/workflows. Your agents and past runs are not touched.", "Delete"))) return;
        workflows.remove(cwd, m.name);
        return postSwarm();
      }
      if (m.type === "s-folder" && cwd && typeof m.id === "string") {
        let at = swarm.read(cwd, m.id).approval;
        if (at && at.options) at = at.options.find((o) => o.step === m.step);
        if (at && at.folder && fs.existsSync(at.folder)) await vscode.env.openExternal(vscode.Uri.file(at.folder));
        return;
      }
      if (m.type === "s-agent-save" && cwd && m.agent) {
        const a = myagents.save(cwd, m.agent);
        vscode.window.showInformationMessage("ZingZao: " + a.name + " is ready. You find it under My agents.");
        panel.webview.postMessage({ kind: "swarm-form-done" });
        return postSwarm();
      }
      if (m.type === "s-agent-join" && cwd && typeof m.name === "string") { myagents.setJoin(cwd, m.name, m.join === true); return postSwarm(); }
      if (m.type === "s-agent-edit" && cwd && typeof m.name === "string") return await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(myagents.fileOf(cwd, m.name)));
      if (m.type === "s-agent-delete" && cwd && typeof m.name === "string") {
        if (!(await confirm("Delete the agent " + m.name + "?", "This deletes its file in .zing/agents. Your skills and your past runs are not touched.", "Delete"))) return;
        myagents.remove(cwd, m.name);
        return postSwarm();
      }
      if (m.type === "s-file" && cwd) {
        const NL = String.fromCharCode(10);
        let rel, text;
        if (m.which === "protect") { rel = ["protect.txt"]; text = ["# Files and folders the swarm agents never see or change. One per line.", "# Passwords, keys and databases (.env, *.key, *.db, *.sqlite ...) are always protected.", "# Examples: remove the # in front to use one.", "# customers/", "# data/", "# *.xlsx", ""].join(NL); }
        else if (m.which === "rules") { rel = ["steering", "rules.md"]; text = ["# House rules", "", "Every swarm agent reads this before it starts. Write what you keep having to say. For example:", "", "- Explain new code in simple comments, I am a beginner.", "- Do not add new libraries without asking.", ""].join(NL); }
        else return;
        const file = path.join(cwd, ".zing", ...rel);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        if (!fs.existsSync(file)) fs.writeFileSync(file, text);
        return await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(file));
      }
      if (m.type === "s-stop" && typeof m.id === "string") { swarm.stop(m.id); return postSwarm(); }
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
      if (m.type === "h-setup") {
        if (!cwd) return vscode.window.showInformationMessage("ZingZao: open a folder first.");
        if (!(await confirm("Set up the harness in this folder?", "This adds a .zing folder (trail, settings and a small script) and a short rules block to CLAUDE.md, AGENTS.md and GEMINI.md, creating them if missing. Your own text in those files is kept.", "Set up"))) return;
        const done = trail.setup(cwd).concat(hub.installOwnSkills(home).map((x) => '~/' + x));
        vscode.window.showInformationMessage("ZingZao harness: " + (done.length ? "added " + done.join(", ") + "." : "already up to date."));
        return await load("");
      }
      if (m.type === "h-hooks" && cwd) {
        if (!(await confirm("Add the Claude Code hook?", "This adds three hooks to .claude/settings.json in this folder: SessionStart prints the brief, and PreCompact and SessionEnd each log one short checkpoint entry (only if something new was logged). None of them call a model. Each new Claude Code chat then starts by running node .zing/trail.js brief, which prints where the loop stands and the latest trail entries. Your other settings are kept.", "Add"))) return;
        vscode.window.showInformationMessage(trail.installHooks(cwd) ? "ZingZao: hook added. Start a new Claude Code chat to use it." : "ZingZao: the hook was already there.");
        return await load("");
      }
      if (m.type === "h-board" && cwd) {
        try {
          if (!board) { board = await trail.serve(cwd); context.subscriptions.push({ dispose: () => board && board.close() }); }
          await vscode.env.openExternal(vscode.Uri.parse(board.url + "#t=" + board.token));
        } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return;
      }
      if (m.type === "h-compact" && cwd) { const e = trail.compact(cwd, "you"); vscode.window.showInformationMessage(e ? "ZingZao: logged " + e.id + ". Older work is summarised; nothing was deleted." : "ZingZao: nothing worth compacting yet."); return await load(""); }
      if (m.type === "h-contracts" && cwd) { try { const r = trail.writeContracts(cwd); vscode.window.showInformationMessage("ZingZao: wrote " + r.files.length + " files to .zing/contracts (JSON Schemas and models.py for Pydantic 2)."); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); } return; }
      if (m.type === "h-observe" && cwd) {
        if (!(await confirm("Learn habits?", "This adds a PostToolUse hook to .claude/settings.json. After each edit or shell command Claude Code runs a small script that counts repeated edits to the same file and repeated failing commands. It stores only file paths inside this folder and the program name of a command (never its arguments) in .zing/instincts.json, and calls no model. Strong habits appear in the Harness tab; nothing goes into your rules unless you press Add to rules.", "Add"))) return;
        try { trail.installObserveHook(cwd); vscode.window.showInformationMessage("ZingZao: habit learning is on. Start a new Claude Code chat to use it."); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return await load("");
      }
      if (m.type === "h-promote" && cwd && typeof m.key === "string") {
        const found = trail.instincts(cwd).find((x) => x.key === m.key);
        if (!found || !(await confirm("Add this habit to the rules?", "This appends one line to CLAUDE.md, AGENTS.md and GEMINI.md inside a marked block, and logs a decision:\n\n" + found.suggestion, "Add"))) return;
        try { trail.promoteInstinct(cwd, m.key, "you"); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return await load("");
      }
      if (m.type === "h-dismiss" && cwd && typeof m.key === "string") { trail.dismissInstinct(cwd, m.key); return await load(""); }
      if (m.type === "h-answer" && cwd && typeof m.id === "string") {
        const q = trail.questions(cwd).find((x) => x.id === m.id);
        const text = q && await vscode.window.showInputBox({ title: q.id + ": " + q.title, prompt: "Your answer. It is logged as a decision the agents can read.", ignoreFocusOut: true });
        if (text && text.trim()) { try { trail.answer(cwd, m.id, text.trim(), "you"); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); } }
        return await load("");
      }
      if (m.type === "h-give" && cwd && typeof m.id === "string") {
        if (vscode.workspace.isTrusted === false) return vscode.window.showInformationMessage("ZingZao: trust this folder first. The swarm runs agents and this folder's test command.");
        if (!swarm.ready()) return vscode.window.showInformationMessage("ZingZao: open the Agent swarm tab and press Set up LangGraph first.");
        if (improve.busy(cwd)) return vscode.window.showInformationMessage("ZingZao: an agent improvement is running in this folder. Wait for it to finish, or stop it in the Agent swarm tab.");
        let e = trail.get(cwd, m.id);
        if (!e && beads.enabled(cwd)) e = beads.list(cwd).find((b) => b.id === m.id) || null;
        if (!e) return;
        const stop = kanban.holdReason(swarm.list(cwd).filter((r) => r.ticket === e.id), cardmeta.get(cwd, e.id));
        if (stop) return vscode.window.showInformationMessage("ZingZao: " + e.id + (stop === "hold" ? " is on hold. Let it go on the Board first." : stop === "snoozed" ? " is snoozed. Bring it back on the Board first, or wait for its day." : " failed " + kanban.FAIL_LIMIT + " times in a row. Press Let it try again on the Board once you have changed something."));
        const how = m.how && typeof m.how === "object" ? m.how : {}, opts = { home, maxParallel: settings().parallel === 2 ? 2 : 1 };
        if (how.mode === "quick") opts.quick = true;
        else if (DRAFT_PRESETS[how.mode]) opts.cardAgents = DRAFT_PRESETS[how.mode];
        else if (how.mode === "agent" && typeof how.agent === "string" && how.agent) opts.solo = how.agent;
        else if (how.mode === "workflow" && typeof how.workflow === "string" && how.workflow) opts.workflow = how.workflow;
        if (typeof how.note === "string") opts.note = how.note;
        try { const impact = await require("./codegraphimpact").impactText(home, cwd, cardmeta.get(cwd, e.id).mcp, e.title + "\n" + (e.text || "") + "\n" + (how.note || "")); if (impact) opts.cardImpact = impact; } catch (_) {}
        const whom = opts.solo ? "Your agent " + opts.solo + " does it." : opts.workflow ? "Your workflow " + opts.workflow + " does it." : opts.quick ? "The short team does it: builder, your tests, reviewer." : "The full team does it.";
        const pick = await vscode.window.showWarningMessage("Give " + e.id + " to the agents?", { modal: true, detail: e.title + "\n\n" + whom + " They claim it, work on it in a copy of this folder, and ask you before anything changes. If you approve, it is marked done. If you reject, it goes back in the list.\n\nReal agents are Claude Code and use your plan. Practice agents are free and scripted." }, "Real agents", "Practice agents");
        if (pick !== "Real agents" && pick !== "Practice agents") return;
        const s = swarm.give(cwd, e.id, pick === "Real agents" ? "claude" : "practice", {}, opts);
        postSwarm();
        if (m.stay === true) { panel.webview.postMessage({ kind: "board-given" }); postBoard(); }
        else panel.webview.postMessage({ kind: "goto", tab: "swarm", run: s.id });
        return await load("");
      }
      if (m.type === "h-release" && cwd && typeof m.id === "string") { try { trail.release(cwd, m.id, "", "released from the hub"); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); } return await load(""); }
      if (m.type === "h-wt-add" && cwd) {
        // Role, agent and name, then a workspace, then a new window that opens the agent with its instructions in the chat box.
        const role = await vscode.window.showQuickPick([{ label: "Builder", description: "builds one item in its own workspace", id: "builder" }, { label: "Reviewer", description: "checks a builder's work in a fresh context; cannot edit code", id: "reviewer" }], { title: "What should this agent do?", ignoreFocusOut: true });
        if (!role) return;
        const agent = await vscode.window.showQuickPick([{ label: "Claude Code", id: "claude" }, { label: "Codex", id: "codex" }, { label: "Gemini", id: "gemini" }, { label: "Cline", id: "cline" }], { title: "Which coding agent?", ignoreFocusOut: true });
        if (!agent) return;
        let from;
        if (role.id === "reviewer") {
          const builders = trail.worktreeList(cwd);
          const b = builders.length ? await vscode.window.showQuickPick(builders.map((w) => ({ label: w.name, description: w.branch + ", " + w.ahead + " commit(s)", branch: w.branch })), { title: "Review whose work? The reviewer starts from that branch.", ignoreFocusOut: true }) : null;
          if (b) from = b.branch;
        }
        const name = await vscode.window.showInputBox({ title: "Name for this agent", value: role.id, prompt: "2 to 24 letters, digits or dashes. It signs everything this agent logs.", ignoreFocusOut: true });
        if (!name) return;
        try {
          const r = trail.worktreeAdd(cwd, name, { from, agent: agent.id, role: role.id });
          vscode.window.showInformationMessage("ZingZao: " + r.name + " is ready on branch " + r.branch + ". Opening it in a new window with " + agent.label + " and its instructions.");
          await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(r.dir), { forceNewWindow: true });
        } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return await load("");
      }
      if (m.type === "h-enforce" && cwd) {
        if (!(await confirm("Enforce the rules for Claude Code?", "This adds a PreToolUse hook to .claude/settings.json and turns on enforcement in .zing/harness.json. After that Claude Code cannot edit a file until it has claimed an item (node .zing/trail.js claim). A reviewer cannot edit code, and an agent in a workspace cannot edit outside it. Edits inside .zing and .claude are always allowed. No model is called. Only Claude Code supports this kind of hook; Codex, Gemini and Cline still rely on the rules text, the push gate and the merge checks. Turn it off by setting enforce.claims to false in .zing/harness.json.", "Enforce"))) return;
        try { trail.installGuardHook(cwd); trail.setEnforce(cwd, true); vscode.window.showInformationMessage("ZingZao: rules are enforced for Claude Code. Start a new Claude Code chat to pick up the hook."); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return await load("");
      }
      if (m.type === "h-wt-merge" && cwd && typeof m.name === "string") {
        if (!(await confirm("Merge this agent's branch?", "ZingZao first checks that the agent claimed an item and that a different agent logged a passing review after its last change. It then merges in a throwaway workspace, runs every gate on the merged result, and only if they all pass moves this folder's branch forward. If anything fails nothing is changed.", "Merge"))) return;
        try { const r = await work("Checking and merging…", () => trail.worktreeMerge(cwd, m.name, "you")); vscode.window.showInformationMessage("ZingZao: merged " + r.branch + " (" + r.sha + "). Gates passed on the merged result."); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return await load("");
      }
      if (m.type === "h-wt-rm" && cwd && typeof m.name === "string") {
        if (!(await confirm("Remove this workspace?", "This removes the workspace folder " + m.name + " but keeps its git branch zing/" + m.name + ", so any commits on it are not lost. It is refused while the workspace has uncommitted changes.", "Remove"))) return;
        try { const r = trail.worktreeRemove(cwd, m.name); vscode.window.showInformationMessage("ZingZao: removed. Branch " + r.branch + (r.ahead ? " has " + r.ahead + " commit(s) not merged yet: merge it with git when you are happy with it." : " had nothing to merge.")); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return await load("");
      }
      if (m.type === "h-pushgate" && cwd) {
        if (!(await confirm("Add a push gate?", "This adds a git pre-push hook to this folder. Before every git push it runs each gate in .zing/harness.json (for example your tests), logs each result to the trail, and blocks the push if one fails. No model is called. Skip it once with ZING_SKIP_PUSHGATE=1 git push.", "Add"))) return;
        try { vscode.window.showInformationMessage(trail.installPushGate(cwd) ? "ZingZao: push gate added." : "ZingZao: the push gate was already there."); } catch (e) { vscode.window.showWarningMessage("ZingZao: " + e.message); }
        return await load("");
      }
      if (m.type === "d-create") {
        const dir = demo.defaultDir(home);
        if (!(await confirm("Create the demo project?", "This makes the folder " + dir + " with a small todo page, its tests, a project knowledge map and a finished trail. It runs the page's tests (node --test) twice while building the history. Nothing outside that folder is changed.", "Create"))) return;
        const r = await work("Building the demo…", () => demo.create(dir));
        const pick = await vscode.window.showInformationMessage("ZingZao: demo created with " + r.entries + " trail entries. Open it in a new window?", "Open it");
        if (pick) await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(dir), { forceNewWindow: true });
        return await load("");
      }
      if (m.type === "d-open") {
        const dir = demo.defaultDir(home);
        if (fs.existsSync(path.join(dir, ".zing"))) await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(dir), { forceNewWindow: true });
        return;
      }
      if (m.type === "f-open" && cwd && typeof m.path === "string") {
        // Only a file the catalog itself listed may be opened.
        const known = trail.files(cwd, home).filter((f) => f.exists && f.isFile).map((f) => f.abs);
        if (known.includes(m.path)) return await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(m.path));
        return;
      }
      if (m.type === "h-status" && cwd && typeof m.id === "string" && ["done", "fixed", "open", "wontfix"].includes(m.state)) { trail.setStatus(cwd, m.id, m.state, "from the hub", "you"); return await load(""); }
      if (m.type === "h-check" && cwd) { const r = trail.check(cwd, home); vscode.window.showInformationMessage("ZingZao check: " + (r.problems.length ? r.problems.join("; ") : "all clear")); return await load(""); }
      if (m.type === "h-add" && cwd) { const e = trail.add(cwd, { kind: m.kind, title: m.title, text: m.text, by: "you", refs: Array.isArray(m.refs) ? m.refs.slice(0, 10).map(String) : [], from: typeof m.from === "string" && m.from ? m.from : undefined, due: typeof m.due === "string" && m.due ? m.due : undefined }); vscode.window.showInformationMessage("ZingZao: logged " + e.id); return await load(""); }
      if (m.type === "h-stage" && cwd) { trail.setStage(cwd, m.stage, "you"); return await load(""); }
      if (m.type === "h-verify" && cwd) {
        const v = trail.verify(cwd);
        vscode.window.showInformationMessage(v.ok ? "ZingZao: trail verified, " + v.count + " entries." + (v.dangling.length ? " Dangling references: " + v.dangling.join(", ") + "." : "") : "ZingZao: trail BROKEN at line " + v.problem.line + ": " + v.problem.why + ".");
        return await load("");
      }
      if (m.type === "h-open" && cwd) { trail.render(cwd); return await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(require("path").join(cwd, ".zing", "TRAIL.md"))); }
      if (m.type === "h-gate" && cwd && typeof m.id === "string") {
        // Only a command written in this folder's harness.json can run, after you confirm it.
        const gate = ((trail.config(cwd) || {}).gates || []).find((g) => g.id === m.id);
        if (!gate) return;
        if (!(await confirm("Run the gate " + (gate.name || gate.id) + "?", "This runs on your computer, in this folder:" + String.fromCharCode(10) + String.fromCharCode(10) + gate.command, "Run"))) return;
        const r = await work("Running " + (gate.name || gate.id) + "…", () => trail.runGate(cwd, gate.id, "you"));
        vscode.window.showInformationMessage("ZingZao: " + r.entry.title);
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

module.exports = { open, esc, page };
