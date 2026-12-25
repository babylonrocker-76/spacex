// Grafica procedurale: pianeti, stelle, relitti, navi, alieni, terreni ed edifici.
(function () {
  const TAU = Math.PI * 2;
  const SQ3 = Math.sqrt(3);
  function rng(seed) { let a = seed >>> 0 || 1; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hexPath(ctx, x, y, s) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) { const a = TAU / 6 * i - Math.PI / 6; ctx.lineTo(x + s * Math.cos(a), y + s * Math.sin(a)); }
    ctx.closePath();
  }
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    if (f > 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
    return `rgb(${r | 0},${g | 0},${b | 0})`;
  }
  function alpha(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }

  // ---------- pianeti ----------
  const spriteCache = new Map();
  function bodySprite(o) {
    const sc = o.scale || 1;
    const id = o.ptype + o.seed + (o.ring ? 'r' : '') + 'x' + sc;
    if (spriteCache.has(id)) return spriteCache.get(id);
    const S = 160, c = document.createElement('canvas');
    c.width = c.height = S * sc;
    const ctx = c.getContext('2d');
    ctx.scale(sc, sc);
    const R = rng(o.seed), cx = S / 2, cy = S / 2, rad = 50;
    const pt = D.PTYPES[o.ptype];
    const [light, dark] = pt.col;
    const tilt = -0.35;
    const ringArc = (front) => {
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(tilt); ctx.scale(1, 0.28);
      ctx.beginPath();
      if (front) ctx.arc(0, 0, 76, 0, Math.PI); else ctx.arc(0, 0, 76, Math.PI, TAU);
      ctx.lineWidth = 16; ctx.strokeStyle = alpha('#e8d6ff', 0.35); ctx.stroke();
      ctx.lineWidth = 4; ctx.strokeStyle = alpha('#ffffff', 0.4); ctx.beginPath();
      if (front) ctx.arc(0, 0, 68, 0, Math.PI); else ctx.arc(0, 0, 68, Math.PI, TAU);
      ctx.stroke();
      ctx.restore();
    };
    if (o.ring) ringArc(false);
    // atmosfera
    if (['ocean', 'jungle', 'gas'].includes(o.ptype)) {
      const gl = ctx.createRadialGradient(cx, cy, rad * 0.9, cx, cy, rad * 1.25);
      gl.addColorStop(0, alpha(light, 0.45)); gl.addColorStop(1, alpha(light, 0));
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(cx, cy, rad * 1.25, 0, TAU); ctx.fill();
    }
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.clip();
    const g = ctx.createRadialGradient(cx - rad * 0.35, cy - rad * 0.35, rad * 0.1, cx, cy, rad * 1.1);
    g.addColorStop(0, shade(light, 0.15)); g.addColorStop(0.6, light); g.addColorStop(1, dark);
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    const blob = (x, y, r, col) => { ctx.fillStyle = col; ctx.beginPath(); for (let i = 0; i < 12; i++) { const a = TAU / 12 * i, rr = r * (0.7 + R() * 0.5); ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); };
    if (o.ptype === 'gas') {
      for (let i = 0; i < 9; i++) {
        const y = cy - rad + (i + R() * 0.6) * (rad * 2 / 9);
        ctx.fillStyle = i % 2 ? alpha(dark, 0.35) : alpha('#ffffff', 0.18);
        ctx.beginPath(); ctx.ellipse(cx, y, rad * 1.3, 3 + R() * 6, 0, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = alpha('#ff9b7a', 0.6); ctx.beginPath(); ctx.ellipse(cx + rad * 0.3 * (R() - 0.5) * 2, cy + rad * 0.3, 10, 6, 0, 0, TAU); ctx.fill();
    } else if (o.ptype === 'ocean' || o.ptype === 'jungle') {
      const land = o.ptype === 'ocean' ? '#5f9a56' : '#2f7a3f';
      for (let i = 0; i < 6; i++) blob(cx + (R() - 0.5) * rad * 1.6, cy + (R() - 0.5) * rad * 1.6, 8 + R() * 16, o.ptype === 'ocean' ? alpha(land, 0.85) : alpha('#1f5fa0', 0.6));
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (let i = 0; i < 7; i++) { const y = cy + (R() - 0.5) * rad * 1.8, x = cx + (R() - 0.5) * rad * 1.6; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 10, y - 4, x + 22 + R() * 14, y); ctx.stroke(); }
    } else if (o.ptype === 'ice' || o.ptype === 'moonice') {
      ctx.strokeStyle = alpha('#5a8fb8', 0.55); ctx.lineWidth = 1.5;
      for (let i = 0; i < 10; i++) { ctx.beginPath(); let x = cx + (R() - 0.5) * rad * 2, y = cy + (R() - 0.5) * rad * 2; ctx.moveTo(x, y); for (let j = 0; j < 4; j++) { x += (R() - 0.5) * 24; y += (R() - 0.5) * 24; ctx.lineTo(x, y); } ctx.stroke(); }
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.ellipse(cx, cy - rad * 0.9, rad * 0.7, rad * 0.25, 0, 0, TAU); ctx.fill();
    } else if (o.ptype === 'volcano') {
      ctx.fillStyle = 'rgba(30,8,4,.55)'; ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = '#ff8a2a'; ctx.shadowColor = '#ff6a00'; ctx.shadowBlur = 6; ctx.lineWidth = 2;
      for (let i = 0; i < 9; i++) { ctx.beginPath(); let x = cx + (R() - 0.5) * rad * 2, y = cy + (R() - 0.5) * rad * 2; ctx.moveTo(x, y); for (let j = 0; j < 5; j++) { x += (R() - 0.5) * 22; y += (R() - 0.5) * 22; ctx.lineTo(x, y); } ctx.stroke(); }
      ctx.shadowBlur = 0;
    } else if (o.ptype === 'desert') {
      ctx.strokeStyle = alpha(dark, 0.35); ctx.lineWidth = 3;
      for (let i = 0; i < 10; i++) { const y = cy - rad + i * 11 + R() * 4; ctx.beginPath(); ctx.moveTo(cx - rad, y); ctx.bezierCurveTo(cx - 20, y - 8, cx + 20, y + 8, cx + rad, y); ctx.stroke(); }
    }
    if (['rock', 'moonrock', 'desert', 'moonice'].includes(o.ptype)) {
      for (let i = 0; i < 12; i++) {
        const x = cx + (R() - 0.5) * rad * 1.8, y = cy + (R() - 0.5) * rad * 1.8, r = 2 + R() * 8;
        ctx.fillStyle = alpha(dark, 0.4); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x - 0.5, y - 0.5, r, Math.PI, Math.PI * 1.7); ctx.stroke();
      }
    }
    // terminatore
    const t = ctx.createRadialGradient(cx - rad * 0.5, cy - rad * 0.5, rad * 0.4, cx - rad * 0.2, cy - rad * 0.2, rad * 1.7);
    t.addColorStop(0, 'rgba(0,0,0,0)'); t.addColorStop(0.6, 'rgba(0,0,0,.15)'); t.addColorStop(1, 'rgba(0,0,0,.85)');
    ctx.fillStyle = t; ctx.fillRect(0, 0, S, S);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(cx, cy, rad, Math.PI * 0.9, Math.PI * 1.6); ctx.stroke();
    if (o.ring) ringArc(true);
    spriteCache.set(id, c);
    return c;
  }
  const urlCache = new Map();
  function bodyURL(o) { const id = o.ptype + o.seed + (o.ring ? 'r' : ''); if (!urlCache.has(id)) urlCache.set(id, bodySprite(o).toDataURL()); return urlCache.get(id); }
  function bodyRadius(o) { if (o.kind === 'moon') return o.size === 1 ? 10 : 13; if (o.ptype === 'gas') return 26; return [0, 15, 19, 23][o.size]; }

  function drawStar(ctx, x, y, s, o, t) {
    const col = o.cls === 'Nana rossa' ? '#ff7a5a' : o.cls === 'Stella di neutroni' ? '#cfe6ff' : o.cls === 'Gigante blu' ? '#9cc8ff' : '#ffe08a';
    const big = o.cls === 'Gigante blu' ? 1.3 : o.cls === 'Stella di neutroni' ? 0.6 : 1;
    const p = 1 + Math.sin(t / 600 + x) * 0.05;
    const g = ctx.createRadialGradient(x, y, 0, x, y, s * 1.1 * big * p);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, col); g.addColorStop(0.45, alpha(col.length === 7 ? col : '#ffffff', 0.25)); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s * 1.1 * big * p, 0, TAU); ctx.fill();
    ctx.strokeStyle = alpha(col, 0.35); ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4 + t / 4000; ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * s * big, y - Math.sin(a) * s * big); ctx.lineTo(x + Math.cos(a) * s * big, y + Math.sin(a) * s * big); ctx.stroke(); }
  }
  function drawWreck(ctx, x, y, s, seed) {
    const R = rng(seed || 7);
    ctx.save(); ctx.translate(x, y); ctx.rotate(R() * TAU);
    ctx.fillStyle = '#5d6673'; ctx.strokeStyle = '#9aa6b5'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-s * 0.45, -s * 0.1); ctx.lineTo(s * 0.1, -s * 0.18); ctx.lineTo(s * 0.18, -s * 0.05); ctx.lineTo(s * 0.05, 0); ctx.lineTo(s * 0.22, s * 0.12); ctx.lineTo(-s * 0.4, s * 0.12); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3c434d'; ctx.fillRect(-s * 0.3, -s * 0.05, s * 0.18, s * 0.1);
    ctx.fillStyle = '#ffae4a';
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-s * 0.3 + R() * s * 0.5, (R() - 0.5) * s * 0.2, 1.5, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#7d8794';
    for (let i = 0; i < 6; i++) ctx.fillRect(s * 0.25 + R() * s * 0.3, (R() - 0.5) * s * 0.5, 2 + R() * 3, 2);
    ctx.restore();
  }
  function drawAsteroids(ctx, x, y, s, dens, seed) {
    const R = rng(seed || 3);
    const n = 4 + dens * 3;
    for (let i = 0; i < n; i++) {
      const ax = x + (R() - 0.5) * s * 1.3, ay = y + (R() - 0.5) * s * 1.1, r = 2 + R() * s * 0.13;
      ctx.fillStyle = R() < 0.5 ? '#7b746c' : '#958b80';
      ctx.beginPath(); for (let j = 0; j < 7; j++) { const a = TAU / 7 * j, rr = r * (0.7 + R() * 0.5); ctx.lineTo(ax + Math.cos(a) * rr, ay + Math.sin(a) * rr); } ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(ax + r * 0.3, ay + r * 0.3, r * 0.5, 0, TAU); ctx.fill();
    }
  }
  function drawNest(ctx, x, y, s, race, t) {
    const col = D.ALIENS[race].col;
    const p = 1 + Math.sin(t / 400) * 0.06;
    const g = ctx.createRadialGradient(x, y, 0, x, y, s * 0.7);
    g.addColorStop(0, alpha(col, 0.55)); g.addColorStop(1, alpha(col, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s * 0.7, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1a0f22'; ctx.strokeStyle = col; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) { const a = TAU / 16 * i + t / 3000; const r = (i % 2 ? s * 0.22 : s * 0.42) * p; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, s * 0.1 * p, 0, TAU); ctx.fill();
  }
  function drawNebula(ctx, x, y, s, seed) {
    const R = rng(seed);
    for (let i = 0; i < 3; i++) {
      const nx = x + (R() - 0.5) * s, ny = y + (R() - 0.5) * s, r = s * (0.6 + R() * 0.5);
      const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, r);
      const c = R() < 0.5 ? '#b25cff' : '#3fd3c8';
      g.addColorStop(0, alpha(c, 0.22)); g.addColorStop(1, alpha(c, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(nx, ny, r, 0, TAU); ctx.fill();
    }
  }

  // ---------- navi ----------
  function drawShip(ctx, x, y, s, u, col, t) {
    ctx.save(); ctx.translate(x, y);
    const k = s / 20;
    ctx.scale(k, k);
    ctx.lineJoin = 'round';
    if (u.type === 'alien') {
      const ac = D.ALIENS[u.race].col;
      ctx.shadowColor = ac; ctx.shadowBlur = 8;
      if (u.race === 'xil') {
        ctx.fillStyle = '#20301a'; ctx.strokeStyle = ac; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(0, 0, 6, 9, 0, 0, TAU); ctx.fill(); ctx.stroke();
        for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(-5, i * 4); ctx.lineTo(-12, i * 6 + Math.sin(t / 100 + i) * 2); ctx.moveTo(5, i * 4); ctx.lineTo(12, i * 6 - Math.sin(t / 100 + i) * 2); ctx.stroke(); }
      } else if (u.race === 'vorr') {
        ctx.fillStyle = alpha(ac, 0.35); ctx.strokeStyle = ac; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 0); ctx.lineTo(0, 13); ctx.lineTo(-9, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(0, 13); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.stroke();
      } else {
        ctx.fillStyle = '#2a1a0c'; ctx.strokeStyle = ac; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(4, -4); ctx.lineTo(11, -2); ctx.lineTo(5, 3); ctx.lineTo(7, 11); ctx.lineTo(0, 6); ctx.lineTo(-7, 11); ctx.lineTo(-5, 3); ctx.lineTo(-11, -2); ctx.lineTo(-4, -4); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore(); return;
    }
    ctx.fillStyle = '#0c1220'; ctx.strokeStyle = col; ctx.lineWidth = 1.8;
    const flame = () => { ctx.fillStyle = alpha('#ffb04a', 0.6 + Math.sin(t / 80) * 0.3); ctx.beginPath(); ctx.moveTo(-3, 9); ctx.lineTo(0, 14 + Math.sin(t / 60) * 2); ctx.lineTo(3, 9); ctx.fill(); ctx.fillStyle = '#0c1220'; };
    if (u.type === 'scout') {
      flame();
      ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(5, 9); ctx.lineTo(0, 5); ctx.lineTo(-5, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (u.type === 'colony') {
      flame();
      ctx.beginPath(); ctx.roundRect(-6, -12, 12, 22, 6); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 0, 11, 3.5, 0, 0, TAU); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, -5, 2.2, 0, TAU); ctx.fill();
    } else if (u.type === 'cruiser') {
      flame();
      ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(4, -4); ctx.lineTo(12, 6); ctx.lineTo(4, 5); ctx.lineTo(3, 10); ctx.lineTo(-3, 10); ctx.lineTo(-4, 5); ctx.lineTo(-12, 6); ctx.lineTo(-4, -4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(-1, -8, 2, 8);
    } else if (u.type === 'miner') {
      flame();
      ctx.beginPath(); ctx.rect(-7, -6, 14, 15); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-5, -6); ctx.lineTo(-7, -13); ctx.moveTo(5, -6); ctx.lineTo(7, -13); ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(-4, -2, 8, 3);
    } else drawShip2(ctx, u.type, col, t, flame);
    ctx.restore();
  }
  // navi della versione 2.6
  function drawShip2(ctx, type, col, t, flame) {
    const P = pts => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    const glow = (x, y, r, c) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); };
    const fl = (x, y, w, l) => { ctx.fillStyle = alpha('#ffb04a', 0.6 + Math.sin(t / 80 + x) * 0.3); ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x, y + l + Math.sin(t / 60 + x) * 1.5); ctx.lineTo(x + w, y); ctx.fill(); ctx.fillStyle = '#0c1220'; };
    const dark = '#0c1220';
    if (type === 'fighter') {
      for (const [ox, oy] of [[0, -5], [-8, 5], [8, 5]]) {
        ctx.save(); ctx.translate(ox, oy); ctx.scale(0.55, 0.55);
        fl(0, 9, 2.5, 5); P([[0, -13], [9, 8], [2, 5], [0, 9], [-2, 5], [-9, 8]]);
        ctx.restore();
      }
    } else if (type === 'frigate') {
      fl(0, 12, 2.5, 5);
      P([[0, -15], [3, -6], [3, 12], [-3, 12], [-3, -6]]);
      ctx.beginPath(); ctx.rect(-9, -2, 4, 10); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.rect(5, -2, 4, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(-1, -10, 2, 6);
    } else if (type === 'bomber') {
      fl(-5, 7, 2, 5); fl(5, 7, 2, 5);
      P([[0, -10], [15, 5], [9, 8], [0, 4], [-9, 8], [-15, 5]]);
      ctx.fillStyle = col; for (const x of [-6, -2, 2, 6]) { ctx.beginPath(); ctx.arc(x, 3, 1.1, 0, TAU); ctx.fill(); }
    } else if (type === 'destroyer') {
      ctx.scale(1.15, 1.15);
      fl(-3, 12, 2, 5); fl(3, 12, 2, 5);
      P([[0, -16], [5, -4], [7, 10], [2, 12], [-2, 12], [-7, 10], [-5, -4]]);
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(0, 9); ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(-4, 2, 2, 5); ctx.fillRect(2, 2, 2, 5);
    } else if (type === 'battleship') {
      ctx.scale(1.3, 1.3);
      fl(-4, 13, 2.2, 5); fl(4, 13, 2.2, 5);
      P([[-3, -16], [3, -16], [8, -8], [8, 13], [-8, 13], [-8, -8]]);
      ctx.fillStyle = dark;
      for (const y of [-8, -1, 6]) { ctx.beginPath(); ctx.arc(0, y, 2.6, 0, TAU); ctx.fill(); ctx.stroke(); ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(0, y - 5); ctx.stroke(); }
      ctx.fillStyle = col; ctx.fillRect(-7, 10, 14, 1.5);
    } else if (type === 'sphere') {
      ctx.scale(1.5, 1.5);
      glow(0, 0, 18, alpha(col, 0.18));
      ctx.fillStyle = '#141b29'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-12, 1); ctx.lineTo(12, 1); ctx.stroke();
      ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(-4.5, -5, 4, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = alpha(col, 0.7 + 0.3 * Math.sin(t / 200)); ctx.beginPath(); ctx.arc(-4.5, -5, 1.4, 0, TAU); ctx.fill();
      ctx.strokeStyle = alpha(col, 0.35); for (const y of [-7, 5, 8]) { ctx.beginPath(); ctx.moveTo(-Math.sqrt(144 - y * y), y); ctx.lineTo(Math.sqrt(144 - y * y), y); ctx.stroke(); }
    } else if (type === 'star') {
      ctx.scale(1.6, 1.6);
      glow(0, 0, 20, alpha(col, 0.22 + 0.08 * Math.sin(t / 250)));
      fl(-4, 13, 2, 5); fl(0, 13, 2.4, 6); fl(4, 13, 2, 5);
      P([[0, -17], [11, 12], [-11, 12]]);
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(0, 11); ctx.moveTo(-6, 4); ctx.lineTo(6, 4); ctx.stroke();
      ctx.fillStyle = '#141b29'; ctx.beginPath(); ctx.rect(-3.5, 4, 7, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(-5, 3, 10, 1.2);
      ctx.fillStyle = alpha('#9be7ff', 0.6 + 0.4 * Math.sin(t / 120)); ctx.beginPath(); ctx.arc(0, -10, 1.3, 0, TAU); ctx.fill();
    } else if (type === 'liner') {
      fl(0, 12, 3, 5);
      ctx.beginPath(); ctx.roundRect(-5, -14, 10, 26, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = alpha('#ffe9a8', 0.85); for (let y = -9; y <= 7; y += 4) { ctx.fillRect(-3, y, 2, 1.6); ctx.fillRect(1, y, 2, 1.6); }
    } else if (type === 'hospital') {
      fl(0, 10, 2.5, 5);
      ctx.beginPath(); ctx.roundRect(-8, -11, 16, 21, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff6b7a'; ctx.fillRect(-1.6, -6, 3.2, 11); ctx.fillRect(-5.5, -2.1, 11, 3.2);
    } else if (type === 'ark') {
      ctx.scale(1.25, 1.25);
      fl(0, 11, 3, 5);
      ctx.beginPath(); ctx.ellipse(0, 0, 13, 5, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1a3a24'; ctx.beginPath(); ctx.arc(0, -2, 7, Math.PI, TAU); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#6fbf5a'; for (const x of [-4, 0, 4]) { ctx.beginPath(); ctx.arc(x, -3 - (x === 0 ? 2 : 0), 1.8, 0, TAU); ctx.fill(); }
    } else if (type === 'hauler') {
      fl(-4, 11, 2, 4); fl(4, 11, 2, 4);
      ctx.beginPath(); ctx.rect(-9, -5, 18, 16); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-7, -5); ctx.lineTo(-10, -14); ctx.lineTo(-5, -12); ctx.moveTo(7, -5); ctx.lineTo(10, -14); ctx.lineTo(5, -12); ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(-6, 0, 12, 2); ctx.fillRect(-6, 5, 12, 2);
    } else if (type === 'collector') {
      fl(0, 11, 2.5, 5);
      P([[-11, -13], [11, -13], [4, -2], [4, 10], [-4, 10], [-4, -2]]);
      ctx.fillStyle = alpha('#b25cff', 0.5 + 0.3 * Math.sin(t / 150)); ctx.beginPath(); ctx.ellipse(0, -12, 9, 2, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = col; ctx.fillRect(-1.5, 2, 3, 5);
    } else if (type === 'yard') {
      ctx.scale(1.2, 1.2);
      fl(0, 12, 2.5, 4);
      ctx.fillStyle = 'rgba(0,0,0,0)';
      ctx.beginPath(); ctx.rect(-10, -12, 20, 23); ctx.stroke();
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-10, -12); ctx.lineTo(10, 11); ctx.moveTo(10, -12); ctx.lineTo(-10, 11); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(-12, -14, 24, 2.5);
      ctx.fillStyle = alpha('#ffc23d', 0.6 + 0.4 * Math.sin(t / 90)); ctx.beginPath(); ctx.arc(6, -8, 1.4, 0, TAU); ctx.fill();
    } else if (type === 'ares') {
      // Ares Omega: astronave d'acciaio con alette e baccelli di proiettili cinetici
      ctx.scale(1.6, 1.6);
      glow(0, 0, 20, alpha(col, 0.2 + 0.08 * Math.sin(t / 240)));
      fl(-3, 15, 2.2, 6); fl(3, 15, 2.2, 6);
      ctx.fillStyle = '#c9d3df'; ctx.strokeStyle = col;
      P([[0, -18], [4, -12], [4.5, 13], [-4.5, 13], [-4, -12]]);
      ctx.fillStyle = '#9aa6b4'; P([[-4.5, 4], [-10, 13], [-4.5, 13]]); P([[4.5, 4], [10, 13], [4.5, 13]]);
      P([[-4, -12], [-8, -9], [-4, -8]]); P([[4, -12], [8, -9], [4, -8]]);
      ctx.fillStyle = dark; for (const x of [-12, 12]) { ctx.beginPath(); ctx.rect(x - 2, -4, 4, 10); ctx.fill(); ctx.stroke(); }
      ctx.fillStyle = col; ctx.fillRect(-4.5, -2, 9, 1.6);
      ctx.fillStyle = alpha('#7ff0ff', 0.6 + 0.4 * Math.sin(t / 110)); for (const x of [-12, 12]) for (const y of [-2, 1, 4]) { ctx.beginPath(); ctx.arc(x, y, 0.8, 0, TAU); ctx.fill(); }
    } else if (type === 'prometeo') {
      // Lancia di Prometeo: lunga lancia con anello a fusione e parabola
      ctx.scale(1.6, 1.6);
      glow(0, -12, 12, alpha('#9fd0ff', 0.25 + 0.15 * Math.sin(t / 160)));
      fl(0, 15, 2.4, 5);
      P([[0, -20], [2, -10], [2.5, 14], [-2.5, 14], [-2, -10]]);
      ctx.save(); ctx.lineWidth = 2.2; ctx.strokeStyle = alpha(col, 0.9); ctx.beginPath(); ctx.ellipse(0, 2, 12, 4.5, 0, 0, TAU); ctx.stroke(); ctx.restore();
      ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(0, 9, 7, 3, 0, 0, Math.PI); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.rect(-9, -4, 3, 3); ctx.rect(6, -4, 3, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = alpha('#ffffff', 0.7 + 0.3 * Math.sin(t / 90)); ctx.beginPath(); ctx.arc(0, -19, 1.6, 0, TAU); ctx.fill();
    } else if (type === 'tsar') {
      // Car' Orbitale: fortezza corazzata con la Zar Bomba sotto lo scafo
      ctx.scale(1.55, 1.55);
      glow(0, 0, 21, alpha(col, 0.2));
      fl(-7, 14, 2.4, 5); fl(0, 14, 2.6, 6); fl(7, 14, 2.4, 5);
      P([[0, -15], [9, -9], [15, 4], [11, 13], [-11, 13], [-15, 4], [-9, -9]]);
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-15, 4); ctx.lineTo(15, 4); ctx.moveTo(-9, -9); ctx.lineTo(9, -9); ctx.stroke();
      ctx.fillStyle = '#4a4f58'; ctx.beginPath(); ctx.ellipse(0, 4, 4.5, 8, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd54a'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 2.4, -0.5, 0.5); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 2.4, 1.6, 2.6); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 2.4, 3.7, 4.7); ctx.closePath(); ctx.fill();
      ctx.fillStyle = col; ctx.fillRect(-13, 6, 6, 2); ctx.fillRect(7, 6, 6, 2);
      ctx.fillStyle = alpha('#ff5a4f', 0.6 + 0.4 * Math.sin(t / 140)); ctx.beginPath(); ctx.arc(0, -11, 1.5, 0, TAU); ctx.fill();
    } else if (type === 'dragon') {
      // Drago di Giada: nave madre a segmenti con la testa del drago e scudo esagonale
      ctx.scale(1.55, 1.55);
      ctx.save(); ctx.strokeStyle = alpha('#6fffc0', 0.35 + 0.2 * Math.sin(t / 300)); ctx.lineWidth = 1.2; ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 19, Math.sin(a) * 19); } ctx.closePath(); ctx.stroke(); ctx.restore();
      fl(-4, 15, 2, 5); fl(4, 15, 2, 5);
      for (const [y, w] of [[10, 5], [4, 7], [-2, 8]]) P([[-w, y - 3], [w, y - 3], [w - 1.5, y + 3], [-w + 1.5, y + 3]]);
      P([[0, -17], [5, -11], [6, -5], [-6, -5], [-5, -11]]);
      ctx.fillStyle = dark; P([[-8, -2], [-16, -8], [-14, 4]]); P([[8, -2], [16, -8], [14, 4]]);
      ctx.fillStyle = '#6fffc0'; ctx.beginPath(); ctx.arc(-2.2, -11, 1, 0, TAU); ctx.arc(2.2, -11, 1, 0, TAU); ctx.fill();
      ctx.fillStyle = col; ctx.fillRect(-6, 0, 12, 1.6);
    } else if (type === 'monitor') {
      // monitore d'assedio: scafo tozzo con un grande cannone a prua
      ctx.scale(1.2, 1.2);
      fl(-5, 12, 2.4, 5); fl(5, 12, 2.4, 5);
      P([[-9, -4], [-6, -9], [6, -9], [9, -4], [10, 10], [-10, 10]]);
      ctx.fillStyle = dark; ctx.beginPath(); ctx.rect(-2.2, -18, 4.4, 11); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(-7, 2, 14, 2.5);
      ctx.fillStyle = alpha('#ff6a3a', 0.5 + 0.4 * Math.sin(t / 70)); ctx.beginPath(); ctx.arc(0, -18, 2, 0, TAU); ctx.fill();
    } else if (type === 'marines') {
      // tre capsule da sbarco
      for (const [ox, oy] of [[0, -6], [-8, 5], [8, 5]]) {
        ctx.save(); ctx.translate(ox, oy);
        fl(0, 6, 2, 4);
        P([[0, -7], [4, -2], [4, 5], [-4, 5], [-4, -2]]);
        ctx.fillStyle = col; ctx.fillRect(-3, 0, 6, 1.6);
        ctx.restore();
      }
    } else if (type === 'engineers') {
      // modulo dei genieri: capsula con trivella
      fl(-4, 11, 2, 4); fl(4, 11, 2, 4);
      P([[-8, -3], [8, -3], [10, 9], [-10, 9]]);
      ctx.fillStyle = '#ffc23d'; P([[-5, -3], [5, -3], [0, -17]]);
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-3.5, -7); ctx.lineTo(4, -5); ctx.moveTo(-2, -11); ctx.lineTo(2.8, -9); ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(-8, 2, 16, 2.4);
    } else if (type === 'sentinel') {
      // mech da presidio: gambe larghe, scudo frontale e doppia torretta
      ctx.lineWidth = 1.4;
      P([[-5, 5], [-12, 13], [-7, 13], [0, 6], [7, 13], [12, 13], [5, 5]]);
      P([[-6, -6], [6, -6], [6, 5], [-6, 5]]);
      ctx.fillStyle = dark; ctx.beginPath(); ctx.rect(-10, -15, 3, 10); ctx.rect(7, -15, 3, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col; P([[-11, -3], [0, -7], [11, -3], [8, 7], [0, 10], [-8, 7]]);
      ctx.fillStyle = alpha('#7ff0ff', 0.7 + 0.3 * Math.sin(t / 90)); ctx.fillRect(-2.5, -10, 5, 2);
    } else if (type === 'tanks') {
      // chiatta da sbarco con un carro armato sul ponte
      fl(-5, 11, 2, 4); fl(5, 11, 2, 4);
      P([[-12, -2], [-8, -10], [8, -10], [12, -2], [12, 10], [-12, 10]]);
      ctx.fillStyle = dark; ctx.beginPath(); ctx.rect(-6, -2, 12, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -2, 3.5, Math.PI, 0); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(2, -4); ctx.lineTo(9, -8); ctx.stroke();
    } else if (type === 'mech' || type === 'titan') {
      // robot da battaglia: busto, testa, braccia-cannone, gambe
      if (type === 'titan') ctx.scale(1.35, 1.35);
      P([[-4, 4], [-6, 13], [-2, 13], [0, 6], [2, 13], [6, 13], [4, 4]]);
      P([[-7, -8], [7, -8], [6, 4], [-6, 4]]);
      P([[-11, -7], [-7, -7], [-7, 4], [-11, 4]]);
      P([[7, -7], [11, -7], [11, 4], [7, 4]]);
      P([[-3, -13], [3, -13], [3, -8], [-3, -8]]);
      ctx.fillStyle = alpha('#7ff0ff', 0.7 + 0.3 * Math.sin(t / 90)); ctx.fillRect(-2, -11.5, 4, 1.6);
      ctx.fillStyle = col; ctx.fillRect(-5, -4, 10, 2.4);
      if (type === 'titan') { ctx.fillStyle = dark; ctx.beginPath(); ctx.rect(-10, -13, 2, 6); ctx.rect(8, -13, 2, 6); ctx.fill(); ctx.stroke(); }
    }
  }

  // ---------- terreni ----------
  function drawTerrain(ctx, x, y, s, t, seed, ptype) {
    const R = rng(seed);
    const base = D.TERR[t].c;
    hexPath(ctx, x, y, s);
    const g = ctx.createLinearGradient(x - s, y - s, x + s, y + s);
    g.addColorStop(0, shade(base, 0.12)); g.addColorStop(1, shade(base, -0.25));
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); hexPath(ctx, x, y, s); ctx.clip();
    for (let i = 0; i < 18; i++) { ctx.fillStyle = R() < 0.5 ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.06)'; ctx.beginPath(); ctx.arc(x + (R() - 0.5) * s * 2, y + (R() - 0.5) * s * 2, 1 + R() * s * 0.08, 0, TAU); ctx.fill(); }
    if (t === 'montagna') {
      for (let i = 0; i < 3; i++) { const mx = x + (i - 1) * s * 0.45, my = y + s * 0.3 + (i % 2) * s * 0.1, h = s * (0.5 + R() * 0.3); ctx.fillStyle = '#4e4135'; ctx.beginPath(); ctx.moveTo(mx - s * 0.32, my); ctx.lineTo(mx, my - h); ctx.lineTo(mx + s * 0.32, my); ctx.fill(); ctx.fillStyle = '#e8e2da'; ctx.beginPath(); ctx.moveTo(mx - s * 0.08, my - h + s * 0.12); ctx.lineTo(mx, my - h); ctx.lineTo(mx + s * 0.08, my - h + s * 0.12); ctx.fill(); }
    } else if (t === 'cratere') {
      for (let i = 0; i < 2; i++) { const cx = x + (R() - 0.5) * s, cy = y + (R() - 0.5) * s * 0.8, r = s * (0.2 + R() * 0.2); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.7, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.7, 0, Math.PI, TAU); ctx.stroke(); }
    } else if (t === 'ghiaccio') {
      ctx.strokeStyle = 'rgba(80,140,190,.5)'; ctx.lineWidth = 1.2;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); let px = x + (R() - 0.5) * s * 1.6, py = y + (R() - 0.5) * s * 1.6; ctx.moveTo(px, py); for (let j = 0; j < 3; j++) { px += (R() - 0.5) * s * 0.6; py += (R() - 0.5) * s * 0.6; ctx.lineTo(px, py); } ctx.stroke(); }
    } else if (t === 'fertile') {
      for (let i = 0; i < 9; i++) { const px = x + (R() - 0.5) * s * 1.5, py = y + (R() - 0.5) * s * 1.4; ctx.fillStyle = R() < 0.5 ? '#2f6f33' : '#6fbf5a'; ctx.beginPath(); ctx.arc(px, py, s * 0.1 + R() * s * 0.08, 0, TAU); ctx.fill(); }
    } else if (t === 'cristalli') {
      for (let i = 0; i < 4; i++) { const px = x + (R() - 0.5) * s, py = y + (R() - 0.3) * s * 0.8, h = s * (0.25 + R() * 0.3); ctx.fillStyle = R() < 0.5 ? '#d6b3ff' : '#8c5ad8'; ctx.beginPath(); ctx.moveTo(px, py - h); ctx.lineTo(px + s * 0.08, py); ctx.lineTo(px - s * 0.08, py); ctx.closePath(); ctx.fill(); }
    } else if (t === 'termico') {
      ctx.fillStyle = '#ffcf6a'; ctx.beginPath(); ctx.arc(x, y + s * 0.15, s * 0.14, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2;
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(x + i * s * 0.15, y); ctx.bezierCurveTo(x + i * s * 0.15 - 4, y - s * 0.25, x + i * s * 0.15 + 4, y - s * 0.35, x + i * s * 0.15, y - s * 0.55); ctx.stroke(); }
    } else if (t === 'rovine') {
      ctx.fillStyle = '#2f6a63';
      for (let i = 0; i < 4; i++) { const px = x + (i - 1.5) * s * 0.3, h = s * (0.25 + R() * 0.35); ctx.fillRect(px - s * 0.06, y + s * 0.3 - h, s * 0.12, h); }
      ctx.fillStyle = '#8ff5e6'; ctx.beginPath(); ctx.arc(x, y - s * 0.1, s * 0.07, 0, TAU); ctx.fill();
    } else if (t === 'acqua') {
      ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) { const py = y + (i - 1.5) * s * 0.35; ctx.beginPath(); ctx.moveTo(x - s * 0.6, py); ctx.quadraticCurveTo(x - s * 0.3, py - 4, x, py); ctx.quadraticCurveTo(x + s * 0.3, py + 4, x + s * 0.6, py); ctx.stroke(); }
    } else if (t === 'lava') {
      ctx.strokeStyle = '#ffcf4a'; ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); let px = x + (R() - 0.5) * s * 1.4, py = y + (R() - 0.5) * s * 1.4; ctx.moveTo(px, py); for (let j = 0; j < 3; j++) { px += (R() - 0.5) * s * 0.5; py += (R() - 0.5) * s * 0.5; ctx.lineTo(px, py); } ctx.stroke(); }
    } else if (t === 'nube' || t === 'tempesta') {
      for (let i = 0; i < 4; i++) { ctx.fillStyle = `rgba(255,255,255,${t === 'nube' ? 0.12 : 0.07})`; ctx.beginPath(); ctx.ellipse(x + (R() - 0.5) * s, y + (i - 1.5) * s * 0.35, s * 0.6, s * 0.12, 0, 0, TAU); ctx.fill(); }
      if (t === 'tempesta') { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2; ctx.beginPath(); for (let a = 0; a < 12; a += 0.3) ctx.lineTo(x + Math.cos(a) * a * s * 0.05, y + Math.sin(a) * a * s * 0.05); ctx.stroke(); }
    }
    ctx.restore();
  }

  // ---------- edifici ----------
  function drawBuilding(ctx, id, x, y, s, col) {
    ctx.save(); ctx.translate(x, y); const k = s / 30; ctx.scale(k, k);
    ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
    const M = '#c9d2de', Md = '#7d8898', Dk = '#2b3240';
    const shadow = () => { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(2, 14, 18, 5, 0, 0, TAU); ctx.fill(); };
    const dome = (dx, dy, r, c) => { const g = ctx.createRadialGradient(dx - r * 0.4, dy - r * 0.5, 1, dx, dy, r); g.addColorStop(0, '#ffffff'); g.addColorStop(1, c); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(dx, dy, r, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.strokeStyle = Dk; ctx.stroke(); };
    const box = (bx, by, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(bx, by, w, h); ctx.strokeStyle = Dk; ctx.strokeRect(bx, by, w, h); };
    shadow();
    switch (id) {
      case 'hq': box(-14, 0, 28, 12, M); dome(0, 0, 11, '#9fb3c8'); ctx.fillStyle = col; ctx.fillRect(-14, 4, 28, 3); ctx.strokeStyle = M; ctx.beginPath(); ctx.moveTo(8, -6); ctx.lineTo(12, -18); ctx.stroke(); ctx.fillStyle = '#ff5f6d'; ctx.beginPath(); ctx.arc(12, -18, 2, 0, TAU); ctx.fill(); break;
      case 'solar': for (let i = 0; i < 3; i++) { ctx.fillStyle = '#2b5fae'; ctx.strokeStyle = '#a9cfff'; ctx.beginPath(); ctx.moveTo(-15 + i * 10, 8); ctx.lineTo(-9 + i * 10, -6); ctx.lineTo(-1 + i * 10, -6); ctx.lineTo(-7 + i * 10, 8); ctx.closePath(); ctx.fill(); ctx.stroke(); } break;
      case 'geo': ctx.fillStyle = M; ctx.beginPath(); ctx.moveTo(-10, 12); ctx.lineTo(-6, -8); ctx.lineTo(6, -8); ctx.lineTo(10, 12); ctx.closePath(); ctx.fill(); ctx.strokeStyle = Dk; ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.arc(-2, -14, 5, 0, TAU); ctx.arc(4, -18, 4, 0, TAU); ctx.fill(); ctx.fillStyle = '#ff8a3a'; ctx.fillRect(-10, 8, 20, 3); break;
      case 'fusion': ctx.strokeStyle = '#7ff0ff'; ctx.lineWidth = 4; ctx.shadowColor = '#7ff0ff'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.ellipse(0, 0, 14, 7, 0, 0, TAU); ctx.stroke(); ctx.shadowBlur = 0; box(-4, -4, 8, 16, M); break;
      case 'gascol': ctx.fillStyle = '#e6d9ff'; ctx.beginPath(); ctx.ellipse(0, -6, 14, 9, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = Dk; ctx.stroke(); ctx.strokeStyle = M; ctx.beginPath(); ctx.moveTo(-6, 2); ctx.lineTo(-4, 12); ctx.moveTo(6, 2); ctx.lineTo(4, 12); ctx.stroke(); box(-5, 10, 10, 4, Md); break;
      case 'mine': ctx.strokeStyle = '#d9a35a'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-10, 12); ctx.lineTo(0, -14); ctx.lineTo(10, 12); ctx.moveTo(-6, 2); ctx.lineTo(6, 2); ctx.stroke(); ctx.fillStyle = '#d9a35a'; ctx.beginPath(); ctx.arc(0, -14, 3, 0, TAU); ctx.fill(); box(8, 6, 9, 6, Md); break;
      case 'drill': ctx.strokeStyle = M; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-8, 12); ctx.lineTo(0, -20); ctx.lineTo(8, 12); for (let i = 0; i < 4; i++) { ctx.moveTo(-6 + i * 1.5, 6 - i * 7); ctx.lineTo(6 - i * 1.5, 6 - i * 7); } ctx.stroke(); box(-12, 8, 24, 5, '#d9a35a'); break;
      case 'icex': box(-10, -6, 20, 18, M); ctx.fillStyle = '#5aa8ff'; ctx.fillRect(-10, 2, 20, 6); dome(0, -6, 10, '#bfe2ff'); break;
      case 'desal': box(-14, 4, 28, 5, Md); for (let i = -1; i <= 1; i++) box(i * 9 - 3, -8, 6, 12, M); ctx.strokeStyle = '#5aa8ff'; ctx.beginPath(); ctx.moveTo(-14, 12); ctx.lineTo(14, 12); ctx.stroke(); break;
      case 'refin': box(-14, -4, 10, 16, M); box(-2, -10, 8, 22, M); box(8, 0, 7, 12, M); ctx.fillStyle = '#c98bff'; ctx.shadowColor = '#c98bff'; ctx.shadowBlur = 8; ctx.fillRect(-2, -12, 8, 3); ctx.shadowBlur = 0; break;
      case 'hydro': ctx.fillStyle = 'rgba(160,240,170,.35)'; ctx.strokeStyle = '#bff5c5'; ctx.beginPath(); ctx.moveTo(-15, 12); ctx.lineTo(-15, 0); ctx.quadraticCurveTo(0, -16, 15, 0); ctx.lineTo(15, 12); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#4fb85a'; for (let i = -2; i <= 2; i++) ctx.fillRect(i * 5 - 1, 4, 3, 7); break;
      case 'farm': dome(0, 8, 15, 'rgba(110,220,120,.75)'); ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -7); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.stroke(); break;
      case 'store': box(-14, -2, 14, 14, '#c79a5a'); box(0, 2, 14, 10, '#b5884a'); box(-8, -12, 12, 10, '#d9ad6a'); break;
      case 'cryo': box(-8, -12, 16, 24, '#e9f3ff'); ctx.fillStyle = '#7fc3ff'; ctx.fillRect(-8, -4, 16, 3); dome(0, -12, 8, '#e9f3ff'); break;
      case 'hab': dome(-7, 10, 9, '#d8e4f2'); dome(7, 10, 8, '#d8e4f2'); dome(0, 2, 8, '#e8f0fa'); ctx.fillStyle = '#ffd86a'; ctx.fillRect(-9, 6, 2, 2); ctx.fillRect(6, 6, 2, 2); ctx.fillRect(-1, -2, 2, 2); break;
      case 'market': box(-6, -18, 12, 30, '#e2c46a'); box(-14, 0, 8, 12, M); box(6, -4, 8, 16, M); ctx.fillStyle = '#fff6c8'; for (let i = 0; i < 4; i++) ctx.fillRect(-3, -14 + i * 6, 6, 2); break;
      case 'factory': box(-14, -2, 28, 14, Md); ctx.fillStyle = Md; ctx.beginPath(); ctx.moveTo(-14, -2); ctx.lineTo(-7, -8); ctx.lineTo(-7, -2); ctx.lineTo(0, -8); ctx.lineTo(0, -2); ctx.closePath(); ctx.fill(); box(6, -16, 4, 14, M); ctx.fillStyle = 'rgba(200,200,200,.5)'; ctx.beginPath(); ctx.arc(9, -20, 4, 0, TAU); ctx.fill(); break;
      case 'assembly': box(-16, 0, 32, 12, Md); ctx.strokeStyle = '#ffc23d'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-10, -16); ctx.lineTo(12, -16); ctx.moveTo(8, -16); ctx.lineTo(8, -8); ctx.stroke(); break;
      case 'port': ctx.fillStyle = '#3b4456'; ctx.beginPath(); ctx.ellipse(0, 6, 16, 7, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = col; ctx.stroke(); ctx.fillStyle = M; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(4, -6); ctx.lineTo(4, 6); ctx.lineTo(-4, 6); ctx.lineTo(-4, -6); ctx.closePath(); ctx.fill(); ctx.strokeStyle = Dk; ctx.stroke(); break;
      case 'qlab': box(-13, 0, 26, 12, M); dome(0, 0, 11, '#b8a4ff'); ctx.strokeStyle = '#c98bff'; ctx.lineWidth = 1.2; for (const a of [0, 1.05, 2.1]) { ctx.beginPath(); ctx.ellipse(0, -5, 13, 4, a, 0, TAU); ctx.stroke(); } ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, -5, 2, 0, TAU); ctx.fill(); break;
      case 'alab': box(-14, 2, 28, 10, Md); ctx.fillStyle = M; ctx.beginPath(); ctx.moveTo(-9, 2); ctx.quadraticCurveTo(-5, -10, -8, -16); ctx.lineTo(2, -16); ctx.quadraticCurveTo(-1, -10, 3, 2); ctx.closePath(); ctx.fill(); ctx.strokeStyle = Dk; ctx.stroke(); ctx.fillStyle = '#ffd54a'; ctx.beginPath(); ctx.arc(9, -3, 5, 0, TAU); ctx.fill(); ctx.fillStyle = Dk; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(9, -3); ctx.arc(9, -3, 4.2, i * 2.09 - 0.5, i * 2.09 + 0.5); ctx.closePath(); ctx.fill(); } break;
      case 'lab': box(-12, 2, 24, 10, M); dome(0, 2, 10, '#ffd0ee'); ctx.strokeStyle = '#ff9ad5'; ctx.beginPath(); ctx.ellipse(0, -3, 14, 4, -0.3, 0, TAU); ctx.stroke(); break;
      case 'xeno': ctx.fillStyle = '#2e3a33'; ctx.beginPath(); ctx.moveTo(-14, 12); ctx.lineTo(0, -14); ctx.lineTo(14, 12); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#b3ff8a'; ctx.stroke(); ctx.fillStyle = '#b3ff8a'; ctx.shadowColor = '#b3ff8a'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill(); ctx.shadowBlur = 0; break;
      case 'antenna': ctx.strokeStyle = M; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(0, -2); ctx.stroke(); ctx.fillStyle = '#e2e8f0'; ctx.beginPath(); ctx.ellipse(0, -6, 13, 6, -0.5, 0, Math.PI); ctx.fill(); ctx.strokeStyle = Dk; ctx.lineWidth = 1.2; ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(6, -16); ctx.stroke(); break;
      case 'relay': ctx.strokeStyle = M; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-6, 12); ctx.lineTo(0, -18); ctx.lineTo(6, 12); ctx.stroke(); ctx.strokeStyle = 'rgba(127,240,255,.7)'; ctx.lineWidth = 1.2; for (let r = 5; r <= 13; r += 4) { ctx.beginPath(); ctx.arc(0, -18, r, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); } break;
      case 'turret': box(-10, 2, 20, 10, Md); dome(0, 2, 8, M); ctx.strokeStyle = M; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(2, -2); ctx.lineTo(14, -12); ctx.stroke(); break;
      case 'shield': ctx.fillStyle = 'rgba(127,200,255,.25)'; ctx.strokeStyle = '#7fc8ff'; ctx.beginPath(); ctx.arc(0, 12, 18, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); box(-4, 4, 8, 8, M); break;
      case 'flak': box(-12, 4, 24, 8, Md); for (const a of [-0.6, 0, 0.6]) { ctx.save(); ctx.translate(0, 4); ctx.rotate(a); ctx.fillStyle = M; ctx.fillRect(-1.5, -16, 3, 14); ctx.restore(); } ctx.fillStyle = '#ffb04a'; ctx.beginPath(); ctx.arc(0, 4, 4, 0, TAU); ctx.fill(); break;
      case 'bunker': ctx.fillStyle = '#5b6474'; ctx.beginPath(); ctx.moveTo(-16, 12); ctx.quadraticCurveTo(-14, -8, 0, -8); ctx.quadraticCurveTo(14, -8, 16, 12); ctx.closePath(); ctx.fill(); ctx.strokeStyle = Dk; ctx.stroke(); ctx.fillStyle = '#121a2d'; ctx.fillRect(-8, -1, 16, 3); ctx.fillStyle = col; ctx.fillRect(-16, 10, 32, 2); break;
      case 'barracks': box(-15, 0, 18, 12, M); box(4, -4, 11, 16, Md); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(9, -4); ctx.lineTo(9, -18); ctx.stroke(); ctx.fillRect(9, -18, 7, 5); ctx.fillStyle = '#ffd86a'; for (let i = 0; i < 3; i++) ctx.fillRect(-12 + i * 5, 4, 2, 2); break;
      case 'silo': ctx.fillStyle = '#3b4456'; ctx.beginPath(); ctx.ellipse(0, 9, 15, 5, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = Dk; ctx.stroke(); ctx.fillStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(4, -12); ctx.lineTo(4, 8); ctx.lineTo(-4, 8); ctx.lineTo(-4, -12); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#ff5f6d'; ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(4, -12); ctx.lineTo(-4, -12); ctx.closePath(); ctx.fill(); break;
      case 'ion': box(-6, -2, 12, 14, M); ctx.strokeStyle = '#8ae9ff'; ctx.lineWidth = 2; ctx.shadowColor = '#8ae9ff'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -20); ctx.stroke(); for (let r = 0; r < 3; r++) { ctx.beginPath(); ctx.ellipse(0, -8 - r * 5, 8 - r * 2, 2.2, 0, 0, TAU); ctx.stroke(); } ctx.shadowBlur = 0; break;
      default: box(-10, -4, 20, 16, M);
    }
    ctx.restore();
  }
  const bIconCache = new Map();
  function buildingURL(id, col) {
    const k = id + col;
    if (!bIconCache.has(k)) {
      const c = document.createElement('canvas'); c.width = c.height = 88;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(44, 50, 4, 44, 50, 44); g.addColorStop(0, '#26314a'); g.addColorStop(1, '#121a2d');
      x.fillStyle = g; x.beginPath(); x.arc(44, 44, 42, 0, TAU); x.fill();
      drawBuilding(x, id, 44, 46, 50, col);
      bIconCache.set(k, c.toDataURL());
    }
    return bIconCache.get(k);
  }

  // ---------- simboli fazioni e carte ----------
  function emblem(fid, size) {
    const f = D.FACTIONS[fid], c = f.color, s = size || 28;
    const shapes = [
      `<path d="M4 22 L16 6 L28 22 M10 22 L16 14 L22 22" stroke="${c}" stroke-width="2.5" fill="none" stroke-linejoin="round"/>`,
      `<ellipse cx="16" cy="16" rx="13" ry="6" transform="rotate(-25 16 16)" stroke="${c}" stroke-width="2" fill="none"/><circle cx="16" cy="16" r="6" fill="${c}"/>`,
      `<path d="M16 3 L19 13 L29 13 L21 19 L24 29 L16 23 L8 29 L11 19 L3 13 L13 13 Z" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`,
      `<circle cx="16" cy="16" r="12" stroke="${c}" stroke-width="2" fill="none"/><circle cx="16" cy="16" r="6" stroke="${c}" stroke-width="2" fill="none"/><circle cx="16" cy="16" r="2" fill="${c}"/>`,
    ];
    return `<svg width="${s}" height="${s}" viewBox="0 0 32 32" aria-hidden="true">${shapes[fid]}</svg>`;
  }
  const GLYPH = {
    Flotta: '<path d="M16 3 L22 26 L16 21 L10 26 Z"/>',
    Risorse: '<path d="M16 3 L27 10 L27 22 L16 29 L5 22 L5 10 Z M16 3 L16 29 M5 10 L27 22 M27 10 L5 22"/>',
    Esplorazione: '<circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="6"/><path d="M16 16 L26 8"/>',
    Costruzione: '<path d="M5 27 L27 27 M8 27 L8 12 L24 12 L24 27 M8 12 L16 5 L24 12 M13 27 L13 19 L19 19 L19 27"/>',
    Combattimento: '<circle cx="16" cy="16" r="10"/><path d="M16 2 L16 10 M16 22 L16 30 M2 16 L10 16 M22 16 L30 16"/>',
    Colonizzazione: '<path d="M8 29 L8 4 L24 9 L8 15"/><path d="M4 29 L20 29"/>',
    Ricerca: '<ellipse cx="16" cy="16" rx="13" ry="5"/><ellipse cx="16" cy="16" rx="13" ry="5" transform="rotate(60 16 16)"/><ellipse cx="16" cy="16" rx="13" ry="5" transform="rotate(-60 16 16)"/>',
    Comando: '<path d="M16 4 L19 13 L28 13 L21 19 L23 28 L16 23 L9 28 L11 19 L4 13 L13 13 Z"/>',
    Diplomazia: '<path d="M4 18 C10 8 22 8 28 18"/><path d="M8 18 C12 24 20 24 24 18"/><circle cx="16" cy="12" r="2"/>',
    Intrigo: '<path d="M3 16 C9 6 23 6 29 16 C23 26 9 26 3 16 Z"/><circle cx="16" cy="16" r="4"/>',
    Fazione: '<path d="M16 3 L28 9 L28 19 C28 25 22 29 16 30 C10 29 4 25 4 19 L4 9 Z"/>',
  };
  function glyph(type) { return `<svg viewBox="0 0 32 32" aria-hidden="true">${GLYPH[type] || GLYPH.Comando}</svg>`; }

  // ---------- icone dell'interfaccia (linea, colore del testo) ----------
  const IC = {
    cr: '<circle cx="12" cy="12" r="8.5"/><path d="M15.2 9.2a4 4 0 1 0 0 5.6"/>',
    met: '<path d="M3.5 17l3.2-7.5h10.6l3.2 7.5z"/><path d="M6.7 9.5l2-3.5h6.6l2 3.5"/>',
    en: '<path d="M13.5 2.5L5 14h6l-1 7.5L19 10h-6.5z"/>',
    food: '<path d="M5 19.5C5 11 11 5 19.5 5 19.5 13.5 13.5 19.5 5 19.5z"/><path d="M5 19.5l8.5-8.5"/>',
    water: '<path d="M12 3c4.5 5.2 6.5 8.4 6.5 11.3a6.5 6.5 0 0 1-13 0C5.5 11.4 7.5 8.2 12 3z"/>',
    rare: '<path d="M12 2.5l6.5 7L12 21.5 5.5 9.5z"/><path d="M5.5 9.5h13M9 9.5l3 12 3-12"/>',
    sci: '<ellipse cx="12" cy="12" rx="9.5" ry="3.6"/><ellipse cx="12" cy="12" rx="9.5" ry="3.6" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.5" ry="3.6" transform="rotate(-60 12 12)"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/>',
    hull: '<path d="M12 3l8 3v6c0 5-3.6 8-8 9.5C7.6 20 4 17 4 12V6z"/>',
    move: '<path d="M3.5 12h15"/><path d="M13 6.5l5.5 5.5-5.5 5.5"/>',
    atk: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
    grav: '<circle cx="12" cy="15" r="6"/><path d="M12 2v6M9 5.5l3 3 3-3"/>',
    atmo: '<path d="M7 18a4 4 0 0 1-.6-8A5.5 5.5 0 0 1 17 8.5a4.8 4.8 0 0 1 .5 9.5z"/>',
    temp: '<path d="M10 4.5a2 2 0 0 1 4 0v9.8a4 4 0 1 1-4 0z"/><path d="M12 10v6"/>',
    zones: '<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/>',
    orbit: '<ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-20 12 12)"/><circle cx="12" cy="12" r="3.2"/>',
    def: '<path d="M12 3l8 3v6c0 5-3.6 8-8 9.5C7.6 20 4 17 4 12V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    build: '<path d="M3 21h18M6 21V10h12v11M6 10l6-6 6 6M10 21v-5h4v5"/>',
    route: '<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h6" stroke-dasharray="2.5 2.5"/>',
    colony: '<path d="M6 21V3.5l12 4-12 5"/><path d="M3 21h8"/>',
    salvage: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L3.5 17.5l3 3 5.7-5.7a4 4 0 0 0 5.3-5.3l-2.4 2.4-2.6-.5-.5-2.6z"/>',
    mine: '<path d="M4 20L14 10"/><path d="M9 4c4 0 8 2.5 11 6-3.5-1.5-6.5-2-9.5-1.5"/><path d="M15 4.5l4.5 4.5"/>',
    store: '<path d="M3.5 8L12 3.5 20.5 8v8.5L12 21 3.5 16.5z"/><path d="M3.5 8L12 12.5 20.5 8M12 12.5V21"/>',
    fleet: '<path d="M8 3l3.5 12L8 12.5 4.5 15z"/><path d="M16 8l3.5 12-3.5-2.5-3.5 2.5z"/>',
    planet: '<circle cx="12" cy="12" r="6.5"/><path d="M2.5 15.5c3-1 7.5-3 11.5-5.5s7-5 7-6.5"/>',
    star: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
    wreck: '<path d="M3 15l6-5 3 2 3-4 6 3"/><path d="M5 19h3M11 18h2M16 19h3"/>',
    alien: '<path d="M12 3c5 0 8 3.5 8 8 0 4.5-4 10-8 10s-8-5.5-8-10c0-4.5 3-8 8-8z"/><path d="M7.5 11.5l3 1.5M16.5 11.5l-3 1.5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    check: '<path d="M4.5 12.5l5 5 10-11"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    hourglass: '<path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9"/>',
    research: '<path d="M9 3h6M10 3v6l-5.5 9.5A2 2 0 0 0 6.2 21h11.6a2 2 0 0 0 1.7-2.5L14 9V3"/><path d="M7.5 15h9"/>',
    next: '<path d="M5 5l7 7-7 7M13 5l7 7-7 7"/>',
    up: '<path d="M12 20V5M5.5 11.5L12 5l6.5 6.5"/><path d="M5 21h14"/>',
    nuke: '<circle cx="12" cy="12" r="2.2"/><path d="M12 9.8L8.5 3.8a9 9 0 0 1 7 0zM10 13.2l-3.5 6a9 9 0 0 1-3.5-6zM14 13.2l3.5 6a9 9 0 0 0 3.5-6z"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
    warp: '<circle cx="12" cy="12" r="3"/><path d="M12 2a10 10 0 0 1 10 10M12 22A10 10 0 0 1 2 12M5 5a10 10 0 0 1 7-3M19 19a10 10 0 0 1-7 3"/>',
    rain: '<path d="M7 3l-2 6M12 2l-2 7M17 3l-2 6"/><path d="M3 17c3-3 15-3 18 0"/><path d="M6 21l2-4M12 21v-4M18 21l-2-4"/>',
    lance: '<circle cx="5" cy="19" r="2.5"/><path d="M7 17L20 4"/><path d="M15 4h5v5"/><path d="M17 12l3 1M11 7l1-3"/>',
    tsar: '<path d="M12 2v4"/><path d="M8 10a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0z"/><path d="M8 13H5l3-3M16 13h3l-3-3"/><path d="M10 21h4"/>',
    dragon: '<path d="M12 2l8 3v6c0 5.5-3.5 9.5-8 11-4.5-1.5-8-5.5-8-11V5z"/><path d="M8 12h8M8 9h8M8 15h8M10 9v3M14 12v3"/>',
    shake: '<path d="M2.5 11l4-4.5 4 1.5 3-1.5 3 1 5 4.5"/><path d="M6.5 6.5l-4 4.5 6 6 2-1 2 1.5 2-1 2 1 3.5-4.5"/><path d="M10.5 8l-3 3.5c1 1 2.3 1 3.3 0l1.7-1.7"/>',
    storm: '<path d="M6.5 15.5a4.5 4.5 0 1 1 1.2-8.8A5.5 5.5 0 0 1 18 8.5a3.5 3.5 0 0 1-.5 7H6.5z"/><path d="M12.5 13l-2.5 4h3l-2 4"/>',
    comet: '<circle cx="16.5" cy="7.5" r="3.5"/><path d="M13.8 10.2L3 21M11.5 7.5L4.5 14.5M16.5 12.5l-6.5 6.5"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2.5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 20.5c1.2-4 4.3-6 8-6s6.8 2 8 6"/>',
    key: '<circle cx="8" cy="14" r="4.5"/><path d="M11.2 10.8L20 2M16 6l3 3M14 8l2 2"/>',
  };
  const icon = (n, cls) => `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true">${IC[n] || IC.info}</svg>`;
  const shipCache = new Map();
  function shipURL(u, col) {
    const k = (u.type === 'alien' ? 'a' + u.race : u.type) + col;
    if (!shipCache.has(k)) {
      const c = document.createElement('canvas'); c.width = c.height = 96;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(48, 48, 4, 48, 48, 46); g.addColorStop(0, '#26314a'); g.addColorStop(1, '#101727');
      x.fillStyle = g; x.beginPath(); x.arc(48, 48, 46, 0, TAU); x.fill();
      drawShip(x, 48, 46, 34, u, col, 0);
      shipCache.set(k, c.toDataURL());
    }
    return shipCache.get(k);
  }

  window.G = { icon, shipURL, rng, hexPath, shade, alpha, bodySprite, bodyURL, bodyRadius, drawStar, drawWreck, drawAsteroids, drawNest, drawNebula, drawShip, drawTerrain, drawBuilding, buildingURL, emblem, glyph, SQ3, TAU };
})();
