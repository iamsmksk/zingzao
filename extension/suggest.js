// "Suggest next lines": a few lines of ghost text, only when the learner asks.
const BANNED = /\b(import\s+(os|sys|subprocess|socket|shutil|pathlib|ctypes)|from\s+(os|sys|subprocess|socket|shutil|pathlib|ctypes)\b|open\s*\(|exec\s*\(|eval\s*\(|__import__|compile\s*\(|globals\s*\(|getattr\s*\()/;
const MAX_LINES = 3;

function clean(reply, lineBefore) {
  const text = String(reply || "").replace(/```[a-z]*\r?\n?/gi, "").replace(/\r/g, "");
  if (/^\s*NONE\s*$/i.test(text)) return "";
  let lines = text.split("\n");
  while (lines.length && !lines[0].trim()) lines.shift();
  // the model may start again from a line the learner already typed
  const typed = lineBefore.trim();
  if (typed && lines.length && lines[0].trim() === typed) lines.shift();
  lines = lines.slice(0, MAX_LINES);
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const out = lines.join("\n");
  return BANNED.test(out) ? "" : out;
}

module.exports = { clean, MAX_LINES };
