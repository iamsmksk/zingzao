const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { spawnSync } = require("child_process");
const trail = require("../extension/trail");

const folder = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "ct-")); trail.setup(d); return d; };
const setGate = (d, cmd) => { const c = trail.config(d); c.gates = [{ id: "t", name: "T", command: cmd }]; fs.writeFileSync(path.join(d, ".zing", "harness.json"), JSON.stringify(c)); };
const OK = "node -e \"process.exit(0)\"";
const contract = (extra) => ({ acceptance: ["adds a todo"], gate: "t", ...extra });

test("contracts validate input and say what is wrong", () => {
  assert.deepStrictEqual(trail.validate("Contract", contract()), []);
  assert.match(trail.validate("Contract", {}).join(), /acceptance is required/);
  assert.match(trail.validate("Contract", { acceptance: [] }).join(), /at least 1/);
  assert.match(trail.validate("Contract", contract({ gate: "Bad Gate" })).join(), /wrong format/);
  assert.match(trail.validate("Contract", contract({ extra: 1 })).join(), /not a known field/);
  assert.match(trail.validate("ClaimInput", { id: "x", by: "a" }).join(), /wrong format/);
  assert.match(trail.validate("AddInput", { kind: "gate", title: "x" }).join(), /one of/);
  assert.deepStrictEqual(trail.validate("AddInput", { kind: "idea", title: "x", by: "me", refs: ["a"] }), []);
});

test("a contract is stored on a spec entry, hashed, and refused anywhere else", () => {
  const d = folder();
  const s = trail.add(d, { kind: "spec", title: "Todo add", contract: contract({ files: ["src/**"] }), by: "p" });
  assert.deepStrictEqual(s.contract.files, ["src/**"]);
  assert.throws(() => trail.add(d, { kind: "idea", title: "x", contract: contract() }), /Only a spec/);
  assert.throws(() => trail.add(d, { kind: "spec", title: "y", contract: { acceptance: [] } }), /contract:/);
  assert.ok(trail.verify(d).ok);
  const raw = fs.readFileSync(path.join(d, ".zing", "trail", "trail.jsonl"), "utf8").replace("src/**", "lib/**");
  fs.writeFileSync(path.join(d, ".zing", "trail", "trail.jsonl"), raw);
  assert.ok(!trail.verify(d).ok, "editing a contract must break the chain");
});

test("a plan item passes only with an implementation, a passing gate and a review from a different agent", async () => {
  const d = folder(); setGate(d, OK);
  const s = trail.addPlanItem(d, { title: "Add", contract: contract(), by: "planner" });
  assert.strictEqual(trail.plan(d).next.id, s.id);
  trail.claim(d, s.id, "builder");
  assert.strictEqual(trail.plan(d).next, null);
  assert.match(trail.plan(d).items[0].why.join(), /no implementation/);
  trail.add(d, { kind: "impl", title: "did it", refs: ["id:" + s.id], by: "builder" });
  assert.match(trail.plan(d).items[0].why.join(), /gate t has not passed/);
  await trail.runGate(d, "t", "builder");
  assert.match(trail.plan(d).items[0].why.join(), /no passing review/);
  trail.add(d, { kind: "review", title: "self", verdict: "pass", refs: [s.id], by: "builder" });
  assert.ok(!trail.plan(d).items[0].passes, "the builder's own review does not count");
  trail.add(d, { kind: "review", title: "fresh", verdict: "pass", refs: [s.id], by: "reviewer" });
  assert.ok(trail.plan(d).items[0].passes);
  assert.match(trail.activeText(d), /Plan: 1 of 1 items pass/);
  trail.add(d, { kind: "impl", title: "changed again", refs: [s.id], by: "builder" });
  assert.ok(!trail.plan(d).items[0].passes, "a change after the proof reopens the item");
});

test("plan CLI adds an item with a contract and lists it", () => {
  const d = folder();
  const run = (...a) => spawnSync(process.execPath, [".zing/trail.js", ...a], { cwd: d, encoding: "utf8" });
  let r = run("plan", "add", "Toggle", "--accept", "ticks twice untick", "--accept", "keeps order", "--gate", "t", "--files", "todo.js", "--files", "tests/**", "--by", "p");
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(run("plan").stdout, /open SPC-0001 Toggle - no implementation/);
  assert.match(run("plan", "next").stdout, /files: todo\.js, tests\/\*\*/);
  assert.notStrictEqual(run("plan", "add", "No accept").status, 0);
});

test("the guard keeps an agent inside the files its contract allows", () => {
  const d = folder(); trail.setEnforce(d, true);
  const s = trail.addPlanItem(d, { title: "Only todo", contract: contract({ files: ["todo.js", "tests/**"] }), by: "p" });
  trail.claim(d, s.id, "alice");
  const edit = (f) => trail.guard(d, d, { tool_name: "Edit", tool_input: { file_path: path.join(d, f) }, cwd: d });
  assert.ok(edit("todo.js").allow); assert.ok(edit("tests/a/b.test.js").allow);
  const no = edit("secret.js"); assert.ok(!no.allow); assert.match(no.why, /contract only allows/);
  assert.ok(trail.globRe("a/**/b.js").test("a/x/y/b.js") && !trail.globRe("*.js").test("a/b.js"));
});

test("instincts: counted by a hook, secrets never stored, promoted only by an explicit call", () => {
  const d = folder();
  const call = (input) => trail.observe(d, d, input);
  for (let i = 0; i < 6; i++) call({ tool_name: "Edit", tool_input: { file_path: path.join(d, "app.js") }, cwd: d });
  for (let i = 0; i < 3; i++) call({ tool_name: "Bash", tool_input: { command: "pytest --token=SECRET123 -x" }, tool_response: { is_error: true } });
  call({ tool_name: "Bash", tool_input: { command: "ls" }, tool_response: { is_error: false } });
  call({ tool_name: "Edit", tool_input: { file_path: path.join(d, ".zing", "x.md") }, cwd: d });
  const raw = fs.readFileSync(path.join(d, ".zing", "instincts.json"), "utf8");
  assert.ok(!raw.includes("SECRET123") && !raw.includes("--token"), "arguments must not be stored");
  const keys = trail.instincts(d).map((x) => x.key).sort();
  assert.deepStrictEqual(keys, ["edit:app.js", "run:pytest"]);
  assert.ok(trail.instincts(d).every((x) => x.confidence >= 0.5 && x.confidence <= 1));
  const before = fs.readFileSync(path.join(d, "AGENTS.md"), "utf8");
  const r = trail.promoteInstinct(d, "run:pytest", "you");
  assert.ok(r.wrote.includes("AGENTS.md"));
  const after = fs.readFileSync(path.join(d, "AGENTS.md"), "utf8");
  assert.ok(after.length > before.length && /Learned habits[\s\S]*pytest/.test(after));
  assert.strictEqual(trail.get(d, r.entry).kind, "decision");
  trail.promoteInstinct(d, "edit:app.js", "you");
  assert.strictEqual((fs.readFileSync(path.join(d, "AGENTS.md"), "utf8").match(/zingzao-instincts:start/g) || []).length, 1);
  trail.dismissInstinct(d, "edit:app.js");
  assert.ok(!trail.instincts(d).some((x) => x.key === "edit:app.js"));
  assert.throws(() => trail.promoteInstinct(d, "run:ls", "you"), /not strong/);
  assert.strictEqual(trail.installObserveHook(d), true); assert.strictEqual(trail.installObserveHook(d), false);
  assert.ok(trail.observeHookState(d));
  assert.ok(trail.verify(d).ok);
});

test("compact writes one deterministic digest and does nothing when there is little to compact", () => {
  const d = folder();
  assert.strictEqual(trail.compact(d, "x"), null);
  for (let i = 0; i < 30; i++) trail.add(d, { kind: i % 5 === 0 ? "decision" : "idea", title: "item " + i, by: "a" });
  const e = trail.compact(d, "compact", 5);
  assert.match(e.title, /^Digest of \d+ entries/);
  assert.match(e.text, /decision/);
  assert.strictEqual(trail.compact(d, "compact", 5), null);
  assert.match(trail.activeText(d), /Earlier work: NOTE-/);
  assert.ok(trail.verify(d).ok);
});

test("telemetry posts an OTLP span for each entry when an endpoint is set, and never breaks logging", async () => {
  const got = [];
  const srv = http.createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { got.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(b) }); res.end("{}"); }); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const d = folder();
  trail.add(d, { kind: "idea", title: "before", by: "a" });
  await trail.flushTelemetry(); assert.strictEqual(got.length, 0, "off by default");
  const c = trail.config(d); c.telemetry = { otlp: "http://127.0.0.1:" + srv.address().port, service: "zing-test" }; fs.writeFileSync(path.join(d, ".zing", "harness.json"), JSON.stringify(c));
  process.env.ZING_OTLP_HEADERS = "Authorization=Basic abc";
  const e = trail.add(d, { kind: "bug", title: "boom", by: "builder" });
  await trail.flushTelemetry(); delete process.env.ZING_OTLP_HEADERS;
  assert.strictEqual(got.length, 1);
  assert.strictEqual(got[0].url, "/v1/traces"); assert.strictEqual(got[0].auth, "Basic abc");
  const span = got[0].body.resourceSpans[0].scopeSpans[0].spans[0], at = Object.fromEntries(span.attributes.map((a) => [a.key, a.value.stringValue]));
  assert.strictEqual(at["zing.trail.id"], e.id); assert.strictEqual(at["gen_ai.agent.name"], "builder"); assert.strictEqual(span.spanId, e.hash.slice(0, 16)); assert.strictEqual(span.traceId.length, 32);
  assert.strictEqual(got[0].body.resourceSpans[0].resource.attributes[0].value.stringValue, "zing-test");
  await new Promise((r) => srv.close(r));
  const c2 = trail.config(d); c2.telemetry = { otlp: "http://127.0.0.1:1" }; fs.writeFileSync(path.join(d, ".zing", "harness.json"), JSON.stringify(c2));
  trail.add(d, { kind: "idea", title: "endpoint is down", by: "a" }); await trail.flushTelemetry();
  assert.ok(trail.verify(d).ok);
});

test("REST server: token and host checks, typed input, and the main actions", async () => {
  const d = folder(); setGate(d, OK);
  const s = await trail.serve(d);
  const call = (method, p, body, opts = {}) => new Promise((resolve) => {
    const req = http.request({ host: "127.0.0.1", port: s.port, path: p, method, headers: { ...(opts.noAuth ? {} : { Authorization: "Bearer " + (opts.token || s.token) }), "Content-Type": "application/json", ...(opts.host ? { Host: opts.host } : {}) } }, (res) => { let b = ""; res.on("data", (c) => (b += c)); res.on("end", () => { let j = null; try { j = JSON.parse(b); } catch (_) {} resolve({ status: res.statusCode, body: j, text: b, headers: res.headers }); }); });
    req.on("error", () => resolve({ status: 0 })); req.end(body ? JSON.stringify(body) : undefined);
  });
  try {
    assert.strictEqual((await call("GET", "/api/state", null, { noAuth: true })).status, 401);
    assert.strictEqual((await call("GET", "/api/state", null, { token: "wrong" })).status, 401);
    assert.strictEqual((await call("GET", "/api/state", null, { host: "evil.example.com" })).status, 403);
    const page = await call("GET", "/", null, { noAuth: true });
    assert.strictEqual(page.status, 200); assert.match(page.text, /Content-Security-Policy/); assert.ok(!page.text.includes(s.token));
    const plan = await call("POST", "/api/plan", { title: "Add", contract: contract(), by: "planner" });
    assert.strictEqual(plan.status, 201);
    const bad = await call("POST", "/api/plan", { title: "No contract" });
    assert.strictEqual(bad.status, 400); assert.match(bad.body.details.join(), /contract is required/);
    assert.strictEqual((await call("POST", "/api/entries", { kind: "gate", title: "fake pass" })).status, 400, "a gate result cannot be written by hand");
    assert.strictEqual((await call("POST", "/api/claim", { id: "SPC-0001", by: "alice" })).status, 201);
    assert.strictEqual((await call("POST", "/api/claim", { id: "SPC-0001", by: "bob" })).status, 409);
    const q = await call("POST", "/api/entries", { kind: "question", title: "Which db?", by: "alice" }); assert.strictEqual(q.status, 201);
    assert.strictEqual((await call("POST", "/api/answer", { id: q.body.id, text: "sqlite" })).status, 201);
    const st = await call("GET", "/api/state"); assert.strictEqual(st.body.plan.total, 1); assert.strictEqual(st.body.claims.length, 1); assert.strictEqual(st.body.questions.length, 0); assert.ok(st.body.verify.ok);
    assert.strictEqual((await call("POST", "/api/release", { id: "SPC-0001", by: "alice" })).status, 201);
    assert.strictEqual((await call("GET", "/api/entries?kind=spec")).body.length, 1);
    assert.strictEqual((await call("GET", "/api/entries/SPC-0001")).body.contract.acceptance[0], "adds a todo");
    assert.strictEqual((await call("GET", "/api/entries/SPC-9999")).status, 404);
    assert.ok((await call("GET", "/api/contracts")).body.Entry.properties.contract);
    assert.match((await call("GET", "/api/contracts/pydantic")).text, /class Entry\(BaseModel\)/);
    const big = await call("POST", "/api/entries", { kind: "idea", title: "x", text: "y".repeat(70000) }); assert.ok([0, 400].includes(big.status));
  } finally { await s.close(); }
});

test("Pydantic models generated from the contracts validate every entry of a real trail and reject bad data", async () => {
  const probe = spawnSync("python", ["-c", "import pydantic;print(pydantic.VERSION.split('.')[0])"], { encoding: "utf8" });
  if (probe.status !== 0 || Number(probe.stdout) < 2) return; // pydantic 2 is not installed here
  const d = folder(); setGate(d, OK);
  const s = trail.addPlanItem(d, { title: "Add", contract: contract({ files: ["a/**"] }), by: "p" });
  trail.claim(d, s.id, "alice"); trail.add(d, { kind: "followup", title: "later", from: s.id, due: "2027-01-01", by: "alice" });
  trail.add(d, { kind: "research", title: "r", sources: ["https://example.com/a"], confidence: "high", by: "alice" });
  await trail.runGate(d, "t", "bob");
  trail.add(d, { kind: "review", title: "rv", verdict: "pass", by: "bob", tokens: 5 });
  trail.setStatus(d, s.id, "done", "x", "alice");
  const w = spawnSync(process.execPath, [".zing/trail.js", "contracts"], { cwd: d, encoding: "utf8" }); assert.strictEqual(w.status, 0, w.stderr);
  assert.ok(fs.existsSync(path.join(d, ".zing", "contracts", "Entry.schema.json")));
  const py = `
import sys
sys.path.insert(0, ".zing/contracts")
import models as m
n = sum(1 for _ in m.read_trail())
assert n >= 6, n
spec = [e for e in m.read_trail() if e.kind == "spec"][0]
assert spec.contract.files == ["a/**"] and spec.contract.gate == "t"
fu = [e for e in m.read_trail() if e.kind == "followup"][0]
assert fu.from_ == "SPC-0001"
for bad in (dict(acceptance=[]), dict(acceptance=["x"], gate="Bad Gate"), dict(acceptance=["x"], extra=1)):
    try:
        m.Contract.model_validate(bad); raise SystemExit("accepted bad contract %r" % (bad,))
    except Exception as e:
        assert "SystemExit" not in type(e).__name__, e
try:
    m.ClaimInput.model_validate({"id": "nope", "by": "a"}); raise SystemExit("accepted bad claim")
except ValueError:
    pass
print("ok", n)
`;
  const r = spawnSync("python", ["-I", "-c", "import os,sys; sys.path.insert(0, os.getcwd()); exec(sys.stdin.read())"], { cwd: d, input: py, encoding: "utf8" });
  assert.strictEqual(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /^ok \d+/);
});
