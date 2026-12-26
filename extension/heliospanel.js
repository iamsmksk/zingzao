// The Helios tab: a left-strip icon that opens the orb as a full editor tab, like the Terminal icon does.
// The microphone is only ever open while this tab is showing. Hide it or close it and the listening program ends.
// Alarms can only ring while ZingZao is open: when one is due the tab opens itself, so Helios can talk and hear "I'm up".
const path = require("path");
const helios = require("./helios");
const cmd = require("./helioscmd");
const alarms = require("./heliosalarms");
const swarm = require("./swarm");
const guard = require("./guard");
const memory = require("./heliosmemory");
const work = require("./helioswork");
const connect = require("./heliosconnect");

const REPEAT_MS = 45000;      // a ringing alarm repeats itself this often
const SNOOZE_MS = 9 * 60000;
const QUICK = ["mail-check", "calendar", "watch-list", "watch-stop", "watch-add", "time", "routine-list", "routine-add", "routine-delete", "open", "alarm", "timer", "need-time", "cancel", "list", "dismiss", "snooze", "end", "board", "task-add", "task-last", "remember", "call-me", "recall", "forget"];

function register(vscode, context) {
  const home = require("os").homedir();
  let panel = null, ears = null, history = [], busy = false, muted = false, setting = false, wanted = true;
  let pending = null;            // "alarm" or "timer": it asked "what time?" and is waiting for the answer
  let confirmAction = null;      // something that costs money or changes things, waiting for a spoken "yes": { text, run }
  let lastFound = "";            // what Helios last said, so "pass that to the brainstormers" has something to pass
  let brain = null;              // a brainstorm run Helios started and is watching: { id, timer }
  let ringing = null;            // { item, n, timer }: an alarm that is going off right now

  const root = () => ((vscode.workspace.workspaceFolders || [])[0] || {}).uri?.fsPath || null;
  const post = (m) => { try { if (panel) panel.webview.postMessage(m); } catch (_) {} };
  const nextText = () => {
    const n = alarms.next(home);
    if (!n) return "";
    const d = new Date(n.at);
    return (n.kind === "timer" ? "Timer " : "Alarm ") + cmd.clock(d) + (cmd.dayWord(n.at, new Date()) === "today" ? "" : " " + cmd.dayWord(n.at, new Date()));
  };
  const state = (mode, more = {}) => post({ kind: "state", mode, muted, project: root() ? path.basename(root()) : "no folder open", next: nextText(), ...more });
  // Everything Helios says goes on screen, into the short memory of this chat, and out loud when the voice is running.
  const say = (text, remember = true) => {
    const shown = helios.stripMoods(text);                       // the voice gets the mood tags, the screen and the chat memory do not
    post({ kind: "line", who: "helios", text: shown });
    if (remember) { history.push({ who: "helios", text: shown }); history = history.slice(-40); }
    if (ears && ears.running) ears.say(text);
  };
  const you = (text) => { history.push({ who: "you", text }); history = history.slice(-40); };

  // ---- the listening program
  function listen() {
    if (!panel || !panel.visible || ears) return;
    const st = helios.status(home);
    if (!st.ready) return state("off", { needSetup: true, hint: "Helios needs to be set up first." });
    wanted = true;
    ears = new helios.Ears(home, onHear);
    ears.start();
    state("idle");
  }
  function hush(why) {
    stopRinging();
    if (ears) { const e = ears; ears = null; e.stop(); }
    if (panel) state("off", { hint: why || "Click the orb to start listening" });
  }

  function onHear(e) {
    if (!panel) return;
    if (e.type === "ready") { if (ears && muted) ears.mute(true); state(muted ? "idle" : "listening"); setTimeout(() => { if (panel && !busy && ears && !ringing) state("idle"); }, 1400); }
    else if (e.type === "level") post({ kind: "level", v: e.v, who: e.who });
    else if (e.type === "wake") state("wake");
    else if (e.type === "idle") { if (!busy && !ringing) state("idle"); }
    else if (e.type === "follow") { if (ringing) return; if (e.on) state("listening", { hint: "I'm still listening. Say “that's all” when you're done." }); else if (!busy) state("idle"); }
    else if (e.type === "speaking") { if (e.on) state(ringing ? "alarm" : "speaking"); else if (!busy) state(ringing ? "alarm" : "idle"); }
    else if (e.type === "stop") { busy = false; stopRinging(); state("idle"); }
    else if (e.type === "heard") { handle(e.text, true); }
    else if (e.type === "hearing") post({ kind: "line", who: "note", text: "Sharper hearing is on." });
    else if (e.type === "error") { post({ kind: "line", who: "note", text: e.text }); if (e.fatal) hush(e.text); }
    else if (e.type === "closed") { if (ears) { ears = null; state("off", { hint: e.text ? "Listening stopped: " + e.text : "Click the orb to start listening" }); } }
  }

  // ---- alarms and timers
  const sayWhen = (item) => {
    const d = new Date(item.at), day = cmd.dayWord(item.at, new Date());
    return cmd.clock(d) + (day === "today" ? "" : day === "tomorrow" ? " tomorrow" : " on " + day);
  };
  function describe(list) {
    if (!list.length) return "Nothing is set.";
    const parts = list.slice(0, 5).map((x) => (x.kind === "timer" ? "a timer in " + cmd.speakDuration(Date.parse(x.at) - Date.now()) : "an alarm at " + sayWhen(x)) + (x.label ? " for " + x.label : ""));
    return "You have " + parts.join(", and ") + (list.length > 5 ? ", and " + (list.length - 5) + " more." : ".");
  }
  function stopRinging() {
    if (!ringing) return;
    clearTimeout(ringing.timer);
    ringing = null;
    if (ears) ears.send({ cmd: "follow", on: false });
  }
  function words(item) {
    const at = new Date(item.at);
    if (item.wake) return "Good morning. It's " + cmd.clock(new Date()) + ", time to get up.";
    if (item.kind === "timer") return item.len ? "Your " + cmd.speakDuration(item.len) + " timer is up." : "Your timer is up.";
    return item.label ? "Reminder: " + item.label + "." : "It's " + cmd.clock(at) + ". Your alarm is going off.";
  }
  function ringAgain() {
    if (!ringing) return;
    const max = ringing.item.wake ? 8 : 2;
    if (ringing.n >= max) { say("I'll leave it there. I'm here when you need me.", false); stopRinging(); return; }
    ringing.n++;
    say(ringing.item.wake ? "Still with me? Say “I'm up” to stop, or “snooze” for nine more minutes." : "Just a reminder. Say “stop” when you've got it.", false);
    ringing.timer = setTimeout(ringAgain, REPEAT_MS);
  }
  // The alarm needs the tab open and the voice running. If it is not, open it, and wait a few seconds for the voice to be ready.
  async function ring(item) {
    if (ringing) stopRinging();
    wanted = true;                 // an alarm is wanted even after the stop key
    open();
    for (let i = 0; i < 60 && !(ears && ears.running); i++) {
      if (i === 2 && panel && panel.visible) listen();
      await new Promise((r) => setTimeout(r, 250));
    }
    ringing = { item, n: 1, timer: null };
    state("alarm", { hint: "Say “I'm up” to stop, or “snooze”." });
    const text = words(item);
    say(text, true);
    if (!(ears && ears.running)) vscode.window.showWarningMessage("ZingZao Helios: " + text, "Dismiss").then(() => stopRinging());
    else ears.send({ cmd: "follow", on: true, seconds: 180 });
    ringing.timer = setTimeout(ringAgain, REPEAT_MS);
  }
  function tick() {
    let d;
    try { d = alarms.due(home); } catch (_) { return; }
    if (d.missed.length && panel) say("I missed " + (d.missed.length === 1 ? "an alarm" : d.missed.length + " alarms") + " while ZingZao was closed: " + d.missed.map((x) => sayWhen(x)).join(", ") + ".", false);
    if (d.ring.length) { ring(d.ring[0]).catch(() => {}); d.ring.slice(1).forEach((x) => alarms.snooze(home, x, 60000)); }
    if (panel && (d.ring.length || d.missed.length)) state(ringing ? "alarm" : ears ? "idle" : "off");
  }
  const clock = setInterval(tick, 2000);
  context.subscriptions.push({ dispose: () => clearInterval(clock) });

  // ---- a turn of conversation. Nothing here is written to the trail, except an explicit "save this".
  async function handle(text, spoken) {
    text = String(text || "").trim();
    if (!text || !panel) return;
    // A slow answer (a web search can take half a minute) must not swallow "set a timer". Quick commands go straight through.
    const wasBusy = busy;
    if (wasBusy && !QUICK.includes(cmd.parse(guard.scrub(text).text, new Date()).kind)) return post({ kind: "line", who: "note", text: "One moment, I'm still on your last question." });
    busy = true;
    post({ kind: "line", who: "you", text });
    const g = guard.scrub(text);
    try {
      let c = cmd.parse(g.text, new Date());
      // Saying just the name of a routine runs it.
      if (c.kind === "chat" && memory.getRoutine(home, g.text)) c = { kind: "routine-run", name: g.text };
      if (pending && (c.kind === "chat" || c.kind === "need-time")) c = cmd.parse("set a " + pending + " for " + g.text, new Date());
      pending = null;
      if (c.kind === "alarm" || c.kind === "timer") {
        const item = alarms.add(home, { at: c.at, kind: c.kind, label: c.label, wake: c.wake, len: c.kind === "timer" ? c.ms : 0 });
        you(g.text);
        state("idle");
        return say(c.kind === "timer" ? "Timer set for " + cmd.speakDuration(c.ms) + "." : c.wake ? "Done. I'll wake you at " + sayWhen(item) + ". Keep ZingZao open and the computer awake, and I'll be here." : "Alarm set for " + sayWhen(item) + (item.label ? ", to " + item.label : "") + ".");
      }
      if (c.kind === "need-time") { pending = c.what; you(g.text); return say(c.what === "timer" ? "How long should I make it?" : "What time?"); }
      if (c.kind === "cancel") { you(g.text); const n = alarms.cancel(home); state("idle"); return say(n ? "Cleared. " + n + (n === 1 ? " thing" : " things") + " cancelled." : "There was nothing set."); }
      if (c.kind === "list") { you(g.text); return say(describe(alarms.list(home))); }
      if (c.kind === "dismiss" || c.kind === "snooze") {
        you(g.text);
        if (!ringing) return say(c.kind === "dismiss" ? "Nothing is ringing right now." : "Nothing to snooze.");
        const was = ringing.item;
        stopRinging();
        if (c.kind === "snooze") { alarms.snooze(home, was, c.ms || SNOOZE_MS); return say("Okay, " + cmd.speakDuration(c.ms || SNOOZE_MS) + " more."); }
        state("idle");
        return say(was.wake ? "Good morning. Shall I give you the briefing?" : "Okay.");
      }
      if (c.kind === "end") { you(g.text); stopRinging(); if (ears) ears.send({ cmd: "follow", on: false }); state("idle"); return say("Anytime. I'm right here."); }
      if (c.kind === "briefing") stopRinging();

      // A spoken "yes" only means something right after Helios asked. Anything else drops the question.
      if (confirmAction && (c.kind === "yes" || c.kind === "no")) {
        const a = confirmAction; confirmAction = null; you(g.text);
        if (c.kind === "no") return say("Okay, leaving it.");
        return await a.run();
      }
      confirmAction = null;
      if (c.kind === "yes" || c.kind === "no") c = { kind: "chat" };

      // ---- the time and date: answered here, no model needed
      if (c.kind === "time") { you(g.text); const d = new Date(); return say(c.what === "time" ? "It's " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + "." : "Today is " + d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }) + "."); }

      // ---- email (read-only) and calendar, through your own Claude connectors
      if (c.kind === "mail-check") {
        you(g.text); state("thinking");
        try {
          const list = await connect.findMail(c.what || "unread emails in the inbox", "");
          state("idle");
          return say(list.length ? connect.speakMail(list) : (c.what ? "Nothing matching that." : "No new email."));
        } catch (e) { state("idle"); return say(mailError(e, "Gmail")); }
      }
      if (c.kind === "calendar") {
        you(g.text); state("thinking");
        try {
          const list = await connect.events(c.when === "next" ? "the next 7 days" : c.when);
          state("idle");
          if (c.when === "next") { const n = list.find((e) => !/T\d/.test(e.start) || new Date(e.start) > new Date()); return say(n ? "Your next one is " + n.title + (/T\d/.test(n.start) ? " at " + new Date(n.start).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "") + "." : "Nothing coming up in the next week."); }
          return say(connect.speakEvents(list, c.when === "today" ? "today" : c.when === "tomorrow" ? "tomorrow" : "in the next seven days"));
        } catch (e) { state("idle"); return say(mailError(e, "Google Calendar")); }
      }
      if (c.kind === "watch-add") {
        you(g.text);
        let r; try { r = memory.addWatcher(home, c.what); } catch (e) { return say(e.message); }
        const st = connect.peek();
        return say((r.dup ? "I'm already watching for that. " : "Okay, I'll watch for email " + r.watcher.what + " and tell you when it arrives. ") + "I check every twenty minutes while Helios is open." + (st && !st.gmail.connected ? " Gmail isn't connected yet though: in Claude Code, type slash mcp and sign in to Gmail." : ""));
      }
      if (c.kind === "watch-list") { you(g.text); const l = memory.load(home).watchers; return say(l.length ? "I'm watching for: " + l.map((x) => x.what).join("; ") + "." : "I'm not tracking any email yet. Say, track emails from someone."); }
      if (c.kind === "watch-stop") { you(g.text); return say(memory.removeWatcher(home, c.what) ? "Okay, I've stopped watching for that." : "I'm not watching for anything like that."); }

      // ---- routines: a name you say that runs a few things in order
      if (c.kind === "routine-add") {
        you(g.text);
        const bad = routineProblem(c.steps);
        if (bad) return say(bad);
        const r = memory.addRoutine(home, c.name, c.steps);
        return say((r.replaced ? "Updated" : "Saved") + " the " + r.routine.name + " routine: " + r.routine.steps.length + (r.routine.steps.length === 1 ? " step" : " steps") + ". Say run my " + r.routine.name + " routine, or just " + r.routine.name + ".");
      }
      if (c.kind === "routine-list") { you(g.text); const l = memory.load(home).routines; return say(l.length ? "You have " + l.map((r) => r.name + " with " + r.steps.length + (r.steps.length === 1 ? " step" : " steps")).join(", and ") + "." : "No routines yet. Say, create a routine called morning that does, and then the things you want."); }
      if (c.kind === "routine-delete") { you(g.text); return say(memory.deleteRoutine(home, c.name) ? "Deleted the " + c.name + " routine." : "I don't have a routine called " + c.name + "."); }
      if (c.kind === "routine-run") {
        you(g.text);
        const r = memory.getRoutine(home, c.name);
        if (!r) return say("I don't have a routine called " + c.name + ".");
        const bad = routineProblem(r.steps);
        if (bad) return say(bad);
        say("Running your " + r.name + " routine.");
        setImmediate(() => runRoutine(r));
        return;
      }

      // ---- me: name and preferences
      if (c.kind === "call-me") { you(g.text); const n = memory.setName(home, c.name); return say("Nice to meet you, " + n + ". I'll remember that."); }
      if (c.kind === "remember" && g.count) { you("(hidden)"); return say("That looked like a password or key, so I won't keep it."); }
      if (c.kind === "remember") { you(g.text); const r = memory.remember(home, c.text); return say(r.dup ? "I already have that one." : "Got it. I'll keep that in mind."); }
      if (c.kind === "recall") { you(g.text); return say(memory.describe(home)); }
      if (c.kind === "forget") { you(g.text); const n = memory.forget(home, c.what); return say(n ? "Forgotten." : "I don't have anything like that."); }

      // ---- opening things
      if (c.kind === "open") { you(g.text); return say(await openThing(c)); }

      // ---- the project: the board, tasks, and the agents
      if (c.kind === "board") { you(g.text); return say(work.board(root())); }
      if (c.kind === "task-add" || c.kind === "task-last") {
        you(g.text);
        const title = c.kind === "task-add" ? c.title : firstSentence(lastFound);
        if (!title) return say("I don't have anything to turn into a task yet. Tell me what it should say.");
        const t = work.addTask(root(), title);
        return say(t.dup ? "That's already on the board: " + t.title + "." : "Added to the board: " + t.title + ".");
      }
      if (c.kind === "brainstorm" || c.kind === "research-brainstorm") {
        you(g.text);
        if (!root()) return say("Open a project folder first. The brainstormers work inside your project.");
        if (vscode.workspace.isTrusted === false) return say("Trust this folder first, then I can start agents in it.");
        let topic = c.topic || "", found = lastFound;
        if (c.kind === "research-brainstorm") {
          state("thinking");
          found = await helios.reply(root(), history, "Research this on the web and tell me what you find, in a few sentences: " + topic, { ask: (p, o) => swarm.ask(p, {}, o) }, new Date(), "chat", memory.forPrompt(home));
          lastFound = found; history.push({ who: "helios", text: found }); history = history.slice(-40);
          post({ kind: "line", who: "helios", text: found });
        }
        if (!topic && !found) return say("What should they brainstorm? Tell me a topic, or ask me something first and I'll pass on what I find.");
        const about = topic || firstSentence(found);
        const ask = "Shall I put three brainstorm agents on " + about + "? It uses your Claude plan, about three calls, and nothing in your files changes. Say yes to start.";
        confirmAction = { run: () => startBrainstorm(topic, found) };
        return say(ask);
      }

      const it = helios.intent(g.text);
      if (it.kind === "save") {
        const saved = helios.save(root(), history, it.what);
        you(g.text);
        return say("Done. I saved it to your trail as " + saved.id + ".");
      }
      state("thinking");
      let about = memory.forPrompt(home);
      if (c.kind === "briefing" && connect.peek() && connect.peek().calendar.connected) {
        try { about += "\nToday's calendar (mention it briefly): " + connect.speakEvents(await connect.events("today"), "today"); } catch (_) {}
      }
      const out = await helios.reply(root(), history, c.kind === "briefing" ? "Good morning, Helios." : g.text, { ask: (p, o) => swarm.ask(p, {}, o) }, new Date(), c.kind === "briefing" ? "briefing" : "chat", about);
      you(g.text);
      state("idle");
      lastFound = out;
      say(out);
    } catch (e) {
      state("idle");
      const msg = String((e && e.message) || e);
      post({ kind: "line", who: "note", text: msg });
      if (ears && ears.running) ears.say(/set up langgraph/i.test(msg) ? "I need the agent engine set up first. Open the Agent swarm tab and press Set up LangGraph." : /passed|already|lot of alarms/i.test(msg) ? msg : "Sorry, I couldn't manage that just now.");
    } finally { busy = wasBusy; }
  }

  // "Open the agent hub", "open the coach", "open main dot py". Files are found by name in the open folder; the closest short name wins.
  async function openThing(c) {
    const run = (id) => vscode.commands.executeCommand(id);
    try {
      if (c.what === "hub") { await run("zing.hub"); return "Opening the Agent hub."; }
      if (c.what === "coach") { await run("zing.showCoach"); return "Here's the Coach."; }
      if (c.what === "lessons") { await run("zing.openLessons"); return "Opening your lessons."; }
      if (c.what === "terminal") { await run("workbench.view.extension.zingTerminal"); return "Opening the terminal."; }
      if (c.what === "explorer") { await run("workbench.view.explorer"); return "Here are your files."; }
      if (c.what === "file") {
        if (!root()) return "Open a project folder first, then I can find files in it.";
        const want = c.name.toLowerCase().replace(/[^a-z0-9._/-]+/g, " ").trim(), squash = want.replace(/[ _-]+/g, "");
        const all = await vscode.workspace.findFiles("**/*", "**/{node_modules,.git,.zing,.venv,venv,__pycache__,dist,build}/**", 4000);
        const rel = (u) => path.relative(root(), u.fsPath).split(path.sep).join("/");
        const norm = (s) => s.toLowerCase().replace(/[ _-]+/g, "");
        const hits = all.map((u) => ({ u, r: rel(u), b: norm(path.basename(u.fsPath)) })).filter((x) => x.b === squash || x.b.startsWith(squash) || x.b.includes(squash) || norm(x.r).includes(squash))
          .sort((a, b) => (b.b === squash) - (a.b === squash) || (b.b.startsWith(squash)) - (a.b.startsWith(squash)) || a.r.length - b.r.length);
        if (!hits.length) return "I couldn't find a file called " + c.name + " in this folder.";
        const doc = await vscode.workspace.openTextDocument(hits[0].u);
        await vscode.window.showTextDocument(doc, { preview: false });
        return "Opened " + path.basename(hits[0].r) + (hits.length > 1 ? ". There are " + (hits.length - 1) + " other matches too; tell me if you meant a different one." : ".");
      }
    } catch (e) { return "I couldn't open that: " + String((e && e.message) || e).slice(0, 120); }
    return "I'm not sure what to open.";
  }

  // A routine can only hold things that are safe to repeat unasked. Anything that starts agents, removes things or needs your answer is left out.
  const NOT_IN_ROUTINES = { brainstorm: "starts agents, which needs your yes", "research-brainstorm": "starts agents, which needs your yes", cancel: "removes alarms", forget: "forgets things", remember: "changes my memory", "call-me": "changes my memory", "need-time": "is missing a time", end: "ends the conversation", dismiss: "needs an alarm to be ringing", snooze: "needs an alarm to be ringing", yes: "needs a question first", no: "needs a question first", "task-last": "needs something to refer to", "routine-add": "is another routine", "routine-run": "is another routine", "routine-delete": "is another routine", "routine-list": "is another routine" };
  function routineProblem(steps) {
    for (const s of steps) {
      const k = cmd.parse(guard.scrub(s).text, new Date()).kind;
      if (NOT_IN_ROUTINES[k]) return "A routine can't include “" + s + "” because that " + NOT_IN_ROUTINES[k] + ".";
    }
    return "";
  }
  let routineStop = false, lastWatch = 0, mailPausedUntil = 0;
  const mailError = (e, what) => (e && e.notConnected ? e.message : "I couldn't reach " + what + " just now. " + String((e && e.message) || "").slice(0, 100));

  // Every twenty minutes while the panel is open: look for new mail each tracker waits for, and say only what is new.
  async function checkWatchers() {
    const list = memory.load(home).watchers;
    if (!list.length || !panel || Date.now() < mailPausedUntil) return;
    for (const w of list) {
      try {
        const found = await connect.findMail(w.what, w.since);
        const fresh = found.filter((m) => !w.seen.includes(m.id));
        memory.markWatcher(home, w.id, fresh.map((m) => m.id));
        if (fresh.length && panel) say(connect.speakMail(fresh, "New email for " + w.what + ". "));
      } catch (e) {
        if (e && e.notConnected) mailPausedUntil = Date.now() + 3600000;
        return;
      }
    }
  }
  const watchClock = setInterval(() => { if (Date.now() - lastWatch >= 20 * 60000 && !busy) { lastWatch = Date.now(); checkWatchers().catch(() => {}); } }, 60000);
  context.subscriptions.push({ dispose: () => clearInterval(watchClock) });

  async function runRoutine(r) {
    routineStop = false;
    for (const step of r.steps) {
      if (routineStop || !panel) break;
      for (let i = 0; busy && i < 600; i++) await new Promise((x) => setTimeout(x, 200));
      await handle(step, false);
    }
  }

  const firstSentence = (t) => String(t || "").replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s/)[0].slice(0, 120);

  // The brainstorm is started only after a spoken "yes". Helios then watches it and speaks up when it's done.
  function startBrainstorm(topic, found) {
    const started = work.startBrainstorm(root(), topic, found, { home });
    if (started.hiddenNote) post({ kind: "line", who: "note", text: started.hiddenNote });
    if (brain) clearInterval(brain.timer);
    const id = started.id;
    brain = { id, timer: setInterval(async () => {
      let out;
      try { out = await work.finish(root(), id, (p) => swarm.ask(p, {}, { model: "haiku" }), { home }); } catch (_) { return; }
      if (!out.done) return;
      clearInterval(brain.timer); brain = null;
      lastFound = out.say;
      if (panel) { say(out.say + (out.saved ? " I saved the full list as " + out.saved + "." : "")); state("idle"); }
    }, 5000) };
    context.subscriptions.push({ dispose: () => { if (brain) clearInterval(brain.timer); } });
    state("idle");
    say("Started. They're thinking now. I'll tell you when they're done, and you can keep talking to me meanwhile.");
  }

  async function setUp() {
    if (setting) return;
    const ok = await vscode.window.showWarningMessage("Set up Helios?", {
      modal: true,
      detail: "This creates a private Python folder at .zingzao/helios-venv in your home folder and installs vosk, sounddevice, numpy and piper-tts into it with pip. It then downloads the speech model (about " + helios.VOSK.mb + " MB, from alphacephei.com) and Helios's voice (about " + helios.VOICES[0].mb + " MB, from huggingface.co). It also installs faster-whisper and downloads the Whisper small model (about " + helios.WHISPER.mb + " MB, from huggingface.co): a second listener that re-reads each sentence you say to Helios, so it understands you more accurately. It adds a short wait and uses more memory.\n\nListening happens on this computer, only while the Helios tab is showing. Nothing else on your computer is changed.",
    }, "Set up");
    if (ok !== "Set up") return;
    setting = true;
    state("off", { needSetup: true, busy: true, progress: "Starting…" });
    try {
      await helios.setup(home, (s) => state("off", { needSetup: true, busy: true, progress: s + "…" }));
      state("off", { needSetup: false, progress: "" });
      listen();
    } catch (e) {
      state("off", { needSetup: true, busy: false, progress: "That did not work: " + String(e.message || e).slice(0, 220) });
    } finally { setting = false; }
  }

  // ---- the tab
  function open() {
    if (panel) { panel.reveal(); return; }
    const media = vscode.Uri.file(path.join(__dirname, "media", "helios"));
    panel = vscode.window.createWebviewPanel("zingHelios", "Helios", vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
    panel.iconPath = vscode.Uri.file(path.join(__dirname, "media", "helios.svg"));
    const u = (f) => panel.webview.asWebviewUri(vscode.Uri.joinPath(media, f)).toString();
    const nonce = require("crypto").randomBytes(16).toString("hex");
    panel.webview.html = helios.pageHtml(panel.webview.cspSource, u("helios.css"), u("helios.js"), nonce);
    panel.onDidChangeViewState(() => { if (panel.visible) { if (wanted) listen(); } else hush("Paused while this tab is hidden"); });
    panel.onDidDispose(() => { stopRinging(); if (brain) { clearInterval(brain.timer); brain = null; } confirmAction = null; lastFound = ""; if (ears) { const e = ears; ears = null; e.stop(); } panel = null; history = []; busy = false; pending = null; });
    panel.webview.onDidReceiveMessage((m) => {
      if (!m || typeof m !== "object") return;
      if (m.type === "ready") { state("off"); listen(); }
      else if (m.type === "text" && typeof m.text === "string") { handle(m.text.slice(0, 1500), false); }
      else if (m.type === "mute") { muted = m.on === true; if (ears) ears.mute(muted); state(muted ? "idle" : "listening"); }
      else if (m.type === "quiet") { routineStop = true; stopRinging(); if (ears) ears.stopSpeaking(); state("idle"); }
      else if (m.type === "setup") setUp();
      else if (m.type === "listen") { wanted = true; listen(); }
    });
  }

  // The Terminal icon's trick: the left strip can only open views, so the view is empty. When it appears, open the tab.
  const view = vscode.window.createTreeView("zing.helios", { treeDataProvider: { getChildren: () => [], getTreeItem: (x) => x } });
  context.subscriptions.push(view, view.onDidChangeVisibility(async (e) => {
    if (!e.visible) return;
    await vscode.commands.executeCommand("workbench.view.explorer");
    open();
  }));
  context.subscriptions.push(vscode.commands.registerCommand("zing.helios", open));

  // The stop key and closing the window: the microphone goes off and the voice goes quiet. Alarms stay set.
  return { stopAll() { routineStop = true; wanted = false; stopRinging(); if (ears) ears.stopSpeaking(); hush("Stopped. Click the orb to start listening again."); }, dispose() { clearInterval(clock); clearInterval(watchClock); if (ears) ears.stop(); } };
}

module.exports = { register };
