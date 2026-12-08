// "Watch me solve it": the tutor types one line at a time and explains it.
const piece = (data, at) => (at ? "\n" : "") + data.lines[at].code;

// "Type it again": retype a saved solution while more and more of it is hidden.
const ROUNDS = 4;
const real = (line) => line.trim() && !line.trim().startsWith("#");
const indent = (line) => line.match(/^[ \t]*/)[0].replace(/\t/g, "    ").length;
const words = (line) => (line.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#.*|\w+|\S/g) || [])
  .filter((t) => t[0] !== "#").map((t) => (/^'[^'"]*'$/.test(t) ? `"${t.slice(1, -1)}"` : t)).join(" ");

function check(target, typed, cursor) {
  const want = target.filter(real);
  const wrong = [];
  let matched = 0, at = 0;
  typed.forEach((line, i) => {
    if (!real(line)) return;
    const goal = want[at++];
    if (goal === undefined) return wrong.push({ line: i + 1, text: "one line too many" });
    const text = words(line) === words(goal);
    if (text && indent(line) === indent(goal)) return matched++;
    if (i === cursor && goal.replace(/\s/g, "").startsWith(line.replace(/\s/g, ""))) return;
    wrong.push({ line: i + 1, text: text ? "check the indentation" : "this line is different" });
  });
  return { wrong, matched, total: want.length, done: !wrong.length && matched === want.length };
}

// Every second line goes first and the opening line last.
function shown(target, round) {
  const lines = target.filter(real);
  const order = [...lines.keys()].sort((a, b) => (a ? (a % 2 ? 0 : 1) : 2) - (b ? (b % 2 ? 0 : 1) : 2) || a - b);
  const hide = new Set(order.slice(0, Math.ceil((lines.length * round) / (ROUNDS - 1))));
  return lines.map((text, i) => ({ text, hidden: hide.has(i) }));
}

module.exports = { piece, check, shown, ROUNDS };
