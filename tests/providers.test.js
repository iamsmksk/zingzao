const test = require("node:test");
const assert = require("node:assert");
const http = require("http");
const P = require("../extension/providers");

function server(reply) {
  const seen = [];
  const s = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      seen.push({ url: req.url, auth: req.headers.authorization, body: body && JSON.parse(body) });
      const [status, json] = reply(req.url);
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(json));
    });
  });
  return new Promise((r) => s.listen(0, "127.0.0.1", () => r({ url: `http://127.0.0.1:${s.address().port}/v1`, seen, close: () => s.close() })));
}

test("an API provider sends system and prompt, and returns the text", async () => {
  const s = await server(() => [200, { choices: [{ message: { content: " hello " } }] }]);
  const out = await P.askApi({ baseUrl: s.url + "/", key: "k1", model: "m1" }, "SYS", "PROMPT");
  assert.strictEqual(out, "hello");
  assert.strictEqual(s.seen[0].url, "/v1/chat/completions");
  assert.strictEqual(s.seen[0].auth, "Bearer k1");
  assert.deepStrictEqual(s.seen[0].body.messages, [{ role: "system", content: "SYS" }, { role: "user", content: "PROMPT" }]);
  assert.strictEqual(s.seen[0].body.tools, undefined);
  s.close();
});

test("API errors are readable and never include the key", async () => {
  const s = await server(() => [401, { error: { message: "bad key sk-secret" } }]);
  await assert.rejects(P.askApi({ baseUrl: s.url, key: "sk-secret", model: "m" }, "s", "p"), (e) => /401/.test(e.message) && !e.message.includes("sk-secret"));
  s.close();
});

test("model list is read and sorted", async () => {
  const s = await server(() => [200, { data: [{ id: "b" }, { id: "models/a" }] }]);
  assert.deepStrictEqual(await P.listModels({ baseUrl: s.url, key: "k" }), ["a", "b"]);
  s.close();
});

test("keys are only sent over https, or to this computer", async () => {
  await assert.rejects(P.askApi({ baseUrl: "http://example.com/v1", key: "k", model: "m" }, "s", "p"), /https/);
});

test("Codex is always started read-only with its shell and add-ons off", () => {
  const args = P.codexArgs("out.txt");
  assert.strictEqual(args[args.indexOf("-s") + 1], "read-only");
  for (const feature of ["shell_tool", "unified_exec", "apps", "plugins", "multi_agent", "hooks"]) assert.ok(args.includes(feature), feature);
  assert.ok(args.includes("--ephemeral") && args.includes("--ignore-user-config"));
});

test("every provider says how it signs in", () => {
  assert.deepStrictEqual(Object.keys(P.PROVIDERS), ["claude", "codex", "openai", "gemini", "grok", "custom"]);
  assert.ok(Object.values(P.PROVIDERS).every((p) => p.label && p.detail));
  assert.strictEqual(P.PROVIDERS.grok.baseUrl, "https://api.x.ai/v1");
});
