// Hover explanations, the Help page and the Focus / ZingZao look switch. Loaded last.
"use strict";
(() => {
  // ---- what each thing is, shown when the pointer rests on it
  const BY_SELECTOR = [
    ["#itemSelect", "Choose a question. Ones you create appear under 'my questions'."],
    ["#more", "Show the previous/next arrows and interview mode."],
    ["#prevItem", "Open the previous question."], ["#nextItem", "Open the next question."],
    ["#interviewToggle, .switch", "Interview practice: a timer, fewer hints, and you explain before submitting."],
    ["#interviewMinutes", "How long the interview timer runs."],
    ["#newQuestion", "Paste any programming question and the tutor turns it into an exercise with hints and tests."],
    ["#composer button", "Build the exercise from what you pasted. It takes up to a minute or two."],
    ['.tab[data-tab="desc"]', "What the question asks, with examples."],
    ['.tab[data-tab="hints"]', "Four hints, from a small nudge to a code outline. Open one at a time."],
    ['.tab[data-tab="notes"]', "Your own notes for this question."],
    ['.tab[data-tab="guide"]', "A lesson that walks you through the question step by step."],
    ['.tab[data-tab="tutor"]', "Ask anything about this question or your code."],
    ['.tab[data-tab="tests"]', "Results of Run and Submit: what went in, what was expected, what you produced."],
    ['.tab[data-tab="viz"]', "Watch your code run one line at a time and see every value change."],
    ['.tab[data-tab="board"]', "A sketch pad for drawing your idea."],
    ['.tab[data-tab="practice"]', "Exercises that train understanding: predict, test, explain, bug hunt, twist, solo."],
    ['.tab[data-tab="drill"]', "Type small code patterns from memory."],
    ["#customInput", "The input used when you visualize."],
    ["#vSlider", "Drag to move through the steps of your program."],
    ["#vFirst", "Go to the first step."], ["#vPrev", "One step back."], ["#vPlay", "Play or pause."], ["#vNext", "One step forward."], ["#vLast", "Go to the last step."],
    ["#chatInput", "Type a question for your tutor and press Enter."],
    ["#help", "How to use everything."],
  ];
  const BY_AREA = {
    Learn: "Learn: a guided lesson and the tutor chat.", Check: "Check: test results, step-by-step view and sketch board.",
    Train: "Train: practice exercises and syntax drills.",
  };
  const BY_LABEL = {
    "Watch me solve it": "The tutor types the solution line by line and explains each line. Then you try.",
    "Type it again": "Retype a solution from your book, with more lines hidden each round, until you write it from memory.",
    "Peek": "Shows the hidden lines for four seconds.", "Next round": "Clears the file and hides more lines.",
    "Show another way": "A different method for the same question. Both are kept in your book.",
    "Open my coding book": "A PDF of every walkthrough and diagram so far.",
    "Start typing": "The tutor types the first line.", "Next line": "The tutor types the next line, when you are ready.", "Now I try": "Puts your file back so you can write it yourself.",
    "Start lesson": "Get this question broken into small steps. Help shrinks as you improve.",
    "Check my plan": "The tutor tells you whether you understood the question, before you write code.",
    "Check my step": "Checks the line you just wrote in your file.", "Show me": "Reveals the answer for this step so you can type it. It counts as needing help.",
    Stop: "Leave the lesson. Autocomplete goes back to how you had it.", "Ask the tutor": "Send your question. The tutor hints before it answers.",
    Check: "Check what you typed.", "Check my prediction": "Runs your code and compares with your guess.",
    "Check my test case": "Is the output you expect really right for this question?", "Check my explanation": "The tutor challenges your approach and Big-O.",
    "New bug hunt": "Get code with one hidden mistake.", "Try this input": "Does this input make the buggy code give a wrong result?",
    "Give me a twist": "The same question with one rule changed.", "Start / leave solo round": "No hints, tutor or autocomplete until Submit passes.",
    "Explain it simply": "The same thing in everyday words. It adds no new clues.",
    Projects: "Make or open a project with several files and folders.", "Create project": "With a description, your tutor plans the files and steps. You write the code.",
    "Add file": "Add a file. Include a folder with a slash, such as utils/helpers.py.", "Run project": "Runs main.py in the terminal below.",
    "Back to questions": "Leave the project and return to the exercises.", "Explain a stack": "A plain explanation with a diagram.", "Explain a queue": "A plain explanation with a diagram.", "What is a REST API?": "How programs talk over the web, with a picture and an example to run.",
    "Explain a CNN": "How image-recognising networks work, with a diagram.", "Explain a Transformer": "The design behind today's AI chat models, with a diagram.", "⤢ View large": "Open this diagram full size in the middle of the screen.",
    "What next? (hint)": "One hint for the next small step in your project.",
    "Flowchart my code": "Draws what your current code does.", "Help me plan": "Brainstorm the steps before you write code.",
    "Save note": "Save this note with the question.", "+ New question": "Paste any programming question to practise it here.",
  };
  const tip = el("div", { id: "tip", className: "hidden", role: "tooltip" });
  document.body.append(tip);
  let helpOn = localStorage.getItem("zing.hover") !== "off", timer = null;
  function describe(node) {
    for (let n = node; n && n !== document.body; n = n.parentElement) {
      if (n.tagName === "BUTTON" && n.closest("#areas") && BY_AREA[n.textContent]) return [n, BY_AREA[n.textContent]];
      const found = BY_SELECTOR.find(([selector]) => n.matches(selector));
      if (found) return [n, found[1]];
      const label = n.tagName === "BUTTON" || n.tagName === "SUMMARY" ? n.textContent.trim() : "";
      if (BY_LABEL[label]) return [n, BY_LABEL[label]];
    }
    return null;
  }
  const hide = () => { clearTimeout(timer); tip.classList.add("hidden"); };
  document.addEventListener("mouseover", (e) => {
    hide();
    const found = helpOn && describe(e.target);
    if (!found) return;
    timer = setTimeout(() => {
      const [node, text] = found, box = node.getBoundingClientRect();
      node.removeAttribute("title");
      tip.textContent = text;
      tip.classList.remove("hidden");
      tip.style.left = Math.max(4, Math.min(box.left, innerWidth - tip.offsetWidth - 4)) + "px";
      tip.style.top = (box.bottom + tip.offsetHeight + 8 > innerHeight ? box.top - tip.offsetHeight - 6 : box.bottom + 6) + "px";
    }, 450);
  });
  document.addEventListener("mousedown", hide);
  document.addEventListener("scroll", hide, true);

  // ---- Focus (default) or the full ZingZao glow
  const applyLook = (look) => document.body.classList.toggle("glow", look === "zing");
  window.addEventListener("message", ({ data }) => {
    if (data.type !== "settings") return;
    applyLook(data.look);
    helpOn = data.hover !== false;
    localStorage.setItem("zing.hover", helpOn ? "on" : "off");
    if (lookButton) {
      lookButton.textContent = data.look === "zing" ? "Look: ZingZao (glow). Switch to Focus" : "Look: Focus. Switch to ZingZao glow";
      hoverButton.textContent = helpOn ? "Hover explanations: on" : "Hover explanations: off";
      providerLine.textContent = "Your tutor is: " + data.provider;
    }
  });

  let lookButton = null, hoverButton = null, providerLine = null;
  if (view !== "results") return;

  // ---- Help page
  const nav = document.querySelector('.tabs[data-group="right"]');
  const body = el("div", { className: "tabbody hidden" });
  body.dataset.group = "right";
  body.dataset.tab = "help";
  nav.parentElement.append(body);
  document.getElementById("areas").append(el("button", { id: "help", textContent: "?", onclick: () => showTab("right", "help") }));
  const send = (type) => vscodeApi.postMessage({ type });
  lookButton = el("button", { textContent: "Look: Focus. Switch to ZingZao glow", onclick: () => send("toggleLook") });
  hoverButton = el("button", { textContent: "Hover explanations: on", onclick: () => send("toggleHover") });
  providerLine = el("p", { textContent: "Your tutor is: Claude" });
  const section = (title, lines, open) => el("details", { open: !!open }, el("summary", { textContent: title }),
    el("ul", {}, ...lines.map((line) => el("li", { textContent: line }))));
  body.append(
    el("h4", { textContent: "How to use ZingZao" }),
    el("p", { className: "muted", textContent: "ZingZao is a wrapper around VSCodium (the free community build of VS Code) that adds a tutor and lessons. You bring your own AI." }),
    section("Start here (15 minutes a day)", [
      "Learn: look at the Today card and do the warm-up drills.",
      "Pick a question on the left and read it.",
      "In Guide, write your plan in plain words, then Start lesson.",
      "Type each step yourself and press Check my step.",
      "When it passes, try Train → Explain it back.",
    ], true),
    section("Buttons above your code", [
      "▷ Run (Ctrl+Enter): try your code on the examples.",
      "✓✓ Submit: also tries hidden cases.",
      "Eye: watch it run line by line.", "Bulb: next hint.",
      "Sparkle or crossed circle: autocomplete on or off.", "Speech bubble: the tutor comments on your code.",
      "Right-click a line: Explain this line.",
      "Explain it simply (left side): the question or an opened hint in everyday words.",
    ]),
    section("Learn, Check, Train", [
      "Learn → Guide: step-by-step lessons. Tutor: free questions.",
      "Check → Tests, Visualizer, Board.",
      "Train → Practice (predict, test cases, explain, bug hunt, twist, solo) and Drill.",
    ]),
    section("Projects and ideas", ["Press Projects on the left, name it, say what it should do.", "Click a file to open it; Add file makes new ones and folders.", "Run project runs main.py. Type any input in the terminal below.",
      "In Learn → Tutor ask about your project or any idea; it can draw diagrams."]),
    section("Your own questions", ["Press + New question on the left, paste it, press Set up exercise.", "Compare the description with your original; the AI can misread.", "Never paste anything private."]),
    section("When something goes wrong", [
      "Panels missing: choose Manage folder trust and trust the zing folder.",
      "Nothing responds: close ZingZao and open it again.",
      "Tutor errors: check you are signed in, or pick another AI below.",
    ]),
    el("h4", { textContent: "Settings" }), providerLine,
    el("button", { textContent: "Choose your AI", onclick: () => send("chooseProvider") }), lookButton, hoverButton);
})();
