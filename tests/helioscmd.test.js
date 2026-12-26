// Helios turns spoken requests into alarms, timers and a few other actions. Numbers arrive as words from the speech model.
const test = require("node:test");
const assert = require("node:assert");
const c = require("../extension/helioscmd");

const NOW = new Date(2026, 11, 25, 22, 0, 0);          // Fri 25 Dec 2026, 10:00 PM, local time
const at = (r) => { const d = new Date(r.at); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate() + " " + d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0"); };

test("number words become digits, and a time is not added up into one number", () => {
  assert.strictEqual(c.digits("twenty five minutes"), "25 minutes");
  assert.strictEqual(c.digits("six thirty a m"), "6 30 am");
  assert.strictEqual(c.digits("six forty five p.m."), "6 45 pm");
  assert.strictEqual(c.digits("six oh five"), "6 05");
  assert.strictEqual(c.digits("seven o'clock"), "7 oclock");
  assert.strictEqual(c.digits("ten fifteen"), "10 15");
});

test("an alarm said the way the speech model writes it", () => {
  assert.strictEqual(at(c.parse("set an alarm for six thirty a m", NOW)), "2026-12-26 6:30");
  assert.strictEqual(at(c.parse("wake me up at seven", NOW)), "2026-12-26 7:00");                 // waking up means morning
  assert.strictEqual(at(c.parse("wake me up at seven o'clock tomorrow", NOW)), "2026-12-26 7:00");
  assert.strictEqual(at(c.parse("set an alarm for quarter past six in the morning", NOW)), "2026-12-26 6:15");
  assert.strictEqual(at(c.parse("alarm for half past five", NOW)), "2026-12-26 5:30");
  assert.strictEqual(at(c.parse("set an alarm for 6:45 am", NOW)), "2026-12-26 6:45");
  assert.strictEqual(at(c.parse("set an alarm for ten thirty p m", NOW)), "2026-12-25 22:30");     // later tonight
  assert.strictEqual(at(c.parse("set an alarm for quarter to seven in the evening", NOW)), "2026-12-26 18:45");
  assert.strictEqual(c.parse("wake me up at seven", NOW).wake, true);
  assert.strictEqual(c.parse("set an alarm for seven", NOW).wake, false);
});

test("a plain alarm time with no am or pm is the next time that clock shows", () => {
  const r = c.parse("set an alarm for eleven", NOW);          // 10 PM now: 11 PM tonight comes first
  assert.strictEqual(at(r), "2026-12-25 23:00");
});

test("timers and reminders in a length of time", () => {
  const t = c.parse("set a timer for ten minutes", NOW);
  assert.deepStrictEqual([t.kind, t.ms], ["timer", 600000]);
  assert.strictEqual(c.parse("timer for an hour and a half", NOW).ms, 5400000);
  assert.strictEqual(c.parse("set a timer for half an hour", NOW).ms, 1800000);
  assert.strictEqual(c.parse("timer for ninety seconds", NOW).ms, 90000);
  const r = c.parse("remind me in twenty minutes to call the bank", NOW);
  assert.deepStrictEqual([r.kind, r.ms, r.label], ["alarm", 1200000, "call the bank"]);
});

test("asking for an alarm without a time asks for the time", () => {
  assert.deepStrictEqual(c.parse("set an alarm", NOW), { kind: "need-time", what: "alarm" });
  assert.deepStrictEqual(c.parse("set a timer", NOW), { kind: "need-time", what: "timer" });
});

test("cancel, list, dismiss and snooze", () => {
  assert.strictEqual(c.parse("cancel my alarms", NOW).kind, "cancel");
  assert.strictEqual(c.parse("cancel all timers", NOW).kind, "cancel");
  assert.strictEqual(c.parse("what alarms do i have", NOW).kind, "list");
  assert.strictEqual(c.parse("do i have any alarms set", NOW).kind, "list");
  assert.strictEqual(c.parse("i'm up", NOW).kind, "dismiss");
  assert.strictEqual(c.parse("stop the alarm", NOW).kind, "dismiss");
  assert.deepStrictEqual(c.parse("snooze", NOW), { kind: "snooze", ms: 540000 });
  assert.strictEqual(c.parse("snooze for five minutes", NOW).ms, 300000);
});

test("good morning starts the briefing, and goodbyes end the conversation", () => {
  for (const s of ["good morning", "good morning helios", "brief me", "give me the news", "what's the news", "catch me up"]) assert.strictEqual(c.parse(s, NOW).kind, "briefing", s);
  for (const s of ["that's all", "thanks", "thank you helios", "goodbye", "good night", "i'm done"]) assert.strictEqual(c.parse(s, NOW).kind, "end", s);
});

test("everything else is just conversation, including talk that mentions these words", () => {
  for (const s of ["what is a binary tree", "explain recursion to me", "the alarm clock was invented in", "tell me about the news in india", "how are you", ""]) assert.strictEqual(c.parse(s, NOW).kind, "chat", s);
});

test("lengths of time sound right when spoken", () => {
  assert.strictEqual(c.speakDuration(45000), "45 seconds");
  assert.strictEqual(c.speakDuration(600000), "10 minutes");
  assert.strictEqual(c.speakDuration(60000), "1 minute");
  assert.strictEqual(c.speakDuration(90000), "90 seconds");
  assert.strictEqual(c.speakDuration(5400000), "1 hour and 30 minutes");
  assert.strictEqual(c.speakDuration(3 * 3600000 + 20 * 60000), "3 hours and 20 minutes");
});

test("tasks and the board by voice, with the title kept as it was said", () => {
  assert.deepStrictEqual(c.parse("add a task to fix the login page for five users", NOW), { kind: "task-add", title: "fix the login page for five users" });
  assert.strictEqual(c.parse("create a new card called write the tests", NOW).title, "write the tests");
  assert.strictEqual(c.parse("put update the readme on the board", NOW).title, "update the readme");
  assert.strictEqual(c.parse("make that a task", NOW).kind, "task-last");
  assert.strictEqual(c.parse("add that to the board", NOW).kind, "task-last");
  for (const s of ["what's on my board", "what is blocked", "what do i have left", "how's the project"]) assert.strictEqual(c.parse(s, NOW).kind, "board", s);
  assert.strictEqual(c.parse("add a task", NOW).kind, "chat");           // no title: let the conversation ask
});

test("brainstorm hand-off by voice, and yes or no for the confirmation", () => {
  assert.deepStrictEqual(c.parse("brainstorm ideas for the login page", NOW), { kind: "brainstorm", topic: "the login page" });
  assert.strictEqual(c.parse("pass that to the brainstormers", NOW).kind, "brainstorm");
  assert.strictEqual(c.parse("pass that to the brainstormers", NOW).topic, "");
  assert.strictEqual(c.parse("have the brainstorm agents look at rate limits", NOW).topic, "rate limits");
  const rb = c.parse("research vector databases and then have the brainstormers work on it", NOW);
  assert.deepStrictEqual([rb.kind, rb.topic], ["research-brainstorm", "vector databases"]);
  assert.strictEqual(c.parse("yes go ahead", NOW).kind, "yes");
  assert.strictEqual(c.parse("not now", NOW).kind, "no");
  assert.strictEqual(c.parse("brainstorming is fun", NOW).kind, "chat");
});

test("what Helios remembers about you is said out loud", () => {
  assert.deepStrictEqual(c.parse("call me Sai", NOW), { kind: "call-me", name: "Sai" });
  assert.strictEqual(c.parse("my name is Priya Nair", NOW).name, "Priya Nair");
  assert.deepStrictEqual(c.parse("remember that I like short answers in the morning", NOW), { kind: "remember", text: "I like short answers in the morning" });
  assert.strictEqual(c.parse("what do you remember about me", NOW).kind, "recall");
  assert.strictEqual(c.parse("forget the thing about short answers", NOW).what, "short answers");
  assert.strictEqual(c.parse("forget everything", NOW).what, "everything");
  assert.strictEqual(c.parse("my name is a long story about three dogs and a car and a bridge somewhere far away", NOW).kind, "chat");
  assert.strictEqual(c.parse("i remember that day", NOW).kind, "chat");
});

test("other natural ways to ask for a timer or an alarm", () => {
  for (const s of ["set a five minute timer", "set a timer of five minutes", "timer five minutes", "set a time or for five minutes"]) { const r = c.parse(s, NOW); assert.deepStrictEqual([r.kind, r.ms], ["timer", 300000], s); }
  for (const [s, ms] of [["set an alarm for five minutes from now", 300000], ["alarm in ten minutes", 600000], ["wake me up in an hour", 3600000]]) { const r = c.parse(s, NOW); assert.deepStrictEqual([r.kind, r.ms], ["alarm", ms], s); }
  assert.strictEqual(at(c.parse("i want to wake up at seven", NOW)), "2026-12-26 7:00");
});

test("words the small speech model often mishears are fixed before a command is read", () => {
  assert.strictEqual(c.parse("set a larm for six thirty a m", NOW).kind, "alarm");
  assert.strictEqual(c.parse("set an all arm for seven a m", NOW).kind, "alarm");
  assert.strictEqual(c.parse("wait me up at seven", NOW).wake, true);
  assert.strictEqual(c.parse("set a time or for ten minutes", NOW).kind, "timer");
  assert.strictEqual(c.parse("i woke up late and my alarm was loud", NOW).kind, "chat");   // ordinary talk is left alone
});

test("opening the Agent hub, the Coach, the terminal, the file list, or one file", () => {
  const w = (s) => c.parse(s, NOW);
  for (const s of ["open the agent hub", "open agent hub", "show me the hub", "go to the agents tab", "launch the swarm"]) assert.deepStrictEqual(w(s), { kind: "open", what: "hub" }, s);
  for (const s of ["open the coach", "open zing zao coach", "take me to the tutor"]) assert.deepStrictEqual(w(s), { kind: "open", what: "coach" }, s);
  assert.strictEqual(w("open my lessons").what, "lessons");
  assert.strictEqual(w("open the terminal").what, "terminal");
  assert.strictEqual(w("show my files").what, "explorer");
  assert.deepStrictEqual(w("open main dot py"), { kind: "open", what: "file", name: "main.py" });
  assert.deepStrictEqual(w("open the file helios dot js"), { kind: "open", what: "file", name: "helios.js" });
  assert.deepStrictEqual(w("open file readme"), { kind: "open", what: "file", name: "readme" });
  for (const s of ["open the door", "show me an example of recursion", "go to sleep"]) assert.strictEqual(w(s).kind, "chat", s);
});

test("Whisper's wording for waking up is understood", () => {
  const r = c.parse("Helios, waking up at 6.30 tomorrow morning", NOW);
  assert.deepStrictEqual([r.kind, r.wake, at(r)], ["chat", undefined, undefined].slice(0, 0).concat(["alarm", true, "2026-12-26 6:30"]));
});

test("routines are created, run, listed and deleted by voice", () => {
  const w = (s) => c.parse(s, NOW);
  assert.deepStrictEqual(w("create a routine called morning that does brief me, what is on my board and open the agent hub"), { kind: "routine-add", name: "morning", steps: ["brief me", "what is on my board", "open the agent hub"] });
  assert.deepStrictEqual(w("make a routine called focus: set a timer for twenty five minutes then open the terminal").steps, ["set a timer for twenty five minutes", "open the terminal"]);
  assert.deepStrictEqual(w("when I say movie time, open my files"), { kind: "routine-add", name: "movie time", steps: ["open my files"] });
  assert.deepStrictEqual(w("run my morning routine"), { kind: "routine-run", name: "morning" });
  assert.strictEqual(w("start the focus routine").name, "focus");
  assert.strictEqual(w("what are my routines").kind, "routine-list");
  assert.deepStrictEqual(w("forget the focus routine"), { kind: "routine-delete", name: "focus" });   // not a memory fact
  assert.strictEqual(w("create a routine called x").kind, "chat");
});

test("the time and date are answered without a model", () => {
  assert.deepStrictEqual(c.parse("what time is it", NOW), { kind: "time", what: "time" });
  assert.deepStrictEqual(c.parse("what's the date today", NOW), { kind: "time", what: "date" });
  assert.strictEqual(c.parse("what time do the shops close on sundays", NOW).kind, "chat");
});

