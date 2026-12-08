/* Coding Tutor practice page. Plain JavaScript, no internet needed. */
"use strict";
const TOKEN = document.querySelector('meta[name="tutor-token"]').content;
const $ = (id) => document.getElementById(id);
const emit = (name, detail) => document.dispatchEvent(new CustomEvent("tutor:" + name, { detail }));
const state = { items: [], item: null, dirty: false, steps: [], step: 0, playing: null,
  hintsOpen: 0, interview: false, timerEnd: 0, timerId: null, lastHint: "" };

// ---------------------------------------------------------------- api
async function api(path, body) {
  const opt = { headers: { "X-Tutor-Token": TOKEN } };
  if (body !== undefined) {
    opt.method = "POST"; opt.body = JSON.stringify(body);
    opt.headers["Content-Type"] = "application/json";
  }
  const r = await fetch(path, opt);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || r.statusText);
  return data;
}

// ---------------------------------------------------------------- markdown
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
}
function markdown(md) {
  const out = []; const lines = md.split("\n"); let i = 0; let list = null;
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      closeList(); const buf = []; i++;
      while (i < lines.length && !lines[i].startsWith("```")) buf.push(lines[i++]);
      out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`); i++; continue;
    }
    let m;
    if ((m = line.match(/^(#{1,3}) (.*)/))) { closeList(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); }
    else if (line.startsWith("|")) {
      closeList(); const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) { if (!/^\|[\s\-|]+\|$/.test(lines[i])) rows.push(lines[i]); i++; }
      out.push("<table>" + rows.map((r) => "<tr>" + r.slice(1, -1).split("|").map((c) => `<td>${inline(c.trim())}</td>`).join("") + "</tr>").join("") + "</table>");
      continue;
    }
    else if ((m = line.match(/^\s*[-*] (.*)/))) { if (list !== "ul") { closeList(); out.push("<ul>"); list = "ul"; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = line.match(/^\s*\d+\. (.*)/))) { if (list !== "ol") { closeList(); out.push("<ol>"); list = "ol"; } out.push(`<li>${inline(m[1])}</li>`); }
    else if (line.trim() === "") { closeList(); }
    else { closeList(); out.push(`<p>${inline(line)}</p>`); }
    i++;
  }
  closeList();
  return out.join("\n");
}
function splitReadme(md) {
  const hints = [];
  const re = /<details><summary>(Hint[^<]*)<\/summary>([\s\S]*?)<\/details>/g; let m;
  while ((m = re.exec(md))) hints.push({ title: m[1], body: m[2].trim() });
  const target = (md.match(/<summary>Target complexity<\/summary>([\s\S]*?)<\/details>/) || [])[1];
  const desc = md.split(/^## Hints/m)[0];
  return { desc, hints, target: target ? target.trim() : "" };
}

// ---------------------------------------------------------------- items
async function loadItems() {
  const data = await api("/api/items");
  state.items = data.items;
  const sel = $("itemSelect"); sel.innerHTML = "";
  const groups = {};
  for (const it of data.items) {
    const label = (it.kind === "problem" ? "Problems · " : "Exercises · ") + it.group.replace(/^\d+_/, "").replace(/_/g, " ");
    (groups[label] = groups[label] || []).push(it);
  }
  for (const [label, items] of Object.entries(groups)) {
    const og = document.createElement("optgroup"); og.label = label;
    for (const it of items) {
      const o = document.createElement("option"); o.value = it.id;
      o.textContent = (it.solved ? "✓ " : "") + it.title + (it.difficulty ? ` (${it.difficulty})` : "");
      og.appendChild(o);
    }
    sel.appendChild(og);
  }
  const saved = localStorage.getItem("tutor.item");
  const pick = data.items.find((i) => i.id === saved) || data.items.find((i) => i.id === data.current) || data.items[0];
  if (pick) { sel.value = pick.id; await openItem(pick.id); }
}

async function openItem(id) {
  if (state.dirty) await save();
  const item = await api("/api/item?id=" + encodeURIComponent(id));
  state.item = item; state.dirty = false; state.hintsOpen = 0; state.steps = [];
  localStorage.setItem("tutor.item", id);
  const parts = splitReadme(item.readme);
  item.hints = parts.hints; item.target = parts.target;
  $("description").innerHTML = markdown(parts.desc);
  setCode(item.code);
  $("customLabel").textContent = item.mode === "stdio" ? "Custom input (standard input)" :
    item.mode === "class" ? "Custom code to run after your class (blank = first test)" : "Custom call (an expression)";
  $("customInput").value = item.mode === "class" ? "" : item.default_call || "";
  const badge = $("itemBadge");
  badge.textContent = item.difficulty ? `${item.pattern} · ${item.difficulty}` : item.topic || "";
  badge.className = "badge " + (item.difficulty || "");
  renderHints(); renderNotes(item.notes);
  $("testSummary").textContent = `${item.visible.length} visible tests, ${item.hidden_count} hidden. Press Run Tests.`;
  $("testSummary").className = "summary muted";
  renderVisibleTests();
  resetViz(); loadBoard(); refreshProgress();
  emit("item", item);
}

function renderVisibleTests(results) {
  const list = $("testList"); list.innerHTML = "";
  const item = state.item;
  item.visible.forEach((c, i) => {
    const r = results ? results.find((x) => x.group === "visible" && x.n === i + 1) : null;
    const div = document.createElement("div");
    div.className = "case " + (r ? (r.passed ? "pass" : "fail") : "");
    const input = c.stdin !== undefined ? c.stdin : c.ops ? JSON.stringify({ ops: c.ops, args: c.args }) : JSON.stringify(c.args).slice(1, -1);
    const expected = c.raises ? "raises " + c.raises : (typeof c.expected === "string" && item.mode === "stdio" ? c.expected : JSON.stringify(c.expected));
    let html = `<div class="head"><b>Case ${i + 1}</b><span>${r ? (r.passed ? "✓ pass" : "✗ fail") + ` · ${r.ms} ms` : ""}</span></div>
      <div class="k">Input</div><pre>${esc(input)}</pre><div class="k">Expected</div><pre>${esc(expected)}</pre>`;
    if (r && !r.passed) {
      if (r.error) html += `<div class="k">Error</div><pre style="color:var(--red)">${esc(r.error)}</pre>`;
      else html += `<div class="k">Your output</div><pre>${esc(item.mode === "stdio" ? (r.got || "(nothing printed)") : JSON.stringify(r.got))}</pre>`;
    }
    if (r && r.printed) html += `<div class="k">Printed</div><pre>${esc(r.printed)}</pre>`;
    div.innerHTML = html; list.appendChild(div);
  });
  if (results) {
    const hidden = results.filter((x) => x.group === "hidden");
    if (hidden.length) {
      const div = document.createElement("div");
      const ok = hidden.filter((x) => x.passed).length;
      div.className = "case " + (ok === hidden.length ? "pass" : "fail");
      const slow = Math.max(...hidden.map((x) => x.ms));
      div.innerHTML = `<div class="head"><b>Hidden tests</b><span>${ok}/${hidden.length} pass · slowest ${slow} ms</span></div>` +
        hidden.filter((x) => !x.passed).map((x) => `<pre>hidden #${x.n}: ${esc(x.error || "wrong answer")}</pre>`).join("");
      list.appendChild(div);
    }
  }
}

// ---------------------------------------------------------------- syntax colours
const KW = new Set("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case".split(" "));
const CONST = new Set(["True", "False", "None"]);
const BUILTIN = new Set("print len range int str list dict set tuple enumerate zip sorted sum min max abs isinstance input open map filter any all reversed round float bool super type object Exception ValueError KeyError IndexError TypeError".split(" "));
const TOKEN_RE = /(#[^\n]*)|([rRbBuUfF]{0,2}(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?))|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)|([-+*/%=<>!&|^~]+)/g;
function highlight(src) {
  let out = "", last = 0, m, prev = "";
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(src))) {
    if (m[0] === "") { TOKEN_RE.lastIndex++; continue; }
    out += esc(src.slice(last, m.index)); last = TOKEN_RE.lastIndex;
    let cls = "";
    if (m[1]) cls = "t-com"; else if (m[2]) cls = "t-str"; else if (m[3]) cls = "t-num"; else if (m[5]) cls = "t-op";
    else if (m[4]) {
      const w = m[4];
      if (KW.has(w)) cls = "t-kw"; else if (CONST.has(w)) cls = "t-num"; else if (w === "self") cls = "t-self";
      else if (prev === "def") cls = "t-fn"; else if (prev === "class") cls = "t-type";
      else if (BUILTIN.has(w)) cls = "t-type"; else if (/^\s*\(/.test(src.slice(last, last + 3))) cls = "t-fn";
      prev = w;
    }
    out += cls ? `<span class="${cls}">${esc(m[0])}</span>` : esc(m[0]);
  }
  return out + esc(src.slice(last));
}

// ---------------------------------------------------------------- editor
const codeEl = $("code"), gutter = $("gutter"), hl = $("hl");
function paint() { hl.innerHTML = highlight(codeEl.value) + "\n\n"; hl.scrollTop = codeEl.scrollTop; hl.scrollLeft = codeEl.scrollLeft; }
function setCode(text) { codeEl.value = text; updateGutter(); $("saveState").textContent = "saved"; }
function updateGutter() {
  const n = codeEl.value.split("\n").length;
  gutter.textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n");
  gutter.scrollTop = codeEl.scrollTop;
  paint();
}
codeEl.addEventListener("input", () => { state.dirty = true; $("saveState").textContent = "unsaved"; updateGutter(); });
codeEl.addEventListener("scroll", () => { gutter.scrollTop = codeEl.scrollTop; hl.scrollTop = codeEl.scrollTop; hl.scrollLeft = codeEl.scrollLeft; });
codeEl.addEventListener("keydown", (e) => {
  const s = codeEl.selectionStart, v = codeEl.value;
  if (e.key === "Tab") {
    e.preventDefault();
    if (e.shiftKey) {
      const ls = v.lastIndexOf("\n", s - 1) + 1;
      if (v.slice(ls, ls + 4) === "    ") { codeEl.setRangeText("", ls, ls + 4, "end"); }
    } else codeEl.setRangeText("    ", s, codeEl.selectionEnd, "end");
    codeEl.dispatchEvent(new Event("input"));
  } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    const ls = v.lastIndexOf("\n", s - 1) + 1; const line = v.slice(ls, s);
    let indent = line.match(/^\s*/)[0];
    if (/:\s*$/.test(line)) indent += "    ";
    codeEl.setRangeText("\n" + indent, s, codeEl.selectionEnd, "end");
    codeEl.dispatchEvent(new Event("input"));
  } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); runTests(false); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
});
async function save() {
  if (!state.item) return;
  await api("/api/save", { id: state.item.id, code: codeEl.value });
  state.dirty = false; $("saveState").textContent = "saved";
}
async function reloadFromDisk(force) {
  if (!state.item || (state.dirty && !force)) return;
  const item = await api("/api/item?id=" + encodeURIComponent(state.item.id));
  if (item.code !== codeEl.value) { setCode(item.code); log("Reloaded solution.py from disk."); }
  state.item.notes = item.notes; renderNotes(item.notes);
}
window.addEventListener("focus", () => reloadFromDisk(false));
function log(text, err) { const c = $("console"); c.textContent = text; c.className = "console" + (err ? " err" : ""); }

// ---------------------------------------------------------------- run
async function runTests(hidden) {
  if (!state.item) return;
  showTab("right", "tests");
  log(hidden ? "Running visible + hidden tests..." : "Running tests...");
  try {
    const rep = await api("/api/run", { id: state.item.id, code: codeEl.value, hidden });
    state.dirty = false; $("saveState").textContent = "saved";
    const all = rep.passed === rep.total;
    $("testSummary").textContent = `${all ? "✓" : "✗"} ${rep.passed}/${rep.total} passed` + (hidden ? " (including hidden)" : " (visible)") +
      (all && !hidden ? " · now try Submit" : "") + (all && hidden ? " · nice! Explain it to your AI tutor" : "");
    $("testSummary").className = "summary " + (all ? "pass" : "fail");
    renderVisibleTests(rep.results);
    emit("tests", { passed: rep.passed, total: rep.total, hidden, results: rep.results, item: state.item });
    log(all ? "All tests passed." : "Some tests failed. Read the first failing case, then try Visualize with that input.", !all);
    if (all && hidden && state.item.target) log(`All tests passed. Target complexity: ${state.item.target}`);
  } catch (e) { log("Error: " + e.message, true); emit("error", e.message); }
}
async function runCode(trace) {
  if (!state.item) return;
  log(trace ? "Tracing..." : "Running...");
  try {
    const res = await api(trace ? "/api/trace" : "/api/runcode", { id: state.item.id, code: codeEl.value, custom: $("customInput").value });
    state.dirty = false; $("saveState").textContent = "saved";
    const out = (res.stdout || "") + (res.error ? (res.stdout ? "\n" : "") + res.error : "");
    log(out || "(no output)", !!res.error);
    emit(trace ? "trace" : "run", res);
    if (trace) { state.steps = res.steps; state.step = 0; state.traceError = res.error; state.truncated = res.truncated; showTab("right", "viz"); renderViz(); }
  } catch (e) { log("Error: " + e.message, true); }
}

// ---------------------------------------------------------------- visualizer
function resetViz() { state.steps = []; $("viz").classList.add("hidden"); $("vizEmpty").classList.remove("hidden"); $("vCount").textContent = "0/0"; }
function renderValue(v) {
  if (!v) return "";
  if (v.t === "prim") return `<span class="prim">${esc(v.v)}</span>`;
  if (v.t === "list" || v.t === "tuple" || v.t === "set") {
    const cells = v.items.map((x, i) => `<span class="cell"><span class="box">${renderValue(x)}</span><span class="idx">${v.t === "set" ? "" : i}</span></span>`).join("");
    const more = v.more ? `<span class="muted"> +${v.more} more</span>` : "";
    const empty = v.items.length ? "" : `<span class="muted">${v.t === "set" ? "set()" : v.t === "list" ? "[ ]" : "( )"}</span>`;
    return `<span class="arr ${v.t}">${cells}${empty}${more}</span>`;
  }
  if (v.t === "dict" || v.t === "obj") {
    const head = v.t === "obj" ? `<div class="objname">${esc(v.cls)} object</div>` : "";
    if (!v.pairs.length) return head + `<span class="muted">{ }</span>`;
    return head + `<table class="dict">${v.pairs.map(([k, x]) => `<tr><td class="key">${esc(k)}</td><td>${renderValue(x)}</td></tr>`).join("")}</table>`;
  }
  return "";
}
function renderViz() {
  const steps = state.steps;
  if (!steps.length) {
    $("viz").classList.add("hidden"); $("vizEmpty").classList.remove("hidden");
    $("vizEmpty").textContent = state.traceError ? "No steps recorded: " + state.traceError : "No steps recorded.";
    return;
  }
  $("viz").classList.remove("hidden"); $("vizEmpty").classList.add("hidden");
  const st = steps[state.step], prev = steps[state.step - 1];
  $("vSlider").max = steps.length - 1; $("vSlider").value = state.step;
  $("vCount").textContent = `${state.step + 1}/${steps.length}${state.truncated ? "+" : ""}`;
  const lines = codeEl.value.split("\n");
  $("vizCode").innerHTML = lines.map((l, i) => {
    const cls = i + 1 === st.line ? "cur" : prev && i + 1 === prev.line ? "prev" : "";
    return `<span class="ln ${cls}" data-line="${i + 1}"><span class="no">${i + 1}</span>${highlight(l) || " "}</span>`;
  }).join("");
  const cur = $("vizCode").querySelector(".cur"); if (cur) cur.scrollIntoView({ block: "nearest" });
  let ev = `Step ${state.step + 1}: ` + (st.event === "line" ? `about to run line ${st.line}` :
    st.event === "return" ? `<span class="ret">${esc(st.frames.at(-1).name)} returns</span> ${renderValue(st.ret)}` :
    `<span class="exc">exception: ${esc(st.exc || "")}</span>`);
  if (state.step === steps.length - 1 && state.traceError) ev += ` · <span class="exc">${esc(state.traceError)}</span>`;
  if (state.step === steps.length - 1 && state.truncated) ev += " · stopped after 800 steps";
  $("vizEvent").innerHTML = ev;
  const prevVars = {};
  if (prev) prev.frames.forEach((f, fi) => f.vars.forEach(([k, v]) => { prevVars[fi + ":" + k] = JSON.stringify(v); }));
  $("vizFrames").innerHTML = st.frames.slice().reverse().map((f, ri) => {
    const fi = st.frames.length - 1 - ri;
    const vars = f.vars.map(([k, v]) => {
      const changed = prev && prevVars[fi + ":" + k] !== JSON.stringify(v);
      return `<div class="var ${changed ? "changed" : ""}"><span class="name">${esc(k)}</span><span class="val">${renderValue(v)}</span></div>`;
    }).join("") || `<div class="muted">no variables yet</div>`;
    return `<div class="frame ${ri === 0 ? "top" : ""}"><div class="fname">${esc(f.name)} · line ${f.line}</div><div class="vars">${vars}</div></div>`;
  }).join("");
  $("vizStdout").textContent = st.stdout || "";
}
function go(n) { if (!state.steps.length) return; state.step = Math.max(0, Math.min(state.steps.length - 1, n)); renderViz(); }
$("vFirst").onclick = () => go(0);
$("vPrev").onclick = () => go(state.step - 1);
$("vNext").onclick = () => go(state.step + 1);
$("vLast").onclick = () => go(state.steps.length - 1);
$("vSlider").oninput = (e) => go(+e.target.value);
$("vPlay").onclick = () => {
  if (state.playing) { clearInterval(state.playing); state.playing = null; return; }
  state.playing = setInterval(() => { if (state.step >= state.steps.length - 1) { clearInterval(state.playing); state.playing = null; } else go(state.step + 1); }, 450);
};
document.addEventListener("keydown", (e) => {
  if (document.activeElement && ["TEXTAREA", "INPUT", "SELECT"].includes(document.activeElement.tagName)) return;
  if (e.key === "ArrowRight") go(state.step + 1);
  if (e.key === "ArrowLeft") go(state.step - 1);
});

// ---------------------------------------------------------------- hints & notes
function renderHints() {
  const box = $("hintList"); box.innerHTML = ""; const hints = state.item.hints || [];
  if (!hints.length) { box.innerHTML = '<p class="muted">No hints for this item. Ask the tutor.</p>'; return; }
  hints.forEach((h, i) => {
    const div = document.createElement("div");
    const open = i < state.hintsOpen, locked = state.interview && i >= 2;
    div.className = "hint" + (open ? "" : " locked");
    const btn = document.createElement("button");
    btn.textContent = (open ? "▾ " : "▸ ") + h.title + (locked && !open ? " (locked in interview mode)" : "");
    btn.disabled = !open && (i !== state.hintsOpen || locked);
    btn.onclick = async () => {
      if (open) return;
      state.hintsOpen = i + 1; state.lastHint = h.body.replace(/```(python)?/g, "");
      renderHints();
      try { await api("/api/hint", { id: state.item.id, rung: i + 1 }); } catch (e) { /* ignore */ }
      emit("hint", { rung: i + 1, total: hints.length });
      if (i + 1 >= 4) log("Hint 4 opened: this item was added to your review queue for tomorrow.");
    };
    div.appendChild(btn);
    if (open) { const body = document.createElement("div"); body.className = "body md"; body.innerHTML = markdown(h.body); div.appendChild(body); }
    box.appendChild(div);
  });
}
function renderNotes(text) { $("notesView").textContent = text || "No notes yet."; }
$("saveNote").onclick = async () => {
  const t = $("noteInput").value.trim(); if (!t) return;
  await api("/api/note", { id: state.item.id, text: t }); $("noteInput").value = "";
  await reloadFromDisk(true); log("Note saved to progress/notes/.");
};

// ---------------------------------------------------------------- tutor panel
async function refreshProgress() { try { $("progressView").textContent = (await api("/api/progress")).summary; } catch (e) { /* ignore */ } }
async function copy(text) {
  try { await navigator.clipboard.writeText(text); log("Copied. Paste it into your AI chat panel."); }
  catch (e) { log("Copy failed; select and copy this text:\n\n" + text); }
}
$("copyAsk").onclick = () => copy(`I'm working on ${state.item.id}/solution.py (${state.item.title}). ${$("askText").value.trim() || "I'm stuck."} Please coach me with the next hint, not the answer.`);
$("copyHint").onclick = () => copy(`hint: give me the next rung of the hint ladder for ${state.item.id} (look at my solution.py, no full answer)`);
$("copyCheck").onclick = () => copy(`check: run the tests for ${state.item.id} (python3 tools/run_tests.py ${state.item.id} --hidden) and review my code`);

// ---------------------------------------------------------------- interview mode
function tick() {
  const left = Math.max(0, state.timerEnd - Date.now());
  const m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60;
  $("timer").textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  $("timer").classList.toggle("low", left < 5 * 60000);
  if (left === 0) { clearInterval(state.timerId); log("Time is up. Finish your explanation and submit, then debrief with your AI tutor."); }
}
$("interviewToggle").onchange = (e) => {
  state.interview = e.target.checked;
  $("timer").classList.toggle("hidden", !state.interview);
  clearInterval(state.timerId);
  if (state.interview) {
    state.timerEnd = Date.now() + (+$("interviewMinutes").value) * 60000; tick();
    state.timerId = setInterval(tick, 1000);
    log("Interview mode: timer started, hints 3+ are locked, and Submit asks for your approach and complexity first.");
  }
  if (state.item) renderHints();
};
$("submit").onclick = () => {
  if (state.interview) { showTab("right", "tests"); $("explainBox").classList.remove("hidden"); $("explainApproach").focus(); }
  else runTests(true);
};
$("explainSubmit").onclick = async () => {
  const a = $("explainApproach").value.trim(), c = $("explainComplexity").value.trim();
  if (!a || !c) { log("Write your approach and the complexity first, like you would say it to an interviewer.", true); return; }
  const used = state.timerEnd ? Math.round((+$("interviewMinutes").value * 60000 - (state.timerEnd - Date.now())) / 60000) : "?";
  await api("/api/note", { id: state.item.id, text: `Interview mode (${used} min used).\nApproach: ${a}\nComplexity: ${c}` });
  $("explainBox").classList.add("hidden"); runTests(true);
};

// ---------------------------------------------------------------- read aloud
$("readAloud").onclick = () => {
  if (!("speechSynthesis" in window)) { log("Read aloud is not supported in this browser.", true); return; }
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; }
  const hintsTab = !document.querySelector('.tabbody[data-group="left"][data-tab="hints"]').classList.contains("hidden");
  const text = hintsTab && state.lastHint ? state.lastHint : $("description").innerText;
  const u = new SpeechSynthesisUtterance(text.replace(/->/g, " gives ")); u.rate = 1.0;
  speechSynthesis.speak(u);
};

// ---------------------------------------------------------------- board
const board = $("board"), ctx = board.getContext("2d"); let pen = "#e6edf3", drawing = false;
function boardKey() { return "tutor.board." + (state.item ? state.item.id : ""); }
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function loadBoard() {
  ctx.fillStyle = cssVar("--bg") || "#0d1117"; ctx.fillRect(0, 0, board.width, board.height);
  const data = localStorage.getItem(boardKey());
  if (data) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0); img.src = data; }
}
function pos(e) { const r = board.getBoundingClientRect(); return [(e.clientX - r.left) * board.width / r.width, (e.clientY - r.top) * board.height / r.height]; }
board.addEventListener("pointerdown", (e) => { drawing = true; ctx.beginPath(); ctx.moveTo(...pos(e)); board.setPointerCapture(e.pointerId); });
board.addEventListener("pointermove", (e) => {
  if (!drawing) return;
  ctx.lineCap = "round"; ctx.lineWidth = pen === "eraser" ? 22 : 2.5; ctx.strokeStyle = pen === "eraser" ? (cssVar("--bg") || "#0d1117") : pen;
  ctx.lineTo(...pos(e)); ctx.stroke();
});
board.addEventListener("pointerup", () => { drawing = false; try { localStorage.setItem(boardKey(), board.toDataURL()); } catch (e) { /* full */ } });
document.querySelectorAll(".pen").forEach((b) => b.onclick = () => { pen = b.dataset.color; document.querySelectorAll(".pen").forEach((x) => x.classList.toggle("active", x === b)); });
$("boardClear").onclick = () => { localStorage.removeItem(boardKey()); loadBoard(); };

// ---------------------------------------------------------------- tabs & wiring
function showTab(group, tab) {
  document.querySelectorAll(`.tabs[data-group="${group}"] .tab`).forEach((t) => t.classList.toggle("active", t.dataset.tab === tab));
  document.querySelectorAll(`.tabbody[data-group="${group}"]`).forEach((b) => b.classList.toggle("hidden", b.dataset.tab !== tab));
}
document.querySelectorAll(".tabs").forEach((nav) => nav.addEventListener("click", (e) => {
  if (e.target.dataset.tab) showTab(nav.dataset.group, e.target.dataset.tab);
}));
$("itemSelect").onchange = (e) => openItem(e.target.value);
function step(d) {
  const i = state.items.findIndex((x) => x.id === state.item.id) + d;
  if (i >= 0 && i < state.items.length) { $("itemSelect").value = state.items[i].id; openItem(state.items[i].id); }
}
$("prevItem").onclick = () => step(-1);
$("nextItem").onclick = () => step(1);
$("runTests").onclick = () => runTests(false);
$("runCode").onclick = () => runCode(false);
$("visualize").onclick = () => runCode(true);
$("reloadCode").onclick = () => reloadFromDisk(true);
loadItems().catch((e) => log("Could not load items: " + e.message + "\nIs practice/server.py still running?", true));
