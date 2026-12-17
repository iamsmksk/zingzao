// Line-by-line review. The agents' changes arrive as one unified diff (changes.diff). This turns it into files and numbered lines,
// and turns comments on lines into the single note that "Ask for changes" sends back. Nothing here touches your folder.

// A hunk header says how many lines the hunk has, so a changed line that happens to look like a file header stays a line.
function parse(text) {
  const files = [];
  let f = null, h = null, o = 0, n = 0, remOld = 0, remNew = 0;
  for (const raw of String(text == null ? "" : text).split("\n")) {
    if (h && (remOld > 0 || remNew > 0)) {
      const c = raw[0];
      if (c === "+") { h.lines.push({ kind: "add", old: null, new: n++, text: raw.slice(1) }); remNew--; continue; }
      if (c === "-") { h.lines.push({ kind: "del", old: o++, new: null, text: raw.slice(1) }); remOld--; continue; }
      if (c === " " || raw === "") { h.lines.push({ kind: "ctx", old: o++, new: n++, text: raw.slice(1) }); remOld--; remNew--; continue; }
      if (c === "\\") continue;
    }
    if (raw.startsWith("--- before/")) { f = { file: raw.slice(11), hunks: [] }; files.push(f); h = null; remOld = remNew = 0; continue; }
    if (raw.startsWith("+++ after/") && f && !h) { f.file = raw.slice(10); continue; }
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw);
    if (m && f) {
      h = { header: raw, lines: [] }; f.hunks.push(h);
      o = +m[1]; n = +m[3]; remOld = m[2] === undefined ? 1 : +m[2]; remNew = m[4] === undefined ? 1 : +m[4];
    }
  }
  return files.filter((x) => x.hunks.length);
}

const MAX_COMMENTS = 14, MAX_NOTE = 3900;
// comments: [{ file, side: "new" | "old", line, text }]. The code shown in the note is read from the diff, never taken from the caller.
function note(files, comments, message) {
  const out = [];
  for (const c of (Array.isArray(comments) ? comments : []).slice(0, MAX_COMMENTS)) {
    const f = files.find((x) => x.file === c.file);
    if (!f) throw new Error("A comment is about a file that is not in the changes: " + String(c.file).slice(0, 60));
    const text = String(c.text || "").replace(/\s+/g, " ").trim().slice(0, 240);
    if (!text) continue;
    const old = c.side === "old", line = Number.isInteger(c.line) ? c.line : 0;
    let code = "";
    for (const h of f.hunks) for (const l of h.lines) if (!code && (old ? l.old === line && l.kind !== "add" : l.new === line && l.kind !== "del")) code = l.text.trim().slice(0, 100);
    out.push("- " + f.file + ", " + (old ? "old line " : "line ") + line + (code ? " (`" + code + "`)" : "") + ": " + text);
  }
  const msg = String(message || "").trim().slice(0, 600);
  if (!out.length && !msg) throw new Error("Write at least one comment, or a message.");
  const result = (out.length ? "Line-by-line review comments (each one is about one line of your work):\n" + out.join("\n") : "") + (msg ? (out.length ? "\n\n" : "") + msg : "");
  if (result.length > MAX_NOTE) throw new Error("That is too much to send at once. Send fewer comments, then the rest in the next round.");
  return result;
}

module.exports = { parse, note, MAX_COMMENTS };
