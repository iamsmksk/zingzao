// The Helios window: a golden orb, drawn on a canvas, that reacts to what the listening program reports.
// It never touches the microphone itself: it only receives "level", "wake" and "state" messages from ZingZao.
(function () {
  "use strict";
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- what the page is told
  const S = {
    mode: "off",      // off | idle | listening | wake | thinking | speaking | error
    energy: 0.3,      // smoothed brightness
    level: 0,         // smoothed loudness, from the mic (you) or from Helios's own voice
    flash: 0,         // a quick bright ring when it hears its name
    muted: false,
  };
  const TARGET = { off: 0.22, idle: 0.68, listening: 0.8, wake: 1.0, thinking: 0.8, speaking: 0.95, alarm: 1.0, error: 0.25 };
  const LABEL = { off: "Offline", idle: "Standby", listening: "Listening", wake: "Yes?", thinking: "Thinking", speaking: "Speaking", alarm: "Alarm", error: "Not available" };
  const HINT = { idle: "Say “Helios” to wake me", listening: "Go ahead, I'm listening", off: "Click the orb to start listening", error: "" };

  function setMode(mode, hint) {
    S.mode = mode;
    $("state").textContent = S.muted && (mode === "idle" || mode === "listening") ? "Muted" : LABEL[mode] || mode;
    $("hint").textContent = hint !== undefined ? hint : S.muted ? "The microphone is off. Type below, or press Unmute." : HINT[mode] || "";
    const dot = $("dot");
    dot.className = "dot" + (S.muted || mode === "off" || mode === "error" ? " off" : mode === "idle" || mode === "listening" || mode === "wake" ? " live" : "");
    $("mictext").textContent = S.muted ? "Mic muted" : mode === "off" || mode === "error" ? "Mic off" : "Local mic · only after “Helios”";
    $("mutelabel").textContent = S.muted ? "Muted" : "Mic on";
    if (mode === "wake") S.flash = 1;
  }

  // ---------- messages from ZingZao
  window.addEventListener("message", (e) => {
    const m = e.data || {};
    if (m.kind === "state") {
      if (typeof m.muted === "boolean") { S.muted = m.muted; $("mute").setAttribute("aria-pressed", String(S.muted)); $("mute").setAttribute("aria-label", S.muted ? "Microphone is muted. Press to turn it on." : "Microphone is on. Press to mute."); }
      if (m.project !== undefined) $("project").textContent = m.project;
      if (m.next !== undefined) $("next").textContent = m.next;
      $("setup").classList.toggle("on", !!m.needSetup);
      if (m.progress !== undefined) { $("progress").textContent = m.progress; $("go").disabled = !!m.busy; }
      if (m.mode) setMode(m.mode, m.hint);
    } else if (m.kind === "level") {
      S.level = Math.max(S.level, Math.min(1, Number(m.v) || 0));
    } else if (m.kind === "line") {
      addLine(m.who, m.text);
    }
  });
  function addLine(who, text) {
    const box = $("talk");
    [...box.children].forEach((c) => c.classList.add("old"));
    const p = document.createElement("div");
    p.className = "line " + (who === "you" ? "you" : who === "note" ? "note" : "helios");
    p.textContent = String(text || "");
    box.append(p);
    while (box.children.length > 3) box.firstChild.remove();
  }

  // ---------- what the page tells ZingZao
  const send = (m) => vscode.postMessage(m);
  $("type").addEventListener("submit", (e) => {
    e.preventDefault();
    const t = $("say").value.trim();
    if (!t) return;
    $("say").value = "";
    send({ type: "text", text: t });
  });
  $("mute").addEventListener("click", () => send({ type: "mute", on: !S.muted }));
  $("quiet").addEventListener("click", () => send({ type: "quiet" }));
  $("go").addEventListener("click", () => send({ type: "setup" }));
  $("later").addEventListener("click", () => $("setup").classList.remove("on"));
  window.addEventListener("click", (e) => { if (e.target === $("orb") && (S.mode === "off" || S.mode === "error")) send({ type: "listen" }); });

  // ---------- the clock
  const tick = () => { const d = new Date(); $("clock").textContent = d.toTimeString().slice(0, 8); };
  tick(); setInterval(tick, 1000);

  // ---------- drawing
  const orb = $("orb"), ctx = orb.getContext("2d");
  const bg = $("bg"), bctx = bg.getContext("2d");
  let W = 0, H = 0, DPR = 1, CX = 0, CY = 0, R = 100;
  const N = 240;                     // points on the orb's shell
  const pts = [];
  for (let i = 0; i < N; i++) {      // evenly spread over a sphere
    const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    pts.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.6 + 0.4 * ((i * 37) % 10) / 10]);
  }
  const dust = [];
  for (let i = 0; i < 70; i++) dust.push({ x: Math.random(), y: Math.random(), s: 0.3 + Math.random() * 0.9, v: 0.01 + Math.random() * 0.03, p: Math.random() * 6.28 });
  const ripples = [];                // expanding rings: when it listens, hears its name, or speaks
  let lastRipple = 0;

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    for (const c of [orb, bg]) { c.width = Math.round(W * DPR); c.height = Math.round(H * DPR); }
    layout();
    drawGrid();
  }
  // The orb goes in the room left above the text and the controls, so nothing is ever drawn over them.
  function layout() {
    const below = $("dock").offsetHeight + 18 + $("stack").offsetHeight + 14, top = 74;
    const room = Math.max(220, H - below - top);
    CX = W / 2; CY = top + room / 2; R = Math.max(40, Math.min(W * 0.2, room * 0.2, 190));
  }
  window.addEventListener("resize", resize);
  if (window.ResizeObserver) { const ro = new ResizeObserver(layout); ro.observe($("stack")); ro.observe($("dock")); }

  // a faint hexagon floor, drawn once per size
  function drawGrid() {
    bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    bctx.clearRect(0, 0, W, H);
    bctx.strokeStyle = "rgba(165, 130, 80, 0.075)";
    bctx.lineWidth = 1;
    const s = 38, h = s * Math.sqrt(3) / 2;
    for (let row = -1; row * h < H + h; row++) {
      for (let col = -1; col * s * 1.5 < W + s; col++) {
        const x = col * s * 1.5, y = row * h * 2 + (col % 2 ? h : 0);
        bctx.beginPath();
        for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k; bctx.lineTo(x + s * 0.5 * Math.cos(a), y + s * 0.5 * Math.sin(a)); }
        bctx.closePath(); bctx.stroke();
      }
    }
  }

  const gold = (a) => "rgba(255, 194, 71, " + a + ")";
  const hot = (a) => "rgba(255, 244, 205, " + a + ")";
  const ice = (a) => "rgba(241, 223, 184, " + a + ")";   // champagne

  function ring(rad, tilt, rot, dash, width, color, t) {
    ctx.save();
    ctx.translate(CX, CY); ctx.rotate(rot); ctx.scale(1, tilt);
    ctx.setLineDash(dash); ctx.lineDashOffset = -t * 40;
    ctx.lineWidth = width; ctx.strokeStyle = color;
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  let last = performance.now(), T = 0, acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (reduce) { acc += dt; if (acc < 1 / 20) return; acc = 0; }          // gentler: 20 frames a second
    T += dt * (reduce ? 0.3 : 1);
    S.energy += (TARGET[S.mode] - S.energy) * Math.min(1, dt * 3);
    S.level *= Math.pow(0.02, dt);                                          // loudness falls away on its own
    S.flash = Math.max(0, S.flash - dt * 1.6);
    if (S.mode === "alarm" && Math.sin(T * 4.4) > 0.97) S.flash = 1;                 // an alarm throbs
    const e = S.energy, lv = S.level;
    const busy = S.mode === "thinking";
    const spin = (busy ? 2.4 : S.mode === "off" || S.mode === "error" ? 0.15 : 0.7) * (reduce ? 0.4 : 1);

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";

    // floating dust
    for (const d of dust) {
      d.y -= d.v * dt * (0.4 + e); if (d.y < -0.02) { d.y = 1.02; d.x = Math.random(); }
      const a = (0.25 + 0.25 * Math.sin(T * 0.8 + d.p)) * (0.4 + e * 0.6);
      ctx.fillStyle = gold(a * 0.7); ctx.beginPath(); ctx.arc(d.x * W, d.y * H, d.s, 0, 6.283); ctx.fill();
    }

    // the glow around everything
    const bloom = R * (2.3 + 0.5 * e + 0.5 * lv + 0.3 * S.flash);
    let g = ctx.createRadialGradient(CX, CY, R * 0.2, CX, CY, bloom);
    g.addColorStop(0, gold(0.20 * e + 0.12 * lv)); g.addColorStop(0.5, gold(0.07 * e)); g.addColorStop(1, gold(0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(CX, CY, bloom, 0, 6.283); ctx.fill();

    // outer tick ring, like a dial
    ctx.save(); ctx.translate(CX, CY); ctx.rotate(-T * 0.08 * spin);
    const rt = R * 2.55;
    for (let i = 0; i < 120; i++) {
      const a = i / 120 * 6.283, long = i % 10 === 0, mid = i % 5 === 0, l = long ? 14 : mid ? 9 : 5;
      ctx.strokeStyle = ice((long ? 0.55 : 0.25) * (0.5 + 0.5 * e)); ctx.lineWidth = long ? 1.4 : 1;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * rt, Math.sin(a) * rt); ctx.lineTo(Math.cos(a) * (rt + l), Math.sin(a) * (rt + l)); ctx.stroke();
    }
    ctx.restore();

    // the rings: dashed, tilted, turning at different speeds
    ring(R * 1.5, 0.34, T * 0.3 * spin + 0.5, [R * 0.35, R * 0.12, R * 0.05, R * 0.12], 1.4, gold(0.8 * e), T * spin);
    ring(R * 1.85, 0.5, -T * 0.22 * spin - 0.9, [R * 0.9, R * 0.25], 1.2, ice(0.58 * e), -T * spin * 0.7);
    ring(R * 2.2, 0.78, T * 0.12 * spin + 2.1, [3, 9], 1.6, gold(0.45 * e), T * spin * 0.4);
    ring(R * 2.05, 1, 0, [R * 2.6, R * 1.4, R * 0.4, R * 1.4], 2, ice(0.4 * e), T * spin * 1.5);

    // a sweeping scan
    ctx.save(); ctx.translate(CX, CY); ctx.rotate(T * 0.9 * spin);
    g = ctx.createLinearGradient(0, 0, R * 2.05, 0);
    ctx.strokeStyle = ice(0.5 * e); ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, R * 2.05, -0.5, 0, false); ctx.stroke();
    ctx.restore();

    // ripples: from the mic when listening, from its voice when speaking, and a bright one when it hears its name
    if (now - lastRipple > (S.mode === "speaking" ? 380 : 700) && lv > 0.12 && (S.mode === "listening" || S.mode === "speaking" || S.mode === "idle")) {
      ripples.push({ r: R * 1.15, a: 0.5 + lv * 0.4, v: R * (0.9 + lv * 0.8) }); lastRipple = now;
    }
    if (S.flash > 0.95) ripples.push({ r: R * 1.1, a: 0.9, v: R * 3.2 });
    for (let i = ripples.length - 1; i >= 0; i--) {
      const p = ripples[i]; p.r += p.v * dt; p.a -= dt * 0.7;
      if (p.a <= 0 || p.r > R * 3.6) { ripples.splice(i, 1); continue; }
      ctx.strokeStyle = gold(p.a * 0.7); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(CX, CY, p.r, 0, 6.283); ctx.stroke();
    }

    // when it speaks, the orb throws spikes outward, like a voice-print
    if (S.mode === "speaking" || lv > 0.25) {
      const bars = 96, base = R * 1.3;
      ctx.save(); ctx.translate(CX, CY);
      for (let i = 0; i < bars; i++) {
        const a = i / bars * 6.283 + T * 0.1;
        const n = 0.5 + 0.5 * Math.sin(i * 1.7 + T * 9) * Math.sin(i * 0.43 - T * 5);
        const l = R * (0.04 + 0.5 * lv * n);
        ctx.strokeStyle = gold(0.35 + 0.5 * lv); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * base, Math.sin(a) * base); ctx.lineTo(Math.cos(a) * (base + l), Math.sin(a) * (base + l)); ctx.stroke();
      }
      ctx.restore();
    }

    // the shell of points, turning in 3D
    const rotY = T * 0.28 * spin, rotX = 0.42 + 0.06 * Math.sin(T * 0.5), cy = Math.cos(rotY), sy = Math.sin(rotY), cx = Math.cos(rotX), sx = Math.sin(rotX);
    const pulse = 1 + 0.035 * Math.sin(T * 1.7) + 0.10 * lv + (busy ? 0.04 * Math.sin(T * 9) : 0) - 0.05 * S.flash;
    const proj = [];
    for (const p of pts) {
      let x = p[0] * cy + p[2] * sy, z = -p[0] * sy + p[2] * cy, y = p[1];
      const y2 = y * cx - z * sx; z = y * sx + z * cx;
      proj.push([x * R * 1.18 * pulse, y2 * R * 1.18 * pulse, z, p[3]]);
    }
    proj.sort((a, b) => a[2] - b[2]);
    for (const p of proj) {
      const depth = (p[2] + 1) / 2, a = (0.15 + 0.85 * depth) * (0.4 + 0.6 * e) * p[3];
      ctx.fillStyle = depth > 0.75 ? hot(a) : gold(a);
      ctx.beginPath(); ctx.arc(CX + p[0], CY + p[1], 0.8 + 1.8 * depth, 0, 6.283); ctx.fill();
    }

    // the hot core
    const cr = R * 0.78 * pulse;
    g = ctx.createRadialGradient(CX - cr * 0.18, CY - cr * 0.2, 0, CX, CY, cr);
    g.addColorStop(0, hot(0.98)); g.addColorStop(0.28, "rgba(255, 214, 110, " + (0.85 * (0.5 + 0.5 * e)) + ")");
    g.addColorStop(0.7, gold(0.4 * e)); g.addColorStop(1, gold(0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(CX, CY, cr, 0, 6.283); ctx.fill();
    if (S.flash > 0) { ctx.fillStyle = hot(0.4 * S.flash); ctx.beginPath(); ctx.arc(CX, CY, R * (1 + S.flash * 0.6), 0, 6.283); ctx.fill(); }
    ctx.globalCompositeOperation = "source-over";
  }

  resize();
  setMode("off");
  requestAnimationFrame(frame);
  send({ type: "ready" });
})();
