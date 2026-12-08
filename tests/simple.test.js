const test = require("node:test");
const assert = require("node:assert");
const http = require("http");
const tutor = require("../extension/tutor");

test("explaining simply sends only what the learner has opened, never later hints", async (t) => {
  let seen = null;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => { seen = JSON.parse(body); res.end(JSON.stringify({ choices: [{ message: { content: "like a volume knob" } }] })); });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  tutor.configure({ provider: "custom", baseUrl: `http://127.0.0.1:${server.address().port}`, model: "m" });
  // The same shape as the kit's README files.
  const hint = (n, body) => `<details><summary>Hint ${n}</summary>\n${body}\n</details>\n`;
  const readme = "# Clamp\nLimit a number.\n## Hints\n" + hint(1, "first hint") + hint(2, "SECOND-SECRET");

  assert.strictEqual(await tutor.simplify({ readme }, 1), "like a volume knob");
  let sent = JSON.stringify(seen);
  assert.ok(sent.includes("first hint") && !sent.includes("SECRET"));

  await tutor.simplify({ readme }, 0);
  sent = JSON.stringify(seen);
  assert.ok(sent.includes("Limit a number") && !sent.includes("SECRET") && !sent.includes("first hint"));
  await assert.rejects(tutor.simplify({ readme }, 9), /hint/);
});
