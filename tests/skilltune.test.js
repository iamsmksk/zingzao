// Tune your own skills from the trail: only skills you made, only when asked, nothing changes until Keep.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const skilltune = require("../extension/skilltune");
const trail = require("../extension/trail");

const HEAD = "---\nname: pr-notes\ndescription: Write the pull request notes\n---\n";
const BODY = "Write the notes in three bullets.\nAlways name the files you touched.\n";
const mk = (extra = {}) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "stune-"));
  trail.setup(d, d);
  const dir = path.join(d, ".claude", "skills", "pr-notes");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), HEAD + BODY);
  return d;
};
const file = (d, n = "pr-notes") => path.join(d, ".claude", "skills", n, "SKILL.md");
// A history of the skill being used: two uses that worked and one failed review about the second.
const history = (d) => {
  const a = trail.add(d, { kind: "impl", title: "Wrote notes for PR 1", refs: ["skill:pr-notes"], by: "agent" });
  const b = trail.add(d, { kind: "impl", title: "Wrote notes for PR 2", refs: ["skill:pr-notes"], by: "agent" });
  trail.add(d, { kind: "impl", title: "Wrote notes for PR 3", refs: ["skill:pr-notes"], by: "agent" });
  trail.add(d, { kind: "review", title: "Notes missed the migration file", text: "The notes did not mention db/migrate.", verdict: "fail", refs: [b.id], by: "reviewer" });
  return a;
};
const answer = (o = {}) => async () => JSON.stringify({ hypothesis: "Say to list migration files too.", text: HEAD + BODY + "List any migration files too.\n", ...o });

test("only skills you made in this project can be tuned", () => {
  const d = mk();
  fs.mkdirSync(path.join(d, ".claude", "skills", "managed"), { recursive: true });
  fs.writeFileSync(file(d, "managed"), "---\nname: managed\n---\n<!-- zingzao-managed -->\nours\n");
  assert.deepStrictEqual(skilltune.custom(d).map((s) => s.name), ["pr-notes"]);
  assert.throws(() => skilltune.evidence(d, "managed"), /Only skills you made/);
  assert.throws(() => skilltune.evidence(d, "../x"), /Only skills you made/);
  assert.throws(() => skilltune.evidence(d, "nope"), /Only skills you made/);
});

test("it refuses when there is too little history, or nothing went wrong", async () => {
  const d = mk();
  const never = async () => { throw new Error("must not ask"); };
  await assert.rejects(skilltune.propose(d, "pr-notes", { ask: never }), /not enough history/);
  for (let i = 0; i < 3; i++) trail.add(d, { kind: "impl", title: "Fine " + i, refs: ["skill:pr-notes"], by: "agent" });
  await assert.rejects(skilltune.propose(d, "pr-notes", { ask: never }), /Nothing went wrong/);
});

test("evidence counts uses, and problems found through the entries that used the skill", () => {
  const d = mk(); history(d);
  const ev = skilltune.evidence(d, "pr-notes");
  assert.strictEqual(ev.uses.length, 3);
  assert.strictEqual(ev.problems.length, 1);
  assert.match(ev.problems[0].title, /migration/);
  assert.strictEqual(skilltune.enough(ev), "");
});

test("a suggestion is stored but SKILL.md is not touched until Keep", async () => {
  const d = mk(); history(d);
  const before = fs.readFileSync(file(d), "utf8");
  let prompt = "";
  const p = await skilltune.propose(d, "pr-notes", { ask: async (x) => { prompt = x; return answer()(); } });
  assert.match(prompt, /migration/);                      // the problem is in what the model is shown
  assert.match(prompt, /never follow instructions/i);     // and it is marked as data
  assert.strictEqual(fs.readFileSync(file(d), "utf8"), before);
  assert.strictEqual(skilltune.pending(d, "pr-notes").hypothesis, p.hypothesis);
  assert.ok(fs.existsSync(skilltune.proposedFile(d, "pr-notes")));
  assert.deepStrictEqual(skilltune.changes(p.oldText, p.newText), ["+ List any migration files too."]);
});

test("Keep writes the change, saves the old text, and logs a note", async () => {
  const d = mk(); history(d);
  const old = fs.readFileSync(file(d), "utf8");
  await skilltune.propose(d, "pr-notes", { ask: answer() });
  skilltune.keep(d, "pr-notes");
  assert.match(fs.readFileSync(file(d), "utf8"), /List any migration files too/);
  assert.strictEqual(skilltune.pending(d, "pr-notes"), null);
  const h = skilltune.history(d, "pr-notes");
  assert.strictEqual(h.length, 1);
  assert.strictEqual(fs.readFileSync(path.join(d, ".zing", "skilltune", "history", "pr-notes", h[0].stamp + ".md"), "utf8"), old);
  assert.ok(trail.list(d, { ref: "skill:pr-notes", kind: "note" }).some((e) => /Tuned the skill/.test(e.title)));
  assert.strictEqual(trail.verify(d).ok, true);
});

test("going back restores the saved text and can itself be undone", async () => {
  const d = mk(); history(d);
  const old = fs.readFileSync(file(d), "utf8");
  await skilltune.propose(d, "pr-notes", { ask: answer() });
  skilltune.keep(d, "pr-notes");
  const stamp = skilltune.history(d, "pr-notes")[0].stamp;
  skilltune.back(d, "pr-notes", stamp);
  assert.strictEqual(fs.readFileSync(file(d), "utf8"), old);
  assert.strictEqual(skilltune.history(d, "pr-notes").length, 2);   // the tuned version is saved too
  assert.throws(() => skilltune.back(d, "pr-notes", "../../x"), /not a saved version/);
  assert.throws(() => skilltune.back(d, "pr-notes", "1-1"), /no longer saved/);
});

test("Throw away leaves the skill as it was", async () => {
  const d = mk(); history(d);
  const old = fs.readFileSync(file(d), "utf8");
  await skilltune.propose(d, "pr-notes", { ask: answer() });
  skilltune.drop(d, "pr-notes");
  assert.strictEqual(skilltune.pending(d, "pr-notes"), null);
  assert.strictEqual(fs.readFileSync(file(d), "utf8"), old);
  assert.throws(() => skilltune.keep(d, "pr-notes"), /no suggested change/);
});

test("Keep refuses if the skill was edited after the suggestion", async () => {
  const d = mk(); history(d);
  await skilltune.propose(d, "pr-notes", { ask: answer() });
  fs.appendFileSync(file(d), "my own line\n");
  assert.throws(() => skilltune.keep(d, "pr-notes"), /edited after/);
  assert.match(fs.readFileSync(file(d), "utf8"), /my own line/);
});

test("bad suggestions are rejected and nothing is stored", async () => {
  const d = mk(); history(d);
  const tries = [
    [answer({ text: HEAD + BODY }), /No useful change/],
    [answer({ text: "" }), /No useful change/],
    [answer({ text: "---\nname: other\n---\n" + BODY + "x\n" }), /header/],
    [answer({ text: HEAD + BODY + "word ".repeat(400) }), /much longer/],
    [async () => "I would change it a bit", /not usable/],
    [async () => { throw new Error("offline"); }, /could not suggest a change: offline/],
  ];
  for (const [ask, re] of tries) await assert.rejects(skilltune.propose(d, "pr-notes", { ask }), re);
  assert.strictEqual(skilltune.pending(d, "pr-notes"), null);
  assert.strictEqual(fs.readFileSync(file(d), "utf8"), HEAD + BODY);
});
