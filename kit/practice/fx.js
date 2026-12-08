/* ZingZao effects: decrypt text, gold particles and sparkles.
   Original code written for this kit, no third-party code. Plain JS, no dependencies.
   All effects run only in Glow mode
   and switch off when the system asks for reduced motion. */
"use strict";
(function () {
  const root = document.documentElement;
  const $ = (id) => document.getElementById(id);
  const glow = () => root.dataset.hud === "on";
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ------------------------------------------------ decrypt text (characters settle left to right)
  const GLYPHS = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789<>/\\|=+*#%&";
  function decrypt(el, ms) {
    if (!el || !glow() || still() || el.children.length) return;
    const text = el.dataset.plain || el.textContent; el.dataset.plain = text;
    const t0 = performance.now(); ms = ms || 520;
    const frame = (t) => {
      const p = Math.min(1, (t - t0) / ms), keep = Math.floor(p * text.length);
      let out = text.slice(0, keep);
      for (let i = keep; i < text.length; i++) out += text[i] === " " ? " " : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      el.textContent = out;
      if (p < 1) requestAnimationFrame(frame); else el.textContent = text;
    };
    requestAnimationFrame(frame);
  }
  function decryptHeadings(scope) {
    (scope || document).querySelectorAll(".md h1, .md h2, h4").forEach((h, i) => setTimeout(() => decrypt(h, 420 + i * 40), i * 50));
  }
  document.addEventListener("tutor:item", () => { decryptHeadings($("description")); decrypt($("itemBadge"), 600); });
  document.querySelectorAll(".tabs").forEach((nav) => nav.addEventListener("click", (e) => {
    const tab = e.target.dataset.tab; if (!tab) return;
    const body = document.querySelector(`.tabbody[data-group="${nav.dataset.group}"][data-tab="${tab}"]`);
    if (body) decryptHeadings(body);
  }));

  // ------------------------------------------------ gold particles (Glow mode only)
  const cv = $("fx"), top = $("fxTop");
  let parts = [], raf = 0, last = 0;
  function seed() {
    cv.width = top.width = innerWidth; cv.height = top.height = innerHeight;
    const n = Math.min(70, Math.round(innerWidth * innerHeight / 26000));
    parts = Array.from({ length: n }, () => ({
      x: Math.random() * cv.width, y: Math.random() * cv.height, r: .5 + Math.random() * 1.5,
      vy: .08 + Math.random() * .28, vx: (Math.random() - .5) * .12, a: .15 + Math.random() * .45,
      tw: Math.random() * 6.28, gold: Math.random() < .75,
    }));
  }
  function tick(t) {
    raf = requestAnimationFrame(tick);
    if (t - last < 33) return; last = t; // about 30 fps is plenty
    const ctx = cv.getContext("2d"); ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of parts) {
      p.y -= p.vy; p.x += p.vx; p.tw += .04;
      if (p.y < -4) { p.y = cv.height + 4; p.x = Math.random() * cv.width; }
      const a = p.a * (.6 + .4 * Math.sin(p.tw));
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283);
      ctx.fillStyle = p.gold ? `rgba(240,200,90,${a})` : `rgba(235,235,235,${a * .7})`;
      ctx.shadowColor = "rgba(240,190,60,.9)"; ctx.shadowBlur = p.r * 6; ctx.fill();
    }
    sparkleFrame();
  }
  // ------------------------------------------------ sparkles: four-point gold glints
  let glints = [], bursts = [];
  function star(ctx, x, y, r, rot, a) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.globalAlpha = a;
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      ctx.rotate(Math.PI / 2);
      ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * .14, -r * .14, r * .32, 0); ctx.quadraticCurveTo(r * .14, r * .14, 0, r);
    }
    ctx.fillStyle = "#fff6d0"; ctx.shadowColor = "rgba(255,205,80,1)"; ctx.shadowBlur = r * 2.2; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r * .16, 0, 6.283); ctx.fillStyle = "#fff"; ctx.fill();
    ctx.restore();
  }
  function glint(x, y, size, life, list) {
    (list || glints).push({ x, y, r: size, life, t: 0, rot: Math.random() * .6 - .3, vx: 0, vy: 0 });
  }
  function burst(x, y, n) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, v = 2 + Math.random() * 5;
      bursts.push({ x, y, r: 5 + Math.random() * 8, life: 36 + Math.random() * 28, t: 0, rot: Math.random(), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1 });
    }
  }
  const life = (g) => Math.sin(Math.PI * g.t / g.life); // 0 -> 1 -> 0
  function sparkleFrame() {
    // background glints over the page
    if (Math.random() < .12 && glints.length < 14) glint(Math.random() * cv.width, Math.random() * cv.height, 4 + Math.random() * 7, 40 + Math.random() * 40);
    const ctx = cv.getContext("2d");
    glints = glints.filter((g) => ++g.t < g.life);
    for (const g of glints) star(ctx, g.x, g.y, g.r * (.4 + .6 * life(g)), g.rot + g.t * .01, life(g));
    // foreground: around the logo and wordmark, and bursts on a pass
    const tc = top.getContext("2d"); tc.clearRect(0, 0, top.width, top.height);
    const brand = document.querySelector(".brand");
    if (brand && Math.random() < .12) {
      const b = brand.getBoundingClientRect();
      glint(b.left + Math.random() * b.width, b.top + 4 + Math.random() * (b.height - 8), 4 + Math.random() * 5, 26 + Math.random() * 22, bursts);
    }
    bursts = bursts.filter((g) => ++g.t < g.life);
    for (const g of bursts) {
      g.x += g.vx; g.y += g.vy; g.vy += .06; g.vx *= .97;
      star(tc, g.x, g.y, g.r * (.5 + .5 * life(g)), g.rot + g.t * .05, life(g));
    }
  }
  document.addEventListener("tutor:tests", (e) => {
    if (!raf || e.detail.passed !== e.detail.total) return;
    const btn = document.getElementById(e.detail.hidden ? "submit" : "runTests") || document.getElementById("runTests");
    const r = btn.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, e.detail.hidden ? 46 : 22);
  });

  function sync() {
    const on = glow() && !still() && !document.hidden;
    if (on && !raf) { seed(); raf = requestAnimationFrame(tick); }
    if (!on && raf) { cancelAnimationFrame(raf); raf = 0; glints = []; bursts = []; cv.getContext("2d").clearRect(0, 0, cv.width, cv.height); top.getContext("2d").clearRect(0, 0, top.width, top.height); }
  }
  addEventListener("resize", () => { if (raf) seed(); });
  document.addEventListener("visibilitychange", sync);
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ["data-hud"] });
  sync();
})();
