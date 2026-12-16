// Opens a page in a headless Edge, tries a few steps on it and takes a picture before and after.
// stdin: {dir, out, page, steps: [{do: "type"|"click", on: css selector, text}]}. stdout: one JSON object.
// The page was written by an agent, so: throwaway profile, served from a folder copy, and a dead proxy for everything
// except this one local port (<-loopback> removes Chromium's built-in exception for localhost). Steps are data, never code.
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http"), cp = require("child_process");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg" };
const EDGE = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles].filter(Boolean).map((p) => path.join(p, "Microsoft/Edge/Application/msedge.exe")).find((p) => fs.existsSync(p));
const say = (o) => process.stdout.write(JSON.stringify(o));
(async () => {
  const job = JSON.parse(fs.readFileSync(0, "utf8"));
  if (!EDGE || typeof WebSocket === "undefined") return say({ status: "unavailable", why: "Taking a picture needs Microsoft Edge and Node 22 or newer." });
  const root = path.resolve(job.dir);
  const server = http.createServer((req, res) => {
    let file;
    try { file = path.resolve(root, "." + decodeURIComponent(new URL(req.url, "http://x").pathname)); } catch (_) { file = ""; }
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((s) => server.listen(0, "127.0.0.1", s));
  const port = server.address().port;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "zingzao-look-"));
  const edge = cp.spawn(EDGE, ["--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + profile, "--no-first-run", "--disable-extensions", "--disable-sync", "--disable-background-networking", "--disable-component-update", "--mute-audio", "--window-size=900,600",
    "--proxy-server=http://127.0.0.1:9", "--proxy-bypass-list=<-loopback>;127.0.0.1:" + port, "--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "about:blank"], { stdio: "ignore", windowsHide: true });
  let ws;
  const end = async () => {
    try { ws.close(); } catch (_) {}
    edge.kill();
    server.close();
    for (let i = 0; i < 20; i++) { try { fs.rmSync(profile, { recursive: true, force: true }); break; } catch (_) { await sleep(250); } }
  };
  const guard = setTimeout(() => { edge.kill(); process.exit(2); }, 60000);
  try {
    let debug = 0;
    for (let i = 0; i < 100 && !debug; i++) { await sleep(150); try { debug = +fs.readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch (_) {} }
    if (!debug) throw new Error("Edge did not start.");
    let target;
    for (let i = 0; i < 40 && !target; i++) { target = (await (await fetch("http://127.0.0.1:" + debug + "/json/list")).json()).find((t) => t.type === "page"); if (!target) await sleep(150); }
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("Could not talk to Edge.")); });
    const pending = new Map(), errors = [];
    let n = 0;
    const call = (method, params = {}) => new Promise((res) => { const id = ++n; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => res({}), 10000); });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      else if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; errors.push(String((d.exception && d.exception.description) || d.text).split("\n")[0].slice(0, 300)); }
      else if (m.method === "Page.javascriptDialogOpening") call("Page.handleJavaScriptDialog", { accept: true });
    };
    await call("Runtime.enable");
    await call("Page.enable");
    await call("Emulation.setDeviceMetricsOverride", { width: 900, height: 600, deviceScaleFactor: 1, mobile: false });
    await call("Page.navigate", { url: "http://127.0.0.1:" + port + "/" + job.page.split("/").map(encodeURIComponent).join("/") });
    await sleep(1800);
    const snap = async (name) => {
      const s = await call("Page.captureScreenshot", { format: "png" });
      if (!s.result) throw new Error("Edge did not take the picture.");
      fs.writeFileSync(path.join(job.out, name), Buffer.from(s.result.data, "base64"));
      return name;
    };
    const before = await snap("look-before.png");
    const did = [], missed = [];
    for (const step of (job.steps || []).slice(0, 10)) {
      const arg = JSON.stringify({ kind: step.do, on: String(step.on || ""), text: String(step.text || "") });
      const r = await call("Runtime.evaluate", { returnByValue: true, expression: `((s) => {
        let e; try { e = document.querySelector(s.on); } catch (_) { return false; }
        if (!e) return false;
        if (s.kind === "type") { e.focus(); e.value = s.text; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }
        else e.click();
        return (e.placeholder || e.getAttribute("aria-label") || e.innerText || s.on).trim().slice(0, 60) || s.on; })(${arg})` });
      const name = r.result && r.result.result && r.result.result.value;
      if (name) did.push((did.length ? "" : "") + (step.do === "type" ? 'typed "' + String(step.text || "") + '" into "' + name + '"' : 'clicked "' + name + '"'));
      else missed.push(String(step.on || ""));
      await sleep(450);
    }
    await sleep(500);
    const after = await snap("look-after.png");
    say({ status: "ok", before, after, did, missed, errors: [...new Set(errors)].slice(0, 6) });
  } catch (e) {
    say({ status: "unavailable", why: String(e.message || e).slice(0, 300) });
  } finally {
    clearTimeout(guard);
    await end();
  }
})();
