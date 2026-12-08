/* ZingZao: glow toggle, logo splash, readouts, progress meter and test-run notes. Plain JS. */
"use strict";
(function () {
  const root = document.documentElement;
  const hudOn = () => root.dataset.hud === "on";
  const el = (id) => document.getElementById(id);
  let stats = null;

  // ------------------------------------------------ assistant feed (typewriter)
  const queue = []; let typing = false;
  function say(text, kind) {
    queue.push({ text, kind }); if (!typing) next();
  }
  function next() {
    const item = queue.shift(); if (!item) { typing = false; return; }
    typing = true;
    const feed = el("feed"); const p = document.createElement("p");
    p.className = "msg typing " + (item.kind || ""); feed.appendChild(p);
    while (feed.children.length > 40) feed.removeChild(feed.firstChild);
    const speed = hudOn() ? 14 : 0; let i = 0;
    const step = () => {
      if (speed === 0) i = item.text.length; else i += 2;
      p.textContent = item.text.slice(0, i); feed.scrollTop = feed.scrollHeight;
      if (i < item.text.length) setTimeout(step, speed); else { p.classList.remove("typing"); setTimeout(next, 120); }
    };
    step();
  }
  const short = (v) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s.length > 60 ? s.slice(0, 60) + "…" : s; };

  document.addEventListener("tutor:item", (e) => {
    const it = e.detail;
    const what = it.difficulty ? `${it.pattern}, ${it.difficulty}` : it.topic;
    say(`${it.title} (${what}): ${it.visible.length} visible tests, ${it.hidden_count} hidden. Before you type, think of one edge case.`);
  });
  document.addEventListener("tutor:tests", (e) => {
    const d = e.detail; const fail = d.results.find((r) => !r.passed);
    el("sRun") && (el("sRun").textContent = `${d.passed}/${d.total}${d.hidden ? " ALL" : ""}`);
    flash(fail ? "hud-fail" : "hud-pass");
    if (!fail) {
      say(d.hidden ? "All hidden tests pass. Explain your approach and the Big-O to your AI tutor so it gets logged."
        : `All ${d.total} visible tests pass. Run Submit to test against the hidden set.`, "good");
    } else if (fail.group === "hidden") {
      say(`Visible checks pass, but hidden test #${fail.n} fails${fail.error ? " (" + fail.error + ")" : ""}. Think about empty input, one item, duplicates, big numbers.`, "bad");
    } else if (fail.error) {
      say(`Case ${fail.n} crashed: ${short(fail.error)}. Read the line number, then press Visualize to watch it happen.`, "bad");
    } else {
      say(`Case ${fail.n} is wrong. Expected ${short(fail.expected)}, got ${short(fail.got)}. ${d.passed}/${d.total} passing. Try Visualize on that input.`, "bad");
    }
    refreshStats();
  });
  document.addEventListener("tutor:trace", (e) => {
    const r = e.detail;
    say(r.error && !r.steps.length ? `The trace stopped: ${short(r.error)}` : `Trace ready: ${r.steps.length} steps${r.truncated ? " (capped)" : ""}. Step with the arrow keys and watch which variable changes.`, r.error ? "bad" : "");
  });
  document.addEventListener("tutor:hint", (e) => say(`Hint ${e.detail.rung} of ${e.detail.total} shown. Try it before opening the next one.${e.detail.rung >= 4 ? " Logged for review tomorrow." : ""}`));
  document.addEventListener("tutor:error", (e) => say(`Couldn't reach the local server: ${short(e.detail)}. Is practice/server.py still running?`, "bad"));

  function flash(cls) {
    if (!hudOn()) return;
    document.querySelectorAll(".panel.center, .panel.right").forEach((p) => {
      p.classList.remove("hud-pass", "hud-fail"); void p.offsetWidth; p.classList.add(cls);
      setTimeout(() => p.classList.remove(cls), 1900);
    });
  }

  // ------------------------------------------------ stats + ring + clock
  async function refreshStats() {
    try {
      const token = document.querySelector('meta[name="tutor-token"]').content;
      stats = await (await fetch("/api/stats", { headers: { "X-Tutor-Token": token } })).json();
    } catch (e) { return; }
    const pct = stats.total ? Math.round(100 * stats.solved / stats.total) : 0;
    const circ = 156;
    el("ringValue").setAttribute("stroke-dasharray", `${(circ * pct / 100).toFixed(1)} ${circ.toFixed(1)}`);
    el("ringPct").textContent = pct + "%";
    el("sStage").textContent = stats.stage;
    el("sSolved").textContent = `${stats.solved}/${stats.total}`;
    el("sStreak").textContent = `${stats.streak} d`;
    el("sDue").textContent = stats.due;
  }
  setInterval(() => { el("sClock").textContent = new Date().toLocaleTimeString([], { hour12: false }); }, 1000);

  // ------------------------------------------------ typing glow
  const editor = document.querySelector(".editor"); let typingTimer = null;
  el("code").addEventListener("input", () => {
    if (!hudOn()) return;
    editor.classList.add("typing"); clearTimeout(typingTimer);
    typingTimer = setTimeout(() => editor.classList.remove("typing"), 350);
  });

  // ------------------------------------------------ logo splash
  function boot() {
    const box = el("boot"); box.classList.remove("hidden");
    let done = false;
    const finish = () => { if (done) return; done = true; box.classList.add("hidden"); };
    box.onclick = finish; setTimeout(finish, 1800);
  }

  // ------------------------------------------------ toggle
  function apply(on, withBoot) {
    root.dataset.hud = on ? "on" : "off";
    root.dataset.theme = on ? "neon" : "calm";
    localStorage.setItem("tutor.hud", on ? "on" : "off");
    el("hudToggle").textContent = on ? "✦ Glow on" : "✦ Glow";
    if (on && withBoot && !sessionStorage.getItem("tutor.booted")) { sessionStorage.setItem("tutor.booted", "1"); boot(); }
  }
  el("hudToggle").onclick = () => { sessionStorage.removeItem("tutor.booted"); apply(!hudOn(), true); };
  refreshStats().then(() => apply(hudOn(), true));
})();
