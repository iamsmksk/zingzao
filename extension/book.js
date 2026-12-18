// "My Coding Book": every walkthrough and diagram, collected into one PDF.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const { pathToFileURL } = require("url");

const folder = (root) => path.join(root, "progress", "book");
const dataFile = (root) => path.join(folder(root), "book.json");
const pdfFile = (root) => path.join(folder(root), "My Coding Book.pdf");

function read(root) {
  try {
    return JSON.parse(fs.readFileSync(dataFile(root), "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw new Error("Your coding book file is damaged: " + dataFile(root));
    return { questions: {} };
  }
}

function write(root, data) {
  fs.mkdirSync(folder(root), { recursive: true });
  require("./safewrite").writeFile(dataFile(root), JSON.stringify(data, null, 1));
}

const entry = (data, q) => (data.questions[q.item] ||= { title: q.title, methods: [], diagrams: [] });
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const nameOf = (walk) => String(walk.approach?.name || walk.pattern?.name || "Solution");

function addWalk(root, q, walk, date) {
  const data = read(root);
  const page = entry(data, q);
  const method = { ...walk, name: nameOf(walk), date };
  const at = page.methods.findIndex((m) => same(m.name, method.name));
  if (at < 0) page.methods.push(method);
  else page.methods[at] = method;
  write(root, data);
}

const methodNames = (root, item) => (read(root).questions[item]?.methods || []).map((m) => m.name);

function addDiagrams(root, q, asked, reply, date) {
  const found = [...String(reply).matchAll(/```(svg|mermaid)[ \t]*\r?\n([\s\S]*?)```/g)];
  if (!found.length) return 0;
  const data = read(root);
  const page = entry(data, q);
  let added = 0;
  for (const [, kind, source] of found) {
    if (page.diagrams.some((d) => d.source === source.trim())) continue;
    page.diagrams.push({ kind, source: source.trim(), asked, date });
    added++;
  }
  if (added) write(root, data);
  return added;
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const list = (items, tag) => `<${tag}>${(items || []).map((i) => `<li>${esc(i)}</li>`).join("")}</${tag}>`;

// An SVG shown as an image cannot run scripts or load anything.
function picture(kind, source) {
  if (kind === "mermaid") return `<pre class="mermaid">${esc(source)}</pre>`;
  const svg = source.includes("xmlns=") ? source : source.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  return `<div class="picture"><img src="data:image/svg+xml;charset=utf-8,${esc(encodeURIComponent(svg))}"></div>`;
}

function method(m, number) {
  return `<h3>Method ${number}: ${esc(m.name)}</h3>
<p class="muted">${esc(m.approach?.cost)} · ${esc(m.date)}</p>
<h4>The problem in simple words</h4><p>${esc(m.understand)}</p>
<h4>An example by hand</h4><p class="keep">${esc(m.example)}</p>
${m.diagram ? picture("svg", String(m.diagram)) : ""}
<h4>Pattern: ${esc(m.pattern?.name)}</h4><p>Spot it when: ${esc(m.pattern?.spot)}</p>
<h4>Plan</h4>${list(m.plan, "ol")}
<h4>The code</h4><pre>${esc(m.lines.map((l) => l.code).join("\n"))}</pre>
<h4>Line by line</h4><table>${m.lines.filter((l) => l.code.trim()).map((l) => `<tr><td><code>${esc(l.code)}</code></td><td>${esc(l.note)}</td></tr>`).join("")}</table>
<h4>Ask yourself</h4>${list(m.recall, "ul")}`;
}

function html(data, mermaidUri) {
  const pages = Object.values(data.questions);
  const nonce = "zingbook";
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
<title>My Coding Book</title><style>
body{font:11pt/1.5 "Segoe UI",sans-serif;color:#161616}h1{font-size:26pt;border-bottom:3px solid #e6c15a}
h2{break-before:page;border-bottom:2px solid #e6c15a}h3{margin-top:2em}h4{margin-bottom:.3em;break-after:avoid}.muted{color:#666}.keep{white-space:pre-wrap}
pre,code{font-family:Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}pre{background:#f5f2e8;padding:10px;border-radius:6px}pre.mermaid{background:none}
table{border-collapse:collapse;width:100%}td{border:1px solid #ddd;padding:5px 8px;vertical-align:top}td:first-child{width:45%}tr{break-inside:avoid}
.picture{background:#111;border-radius:8px;padding:10px;text-align:center;break-inside:avoid}.picture img{max-width:100%;max-height:230mm}svg{max-width:100%}
</style></head><body><h1>My Coding Book</h1><p class="muted">${pages.length} question${pages.length === 1 ? "" : "s"}</p>
${list(pages.map((p) => p.title), "ol")}
${pages.map((p) => `<h2>${esc(p.title)}</h2>${p.methods.map((m, i) => method(m, i + 1)).join("")}${p.diagrams.length ? "<h3>Diagrams from your tutor chats</h3>" : ""}${p.diagrams.map((d) => `<p class="muted">You asked: ${esc(d.asked)}</p>${picture(d.kind, d.source)}`).join("")}`).join("")}
<script nonce="${nonce}" src="${esc(mermaidUri)}"></script>
<script nonce="${nonce}">mermaid.initialize({startOnLoad:true,securityLevel:"strict",theme:"neutral",flowchart:{htmlLabels:false}})</script>
</body></html>`;
}

function browser() {
  return ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"].flatMap((v) => process.env[v]
    ? [path.join(process.env[v], "Microsoft/Edge/Application/msedge.exe"), path.join(process.env[v], "Google/Chrome/Application/chrome.exe")]
    : []).find((p) => fs.existsSync(p));
}

async function print(root) {
  const exe = browser();
  if (!exe) throw new Error("Making the PDF needs Microsoft Edge or Chrome.");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zing-pdf-"));
  try {
    const page = path.join(tmp, "book.html");
    const out = path.join(tmp, "book.pdf");
    const mermaid = path.join(tmp, "mermaid.min.js");
    fs.copyFileSync(path.join(__dirname, "media", "vendor", "mermaid.min.js"), mermaid);
    fs.writeFileSync(page, html(read(root), pathToFileURL(mermaid).href));
    await new Promise((resolve, reject) => execFile(exe, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${path.join(tmp, "profile")}`,
      "--virtual-time-budget=10000", "--no-pdf-header-footer", `--print-to-pdf=${out}`, pathToFileURL(page).href], { timeout: 90000 },
    (error) => (fs.existsSync(out) ? resolve() : reject(error || new Error("The PDF was not created.")))));
    try {
      fs.copyFileSync(out, pdfFile(root));
    } catch {
      throw new Error("Close your coding book PDF so it can be updated.");
    }
    return pdfFile(root);
  } finally {
    fs.rm(tmp, { recursive: true, force: true, maxRetries: 5 }, () => {});
  }
}

let queue = Promise.resolve();
// One print at a time, so two saves never write the same file together.
const pdf = (root) => (queue = queue.catch(() => {}).then(() => print(root)));

module.exports = { read, addWalk, addDiagrams, methodNames, html, browser, pdf, pdfFile };
