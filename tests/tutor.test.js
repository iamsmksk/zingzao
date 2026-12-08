const test = require("node:test");
const assert = require("node:assert");
const { parseJson } = require("../extension/tutor");
const { claudeArgs } = require("../extension/providers");

test("parseJson accepts fenced or surrounded JSON", () => {
  assert.deepStrictEqual(parseJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepStrictEqual(parseJson('Here it is: {"a":{"b":2}} done'), { a: { b: 2 } });
  assert.throws(() => parseJson("no json here"), /did not return/);
});

test("Claude is always started with no tools and no customisations", () => {
  const args = claudeArgs("sys");
  assert.strictEqual(args[args.indexOf("--tools") + 1], "");
  for (const flag of ["-p", "--safe-mode", "--strict-mcp-config", "--no-session-persistence"]) assert.ok(args.includes(flag));
});
