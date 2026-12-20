// The plan-limit meter: what is shown, what is dropped, and when the person is warned before a run.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const usage = require("../extension/usage");

const home = () => fs.mkdtempSync(path.join(os.tmpdir(), "usage-"));
const NOW = Date.parse("2026-12-20T10:00:00Z"), S = Math.floor(NOW / 1000);
const putClaude = (h, windows, at = S) => { fs.mkdirSync(path.join(h, ".zingzao"), { recursive: true }); fs.writeFileSync(usage.file(h), JSON.stringify({ claude: { at, windows } })); };
const putCodex = (h, rl, ts = "2026-12-20T09:30:00Z") => {
  const d = path.join(h, ".codex", "sessions", "2026", "12", "20"); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "rollout-x.jsonl"), [JSON.stringify({ type: "session_meta" }), JSON.stringify({ timestamp: ts, type: "event_msg", payload: { type: "token_count", rate_limits: rl } }), JSON.stringify({ type: "other" })].join("\n") + "\n");
};

test("Claude shows both windows with level and time left, and nothing for a window that has reset", () => {
  const h = home();
  putClaude(h, { five_hour: { pct: 18, resetsAt: S + 3 * 3600 }, seven_day: { pct: 96, resetsAt: S + 6 * 3600 } });
  const r = usage.snapshot(h, NOW).rows[0];
  assert.deepStrictEqual(r.windows.map((w) => [w.label, w.pct, w.level, w.resetsInSec]), [["5-hour", 18, "ok", 10800], ["Weekly", 96, "high", 21600]]);
  putClaude(h, { five_hour: { pct: 80, resetsAt: S - 60 }, seven_day: { pct: 76, resetsAt: S + 60 } });
  const r2 = usage.snapshot(h, NOW).rows[0];
  assert.deepStrictEqual(r2.windows.map((w) => [w.name, w.level]), [["seven_day", "warn"]], "the 5-hour window reset a minute ago, so it is left out");
});

test("with no reading yet, it says how to get one", () => {
  const rows = usage.snapshot(home(), NOW).rows;
  assert.match(rows[0].note, /No reading yet/);
  assert.match(rows[1].note, /Codex has not reported/);
  assert.strictEqual(rows[2].agent, "others");
  assert.strictEqual(usage.warning(home(), NOW), "");
});

test("an old reading is flagged so it is not mistaken for now", () => {
  const h = home();
  putClaude(h, { five_hour: { pct: 10, resetsAt: S + 3600 } }, S - 8 * 3600);
  const r = usage.snapshot(h, NOW).rows[0];
  assert.strictEqual(r.old, true);
  assert.strictEqual(r.ageSec, 8 * 3600);
});

test("Codex limits are read from its newest session, with windows told apart by length", () => {
  const h = home();
  putCodex(h, { primary: { used_percent: 42.5, window_minutes: 300, resets_at: S + 7200 }, secondary: { used_percent: 61, window_minutes: 10080, resets_in_seconds: 86400 } });
  const r = usage.snapshot(h, NOW).rows[1];
  assert.deepStrictEqual(r.windows.map((w) => [w.name, w.pct]), [["five_hour", 42.5], ["seven_day", 61]]);
  assert.strictEqual(r.windows[1].resetsAt, Math.round(Date.parse("2026-12-20T09:30:00Z") / 1000 + 86400), "a relative reset is counted from when it was written");
});

test("Codex data that is odd or missing does not break anything", () => {
  const h = home();
  assert.strictEqual(usage.codexWindows(h), null);
  putCodex(h, { primary: { used_percent: "lots" }, secondary: null });
  assert.strictEqual(usage.codexWindows(h), null);
  fs.writeFileSync(path.join(h, ".codex", "sessions", "2026", "12", "20", "rollout-y.jsonl"), "not json rate_limits\n{broken rate_limits\n");
  assert.doesNotThrow(() => usage.snapshot(h, NOW));
});

test("the warning appears only at 90% or more, names the window and the reset time", () => {
  const h = home();
  putClaude(h, { five_hour: { pct: 89.9, resetsAt: S + 3600 }, seven_day: { pct: 50, resetsAt: S + 9999 } });
  assert.strictEqual(usage.warning(h, NOW), "");
  putClaude(h, { five_hour: { pct: 91, resetsAt: S + 3600 }, seven_day: { pct: 96, resetsAt: S + 9000 } });
  const w = usage.warning(h, NOW);
  assert.match(w, /weekly Claude limit is 96% used/);
  assert.match(w, /in 2h 30m/);
  assert.match(w, /may stop part-way/);
});

test("only percentages and times are kept, and the file lives in the ZingZao folder", () => {
  const h = home();
  assert.strictEqual(usage.file(h), path.join(h, ".zingzao", "usage.json"));
  putClaude(h, { five_hour: { pct: 1, resetsAt: 1 } });
  assert.ok(!/token|key|secret/i.test(fs.readFileSync(usage.file(h), "utf8")));
});
