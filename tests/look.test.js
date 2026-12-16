// The agents' version of a page is opened in a real browser, tried, and photographed, before you are asked to approve.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const cp = require("child_process");
const swarm = require("../extension/swarm");
const demo = require("../extension/demo");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "look-"));
process.env.ZING_SWARM_WORK = tmp();
const edge = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles].some((p) => p && fs.existsSync(path.join(p, "Microsoft/Edge/Application/msedge.exe")));
const opts = { skip: (process.platform !== "win32" || !edge) && "needs Edge on Windows", timeout: 240000 };
function look(html, steps) {
  const dir = tmp(), out = tmp();
  fs.writeFileSync(path.join(dir, "index.html"), html);
  return new Promise((ok, no) => {
    const child = cp.execFile(process.execPath, [path.join(__dirname, "..", "extension", "swarm", "look.js")], { timeout: 90000, encoding: "utf8" }, (e, o, err) => (e ? no(new Error(err || e.message)) : ok({ ...JSON.parse(o), out })));
    child.stdin.end(JSON.stringify({ dir, out, page: "index.html", steps }));
  });
}

test("it tries the steps and takes a picture before and after", opts, async () => {
  const r = await look('<input id="t"><button id="b" onclick="document.body.style.background = document.getElementById(\'t\').value">Go</button>', [{ do: "type", on: "#t", text: "red" }, { do: "click", on: "#b" }]);
  assert.strictEqual(r.status, "ok");
  assert.deepStrictEqual(r.missed, []);
  const [a, b] = [r.before, r.after].map((f) => fs.readFileSync(path.join(r.out, f)));
  assert.strictEqual(a.subarray(1, 4).toString(), "PNG");
  assert.ok(!a.equals(b), "the page looks different after the steps");
});

test("a button that is not there is reported", opts, async () => {
  const r = await look("<p>hello</p>", [{ do: "click", on: "#clear" }]);
  assert.deepStrictEqual(r.missed, ["#clear"]);
});

test("a page that crashes says so", opts, async () => {
  const r = await look("<script>nothingCalledThis()</script><p>hi</p>", []);
  assert.match(r.errors.join(" "), /nothingCalledThis/);
});

test("the page cannot reach anything but itself, not even another port on this computer", opts, async () => {
  let hits = 0;
  const other = http.createServer((q, s) => { hits++; s.end("ok"); });
  await new Promise((s) => other.listen(0, "127.0.0.1", s));
  const p = other.address().port;
  try {
    const r = await look(`<p>hi</p><img src="http://127.0.0.1:${p}/img"><script>fetch("http://127.0.0.1:${p}/f", {mode: "no-cors"}); fetch("http://localhost:${p}/l", {mode: "no-cors"});</script>`, []);
    assert.strictEqual(r.status, "ok");
    assert.strictEqual(hits, 0);
  } finally { other.close(); }
});

test("a run that changes a web page arrives at Approve with both pictures", { ...opts, skip: opts.skip || (!swarm.ready() && "LangGraph is not set up") }, async () => {
  const d = path.join(tmp(), "p");
  await demo.create(d);
  const s = swarm.start(d, "Show a heading that says what is new PRACTICE_PAGE", "practice", { ZING_SWARM_DELAY: "0", ZING_SWARM_RETRY_WAIT: "0", ZING_SWARM_LOOK: "1" });
  try {
    let r;
    for (let i = 0; i < 500; i++) {
      r = swarm.read(d, s.id);
      if (!["starting", "running"].includes(r.status)) break;
      await new Promise((x) => setTimeout(x, 300));
    }
    assert.strictEqual(r.status, "waiting", r.error);
    const l = r.approval.checks.look;
    assert.strictEqual(l.status, "ok", JSON.stringify(l));
    assert.match(l.images.before, /^data:image\/png;base64,/);
    assert.match(l.images.after, /^data:image\/png;base64,/);
  } finally { swarm.stopAll(); }
});
