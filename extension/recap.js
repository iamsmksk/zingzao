// A short "what you just did" card, built offline from the code and the learner record.
const USES = [
  [/^\s*def /m, "function (def)"], [/^\s*class /m, "class"], [/^\s*for /m, "for loop"], [/^\s*while /m, "while loop"],
  [/^\s*(el)?if /m, "if"], [/\breturn\b/, "return"], [/\[[^\]\n]*\bfor\b[^\]\n]*\]/, "list comprehension"],
  [/\{\}|\.get\(/, "dictionary"], [/\.append\(/, "list append"], [/\bprint\(/, "print"], [/\binput\(/, "input"], [/^\s*try:/m, "try / except"],
];

function recap(code, events, item) {
  const bare = code.replace(/("""|''')[\s\S]*?\1/g, '""').replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""').replace(/#.*$/gm, "");
  const mine = events.filter((e) => e.item === item);
  return {
    used: USES.filter(([re]) => re.test(bare)).map(([, name]) => name),
    runs: mine.filter((e) => e.type === "run").length,
    hints: mine.filter((e) => e.type === "hint").length,
    tripped: [...new Set(mine.filter((e) => e.type === "error").map((e) => e.note))].slice(-3),
  };
}

module.exports = { recap };
