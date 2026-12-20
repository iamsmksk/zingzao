// A strip at the top of the Coach: how much of the Claude and Codex 5-hour and weekly limits is used.
// The editor sends the numbers; this only draws them. Loaded after shim.js, which provides vscodeApi.
"use strict";
(function () {
  if (document.body.dataset.view !== "results") return;
  const bar = document.createElement("div");
  bar.className = "zing-usage";
  bar.hidden = true;
  document.body.prepend(bar);
  let busy = false, last = null;
  const span = (sec) => { const m = Math.round(sec / 60); return m >= 60 ? Math.floor(m / 60) + "h " + (m % 60) + "m" : m + "m"; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  function draw() {
    if (!last) { bar.hidden = true; return; }
    bar.hidden = false;
    bar.replaceChildren(el("b", "", "Plan limits"));
    last.rows.forEach((r) => {
      if (r.agent === "others") return;
      const line = el("div", "zu-row");
      line.append(el("span", "", r.label));
      if (r.windows.length) {
        r.windows.forEach((w) => {
          const p = document.createElement("progress"); p.max = 100; p.value = w.pct;
          const one = el("span", "zu-w zu-" + w.level);
          one.title = w.label + " window: resets in " + span(w.resetsInSec);
          one.append(el("small", "", w.label), p, el("b", "", Math.round(w.pct) + "%"), el("small", "", "resets in " + span(w.resetsInSec)));
          line.append(one);
        });
        if (r.old) line.append(el("small", "", "(as of " + span(r.ageSec) + " ago)"));
      } else line.append(el("small", "", r.note));
      bar.append(line);
    });
    const b = el("button", "", busy ? "Asking Claude..." : "Check now");
    b.disabled = busy;
    b.title = "Makes one tiny Claude call (a few cents of your plan) to read the current numbers";
    b.onclick = () => { busy = true; draw(); vscodeApi.postMessage({ type: "usage-refresh" }); };
    bar.append(b);
    if (last.error) bar.append(el("small", "", last.error));
  }
  window.addEventListener("message", ({ data }) => { if (data && data.type === "usage") { last = data; busy = false; draw(); } });
  vscodeApi.postMessage({ type: "usage-get" });
  setInterval(() => vscodeApi.postMessage({ type: "usage-get" }), 60000);
})();
