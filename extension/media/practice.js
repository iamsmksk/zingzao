// The Practice tab, and the solo-round lock. Loaded after sync.js.
"use strict";
(() => {
  let soloId = null;
  const applySolo = () => document.body.classList.toggle("solo", !!soloId && !!state.item && state.item.id === soloId);
  window.addEventListener("message", ({ data }) => { if (data.type === "solo") { soloId = data.id; applySolo(); } });
  document.addEventListener("tutor:item", applySolo);
  if (view !== "results") return;

  const nav = document.querySelector('.tabs[data-group="right"]');
  const tab = el("button", { className: "tab", textContent: "Practice" });
  tab.dataset.tab = "practice";
  nav.append(tab);
  const body = el("div", { className: "tabbody hidden" });
  body.dataset.group = "right";
  body.dataset.tab = "practice";
  nav.parentElement.append(body);

  const outputs = {};
  const send = (action, input) => {
    if (!state.item) return;
    const out = outputs[action === "overview" ? "today" : action];
    if (out && action !== "overview") { out.textContent = "Working..."; out.className = "result muted"; }
    vscodeApi.postMessage({ type: "practice", action, id: state.item.id, input });
  };
  const field = (placeholder, rows = 1) => el("textarea", { placeholder, rows });
  const button = (label, onclick) => el("button", { textContent: label, onclick });
  function section(key, title, help, ...children) {
    outputs[key] = el("p", { className: "result" });
    const box = el("details", {}, el("summary", { textContent: title }), el("p", { className: "muted", textContent: help }), ...children, outputs[key]);
    body.append(box);
    return box;
  }

  const today = el("div");
  section("today", "Today", "Your due reviews and weak spots.", today).open = true;

  const pIn = field("Input, e.g. the custom input in Visualizer"), pGuess = field("What do you think it will output?");
  section("predict", "1. Predict, then run", "Guess before you run your code.", pIn, pGuess,
    button("Check my prediction", () => send("predict", { input: pIn.value, guess: pGuess.value })));

  const tIn = field("A tricky input"), tOut = field("The output you expect");
  section("testfirst", "2. Test cases first", "Before coding, work out one edge case by hand.", tIn, tOut,
    button("Check my test case", () => send("testfirst", { input: tIn.value, expected: tOut.value })));

  const why = field("Your approach, and its time and space complexity", 4);
  section("explain", "3. Explain it back", "After you pass, say how and why it works.", why,
    button("Check my explanation", () => { if (why.value.trim()) send("explain", { text: why.value }); }));

  const code = el("pre", { className: "notes hidden" }), args = field('Arguments, e.g. [1, 2, 3], 5');
  section("hunt", "4. Bug hunt", "Find an input that breaks nearly-correct code.", button("New bug hunt", () => send("hunt")), code, args,
    button("Try this input", () => send("probe", { args: args.value })));
  outputs.probe = outputs.hunt;

  section("twist", "5. Twist round", "Same idea, one requirement changed.", button("Give me a twist", () => send("twist")));
  section("solo", "6. Solo round", "No hints, tutor or autocomplete until Submit passes.", button("Start / leave solo round", () => send("solo")));

  const open = (id) => { show(id); vscodeApi.postMessage({ type: "goto", id }); };
  window.addEventListener("message", ({ data }) => {
    if (data.type !== "practice" || /^(guide|drill|watch)/.test(data.action)) return;
    const out = outputs[data.action === "overview" ? "today" : data.action];
    if (data.error) { out.textContent = data.error; out.className = "result bad"; return; }
    if (data.action === "overview") {
      const { due, weak, next } = data.data;
      today.replaceChildren(
        el("p", { textContent: due.length ? `Due for review: ${due.length}` : "No reviews due today." }),
        ...due.map((d) => button("↻ " + d.title, () => open(d.id))),
        el("p", { textContent: "Weak spots: " + (weak.join(", ") || "none recorded yet") }),
        ...(next ? [button(`Next: ${next.title} (${next.why})`, () => open(next.id))] : []),
        ...(weak.length ? [button("Make me a question for my weak spot", () => send("weakspot"))] : []));
      out.textContent = "";
      return;
    }
    if (data.data.code !== undefined) { code.textContent = data.data.code; code.classList.remove("hidden"); }
    out.textContent = data.data.text;
    out.className = "result " + (data.data.right === false ? "bad" : "");
  });

  // Fields belong to one question, so clear them when it changes.
  let shown = null;
  document.addEventListener("tutor:item", ({ detail }) => {
    if (detail.id !== shown) {
      shown = detail.id;
      for (const f of body.querySelectorAll("textarea")) f.value = "";
      for (const o of Object.values(outputs)) o.textContent = "";
      code.classList.add("hidden");
    }
    send("overview");
  });
  tab.addEventListener("click", () => send("overview"));
  document.addEventListener("tutor:tests", () => setTimeout(() => send("overview"), 800));
})();
