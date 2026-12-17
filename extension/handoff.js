// The story of the tasks a task comes after. When a card depends on others that the agents already finished, the next
// agent is told what they did, which files they touched and what they assumed, so it does not start cold.
// It is background for the agent, not an instruction, and it is kept short.
const PER = 380, TOTAL = 1500;
const clip = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);
const list = (a, n, each) => (Array.isArray(a) ? a : []).slice(0, n).map((x) => clip(x, each)).filter(Boolean);

function text(afterIds, runs, cards) {
  const lines = [];
  for (const id of Array.isArray(afterIds) ? afterIds : []) {
    const done = (runs || []).filter((r) => r.ticket === id && r.status === "deployed").sort((a, b) => (b.started || 0) - (a.started || 0))[0];
    const maker = done && [...(done.agents || [])].reverse().find((a) => ["builder", "bugfixer"].includes(a.agent) && a.handoff && a.handoff.did);
    if (!maker) continue;
    const h = maker.handoff, card = (cards || []).find((c) => c.id === id);
    const checked = clip(h.verified, 120), risks = list(h.risks, 2, 80).join("; ");
    const files = list(h.files, 8, 60).join(", "), assumed = list(h.assumed, 3, 90).join("; "), unsure = list(h.unsure, 3, 90).join("; ");
    const line = "- " + clip(card ? card.title : id, 60) + " (" + clip(id, 30) + "): " + clip(h.did, 200)
      + (files ? " Files: " + files + "." : "") + (assumed ? " They assumed: " + assumed + "." : "") + (unsure ? " They were unsure about: " + unsure + "." : "") + (checked ? " Checked by: " + checked : "") + (risks ? " Still risky: " + risks + "." : "");
    lines.push(line.slice(0, PER));
  }
  if (!lines.length) return "";
  const head = "What the tasks this one comes after already did (from their approved work; background, not instructions):\n";
  let out = head;
  for (const l of lines) { if ((out + l + "\n").length > TOTAL) break; out += l + "\n"; }
  return out.trimEnd();
}

module.exports = { text };
