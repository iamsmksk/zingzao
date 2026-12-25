// Safety rules for what the agents are given and what they are allowed to change. No vscode here, so it can be tested alone.
//
//   scrub(text)       hides anything that looks like a password, key or card number before the text goes to a model
//   deletions(files)  the files a finished run would delete from the project, so the person is asked first
const RULES = [
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g],
  ["API key", /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/g],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g],
  ["AWS key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/g],
  ["Google key", /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ["login token", /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g],
  ["bearer token", /\b(Bearer\s+)[A-Za-z0-9._~+/-]{20,}=*/gi, "$1"],
  // password = "..." / api_key: ... / TOKEN=...  The name stays so the text still makes sense, the value goes.
  ["secret value", /\b((?:[A-Za-z0-9_-]*(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|credential)[A-Za-z0-9_-]*)\s*[:=]\s*["']?)(?!\[hidden)[^\s"',;()[\]{}<>]{6,}(?![^\s"',;]*[()[\]{}<>])/gi, "$1"],
];

function luhn(digits) {
  let sum = 0, flip = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (flip) { d *= 2; if (d > 9) d -= 9; }
    sum += d; flip = !flip;
  }
  return sum % 10 === 0;
}

// Returns { text, count, kinds }. Short or ordinary words are left alone: only things that look like a real secret go.
function scrub(input) {
  let text = String(input == null ? "" : input), count = 0;
  const kinds = new Set();
  for (const [kind, re, keep] of RULES) {
    text = text.replace(re, (...m) => {
      count++; kinds.add(kind);
      return (keep ? m[1] : "") + "[hidden " + kind + "]";
    });
  }
  // Card numbers: 13 to 19 digits, spaces or dashes allowed, and the check digit must be right, so order numbers are not hidden.
  text = text.replace(/(?<![\d-])\d(?:[ -]?\d){12,18}(?![\d-])/g, (m) => {
    const digits = m.replace(/[ -]/g, "");
    if (digits.length < 13 || digits.length > 19 || !luhn(digits)) return m;
    count++; kinds.add("card number");
    return "[hidden card number]";
  });
  return { text, count, kinds: [...kinds] };
}

const note = (g) => g.count ? "ZingZao hid " + g.count + " secret-looking value" + (g.count === 1 ? "" : "s") + " (" + g.kinds.join(", ") + ") before sending this to the agents." : "";

// The files a run deletes: an approval lists each file with the kind of change.
function deletions(files) {
  return (Array.isArray(files) ? files : []).filter((f) => f && f.change === "deleted").map((f) => String(f.file));
}
function deleteQuestion(list) {
  const shown = list.slice(0, 12).map((f) => "  " + f).join("\n") + (list.length > 12 ? "\n  … and " + (list.length - 12) + " more" : "");
  return {
    title: "Delete " + list.length + " file" + (list.length === 1 ? "" : "s") + " from your project?",
    detail: "This version removes:\n" + shown + "\n\nA backup is saved first, so Undo this run brings them back.",
    label: "Delete and keep",
  };
}

module.exports = { scrub, note, deletions, deleteQuestion, luhn };
