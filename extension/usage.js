// Plan limits for the agents, shown in the hub and in the Coach. Only percentages and reset times are read or kept.
// Claude: every call the swarm makes saves its 5-hour and weekly usage into ~/.zingzao/usage.json (see swarm/limits.py).
// Codex: its own session files record the same two windows, so the newest one is read here. Nothing leaves the computer.
const fs = require("fs");
const os = require("os");
const path = require("path");

const WARN = 75, HIGH = 90;
const file = (home) => path.join(home || os.homedir(), ".zingzao", "usage.json");

function readJson(f) { try { const d = JSON.parse(fs.readFileSync(f, "utf8")); return d && typeof d === "object" ? d : {}; } catch (_) { return {}; } }

// The newest few Codex session files, newest first.
function codexFiles(home) {
  const root = path.join(home || os.homedir(), ".codex", "sessions"), found = [];
  const walk = (dir, depth) => {
    let names = []; try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const n of names) {
      const p = path.join(dir, n.name);
      if (n.isDirectory() && depth < 4) walk(p, depth + 1);
      else if (n.isFile() && n.name.endsWith(".jsonl")) { try { found.push({ p, t: fs.statSync(p).mtimeMs }); } catch (_) {} }
    }
  };
  walk(root, 0);
  return found.sort((a, b) => b.t - a.t).slice(0, 5).map((x) => x.p);
}
const nameFor = (minutes, fallback) => (minutes && minutes <= 600 ? "five_hour" : minutes && minutes >= 5000 ? "seven_day" : fallback);

// {at, windows} from the last rate_limits line of the newest Codex session that has one, or null.
function codexWindows(home) {
  for (const f of codexFiles(home)) {
    let text = "";
    try {
      const size = fs.statSync(f).size, len = Math.min(size, 600 * 1024), fd = fs.openSync(f, "r");
      const buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, size - len); fs.closeSync(fd); text = buf.toString("utf8");
    } catch (_) { continue; }
    const lines = text.split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes("rate_limits")) continue;
      let d; try { d = JSON.parse(lines[i]); } catch (_) { continue; }
      const rl = d && d.payload && d.payload.rate_limits;
      if (!rl || typeof rl !== "object") continue;
      const at = Date.parse(d.timestamp) || 0, windows = {};
      [["primary", "five_hour"], ["secondary", "seven_day"]].forEach(([key, fallback]) => {
        const w = rl[key]; if (!w || typeof w.used_percent !== "number") return;
        const name = nameFor(Number(w.window_minutes), fallback);
        const resetsAt = typeof w.resets_at === "number" ? w.resets_at : typeof w.resets_in_seconds === "number" && at ? Math.round(at / 1000 + w.resets_in_seconds) : null;
        windows[name] = { pct: Math.round(w.used_percent * 10) / 10, resetsAt };
      });
      if (Object.keys(windows).length) return { at: Math.round(at / 1000), windows };
    }
  }
  return null;
}

const LABEL = { five_hour: "5-hour", seven_day: "Weekly" };
const levelOf = (pct) => (pct >= HIGH ? "high" : pct >= WARN ? "warn" : "ok");

// One agent's row. A window whose reset time has passed is no longer true, so it is left out, as Claude Code itself does.
function row(agent, label, data, now, none) {
  const secs = Math.floor(now / 1000);
  if (!data || !data.windows) return { agent, label, windows: [], note: none };
  const windows = ["five_hour", "seven_day"].filter((n) => data.windows[n] && !(data.windows[n].resetsAt && data.windows[n].resetsAt <= secs)).map((n) => {
    const w = data.windows[n];
    return { name: n, label: LABEL[n], pct: w.pct, level: levelOf(w.pct), resetsAt: w.resetsAt || 0, resetsInSec: w.resetsAt ? Math.max(0, w.resetsAt - secs) : 0 };
  });
  const age = data.at ? Math.max(0, secs - data.at) : 0;
  return { agent, label, windows, ageSec: age, old: age > 6 * 3600, note: windows.length ? "" : "The last reading has reset since, so nothing is used in that window yet." };
}

function snapshot(home, now = Date.now()) {
  const mine = readJson(file(home));
  return {
    rows: [
      row("claude", "Claude Code", mine.claude, now, "No reading yet. It appears after the agents run, or press Check now."),
      row("codex", "Codex", codexWindows(home), now, "Codex has not reported its limits yet. Use Codex once and they show here."),
      { agent: "others", label: "Gemini, Cline and others", windows: [], note: "These tools do not report limits. Only what ZingZao's own runs spend is counted." },
    ],
    at: now,
  };
}

const clock = (sec) => new Date(sec * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const span = (sec) => { const m = Math.round(sec / 60); return m >= 60 ? Math.floor(m / 60) + "h " + (m % 60) + "m" : m + "m"; };

// A sentence for the "Start anyway?" box when Claude's plan is nearly used. Empty when there is nothing to say.
function warning(home, now = Date.now()) {
  const r = snapshot(home, now).rows[0];
  const hot = r.windows.filter((w) => w.pct >= HIGH).sort((a, b) => b.pct - a.pct);
  if (!hot.length) return "";
  const w = hot[0];
  return "Your " + w.label.toLowerCase() + " Claude limit is " + Math.round(w.pct) + "% used and resets at " + clock(w.resetsAt) + " (in " + span(w.resetsInSec) + "). A run may stop part-way.";
}

module.exports = { file, snapshot, warning, codexWindows, levelOf, clock, span, WARN, HIGH };
