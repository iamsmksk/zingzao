// The Guide and Drill tabs. Loaded after practice.js.
"use strict";
(() => {
  if (view !== "results") return;
  const nav = document.querySelector('.tabs[data-group="right"]');
  function addTab(key, label, first) {
    const tab = el("button", { className: "tab", textContent: label });
    const body = el("div", { className: "tabbody hidden" });
    tab.dataset.tab = body.dataset.tab = key;
    body.dataset.group = "right";
    if (first) nav.prepend(tab); else nav.append(tab);
    nav.parentElement.append(body);
    return [tab, body];
  }
  const send = (action, input) => vscodeApi.postMessage({ type: "practice", action, id: state.item && state.item.id, input });
  const button = (label, onclick, primary) => el("button", { textContent: label, onclick, className: primary ? "primary" : "" });
  const code = (text) => el("div", { className: "code", textContent: text });

  // ---- Guide
  const [, guideBody] = addTab("guide", "Guide", true);
  const plan = el("textarea", { rows: 3, placeholder: "What goes in? What should come out? What steps would you take?" });
  const card = el("div"), message = el("p", { className: "result" });
  const say = (text, bad) => { message.textContent = text; message.className = "result" + (bad ? " bad" : ""); };
  const ask = (action, input, wait = "Working...") => { say(wait); send(action, input); };
  const start = button("Start lesson", () => ask("guideStart", {}, "Preparing your lesson. This takes a few seconds..."), true);
  const controls = el("div", { className: "row hidden" },
    button("Check my step", () => ask("guideCheck"), true), button("Show me", () => ask("guideShow")), button("Stop", () => ask("guideStop")));
  const walkCard = el("div");
  function showWalk(w) {
    const parts = [];
    if (w.intro) {
      if (w.intro.method) parts.push(el("p", { className: "muted", textContent: "Method: " + w.intro.method }));
      if (w.intro.diagram) {
        const svg = String(w.intro.diagram);
        const big = () => vscodeApi.postMessage({ type: "bigDiagram", svg });
        const full = svg.includes("xmlns=") ? svg : svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
        parts.push(el("img", { alt: "How this method works", style: "width:100%;cursor:zoom-in", src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(full), onclick: big }),
          button("⤢ View large", big));
      }
      parts.push(el("h4", { textContent: "1. What is being asked" }), el("p", { textContent: w.intro.understand }),
        el("h4", { textContent: "2. An example by hand" }), el("p", { className: "notes", textContent: w.intro.example }),
        el("h4", { textContent: "3. The pattern: " + w.intro.pattern.name }), el("p", { textContent: "Spot it when: " + w.intro.pattern.spot }),
        el("h4", { textContent: "4. The plan" }), el("ol", {}, ...w.intro.plan.map((p) => el("li", { textContent: p }))));
    } else {
      parts.push(el("p", { className: "muted", textContent: `Line ${w.number} of ${w.total}` }), code(w.code), el("p", { textContent: w.note }));
    }
    if (w.done) {
      parts.push(el("h4", { textContent: "Remember this pattern: " + w.pattern.name }), el("p", { textContent: w.pattern.spot }),
        el("p", { textContent: "Ask yourself when you try:" }), el("ul", {}, ...(w.recall || []).map((q) => el("li", { textContent: q }))));
    }
    const next = button(w.done ? "Now I try" : w.number ? "Next line" : "Start typing", () => {
      next.disabled = true;
      send(w.done ? "watchStop" : "watchNext");
    }, true);
    if (w.done) {
      parts.push(button("Show another way", () => ask("watchStart", { other: true }, "Finding a different method. About half a minute...")));
    }
    walkCard.replaceChildren(el("div", { className: "card", id: "walk" }, ...parts, next,
      ...(w.done ? [] : [button("Stop", () => send("watchStop"))])));
    walkCard.scrollIntoView({ block: w.intro ? "start" : "end" });
  }
  function showRetype(r) {
    const last = r.round === r.rounds - 1;
    const hidden = r.lines.some((l) => l.hidden);
    const text = (reveal) => r.lines.map((l) => (l.hidden && !reveal ? (last ? "····" : l.text.match(/^\s*/)[0] + "····") : l.text)).join("\n");
    const box = code(text(false));
    box.style.whiteSpace = "pre-wrap";
    const parts = [
      el("h4", { textContent: `Type it again: round ${r.round + 1} of ${r.rounds}` }),
      el("p", { className: "muted", textContent: ["Copy it, and say what each line does.", "Some lines are hidden.", "Most lines are hidden.", "All from memory."][r.round] }),
      el("p", { textContent: "Method: " + r.names[r.method] }),
      el("ol", {}, ...r.plan.map((p) => el("li", { textContent: p }))), box,
      el("p", { className: "muted", textContent: `${r.matched} of ${r.total} lines match` }),
    ];
    if (hidden) parts.push(button("Peek", () => { box.textContent = text(true); setTimeout(() => (box.textContent = text(false)), 4000); }));
    if (r.done && !last) parts.push(button("Next round", () => ask("watchType", { next: true }, ""), true));
    if (r.done && last) parts.push(el("p", { textContent: "You wrote it from memory. Well done." }));
    if (r.round === 0 && !r.matched) {
      r.names.forEach((name, i) => i !== r.method && parts.push(button("Use: " + name, () => ask("watchType", { method: i }, "Setting up..."))));
    }
    parts.push(button(r.done && last ? "Finish" : "Stop", () => send("watchStop")));
    walkCard.replaceChildren(el("div", { className: "card", id: "walk" }, ...parts));
    if (!r.matched) walkCard.scrollIntoView({ block: "start" });
  }
  guideBody.append(
    el("p", { className: "muted", textContent: "I walk you through one small step at a time, and help less as you improve." }),
    el("div", { className: "card" }, el("h4", { textContent: "First: your plan" }), plan,
      button("Check my plan", () => { if (plan.value.trim()) ask("guidePlan", { text: plan.value }); })),
    el("div", { className: "card" }, el("h4", { textContent: "New to this? Watch first" }),
      el("p", { className: "muted", textContent: "I solve it in your editor, one line at a time, and explain why each line is there. Then you do it." }),
      button("Watch me solve it", () => { endLesson(); ask("watchStart", {}, "Working out how to teach this. About half a minute..."); }, true),
      button("Type it again", () => { endLesson(); ask("watchType", {}, "Setting up..."); }),
      button("Open my coding book", () => ask("watchBook", {}, "Opening your book..."))),
    walkCard, start, card, controls, message);

  function showStep(step) {
    const names = ["Together", "Fill the gaps", "Plan only"];
    card.replaceChildren(el("div", { className: "card" },
      el("p", { className: "muted", textContent: `Level ${step.level}: ${names[step.level - 1]} · Step ${step.number} of ${step.total}` }),
      el("h4", { textContent: step.label }), el("p", { textContent: step.plain }),
      ...(step.example ? [el("p", { className: "muted", textContent: "A similar problem, solved: " + step.example.task }), code(step.example.code)] : []),
      ...(step.blank ? [el("p", { className: "muted", textContent: "Fill in the blanks:" }), code(step.blank)] : [])));
    start.classList.add("hidden");
    controls.classList.remove("hidden");
    card.scrollIntoView({ block: "start" });
  }
  function endLesson() {
    card.replaceChildren();
    start.classList.remove("hidden");
    controls.classList.add("hidden");
  }

  // ---- Drill
  const [drillTab, drillBody] = addTab("drill", "Drill");
  let queue = [];
  const task = el("p"), meaning = el("p", { className: "muted" }), answer = el("div", { className: "code hidden" }), verdict = el("p", { className: "result" });
  const typed = el("textarea", { rows: 8, className: "typing", spellcheck: false, placeholder: "Type it from memory (Ctrl+Enter to check)" });
  const check = button("Check", () => { if (queue.length && typed.value.trim()) send("drillCheck", { drill: queue[0].id, typed: typed.value }); }, true);
  const reveal = button("Show me", () => { if (queue.length) send("drillShow", { drill: queue[0].id }); });
  const area = el("div", {}, task, typed, el("div", { className: "row" }, check, reveal), answer, meaning);
  drillBody.append(el("p", { className: "muted", textContent: "Five short patterns a day, typed by hand, until your fingers know them." }), area, verdict);
  typed.addEventListener("paste", (e) => e.preventDefault()); // the point is to type it
  typed.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); check.onclick(); }
    else if (e.key === "Tab") { e.preventDefault(); typed.setRangeText("    ", typed.selectionStart, typed.selectionEnd, "end"); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const line = typed.value.slice(0, typed.selectionStart).split("\n").pop();
      const indent = line.match(/^ */)[0] + (line.trimEnd().endsWith(":") ? "    " : "");
      typed.setRangeText("\n" + indent, typed.selectionStart, typed.selectionEnd, "end");
    }
  });
  function showDrill() {
    area.classList.toggle("hidden", !queue.length);
    typed.value = "";
    answer.classList.add("hidden");
    if (!queue.length) { verdict.textContent = "Done for today. Come back tomorrow!"; return; }
    task.textContent = `${queue.length} left · ${queue[0].task}`;
    meaning.textContent = "Remember: " + queue[0].meaning;
  }
  drillTab.addEventListener("click", () => { verdict.textContent = ""; send("drills"); });

  window.addEventListener("message", ({ data }) => {
    if (data.type === "explained") { showTab("right", "tutor"); addChat("Tutor", data.text); return; }
    if (data.type !== "practice") return;
    const d = data.data || {};
    if (data.action.startsWith("drill")) {
      if (data.error) { verdict.textContent = data.error; return; }
      if (data.action === "drillShow") { answer.textContent = d.answer; answer.classList.remove("hidden"); verdict.textContent = "Read it, then type it yourself."; typed.value = ""; return; }
      if (data.action === "drills") { queue = d.due; showDrill(); return; }
      if (d.right) { queue = queue.slice(1); showDrill(); if (queue.length) verdict.textContent = "Correct!"; }
      else verdict.textContent = "Not quite. Check the colons, indentation and names, or press Show me.";
      return;
    }
    if (data.action.startsWith("watch")) {
      if (data.error) { walkCard.querySelector("button")?.removeAttribute("disabled"); say(data.error, true); return; }
      if (d.closed) walkCard.replaceChildren();
      if (d.watch) showWalk(d.watch);
      if (d.retype) showRetype(d.retype);
      if (d.text !== undefined) say(d.text);
      return;
    }
    if (!data.action.startsWith("guide")) return;
    if (data.error) { say(data.error, true); return; }
    if (d.step) showStep(d.step);
    if (d.done) endLesson();
    if (d.reveal) card.firstChild && card.firstChild.append(code(d.reveal));
    say(d.text || "", d.right === false);
  });

  let shown = null;
  document.addEventListener("tutor:item", ({ detail }) => {
    if (detail.id === shown) return;
    if (shown && !controls.classList.contains("hidden")) vscodeApi.postMessage({ type: "practice", action: "guideStop", id: shown });
    if (walkCard.firstChild && shown) vscodeApi.postMessage({ type: "practice", action: "watchStop", id: shown });
    walkCard.replaceChildren();
    shown = detail.id;
    plan.value = "";
    endLesson();
    say("");
  });
})();
