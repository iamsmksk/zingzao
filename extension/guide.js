// Pure rules for guided lessons and typing drills.
const DRILLS = require("./drills.json");
const GAPS = [0, 1, 3, 7, 14];
const addDays = (date, n) => new Date(Date.parse(date + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

function level(events, pattern) {
  return events.filter((e) => e.type === "guided" && e.pattern === pattern)
    .reduce((lv, e) => Math.min(4, Math.max(1, lv + (e.right ? 1 : -1))), 1);
}

const squash = (line) => line.replace(/\s+/g, "").replace(/'/g, '"');

function hasLines(code, lines) {
  const have = code.split("\n").map(squash).filter((l) => l && !l.startsWith("#"));
  let from = 0;
  return lines.split("\n").map(squash).filter(Boolean).every((want) => {
    const at = have.indexOf(want, from);
    from = at + 1;
    return at >= 0;
  });
}

const tidy = (text) => text.replace(/\r/g, "").replace(/\t/g, "    ").replace(/'/g, '"').split("\n")
  .map((l) => l.trimEnd()).filter(Boolean)
  .map((l) => " ".repeat(l.length - l.trimStart().length) + l.trimStart().replace(/\s+/g, "")).join("\n");

const drillRight = (drill, typed) => tidy(typed) === tidy(drill.answer);

// Five a day: missed first, then ones whose gap has passed, then new ones.
function dueDrills(events, date) {
  const rank = (drill) => {
    const mine = events.filter((e) => e.type === "drill" && e.drill === drill.id);
    if (!mine.length) return 2;
    let streak = 0;
    for (let i = mine.length - 1; i >= 0 && mine[i].right; i--) streak++;
    if (!streak) return 0;
    return addDays(mine[mine.length - 1].date, GAPS[Math.min(streak, 4)]) <= date ? 1 : null;
  };
  return DRILLS.map((d) => ({ d, r: rank(d) })).filter((x) => x.r !== null).sort((a, b) => a.r - b.r).slice(0, 5).map((x) => x.d);
}

module.exports = { DRILLS, level, hasLines, drillRight, dueDrills };
