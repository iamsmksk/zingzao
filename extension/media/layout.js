// The calmer layout: three areas instead of seven tabs, a Today card, a busy bar and sparkles only on success.
"use strict";
(() => {
  // ---- busy bar: shown while Claude is working on something
  const bar = el("div", { id: "busy", className: "hidden" });
  document.body.prepend(bar);
  const slow = (m) => m.type === "ask" || m.type === "new" || m.type === "simple" || (m.type === "newProject" && m.idea.trim()) ||
    (m.type === "practice" && !/^(overview|drill|solo|guideStop|guideShow|watchNext|watchStop)/.test(m.action));
  let waiting = 0;
  const busy = (n) => { waiting = Math.max(0, n); bar.classList.toggle("hidden", !waiting); };
  window.addEventListener("zing:send", ({ detail }) => { if (slow(detail)) busy(waiting + 1); });
  window.addEventListener("message", ({ data }) => {
    if (data.type === "reply" || data.type === "simple" || data.type === "projectError" || (data.type === "project" && data.name) || data.type === "built" || data.type === "buildFailed" || (data.type === "practice" && slow(data))) busy(waiting - 1);
  });

  if (view === "problem") {
    // "Explain it simply" under the question and under every hint already opened.
    const said = new Map(); // key -> { text } | { error } | { waiting }
    function addSimple(holder, rung) {
      if (!state.item || holder.querySelector(":scope > .simple")) return;
      const key = `${state.item.id}#${rung}`, id = state.item.id;
      const out = el("div", { className: "md simple-text" });
      const button = el("button", { textContent: "Explain it simply" });
      const box = el("div", { className: "simple" }, button, out);
      box.dataset.key = key;
      button.onclick = () => {
        said.set(key, { waiting: true });
        paintSimple(box);
        vscodeApi.postMessage({ type: "simple", id, rung, key });
      };
      holder.append(box);
      paintSimple(box);
    }
    function paintSimple(box) {
      const state_ = said.get(box.dataset.key) || {};
      const button = box.firstChild, out = box.lastChild;
      button.disabled = !!state_.waiting;
      button.classList.toggle("hidden", !!state_.text);
      out.innerHTML = markdown(state_.text || (state_.waiting ? "Thinking..." : state_.error || "")); // markdown() escapes HTML
    }
    const decorate = () => {
      if ($("description").textContent.trim()) addSimple($("description"), 0);
      [...$("hintList").querySelectorAll(":scope > .hint")].forEach((hint, i) => {
        if (!hint.classList.contains("locked")) addSimple(hint, i + 1);
      });
    };
    new MutationObserver(decorate).observe($("description"), { childList: true });
    new MutationObserver(decorate).observe($("hintList"), { childList: true });
    document.addEventListener("tutor:item", decorate);
    window.addEventListener("message", ({ data }) => {
      if (data.type !== "simple") return;
      said.set(data.key, data.error ? { error: data.error } : { text: data.text });
      for (const box of document.querySelectorAll(".simple")) if (box.dataset.key === data.key) paintSimple(box);
    });
    // "How to run" describes terminal commands and the old web page; the buttons here replace it.
    document.addEventListener("tutor:item", () => {
      const heading = [...$("description").querySelectorAll("h1,h2,h3,h4")].find((h) => h.textContent.trim() === "How to run");
      if (!heading) return;
      let node = heading;
      do { const next = node.nextElementSibling; node.remove(); node = next; } while (node && !/^H[1-4]$/.test(node.tagName));
    });
    $("interviewToggle").addEventListener("change", () =>
      vscodeApi.postMessage({ type: "interview", on: $("interviewToggle").checked, minutes: $("interviewMinutes").value }));
    // Interview settings and arrows live behind one button.
    const top = document.querySelector(".topbar");
    top.classList.add("compact");
    top.insertBefore(el("button", { id: "more", textContent: "⋯", title: "Previous, next and interview mode",
      onclick: () => top.classList.toggle("compact") }), $("itemSelect").nextSibling);
    return;
  }

  // ---- three areas
  const AREAS = { Learn: ["guide", "tutor"], Check: ["tests", "viz", "board"], Train: ["practice", "drill"] };
  const nav = document.querySelector('.tabs[data-group="right"]');
  const areas = el("div", { id: "areas" });
  nav.parentElement.prepend(areas);
  const buttons = Object.entries(AREAS).map(([name, tabs]) => {
    const button = el("button", { textContent: name, onclick: () => showTab("right", tabs[0]) });
    areas.append(button);
    return [button, tabs];
  });
  const plainShowTab = showTab;
  const sync = (tab) => {
    for (const [button, tabs] of buttons) button.classList.toggle("active", tabs.includes(tab));
    const group = Object.values(AREAS).find((tabs) => tabs.includes(tab)) || [];
    for (const t of nav.querySelectorAll(".tab")) t.classList.toggle("hidden", !group.includes(t.dataset.tab));
  };
  window.addEventListener("message", ({ data }) => { if (data.type === "openHelp") showTab("right", "help"); });
  showTab = (group, tab) => { plainShowTab(group, tab); if (group === "right") sync(tab); };
  showTab("right", "guide");

  window.addEventListener("message", ({ data }) => {
    if (data.type !== "interview" || state.interview === data.on) return;
    $("interviewMinutes").value = data.minutes;
    $("interviewToggle").checked = data.on;
    $("interviewToggle").onchange({ target: $("interviewToggle") });
  });

  // ---- Today card at the top of Learn
  const today = el("div", { className: "card", id: "today" });
  document.querySelector('.tabbody[data-tab="guide"]').prepend(today);
  let overview = null, drills = null;
  const refresh = () => {
    if (!state.item) return;
    vscodeApi.postMessage({ type: "practice", action: "overview", id: state.item.id });
    vscodeApi.postMessage({ type: "practice", action: "drills", id: state.item.id });
  };
  const go = (id) => { show(id); vscodeApi.postMessage({ type: "goto", id }); };
  function paint() {
    const review = overview && overview.due[0], next = overview && overview.next;
    today.replaceChildren(el("h4", { textContent: "Today" }),
      el("button", { textContent: drills === 0 ? "1. Warm-up done ✓" : `1. Warm up: ${drills ?? "…"} drills`, onclick: () => { showTab("right", "drill"); refresh(); } }),
      el("button", { textContent: next ? `2. Lesson: ${next.title}` : "2. Pick a question", onclick: () => next && go(next.id) }),
      el("button", { textContent: review ? `3. Review: ${review.title}` : "3. No review due ✓", onclick: () => review && go(review.id) }));
  }
  window.addEventListener("message", ({ data }) => {
    if (data.type !== "practice" || data.error) return;
    if (data.action === "overview") { overview = data.data; paint(); }
    if (data.action === "drills") { drills = data.data.due.length; paint(); }
    if (data.action === "drillCheck" && data.data.due) { drills = data.data.due.length; paint(); }
  });
  document.addEventListener("tutor:item", () => { recapCard.classList.add("hidden"); refresh(); });
  paint();

  // ---- recap card and sparkles after a pass
  const recapCard = el("div", { className: "card hidden", id: "recap" });
  document.querySelector('.tabbody[data-tab="tests"]').prepend(recapCard);
  function sparkle() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (let i = 0; i < 28; i++) {
      const s = el("span", { className: "spark", textContent: "✦" });
      s.style.left = Math.random() * 100 + "vw";
      s.style.top = Math.random() * 60 + "vh";
      s.style.animationDelay = Math.random() * 0.5 + "s";
      document.body.append(s);
      setTimeout(() => s.remove(), 1800);
    }
  }
  document.addEventListener("tutor:tests", ({ detail }) => {
    recapCard.classList.add("hidden");
    if (detail.passed === detail.total) sparkle();
  });
  window.addEventListener("message", ({ data }) => {
    if (data.type !== "recap") return;
    const r = data.recap;
    recapCard.replaceChildren(el("h4", { textContent: "Recap: solved!" }),
      el("p", { textContent: "You used: " + (r.used.join(", ") || "plain statements") }),
      el("p", { textContent: `Runs: ${r.runs} · Hints: ${r.hints}` }),
      el("p", { textContent: r.tripped.length ? "Tripped you up: " + r.tripped.join(" / ") : "No errors along the way." }));
    recapCard.classList.remove("hidden");
    showTab("right", "tests");
  });
})();
