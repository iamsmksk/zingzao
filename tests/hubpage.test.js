const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");
const Module = require("module");

// The hub page is one big template literal: a stray \" in it silently becomes " and blanks every tab. Compile what is really emitted.
test("the hub page script that is actually emitted is valid JavaScript", () => {
  const load = Module._load; Module._load = function (r, ...a) { return r === "vscode" ? {} : load.call(this, r, ...a); };
  let html; try { html = require("../extension/hubpanel").page("nonce"); } finally { Module._load = load; }
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 1);
  scripts.forEach((s) => assert.doesNotThrow(() => new vm.Script(s), "emitted page script has a syntax error"));
});
