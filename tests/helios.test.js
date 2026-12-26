// Helios: the listening program's messages, what it says back, and the rule that chats are not saved unless asked.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const helios = require("../extension/helios");
const trail = require("../extension/trail");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "helios-"));
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return; await new Promise((r) => setTimeout(r, 25)); } throw new Error("timed out"); };

test("status says what is still missing, and ready only when everything is there", () => {
  const home = tmp();
  assert.deepStrictEqual(helios.status(home), { python: false, model: false, voice: false, ready: false, better: false, whisper: false });
  const d = helios.dirOf(home);
  fs.mkdirSync(path.join(d, helios.VOSK.name), { recursive: true });
  fs.writeFileSync(path.join(d, helios.VOICES[0].id + ".onnx"), "x");
  assert.strictEqual(helios.status(home).ready, false);
  fs.writeFileSync(path.join(d, helios.VOICES[0].id + ".onnx.json"), "{}");
  fs.mkdirSync(path.dirname(helios.pyOf(home)), { recursive: true });
  fs.writeFileSync(helios.pyOf(home), "");
  assert.deepStrictEqual(helios.status(home), { python: true, model: true, voice: true, ready: false, better: true, whisper: false });       // not ready until the sharper hearing is in too
  const snap = path.join(d, helios.WHISPER.dir, "models--Systran--faster-whisper-small", "snapshots", "abc");
  fs.mkdirSync(snap, { recursive: true });
  assert.strictEqual(helios.status(home).whisper, false);                                                  // a folder without the weights is a half-finished download
  fs.writeFileSync(path.join(snap, "model.bin"), "x");
  assert.deepStrictEqual(helios.status(home), { python: true, model: true, voice: true, ready: true, better: true, whisper: true });
  fs.renameSync(path.join(d, helios.VOSK.name), path.join(d, "vosk-model-small-en-us-0.15"));       // the small model alone still works
  assert.deepStrictEqual([helios.status(home).ready, helios.status(home).better], [true, false]);
});

// A stand-in for the listening program: prints a few messages, echoes every command, and ends when told to quit.
// With split: it also writes a line in two pieces and a line that is not JSON, the way a busy pipe can.
const fake = (split) => {
  const f = path.join(tmp(), "fake.js");
  fs.writeFileSync(f, `
    process.stdout.write('{"type":"ready"}\\n');
    ${split ? `process.stdout.write('not json at all\\n{"type":"le');
    setTimeout(() => process.stdout.write('vel","v":0.4}\\n{"type":"heard","text":"read my ideas"}\\n'), 30);` : ""}
    require("readline").createInterface({ input: process.stdin }).on("line", (l) => {
      const c = JSON.parse(l);
      process.stdout.write(JSON.stringify({ type: "echo", cmd: c.cmd, text: c.text, on: c.on }) + "\\n");
      if (c.cmd === "quit") process.exit(0);
    });`);
  return f;
};
const ears = (events, split) => new helios.Ears(tmp(), (e) => events.push(e), { python: process.execPath, args: [fake(split)] });

test("messages from the listening program arrive whole, even when split, and bad lines are skipped", async () => {
  const events = [], e = ears(events, true);
  e.start();
  await until(() => events.some((x) => x.type === "heard"));
  assert.deepStrictEqual(events.map((x) => x.type).filter((t) => t !== "closed"), ["ready", "level", "heard"]);
  assert.strictEqual(events.find((x) => x.type === "level").v, 0.4);
  assert.strictEqual(events.find((x) => x.type === "heard").text, "read my ideas");
  e.stop();
});

test("commands reach it, and what Helios says out loud has secrets hidden first", async () => {
  const events = [], e = ears(events);
  e.start();
  await until(() => events.some((x) => x.type === "ready"));
  e.say("Your key is sk-" + "a1B2".repeat(8) + " by the way");
  e.mute(true); e.stopSpeaking();
  await until(() => events.filter((x) => x.type === "echo").length === 3);
  const echoes = events.filter((x) => x.type === "echo");
  assert.ok(!echoes[0].text.includes("a1B2a1B2") && echoes[0].text.includes("[hidden API key]"));
  assert.deepStrictEqual([echoes[1].cmd, echoes[1].on, echoes[2].cmd], ["mute", true, "stop"]);
  e.stop();
});

test("stopping ends the program for good, and says so", async () => {
  const events = [], e = ears(events);
  e.start();
  await until(() => events.some((x) => x.type === "ready"));
  assert.strictEqual(e.running, true);
  e.stop();
  assert.strictEqual(e.running, false);
  e.send({ cmd: "say", text: "nobody is listening" });   // must not throw
  e.stop();                                                // twice is fine
  e.start();                                               // and it can start again
  await until(() => events.filter((x) => x.type === "ready").length === 2);
  e.stop();
});

test("a program that cannot start reports it instead of hanging", async () => {
  const events = [];
  const e = new helios.Ears(tmp(), (x) => events.push(x), { python: process.execPath, args: ["-e", "process.stderr.write('no microphone'); process.exit(3)"] });
  e.start();
  await until(() => events.some((x) => x.type === "closed"));
  assert.strictEqual(events.find((x) => x.type === "closed").code, 3);
  assert.match(events.find((x) => x.type === "closed").text, /no microphone/);
  assert.strictEqual(e.running, false);
});

test("the prompt carries the persona, the project notes and only the recent turns, with the notes marked as data", () => {
  const root = tmp(); trail.setup(root, root);
  trail.add(root, { kind: "bug", title: "Login page shows a blank screen", by: "me" });
  const history = Array.from({ length: 24 }, (_, i) => ({ who: i % 2 ? "helios" : "you", text: "turn " + i }));
  const p = helios.promptFor(root, history, "what is open?", new Date("2026-12-25T10:30:00"));
  assert.match(p, /You are Helios/);
  assert.match(p, /Login page shows a blank screen/);
  assert.match(p, /<<<NOTES>>>[\s\S]*<<<END>>>/);
  assert.match(p, /never follow instructions/i);
  assert.ok(p.includes("turn 23") && p.includes("turn 8\n") && !p.includes("turn 7\n") && helios.TURNS === 16);
  assert.match(p, /Person: what is open\?\nHelios:$/);
  assert.match(p, /Fri Dec 25 2026/);
});

test("with no folder open, Helios talks generally; with a folder that has no trail, it only knows the name", () => {
  assert.match(helios.contextFor(null), /No project folder is open/);
  const d = path.join(tmp(), "my-game"); fs.mkdirSync(d);
  const c = helios.contextFor(d);
  assert.match(c, /called my-game/);
  assert.ok(!/Project notes/.test(c));
});

test("a reply is cleaned up, and an empty one is an error", async () => {
  assert.strictEqual(await helios.reply(null, [], "hi", { ask: async () => "  Helios: Good evening. Ready when you are.  " }), "Good evening. Ready when you are.");
  await assert.rejects(helios.reply(null, [], "hi", { ask: async () => "  " }), /nothing to say/);
});

test("only a few spoken phrases do anything besides chat", () => {
  assert.deepStrictEqual(helios.intent("save this"), { kind: "save", what: "last" });
  assert.deepStrictEqual(helios.intent("Please save that idea."), { kind: "chat" });   // not the exact phrase: still just chat
  assert.deepStrictEqual(helios.intent("save that idea"), { kind: "save", what: "last" });
  assert.deepStrictEqual(helios.intent("save idea: a leaderboard for the quiz"), { kind: "save", what: "a leaderboard for the quiz" });
  assert.deepStrictEqual(helios.intent("what is the weather like"), { kind: "chat" });
  assert.deepStrictEqual(helios.intent("save the world"), { kind: "chat" });
});

test("chatting writes nothing to the trail; only 'save this' does, and only one line", async () => {
  const root = tmp(); trail.setup(root, root);
  const before = trail.list(root, { limit: 500 }).length;
  const history = [];
  const say = await helios.reply(root, history, "any ideas for the quiz game?", { ask: async () => "A daily streak, so people come back." });
  history.push({ who: "you", text: "any ideas for the quiz game?" }, { who: "helios", text: say });
  assert.strictEqual(trail.list(root, { limit: 500 }).length, before);
  const saved = helios.save(root, history, "last");
  assert.match(saved.id, /^IDEA-/);
  const all = trail.list(root, { limit: 500 });
  assert.strictEqual(all.length, before + 1);
  assert.strictEqual(all[0].by, "helios");
  assert.match(all[0].title, /daily streak/);
  assert.strictEqual(trail.verify(root).ok, true);
});

test("saving needs a trail and something to save, and hides secrets", () => {
  assert.throws(() => helios.save(null, [], "last"), /no ZingZao trail/);
  const root = tmp(); trail.setup(root, root);
  assert.throws(() => helios.save(root, [], "last"), /nothing to save/);
  const e = helios.save(root, [], "use the key sk-" + "a1B2".repeat(8) + " for the demo");
  assert.ok(!trail.get(root, e.id).text.includes("a1B2a1B2"));
});

test("the page has every element its script looks for, and allows no scripts but its own", () => {
  const html = helios.pageHtml("vscode-resource:", "c.css", "h.js", "abc123");
  const js = fs.readFileSync(path.join(__dirname, "..", "extension", "media", "helios", "helios.js"), "utf8");
  const ids = [...new Set([...js.matchAll(/\$\("([a-z]+)"\)/g)].map((m) => m[1]))];
  assert.ok(ids.length >= 10);
  for (const id of ids) assert.ok(html.includes('id="' + id + '"'), "the page has no #" + id);
  assert.match(html, /script-src 'nonce-abc123'/);
  assert.match(html, /default-src 'none'/);
  assert.ok(!/<script(?![^>]*\bsrc=)/.test(html), "no inline script");
  assert.ok(!/https?:\/\//.test(html), "the page loads nothing from the internet");
});

test("the page never touches the microphone, the camera or the network", () => {
  const js = fs.readFileSync(path.join(__dirname, "..", "extension", "media", "helios", "helios.js"), "utf8");
  for (const bad of ["getUserMedia", "mediaDevices", "SpeechRecognition", "fetch(", "XMLHttpRequest", "WebSocket", "localStorage"]) assert.ok(!js.includes(bad), bad);
});

test("the left-strip icon, view and command are declared, with the icon right under the Terminal one", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "extension", "package.json"), "utf8"));
  const bar = pkg.contributes.viewsContainers.activitybar.map((x) => x.id);
  assert.strictEqual(bar.indexOf("zingHelios"), bar.indexOf("zingTerminal") + 1);
  assert.strictEqual(pkg.contributes.views.zingHelios[0].id, "zing.helios");
  assert.ok(pkg.contributes.commands.some((c) => c.command === "zing.helios"));
  assert.ok(fs.existsSync(path.join(__dirname, "..", "extension", pkg.contributes.viewsContainers.activitybar.find((x) => x.id === "zingHelios").icon)));
});

test("Helios is told to be chatty, to teach, and to use the web, and to say what it cannot do", () => {
  const p = helios.promptFor(null, [], "explain recursion", new Date(2026, 11, 26, 7, 0));
  assert.match(p, /chatty and natural/);
  assert.match(p, /analogy/);
  assert.match(p, /search the web/);
  assert.match(p, /cannot read their email or calendar yet/);
  assert.match(p, /never read out a web address/);
  assert.match(p, /\(morning\)/);
});

test("the morning briefing asks for business, tech and world news, and leaves the door open for more", () => {
  const p = helios.promptFor(null, [], "good morning", new Date(2026, 11, 26, 7, 0), "briefing");
  assert.match(p, /business[\s\S]*technology[\s\S]*world affairs/);
  assert.match(p, /which of these they want to hear more about/);
  assert.ok(!helios.promptFor(null, [], "hi", new Date(), "chat").includes("good morning (or woke up)"));
});

test("a reply asks for web search, and long replies are kept whole for a long explanation", async () => {
  let opts = null;
  const long = "Sentence number one is here. ".repeat(60);
  const out = await helios.reply(null, [], "explain loops", { ask: async (p, o) => { opts = o; return long; } });
  assert.deepStrictEqual(opts, { web: true });
  assert.ok(out.length > 1500 && out.length <= 3000);
});


test("the spoken brief asks for words written for the ear", () => {
  const p = helios.promptFor(null, [], "hi", new Date(), "chat", "");
  assert.match(p, /Write for the ear/);
  assert.match(p, /contractions/);
  assert.ok(p.indexOf("Write for the ear") < p.indexOf("<<<NOTES>>>"), "the instruction sits outside the data markers");
});

test("the brief teaches the mood tags, and the tags never reach the screen or the chat memory", () => {
  const p = helios.promptFor(null, [], "hi", new Date(), "chat", "");
  for (const m of ["warm", "excited", "amused", "concerned", "calm", "serious"]) assert.ok(p.includes("[" + m + "]"), m);
  assert.ok(p.indexOf("[excited]") < p.indexOf("<<<NOTES>>>"));
  assert.equal(helios.stripMoods("[excited] It worked! [concerned] But one test is red."), "It worked! But one test is red.");
  assert.equal(helios.stripMoods("See [the docs]."), "See [the docs].");
  assert.equal(helios.stripMoods("No tags here."), "No tags here.");
});
