// What the person said, turned into something Helios can do: set an alarm, start a timer, give the morning briefing, end the chat.
// Everything else is just conversation. No vscode here, so it is tested on its own.
//
// The speech model writes numbers as words ("six thirty a m"), so those are turned into digits first.
const UNITS = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

// "twenty five" -> 25, but "six thirty" stays two numbers (6, 30) because that is a time, not 36.
function digits(text) {
  const words = String(text || "").toLowerCase().replace(/[,!?]/g, " ").replace(/\b([ap])\.?\s?m\b\.?/g, "$1m").replace(/\bo'?\s?clock\b/g, "oclock").split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i], next = words[i + 1];
    if (w in TENS && next in UNITS && UNITS[next] >= 1 && UNITS[next] <= 9) { out.push(String(TENS[w] + UNITS[next])); i++; }
    else if (w in TENS) out.push(String(TENS[w]));
    else if (w in UNITS && w !== "oh") out.push(String(UNITS[w]));
    else if (w === "oh" && /^\d/.test(out[out.length - 1] || "") && next in UNITS && UNITS[next] <= 9) { out.push("0" + UNITS[next]); i++; }   // "six oh five"
    else out.push(w);
  }
  return out.join(" ");
}

const pad = (n) => String(n).padStart(2, "0");
const clock = (d) => { const h = d.getHours() % 12 || 12; return h + ":" + pad(d.getMinutes()) + (d.getHours() < 12 ? " AM" : " PM"); };
const dayWord = (at, now) => { const a = new Date(at), n = new Date(now), tom = new Date(n); tom.setDate(n.getDate() + 1); return a.toDateString() === n.toDateString() ? "today" : a.toDateString() === tom.toDateString() ? "tomorrow" : a.toDateString(); };

// A length of time: "10 minutes", "an hour and a half", "half an hour", "90 seconds". Milliseconds, or 0 if there is none.
function duration(t) {
  let ms = 0, any = false;
  if (/\bhalf an hour\b/.test(t)) { ms += 30 * 60000; any = true; t = t.replace(/\bhalf an hour\b/g, " "); }
  const re = /\b(\d+(?:\.\d+)?|an?|one)\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b(\s+and a half\b)?/g;
  let m;
  while ((m = re.exec(t))) {
    const n = /^\d/.test(m[1]) ? parseFloat(m[1]) : 1, u = m[2][0] === "h" ? 3600000 : m[2][0] === "m" ? 60000 : 1000;
    ms += n * u + (m[3] ? u / 2 : 0); any = true;
  }
  return any ? Math.round(ms) : 0;
}

// A clock time: "6:30 am", "6 30", "quarter past 7", "half past 5", "7 oclock", "7 in the evening". null if there is none.
function timeOfDay(t) {
  let h = null, mi = 0, m;
  if ((m = /\b(quarter|half)\s+(past|to)\s+(\d{1,2})\b/.exec(t))) {
    h = parseInt(m[3], 10); const mins = m[1] === "half" ? 30 : 15;
    if (m[2] === "past") mi = mins; else { mi = 60 - mins; h = (h + 11) % 12 || 12; }
  } else if ((m = /\b(\d{1,2})(?::|\.|\s)(\d{2})\b\s*(am|pm)?/.exec(t)) && parseInt(m[1], 10) <= 24 && parseInt(m[2], 10) < 60) {
    h = parseInt(m[1], 10); mi = parseInt(m[2], 10);
  } else if ((m = /\b(\d{1,2})\s*(am|pm|oclock)\b/.exec(t))) {
    h = parseInt(m[1], 10);
  } else if ((m = /\b(?:at|for)\s+(\d{1,2})\b(?!\s*(?:minutes?|mins?|hours?|seconds?))/.exec(t))) {
    h = parseInt(m[1], 10);
  }
  if (h === null || h > 24) return null;
  let ampm = (/\b(\d{1,2})(?::\d{2}|\s\d{2}|\.\d{2})?\s*(am|pm)\b/.exec(t) || [])[2] || "";
  if (!ampm) ampm = /\b(?:in the |at )?(?:morning|am)\b/.test(t) ? "am" : /\b(?:in the |at )?(?:afternoon|evening|night|pm)\b/.test(t) ? "pm" : "";
  return { h, mi, ampm };
}

function when(tod, now, wake) {
  const base = new Date(now);
  const candidates = [];
  const hours = tod.ampm === "am" ? [tod.h % 12] : tod.ampm === "pm" ? [(tod.h % 12) + 12] : tod.h > 12 || tod.h === 0 ? [tod.h % 24] : wake ? [tod.h % 12] : [tod.h % 12, (tod.h % 12) + 12];
  for (const hh of hours) for (const day of [0, 1]) { const d = new Date(base); d.setDate(base.getDate() + day); d.setHours(hh, tod.mi, 0, 0); if (d > base) candidates.push(d); }
  candidates.sort((a, b) => a - b);
  return candidates[0] || null;
}

const clean = (s) => String(s || "").replace(/\s+/g, " ").replace(/^(?:to|that|about)\s+/, "").trim().slice(0, 140);

// The small speech model often mishears these few words. Fixed before reading a command, never in ordinary chat.
function fixHeard(t) {
  return String(t)
    .replace(/\b(?:a|al|all|or|the) ?(?:larm|arm)s?\b/gi, (m) => (/^the/i.test(m) ? "the alarm" : /^a ?larm/i.test(m) || /^al/i.test(m) || /^all/i.test(m) ? "alarm" : m))
    .replace(/\b(?:time (?:er|or|her)|tie mer|thymer|dime er|time her)\b/gi, "timer")
    .replace(/\b(?:wait|week|weak|wake) (?:me|mean|my) (?:up|app|op)\b/gi, "wake me up")
    .replace(/\bwaking (?:me )?up (?=at|in|by)/gi, "wake me up ");
}

function parse(text, now = new Date()) {
  const raw = String(text || "").trim();
  const r0 = raw.replace(/\s+/g, " ").replace(/[.!?]+$/, "").trim();
  const t = digits(fixHeard(raw)).replace(/\s+/g, " ").trim();
  if (!t) return { kind: "chat" };

  if (/^(?:please )?(?:cancel|delete|clear|turn off|remove)(?: all| my| the)?(?: alarms?| timers?| reminders?)+\b/.test(t)) return { kind: "cancel" };
  if (/\b(?:what|which|any|how many)\b.*\b(?:alarms?|timers?|reminders?)\b.*\b(?:have|set|got|do i|are there)\b|\bdo i have any (?:alarms?|timers?|reminders?)\b|\blist (?:my )?(?:alarms?|timers?)\b/.test(t)) return { kind: "list" };
  if (/^(?:i'?m|i am) (?:up|awake)\b|^(?:okay |ok )?(?:stop|dismiss|turn off) (?:the |that |my )?(?:alarm|timer|ringing)\b|^stop the alarm\b/.test(t)) return { kind: "dismiss" };
  const snooze = /^snooze(?: for)?\s*(.*)$/.exec(t);
  if (snooze) return { kind: "snooze", ms: duration(snooze[1]) || 9 * 60000 };
  if (/^(?:good morning|morning|brief me|give me (?:my |the |a )?(?:morning |daily )?(?:briefing|news|brief|headlines)|(?:what'?s|what is) (?:in )?the news|catch me up|(?:what'?s|what is) happening)\b/.test(t)) return { kind: "briefing" };
  if (/^(?:that'?s all|that is all|thanks(?: helios)?|thank you(?: helios)?|goodbye|bye|good night|we'?re done|that will be all|nothing else|i'?m done)\b/.test(t)) return { kind: "end" };

  // ---- routines: a name you say, and a few things Helios does in order
  let rm;
  const splitSteps = (x) => x.split(/\s*(?:,\s*(?:and\s+)?then\s+|,\s*and\s+|\s+and then\s+|\s+then\s+|;\s*|,\s+|\s+and\s+)/i).map((y) => y.replace(/^(?:then|and|also|first|finally)\s+/i, "").trim()).filter(Boolean);
  if ((rm = /^(?:please )?(?:create|make|save|set up|add|build)(?: me)?(?: a| an| new)? routine (?:called |named |for )?(.+?)\s*(?:\bthat\b|\bwhich\b|\bto\b|:|,)\s*(?:does |do |runs? |will )?(.+)$/i.exec(r0)) || (rm = /^when i say (.+?)(?:,\s*|\s+(?:please )?(?:do|run|then)\s+)(?:please )?(?:(?:do|run|then)\s+)?(.+)$/i.exec(r0))) { const steps = splitSteps(rm[2]); if (steps.length) return { kind: "routine-add", name: clean(rm[1]), steps }; }
  if ((rm = /^(?:please )?(?:run|start|do|begin|play|trigger)(?: my| the)? (.+?) routine$/i.exec(r0)) || (rm = /^(?:please )?(?:run|start|do) routine (.+)$/i.exec(r0))) return { kind: "routine-run", name: clean(rm[1]) };
  if (/^(?:what|which|list|show|read)(?: me)?(?: are)?(?: my| the)? routines\b/i.test(r0)) return { kind: "routine-list" };
  if ((rm = /^(?:please )?(?:delete|remove|forget|clear)(?: my| the)? (.+?) routine$/i.exec(r0))) return { kind: "routine-delete", name: clean(rm[1]) };

  // ---- email and calendar (read-only), and email trackers
  let ew;
  if ((ew = /^(?:please )?(?:track|watch|monitor|keep an eye on|keep track of)(?: my)?(?: incoming)?\s+(?:emails?|mail|inbox|messages?)\s*(?:from|about|with|regarding|for|that)?\s*(.*)$/i.exec(r0)) || (ew = /^(?:please )?(?:tell|let) me(?: know)? (?:when|if|as soon as) i (?:get|receive|have|hear)(?: back)? (?:an? |any )?(?:emails?|mail|messages?|replies|reply)\s*(?:from|about|with|regarding|for|that)?\s*(.*)$/i.exec(r0))) { const what = clean(ew[1]); if (what) return { kind: "watch-add", what }; }
  if (/^(?:what|which|list|show|read)(?: me)?(?: are| am)?(?: i)?(?: my| the)? (?:email )?(?:trackers|watchers|tracking|watching)\b|^what am i (?:tracking|watching)\b/i.test(r0)) return { kind: "watch-list" };
  if ((ew = /^(?:please )?stop (?:tracking|watching|monitoring)(?: my)?(?: emails?| mail)?\s*(?:from|about|with|for)?\s*(.+)$/i.exec(r0)) && clean(ew[1])) return { kind: "watch-stop", what: clean(ew[1]) };
  if (/^(?:please )?(?:check|look at|scan|read)(?: my)?(?: new| latest| unread)?(?: emails?| mail| inbox| messages?)(?: now| please)?$|^(?:do i have|have i got|is there|are there)(?: any| a)?(?: new| unread)? (?:emails?|mail|messages?)\b|^any (?:new |unread )?(?:emails?|mail)\b|^(?:what'?s|what is) in my (?:inbox|email)\b/i.test(r0)) return { kind: "mail-check", what: "" };
  if ((ew = /^(?:please )?(?:check|search|look)(?: my)?(?: emails?| mail| inbox)? (?:for|from) (.+)$/i.exec(r0)) || (ew = /^(?:did|has|have)\s+(.+?)\s+(?:email|emailed|send|sent|write|wrote|reply|replied)(?: me| back)?(?: yet| today| anything)?$/i.exec(r0))) { const q = clean(ew[1]); if (q) return { kind: "mail-check", what: /^(?:did|has|have)/i.test(r0) ? "from " + q : q }; }
  if (/^(?:what'?s|what is|what do i have|show me|read me|do i have anything)(?: on| in)? my (?:calendar|schedule|agenda|diary)(?: (?:today|tomorrow|this week|for today|for tomorrow|this afternoon|this evening))?$|^what do i have (?:today|tomorrow|this week|on today|on tomorrow)$|^when is my next (?:meeting|event|appointment)$|^(?:what'?s|what is) (?:my schedule|on) (?:today|tomorrow|this week)$|^what'?s (?:happening|on) (?:today|tomorrow)$/i.test(r0)) { const w = /tomorrow/i.test(r0) ? "tomorrow" : /this week|week/i.test(r0) ? "the next 7 days" : /next (?:meeting|event|appointment)/i.test(r0) ? "next" : "today"; return { kind: "calendar", when: w }; }

  // ---- instant answers that need no model
  if (/^(?:what(?:'s| is) the time|what time is it|tell me the time|do you have the time|current time)\b/.test(t)) return { kind: "time", what: "time" };
  if (/^(?:what(?:'s| is) (?:the |today'?s )?date|what day is it|what is today|today'?s date|what(?:'s| is) today)\b/.test(t)) return { kind: "time", what: "date" };

  // ---- what Helios remembers about you
  let mm;
  if ((mm = /^(?:please )?(?:call me|my name is|you can call me|i'?m called|i am called)\s+(.+)$/i.exec(raw.replace(/[.!?]+$/, "").trim())) && /^[\p{L}][\p{L} '.-]{0,38}$/u.test(clean(mm[1]))) return { kind: "call-me", name: clean(mm[1]) };
  if ((mm = /^(?:please )?(?:remember|keep in mind|note|don'?t forget)(?: that)?\s+(.{4,})$/i.exec(raw.replace(/[.!?]+$/, "").trim()))) return { kind: "remember", text: clean(mm[1]) };
  if (/^(?:what|tell me what) (?:do you|have you) (?:remember|remembered|know about me)\b|^what do you know about me\b/.test(t)) return { kind: "recall" };
  if ((mm = /^(?:please )?forget (?:about |that |what i said about |the thing about )?(.+)$/i.exec(raw.replace(/[.!?]+$/, "").trim())) ) return { kind: "forget", what: clean(mm[1]) };

  // ---- opening things: the Agent hub, the Coach, the terminal, the file list, or one file
  const opener = /^(?:please )?(?:open|show|go to|take me to|launch|bring up|switch to)(?: me)?(?: up)?(?: the| my)?\s+(.+)$/i.exec(raw.replace(/\s+/g, " ").replace(/[.!?]+$/, "").trim());
  if (opener) {
    const w = opener[1].toLowerCase().replace(/\b(?:tab|panel|page|window|screen|view)\b/g, "").replace(/\s+/g, " ").trim();
    if (/^(?:zing ?zao )?(?:agent ?hub|hub|agents?|swarm|agent swarm|project hub)$/.test(w)) return { kind: "open", what: "hub" };
    if (/^(?:zing ?zao )?(?:coach|tutor|coaching)$/.test(w)) return { kind: "open", what: "coach" };
    if (/^(?:my )?lessons?$/.test(w)) return { kind: "open", what: "lessons" };
    if (/^(?:the )?terminal$/.test(w)) return { kind: "open", what: "terminal" };
    if (/^(?:my |the )?(?:files|file list|file explorer|explorer|project files|folder)$/.test(w)) return { kind: "open", what: "explorer" };
    const f = /^(?:the )?(?:file )?(.+?)(?: file)?$/.exec(w.replace(/\s+dot\s+/g, "."));
    const asFile = /\bfile\b/.test(w) || /\w\.[a-z0-9]{1,5}$/.test(w.replace(/\s+dot\s+/g, "."));
    if (asFile && f && f[1].replace(/^file /, "").trim()) return { kind: "open", what: "file", name: f[1].replace(/^file /, "").replace(/\s+/g, " ").trim() };
  }

  // ---- the board and the agents
  const r = raw.replace(/\s+/g, " ").replace(/[.!?]+$/, "").trim();
  let m;
  if (/^(?:please )?(?:make|turn|save|add) (?:that|this|it) (?:into |as |to )?(?:a |the )?(?:new )?(?:task|card|to-?do)(?: on the board)?$/i.test(r) || /^(?:please )?(?:add|put) (?:that|this|it) (?:on|to) (?:the |my )?board$/i.test(r)) return { kind: "task-last" };
  if ((m = /^(?:please )?(?:add|create|make|put|log)\s+(?:a |an |the )?(?:new )?(?:task|card|to-?do|ticket|reminder card)\b(?:\s+(?:called|named|for|to|that says|saying|about))?[:,]?\s*(.+)$/i.exec(r)) && clean(m[1])) return { kind: "task-add", title: clean(m[1]) };
  if ((m = /^(?:please )?(?:add|put)\s+(.+?)\s+(?:on|to|onto)\s+(?:the |my )?(?:board|task list|to-?do list|list)$/i.exec(r)) && clean(m[1])) return { kind: "task-add", title: clean(m[1]) };
  if (/^(?:what'?s|what is|show me|read me|tell me|give me)(?: what'?s)?(?: on| in| the state of)? (?:the |my )?(?:board|tasks?|task list|to-?do list)\b|^what(?:'s| is| do i have) (?:open|blocked|left|in progress|on the board|to do|waiting)\b|^what do i have (?:to do|left|open)\b|^(?:how'?s|how is) (?:the |my )?(?:board|project)\b/i.test(r)) return { kind: "board" };
  if ((m = /^(?:please )?research (.+?),? (?:and )?then (?:have|get|send|pass|let) .*?brainstorm.*$/i.exec(r)) && clean(m[1])) return { kind: "research-brainstorm", topic: clean(m[1]) };
  if ((m = /^(?:please )?(?:brainstorm\b|(?:have|get|ask|let) (?:the |my )?(?:brainstorm(?:ers|ing)?(?: agents?)?)(?: (?:to )?(?:brainstorm|look at|think about|work on|on))?|(?:pass|send|hand|give) (?:that|this|it|the (?:results?|findings?|research)) (?:on |over )?to (?:the |my )?brainstorm(?:ers|ing)?(?: agents?)?)\s*(?:about |on |for |ideas for |ideas on )?(.*)$/i.exec(r))) return { kind: "brainstorm", topic: clean(m[1]) };
  if (/^(?:yes|yeah|yep|yup|sure|go ahead|do it|go for it|please do|confirm|affirmative|start it|run it)\b/.test(t)) return { kind: "yes" };
  if (/^(?:no|nope|nah|don'?t|do not|not now|never ?mind|cancel that|hold off|stop that)\b/.test(t)) return { kind: "no" };

  // Only a request counts: "set an alarm...", "wake me...", "remind me...", or just "timer for ten minutes". Talk ABOUT alarms is conversation.
  const asks = /\b(?:set|make|create|add|start|put)\b.*\b(?:alarm|timer|reminder)\b|\bwake me\b|\bwake up (?:at|in|by)\b|\bwake up call\b|\bremind me\b|^(?:an? )?(?:alarm|timer)\b.*(?:\d|\bfor\b|\bin\b|\bat\b)/.test(t);
  const wantsAlarm = asks && /\b(?:alarm|wake me(?: up)?|wake up (?:at|in|by)|wake up call|remind me|reminder)\b/.test(t);
  const wantsTimer = asks && /\btimer\b/.test(t);
  if (wantsAlarm || wantsTimer) {
    const wake = /\bwake me\b|\bwake up (?:at|in|by)\b|\bwake up call\b/.test(t);
    const remind = /\bremind me\b/.exec(t);
    const label = remind ? clean((/\bremind me(?: in [^]*? to | at [^]*? to | to )(.+)$/.exec(t) || [])[1] || (/\bto (.+?)(?: in \d| at \d|$)/.exec(t) || [])[1] || "") : "";
    const inLen = duration(t.replace(/\bat \d.*$/, ""));
    if (inLen && (wantsTimer || remind || /\b(?:in|after)\b|\bfrom now\b/.test(t)) && !/\b(?:am|pm)\b/.test(t)) {
      const at = new Date(now.getTime() + inLen);
      return { kind: wantsTimer ? "timer" : "alarm", at: at.toISOString(), label, wake: false, ms: inLen };
    }
    const tod = timeOfDay(t);
    if (tod) {
      const at = when(tod, now, wake);
      if (at) return { kind: "alarm", at: at.toISOString(), label, wake, ms: at - now };
    }
    return { kind: "need-time", what: wantsTimer ? "timer" : "alarm" };
  }
  return { kind: "chat" };
}

// How a length of time sounds when spoken.
function speakDuration(ms) {
  const s = Math.round(ms / 1000);
  if (s < 120 && s !== 60) return s + " second" + (s === 1 ? "" : "s");
  const m = Math.round(s / 60);
  if (m < 60) return m + " minute" + (m === 1 ? "" : "s");
  const h = Math.floor(m / 60), r = m % 60;
  return h + " hour" + (h === 1 ? "" : "s") + (r ? " and " + r + " minute" + (r === 1 ? "" : "s") : "");
}

module.exports = { fixHeard, parse, digits, duration, timeOfDay, speakDuration, clock, dayWord };
