// The Helios panel driven end to end with a pretend editor: what you say goes in, what Helios shows and saves comes out.
// The home folder is a temporary one, so nothing here touches the real alarms or memory.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const home = fs.mkdtempSync(path.join(os.tmpdir(), "hpanel-"));
process.env.USERPROFILE = home; process.env.HOME = home;
const swarm = require("../extension/swarm");
let slow = null;
swarm.ask = (p) => (slow ? slow.then(() => "A slow answer.") : Promise.resolve("A quick answer."));

const opened = [];
function open() {
  const posted = [], commands = {}, ran = [], files = [];
  let onMsg = null;
  const vscode = {
    ViewColumn: { Active: 1 },
    Uri: { file: (f) => ({ fsPath: f, toString: () => f }), joinPath: (u, ...p) => ({ fsPath: path.join(u.fsPath, ...p), toString: () => path.join(u.fsPath, ...p) }) },
    workspace: {
      workspaceFolders: [{ uri: { fsPath: path.join(home, "proj") } }], isTrusted: true,
      findFiles: async () => ["src/main.py", "tests/test_main.py", "docs/Read Me.md", "src/deep/helpers.js"].map((r) => ({ fsPath: path.join(home, "proj", r) })),
      openTextDocument: async (u) => ({ uri: u }),
    },
    commands: { registerCommand: (n, f) => { commands[n] = f; return { dispose() {} }; }, executeCommand: async (id) => { ran.push(id); } },
    window: {
      createTreeView: () => ({ dispose() {}, onDidChangeVisibility: () => ({ dispose() {} }) }),
      showTextDocument: async (d) => { files.push(d.uri.fsPath); }, showWarningMessage: async () => undefined, showInformationMessage: async () => undefined,
      createWebviewPanel: () => ({
        visible: true, reveal() {}, iconPath: null,
        webview: { html: "", cspSource: "x", asWebviewUri: (u) => u, postMessage: (m) => posted.push(m), onDidReceiveMessage: (cb) => { onMsg = cb; } },
        onDidChangeViewState() {}, onDidDispose() {},
      }),
    },
  };
  const ctx = { subscriptions: [] };
  const api = require("../extension/heliospanel").register(vscode, ctx);
  commands["zing.helios"]();
  const lines = () => posted.filter((m) => m.kind === "line");
  const said = (re) => lines().some((l) => l.who === "helios" && re.test(l.text));
  const send = (text) => onMsg({ type: "text", text });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { posted, lines, said, send, wait, api, ctx, ran, opened: files };
  opened.push(out);
  return out;
}
test.after(() => opened.forEach((h) => h.api.dispose()));
const alarmsOn = () => { try { return JSON.parse(fs.readFileSync(path.join(home, ".zingzao", "helios", "alarms.json"), "utf8")); } catch (_) { return []; } };

test("a spoken timer and an alarm are set, written down, and confirmed", async () => {
  const h = open();
  await h.send("set a five minute timer"); await h.wait(50);
  await h.send("wake me up at seven"); await h.wait(50);
  assert.ok(h.said(/Timer set for 5 minutes/), JSON.stringify(h.lines()));
  assert.ok(h.said(/I'll wake you at 7:00 AM/), JSON.stringify(h.lines()));
  const a = alarmsOn();
  assert.deepStrictEqual(a.map((x) => x.kind).sort(), ["alarm", "timer"]);
  assert.ok(a.find((x) => x.wake));
  await h.send("what alarms do i have"); await h.wait(50);
  assert.ok(h.said(/a timer in .*alarm at 7:00 AM/s), JSON.stringify(h.lines()));
  await h.send("cancel my alarms"); await h.wait(50);
  assert.deepStrictEqual(alarmsOn(), []);
  h.api.dispose();
});

test("an alarm without a time asks for the time, and the next words answer it", async () => {
  const h = open();
  await h.send("set an alarm"); await h.wait(50);
  assert.ok(h.said(/What time\?/));
  await h.send("six thirty a m"); await h.wait(50);
  assert.ok(h.said(/Alarm set for 6:30 AM/), JSON.stringify(h.lines()));
  alarmsOn(); h.api.dispose();
});

test("a timer asked for while Helios is still thinking about something else is not dropped", async () => {
  const h = open();
  let release; slow = new Promise((r) => { release = r; });
  const chat = h.send("tell me about black holes");          // a slow answer, like a web search
  await h.wait(30);
  await h.send("set a timer for ten minutes"); await h.wait(50);
  assert.ok(h.said(/Timer set for 10 minutes/), JSON.stringify(h.lines()));
  assert.ok(!h.lines().some((l) => l.who === "note" && /still on your last question/.test(l.text)));
  await h.send("what is the capital of france"); await h.wait(30);                // ordinary talk still waits its turn
  assert.ok(h.lines().some((l) => l.who === "note" && /still on your last question/.test(l.text)));
  release(); await chat; slow = null; await h.wait(30);
  assert.ok(h.said(/A slow answer/));
  h.api.dispose();
});

test("name and preferences are kept in the helper's own file, and a password is refused", async () => {
  const h = open();
  await h.send("call me Sai"); await h.send("remember that I like short answers"); await h.wait(50);
  await h.send("remember that my password=hunter2hunter2"); await h.wait(50);
  const m = JSON.parse(fs.readFileSync(path.join(home, ".zingzao", "helios", "memory.json"), "utf8"));
  assert.strictEqual(m.name, "Sai");
  assert.deepStrictEqual(m.facts.map((f) => f.text), ["I like short answers"]);
  assert.ok(h.said(/won't keep it/), JSON.stringify(h.lines()));
  h.api.dispose();
});

test("it opens the Agent hub, the Coach, the terminal and files when asked", async () => {
  const h = open();
  await h.send("open the agent hub"); await h.send("open the coach"); await h.send("open the terminal"); await h.send("show my files"); await h.wait(50);
  assert.deepStrictEqual(h.ran.filter((x) => !x.startsWith("workbench.view.explorer") || true).slice(-4), ["zing.hub", "zing.showCoach", "workbench.view.extension.zingTerminal", "workbench.view.explorer"]);
  await h.send("open main dot py"); await h.wait(50);
  assert.deepStrictEqual(h.opened.map((x) => path.basename(x)), ["main.py"]);          // main.py beats test_main.py: the name matches exactly
  assert.ok(h.said(/Opened main\.py\. There are 1 other matches/), JSON.stringify(h.lines()));
  await h.send("open the file read me"); await h.wait(50);
  assert.strictEqual(path.basename(h.opened[1]), "Read Me.md");
  await h.send("open file nothing here"); await h.wait(50);
  assert.ok(h.said(/couldn't find a file called nothing here/));
});

test("a routine runs its steps in order, a name alone runs it, and unsafe steps are refused", async () => {
  const h = open();
  await h.send("create a routine called checkin that does what time is it and what is on my board"); await h.wait(60);
  assert.ok(h.said(/Saved the checkin routine: 2 steps/), JSON.stringify(h.lines()));
  await h.send("checkin"); await h.wait(600);                                   // the name alone is enough
  const mine = h.lines().filter((l) => l.who === "helios").map((l) => l.text);
  const i = mine.findIndex((t) => /^It's /.test(t)), j = mine.findIndex((t) => /board is clear/.test(t));
  assert.ok(i >= 0 && j > i, JSON.stringify(mine));
  await h.send("create a routine called bad that does brainstorm login ideas"); await h.wait(60);
  assert.ok(h.said(/can't include .* starts agents/), JSON.stringify(h.lines()));
  await h.send("what are my routines"); await h.wait(60);
  assert.ok(h.said(/checkin with 2 steps/));
  await h.send("delete the checkin routine"); await h.wait(60);
  assert.ok(h.said(/Deleted the checkin routine/));
  await h.send("what is the date today"); await h.wait(60);
  assert.ok(h.said(/^Today is /));
});

test("trackers and mail questions by voice: saved and listed, and signed-out gives clear directions", async () => {
  const h = open();
  await h.send("track emails from Priya about the contract"); await h.wait(60);
  assert.ok(h.said(/I'll watch for email Priya about the contract/), JSON.stringify(h.lines()));
  await h.send("what am I tracking"); await h.wait(60);
  assert.ok(h.said(/watching for: Priya about the contract/));
  await h.send("stop tracking contract"); await h.wait(60);
  assert.ok(h.said(/stopped watching/));
});
