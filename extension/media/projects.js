// Projects on the left, and diagrams plus project-aware chat on the right. Loaded after help.js.
"use strict";
(() => {
  const post = (message) => vscodeApi.postMessage(message);
  let current = null; // { name, files, open }

  if (view === "problem") {
    const picker = el("select", { id: "projectPick" });
    const title = el("input", { id: "projectName", placeholder: "Project name, e.g. To-do list" });
    const idea = el("textarea", { id: "projectIdea", rows: 4, placeholder: "What should it do? (optional: your tutor then plans the files and steps)" });
    const create = el("button", { className: "primary", textContent: "Create project" });
    const note = el("p", { className: "muted" });
    const maker = el("div", { id: "projectMaker", className: "hidden" }, picker, title, idea, create, note);
    const open = el("button", { id: "projects", textContent: "Projects", onclick: () => { maker.classList.toggle("hidden"); post({ type: "projects" }); } });
    // Switch between the lessons and any file or folder on the computer, like a normal editor.
    const go = (label, action, title) => el("button", { textContent: label, title, onclick: () => post({ type: "workspace", action }) });
    const switcher = el("div", { id: "switcher" },
      go("Lessons", "lessons", "Back to the lesson exercise and the Coach (from your own folder: opens the lessons)"), go("Open folder", "openFolder", "Open any folder on your computer, where it is"),
      go("Open file", "openFile", "Open a Python file"), go("New file", "newFile", "A new empty Python file"),
      go("Files on/off", "explorer", "Show the file tree, press again to get the Coach back"), go("Icon bar", "icons", "Show or hide the bar of side icons"), go("Agent hub", "hub", "Skills, chats, MCP servers and beads for Claude Code, Codex and Gemini"));
    document.querySelector(".topbar").append(open, switcher, maker);
    create.onclick = () => {
      if (!title.value.trim()) { note.textContent = "Type a name first."; return; }
      create.disabled = true;
      note.textContent = idea.value.trim() ? "Planning your project..." : "Creating...";
      post({ type: "newProject", name: title.value, idea: idea.value });
    };
    picker.onchange = () => { if (picker.value) { post({ type: "openProject", name: picker.value }); maker.classList.add("hidden"); } };

    const heading = el("h4");
    const tree = el("div", { id: "projectTree" });
    const fileName = el("input", { id: "newFile", placeholder: "new.py" });
    const addFile = () => { if (fileName.value.trim()) post({ type: "addFile", name: current.name, file: fileName.value.trim() }); };
    fileName.addEventListener("keydown", (e) => { if (e.key === "Enter") addFile(); });
    const fileNote = el("p", { className: "muted" });
    const map = el("pre", { id: "projectMap" });
    const next = el("button", { textContent: "What next? (hint)", onclick: () => post({ type: "projectHint" }) });
    const box = el("div", { id: "projectBox", className: "card hidden" }, heading, tree,
      el("div", { className: "row" }, fileName, el("button", { textContent: "Add file", onclick: addFile })), fileNote,
      el("button", { className: "primary", textContent: "Run project", onclick: () => post({ type: "runProject", name: current.name }) }),
      next, el("button", { textContent: "Back to questions", onclick: () => post({ type: "leaveProject" }) }),
      el("details", { open: true }, el("summary", { textContent: "Folder map" }), map));
    document.querySelector(".topbar").after(box);

    window.addEventListener("message", ({ data }) => {
      if (data.type === "projectList") {
        picker.replaceChildren(el("option", { value: "", textContent: data.names.length ? "Open a project..." : "No projects yet" }),
          ...data.names.map((n) => el("option", { value: n, textContent: n })));
      } else if (data.type === "projectError") {
        create.disabled = false;
        note.textContent = fileNote.textContent = data.text;
      } else if (data.type === "project") {
        current = data.name ? data : null;
        document.body.classList.toggle("in-project", !!current);
        box.classList.toggle("hidden", !current);
        if (!current) return;
        create.disabled = false;
        note.textContent = fileNote.textContent = "";
        title.value = idea.value = "";
        maker.classList.add("hidden");
        fileName.value = "";
        heading.textContent = current.name;
        map.textContent = current.map;
        let folder = "";
        tree.replaceChildren(...current.files.flatMap((rel) => {
          const cut = rel.lastIndexOf("/") + 1, dir = rel.slice(0, cut), rows = [];
          if (dir && dir !== folder) rows.push(el("div", { className: "dir", textContent: "▾ " + dir }));
          folder = dir;
          rows.push(el("button", { className: "file" + (rel === current.open ? " active" : "") + (dir ? " nested" : ""), textContent: rel.slice(cut),
            onclick: () => post({ type: "openFile", name: current.name, file: rel }) }));
          return rows;
        }));
      }
    });
    return;
  }

  // ---- right panel: say what the tutor is looking at, offer starters, draw diagrams
  const tab = document.querySelector('.tabbody[data-group="right"][data-tab="tutor"]');
  const input = $("chatInput"), log = $("chatLog");
  const about = el("p", { className: "muted", id: "chatAbout" });
  const ask = (question) => { input.value = question; tab.querySelector("button.primary").click(); };
  const starters = el("div", { id: "starters" }, ...[
    ["Explain a stack", "Explain what a stack is, with a diagram, a real-life example and a small implementation idea."],
    ["Explain a queue", "Explain what a queue is, with a diagram, a real-life example and a small implementation idea."],
    ["What is a REST API?", "Teach me what a REST API is, with a sequence diagram, a real-life example, and a tiny example I can run with only the standard library."],
    ["Explain a CNN", "Teach me how a convolutional neural network (CNN) works, with an architecture diagram and the data shape at each stage."],
    ["Explain a Transformer", "Teach me the Transformer architecture, with a diagram, what attention does, and the data shape at each stage."],
    ["Flowchart my code", "Draw a flowchart of what my current code does."],
    ["Help me plan", "Help me brainstorm a plan for this, with a flowchart. Do not write the code for me."],
  ].map(([label, question]) => el("button", { textContent: label, onclick: () => ask(question) })));
  tab.insertBefore(starters, input);
  tab.insertBefore(about, starters);

  window.addEventListener("message", ({ data }) => {
    if (data.type === "projectHint") {
      showTab("right", "tutor");
      input.value = "Give me one hint for the next small step in this project. First show the folder tree as ASCII and mark the file to work on. Do not write the code.";
      tab.querySelector("button.primary").click();
      return;
    }
    if (data.type !== "project") return;
    const before = current && current.name;
    current = data.name ? data : null;
    window.zingProject = current ? { name: current.name, file: current.open } : null;
    about.textContent = current ? `Looking at your project "${current.name}".` : "";
    log.firstElementChild?.matches("p.muted") && log.firstElementChild.classList.toggle("hidden", !!current);
    if (current && current.name !== before) showTab("right", "tutor");
  });

  let loading = null, count = 0;
  function mermaidReady() {
    loading = loading || new Promise((resolve, reject) => {
      const script = el("script", { src: document.body.dataset.mermaid, onload: () => {
        window.mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "dark", flowchart: { htmlLabels: false } });
        resolve(window.mermaid);
      }, onerror: () => reject(new Error("could not load")) });
      document.head.append(script);
    });
    return loading;
  }
  async function draw(block) {
    const source = block.textContent;
    const holder = el("div", { className: "diagram" });
    try {
      const mermaid = await mermaidReady();
      const { svg } = await mermaid.render("zingDiagram" + ++count, source);
      holder.innerHTML = svg; // sanitised by mermaid's strict mode
      holder.prepend(enlarge(svg));
      block.parentElement.replaceWith(holder);
    } catch {
      document.getElementById("dzingDiagram" + count)?.remove(); // leave the text version in place
    }
  }
  // Pictures are shown as images, so nothing inside them can ever run.
  const asImage = (svg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.includes("xmlns=") ? svg : svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"'));
  const enlarge = (svg) => el("button", { className: "enlarge", textContent: "⤢ View large", onclick: () => post({ type: "bigDiagram", svg }) });
  function picture(block) {
    const svg = block.textContent.trim();
    const holder = el("div", { className: "diagram" });
    const image = el("img", { alt: "Diagram", onclick: () => post({ type: "bigDiagram", svg }) });
    const original = block.parentElement;
    image.onerror = () => holder.replaceWith(el("p", { className: "muted", textContent: 'That diagram came out broken. Ask: "draw it again".' }));
    image.src = asImage(svg);
    holder.append(enlarge(svg), image);
    original.replaceWith(holder);
  }
  new MutationObserver(() => {
    for (const code of log.querySelectorAll("pre > code:not([data-seen])")) {
      code.dataset.seen = "1";
      if (/^\s*<svg[\s>]/.test(code.textContent)) { picture(code); continue; }
      if (/^\s*(graph|flowchart|sequenceDiagram|classDiagram|stateDiagram|erDiagram|mindmap)\b/.test(code.textContent)) draw(code);
    }
  }).observe(log, { childList: true, subtree: true });
})();
