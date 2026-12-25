// Navi in grande per la scena di battaglia: stesse sagome e stessi colori delle navi sulla mappa (draw.js),
// ridisegnate con scafi, piastre, torrette, finestre e motori. Coordinate come in draw.js: la prua è verso -y.
(function () {
  const { rng, shade, alpha, TAU } = G;
  const HULL = { spacex: '#c3cedb', nasa: '#d9dfea', ros: '#8d948f', cnsa: '#b9aa92' };
  const mir = pts => pts.map(([x, y]) => [-x, y]);
  const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

  // costruttore di uno sprite: corpo + luci (disegnate in somma dalla scena)
  function make(half, res, seed, draw) {
    const S = Math.ceil(half * 2 * res);
    const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.translate(S / 2, S / 2); x.scale(res, res); x.rotate(Math.PI / 2); x.lineJoin = 'round'; return [c, x]; };
    const [body, c] = mk(), [lights, e] = mk(), R = rng(seed);
    const spr = { half, res, body, lights, engines: [], guns: [], len: 0, wid: 0 };
    let ox = 0, oy = 0, os = 1;
    const path = pts => { const p = new Path2D(); if (typeof pts === 'function') pts(p); else { pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); } return p; };
    const b = {
      c, e, R, spr,
      // sotto-disegno spostato (stormi, capsule)
      at(x, y, s, fn) { const o = [ox, oy, os]; for (const k of [c, e]) { k.save(); k.translate(x, y); k.scale(s, s); } ox += x * os; oy += y * os; os *= s; fn(); [ox, oy, os] = o; c.restore(); e.restore(); },
      // superficie di scafo: luce da sinistra della nave (alto dello schermo), piastre, spigoli e bordo di fazione
      hull(pts, col, o = {}) {
        const p = path(pts);
        let x0, x1, y0, y1;
        if (typeof pts === 'function') [x0, x1, y0, y1] = o.box; else { const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]); x0 = Math.min(...xs); x1 = Math.max(...xs); y0 = Math.min(...ys); y1 = Math.max(...ys); }
        const w = x1 - x0, h = y1 - y0;
        c.save();
        if (o.lift) { c.shadowColor = 'rgba(0,0,0,.75)'; c.shadowBlur = o.lift * res * 0.9; c.shadowOffsetY = o.lift * res * 0.8; }
        const g = c.createLinearGradient(x0, 0, x1, 0);
        const k = o.dark || 0;
        g.addColorStop(0, shade(col, 0.1 - k)); g.addColorStop(0.22, shade(col, -0.08 - k)); g.addColorStop(0.5, shade(col, -0.38 - k * 0.6)); g.addColorStop(0.8, shade(col, -0.68 - k * 0.3)); g.addColorStop(1, shade(col, -0.84));
        c.fillStyle = g; c.fill(p); c.restore();
        c.save(); c.clip(p);
        const n = o.plates === undefined ? Math.round(w * h * 0.22) + 6 : o.plates;
        for (let i = 0; i < n; i++) {
          const pw = 0.5 + R() * w * 0.22, ph = 0.5 + R() * h * 0.14, x = x0 + R() * w, y = y0 + R() * h;
          c.fillStyle = R() < 0.55 ? `rgba(0,4,16,${0.08 + R() * 0.2})` : `rgba(255,255,255,${0.03 + R() * 0.09})`;
          c.fillRect(x, y, pw, ph);
        }
        if (n) {
          c.lineWidth = 0.07; c.strokeStyle = 'rgba(0,6,20,.55)'; c.beginPath();
          for (let y = y0 + R(); y < y1; y += 1 + R() * 1.8) { c.moveTo(x0, y); c.lineTo(x1, y); }
          for (let i = 0; i < 3 + w / 3; i++) { const x = x0 + R() * w, y = y0 + R() * h; c.moveTo(x, y); c.lineTo(x, y + h * 0.35); }
          c.stroke();
          for (let i = 0; i < w * h * 0.12; i++) { c.fillStyle = `rgba(0,0,0,${0.25 + R() * 0.3})`; c.fillRect(x0 + R() * w, y0 + R() * h, 0.18 + R() * 0.3, 0.18 + R() * 0.5); }
        }
        c.lineWidth = 0.55; c.strokeStyle = 'rgba(255,255,255,.22)'; c.stroke(p);
        c.restore();
        c.lineWidth = o.edge || (o.lift ? 0.16 : 0.27); c.strokeStyle = o.ec || b.col; c.globalAlpha = o.lift ? 0.55 : 0.9; c.stroke(p); c.globalAlpha = 1;
        return p;
      },
      sym(pts, col, o) { b.hull(pts, col, o); b.hull(mir(pts), col, o); },
      box: (x, y, w, h, col, o) => b.hull([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], col, o),
      disc: (x, y, rx, ry, col, o = {}) => b.hull(p => p.ellipse(x, y, rx, ry, 0, 0, TAU), col, { ...o, box: [x - rx, x + rx, y - ry, y + ry] }),
      round: (x, y, w, h, r, col, o = {}) => b.hull(p => p.roundRect(x, y, w, h, r), col, { ...o, box: [x, x + w, y, y + h] }),
      fill(x, y, w, h, col) { c.fillStyle = col; c.fillRect(x, y, w, h); },
      stripe(pts, col) { c.fillStyle = col || b.col; c.globalAlpha = 0.85; c.fill(path(pts)); c.globalAlpha = 1; },
      glow(x, y, r, col, a = 1) { const g = e.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, col); g.addColorStop(1, alpha(col, 0)); e.globalAlpha = a; e.fillStyle = g; e.beginPath(); e.arc(x, y, r, 0, TAU); e.fill(); e.globalAlpha = 1; },
      strip(x, y, w, h, col) { e.fillStyle = col; e.fillRect(x, y, w, h); c.fillStyle = col; c.fillRect(x, y, w, h); },
      // file di finestre illuminate
      wins(x, y0, y1, step, col = '#ffe9b0') { for (let y = y0; y <= y1; y += step) if (R() < 0.82) for (const k of x ? [x, -x] : [0]) { e.fillStyle = alpha(col, 0.55 + R() * 0.45); e.fillRect(k - 0.13, y, 0.26, step * 0.42); } },
      turret(x, y, s, col) {
        c.save(); c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = res * 0.6; c.shadowOffsetY = res * 0.5;
        c.fillStyle = shade(col, -0.35); c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill(); c.restore();
        for (const k of [-0.42, 0.42]) { c.fillStyle = shade(col, k < 0 ? -0.1 : -0.55); c.fillRect(x + k * s - s * 0.16, y - s * 2.5, s * 0.32, s * 2.2); c.fillStyle = '#05080f'; c.fillRect(x + k * s - s * 0.2, y - s * 2.65, s * 0.4, s * 0.3); }
        const g = c.createLinearGradient(x - s, 0, x + s, 0); g.addColorStop(0, shade(col, 0.25)); g.addColorStop(1, shade(col, -0.7)); c.fillStyle = g; c.beginPath(); c.arc(x, y, s * 0.72, 0, TAU); c.fill();
        c.lineWidth = 0.16; c.strokeStyle = b.col; c.stroke();
        b.gun(x, y - s * 2.6);
      },
      engine(x, y, r) {
        const g = c.createLinearGradient(x - r, 0, x + r, 0); g.addColorStop(0, '#8a94a5'); g.addColorStop(0.5, '#3a4252'); g.addColorStop(1, '#10141d');
        c.fillStyle = g; c.beginPath(); c.moveTo(x - r * 0.75, y - r * 0.9); c.lineTo(x + r * 0.75, y - r * 0.9); c.lineTo(x + r, y + r * 0.5); c.lineTo(x - r, y + r * 0.5); c.closePath(); c.fill();
        b.glow(x, y + r * 0.4, r * 1.3, '#7fd0ff', 0.9);
        spr.engines.push({ x: -(oy + (y + r * 0.5) * os), y: ox + x * os, r: r * os });
      },
      gun(x, y) { spr.guns.push({ x: -(oy + y * os), y: ox + x * os }); },
      line(pts, w, col, em) { for (const k of em ? [c, e] : [c]) { k.lineWidth = w; k.strokeStyle = col; k.lineCap = 'round'; k.beginPath(); pts.forEach(([x, y], i) => (i ? k.lineTo(x, y) : k.moveTo(x, y))); k.stroke(); } },
    };
    draw(b);
    if (!spr.guns.length) spr.guns.push({ x: half * 0.7, y: 0 });
    // alone morbido delle luci
    const q = document.createElement('canvas'); q.width = q.height = Math.max(8, S >> 3);
    const qx = q.getContext('2d'); qx.drawImage(lights, 0, 0, q.width, q.height); spr.halo = q;
    return spr;
  }

  const DARK = '#3b4559';
  // half = metà lato dello sprite; size = lunghezza sullo schermo rispetto alle altre navi
  const SHIPS = {
    scout: { half: 17, size: 92, wpn: 'pulse', d(b, H) { b.engine(0, 7, 1.7); b.hull([[0, -13], [5, 9], [0, 5], [-5, 9]], H); b.hull([[0, -9], [1.6, 0], [0, 4], [-1.6, 0]], H, { lift: 0.8 }); b.stripe([[3.2, 4], [4.6, 8.2], [2.6, 6.6]]); b.stripe([[-3.2, 4], [-4.6, 8.2], [-2.6, 6.6]]); b.glow(0, -5, 1.3, '#7ff0ff'); b.gun(0, -13); } },
    fighter: { half: 22, size: 124, wpn: 'pulse', d(b, H) { for (const [x, y] of [[0, -5], [-8, 5], [8, 5]]) b.at(x, y, 0.55, () => { b.engine(-1.6, 7.5, 1.5); b.engine(1.6, 7.5, 1.5); b.hull([[0, -13], [9, 8], [2, 5], [0, 9], [-2, 5], [-9, 8]], H, { edge: 0.6 }); b.hull([[0, -10], [1.8, -2], [1.4, 5], [-1.4, 5], [-1.8, -2]], H, { lift: 0.8, edge: 0.3 }); b.stripe([[4, 1], [8, 7.4], [5.5, 6.2]]); b.stripe([[-4, 1], [-8, 7.4], [-5.5, 6.2]]); b.glow(0, -4, 1.6, '#7ff0ff'); b.gun(-6, 2); b.gun(6, 2); }); } },
    cruiser: { half: 19, size: 170, wpn: 'heavy', d(b, H) { b.engine(-1.7, 10, 1.4); b.engine(1.7, 10, 1.4); b.hull([[0, -14], [4, -4], [12, 6], [4, 5], [3, 10], [-3, 10], [-4, 5], [-12, 6], [-4, -4]], H); b.hull([[0, -11], [2.6, -3], [2.4, 8], [-2.4, 8], [-2.6, -3]], H, { lift: 0.9 }); b.stripe([[-0.5, -8], [0.5, -8], [0.5, -1], [-0.5, -1]]); b.box(-1.6, 3, 3.2, 3, DARK, { lift: 0.8 }); b.wins(1.9, -3, 7, 0.9); b.turret(-6.4, 2.6, 0.95, H); b.turret(6.4, 2.6, 0.95, H); b.stripe([[9.5, 4], [12, 6], [9, 5.6]]); b.stripe([[-9.5, 4], [-12, 6], [-9, 5.6]]); b.glow(0, 4, 1, '#9be7ff', 0.8); } },
    miner: { half: 19, size: 130, wpn: 'pulse', d(b) { b.engine(-3.5, 9, 1.5); b.engine(3.5, 9, 1.5); b.line([[-5, -5], [-7, -13], [-4.6, -11.5]], 1.1, '#8b95a6'); b.line([[5, -5], [7, -13], [4.6, -11.5]], 1.1, '#8b95a6'); b.box(-7, -6, 14, 15, '#b58d4a'); for (const y of [1.6, 5]) for (const x of [-6, 0.5]) b.box(x, y, 5.5, 2.8, '#7d6a4a', { lift: 0.5, edge: 0.15 }); b.stripe([[-4, -2], [4, -2], [4, 1], [-4, 1]]); b.box(-2, -5.4, 4, 2.6, '#c9d3df', { lift: 0.5 }); b.glow(0, -4.6, 1, '#ffd77a'); } },
    colony: { half: 18, size: 160, wpn: 'pulse', d(b, H) { b.engine(-2.6, 10, 1.6); b.engine(2.6, 10, 1.6); b.disc(0, 0, 11, 3.5, H, { dark: 0.1 }); b.round(-6, -12, 12, 22, 6, H, { lift: 0.8 }); b.stripe([[-6, 3], [6, 3], [6, 4.2], [-6, 4.2]]); b.disc(0, -5, 2.8, 2.8, '#2d6f4a', { lift: 0.4, plates: 0 }); b.glow(0, -5, 2.6, '#8fffb0', 0.7); b.wins(4, -7, 8, 1); b.wins(2, 5, 8.5, 0.9); for (const x of [-9, 9]) b.glow(x, 0, 0.9, '#ffe9b0'); } },
    frigate: { half: 20, size: 172, wpn: 'missile', d(b, H) { b.engine(0, 12, 1.9); b.engine(-7, 8, 1.4); b.engine(7, 8, 1.4); b.box(-6, 1, 12, 2.6, DARK); b.hull([[0, -15], [3, -6], [3, 12], [-3, 12], [-3, -6]], H, { lift: 0.5 }); b.box(-9, -2, 4, 10, H); b.box(5, -2, 4, 10, H); for (const x of [-8.2, 5.8]) for (const y of [-1, 1, 3]) { b.fill(x, y, 2.4, 1.2, '#0a0f1a'); b.gun(x + 1.2, y); } b.stripe([[-1, -10], [1, -10], [1, -4], [-1, -4]]); b.box(-1.7, 1, 3.4, 5, H, { lift: 0.8 }); b.wins(2.3, -5, 10, 0.9); b.glow(0, 2, 1, '#9be7ff', 0.8); } },
    bomber: { half: 20, size: 160, wpn: 'torpedo', d(b, H) { b.engine(-5, 7, 1.5); b.engine(5, 7, 1.5); b.hull([[0, -10], [15, 5], [9, 8], [0, 4], [-9, 8], [-15, 5]], H, { dark: 0.15 }); b.hull([[0, -8], [3.4, -1], [2, 3], [-2, 3], [-3.4, -1]], H, { lift: 0.9 }); for (const x of [-9.5, -6.5, 6.5, 9.5]) { b.round(x - 0.8, 0.4, 1.6, 4.6, 0.8, '#6b7484', { lift: 0.4, plates: 0, edge: 0.12 }); b.stripe([[x - 0.8, 1.3], [x + 0.8, 1.3], [x + 0.8, 2], [x - 0.8, 2]], '#ff5a4f'); b.gun(x, 0); } b.stripe([[12, 3.4], [15, 5], [11, 6.6]]); b.stripe([[-12, 3.4], [-15, 5], [-11, 6.6]]); b.glow(0, -5, 1.3, '#ffcf7a'); } },
    destroyer: { half: 20, size: 218, wpn: 'rail', d(b, H) { b.engine(-3, 12, 1.5); b.engine(3, 12, 1.5); b.engine(0, 12.4, 1.2); b.hull([[0, -16], [5, -4], [7, 10], [2, 12], [-2, 12], [-7, 10], [-5, -4]], H); b.hull([[0, -13], [2.8, -4], [3.6, 9], [-3.6, 9], [-2.8, -4]], H, { lift: 0.7 }); b.line([[0, -15.5], [0, -5]], 0.5, '#0a0f1a'); b.strip(-0.12, -15, 0.24, 9, alpha('#9be7ff', 0.8)); b.stripe([[-4.6, 2], [-3, 2], [-3, 7], [-4.6, 7]]); b.stripe([[4.6, 2], [3, 2], [3, 7], [4.6, 7]]); b.hull([[-1.8, 2], [1.8, 2], [2.4, 7], [-2.4, 7]], H, { lift: 1 }); b.fill(-1.3, 2.5, 2.6, 0.6, '#0b1626'); b.strip(-1.1, 2.65, 2.2, 0.25, '#bff0ff'); for (const y of [-3, 0.4]) b.turret(0, y, 0.95, H); b.turret(-5, 8, 0.7, H); b.turret(5, 8, 0.7, H); b.wins(5.2, 0, 9, 0.8); b.spr.guns.unshift({ x: 16, y: 0 }); } },
    battleship: { half: 21, size: 262, wpn: 'heavy', d(b, H) { for (const x of [-5.5, -2, 2, 5.5]) b.engine(x, 13, 1.45); b.hull([[-3, -16], [3, -16], [8, -8], [8, 13], [-8, 13], [-8, -8]], H); b.sym([[8, -4], [9.6, -2], [9.6, 9], [8, 11]], H, { dark: 0.1 }); b.hull([[-2, -13.5], [2, -13.5], [5, -7], [5, 11.5], [-5, 11.5], [-5, -7]], H, { lift: 0.8 }); b.stripe([[-7, 10], [7, 10], [7, 11.5], [-7, 11.5]]); b.hull([[-3, 1.6], [3, 1.6], [3.6, 5], [2.4, 9], [-2.4, 9], [-3.6, 5]], H, { lift: 1.1 }); b.box(-1.7, 3, 3.4, 3.6, '#e4ebf5', { lift: 1 }); b.strip(-1.4, 3.2, 2.8, 0.35, '#bff0ff'); for (const y of [-9.2, -5, -0.6]) b.turret(0, y, 1.5, H); for (const y of [-5, -1, 3, 7]) { b.turret(-6.6, y, 0.75, H); b.turret(6.6, y, 0.75, H); } b.wins(8.8, -2, 9, 0.7); b.wins(4.4, -5, 9, 0.8); b.stripe([[-8, -7], [-8, -5.6], [-5.4, -5.6], [-5.4, -7]]); b.stripe([[8, -7], [8, -5.6], [5.4, -5.6], [5.4, -7]]); } },
    sphere: { half: 15, size: 268, wpn: 'mega', d(b) {
      const c = b.c, H = '#7c8698'; c.save(); c.beginPath(); c.arc(0, 0, 12, 0, TAU); c.clip();
      const g = c.createRadialGradient(-5.5, -3.5, 1, -1, -1, 14.5); g.addColorStop(0, '#aab4c6'); g.addColorStop(0.35, '#5d6780'); g.addColorStop(0.75, '#1f2738'); g.addColorStop(1, '#05070d'); c.fillStyle = g; c.fillRect(-13, -13, 26, 26);
      for (let i = 0; i < 520; i++) { const x = b.R() * 24 - 12, y = b.R() * 24 - 12; c.fillStyle = b.R() < 0.6 ? `rgba(0,3,12,${0.1 + b.R() * 0.25})` : `rgba(255,255,255,${0.02 + b.R() * 0.07})`; c.fillRect(x, y, 0.2 + b.R() * 1.6, 0.2 + b.R() * 0.8); }
      c.strokeStyle = 'rgba(0,4,14,.55)'; c.lineWidth = 0.1; for (let i = -5; i <= 5; i++) { c.beginPath(); c.ellipse(0, 0, 12, Math.abs(i) * 2.2 + 0.01, 0, 0, TAU); c.stroke(); c.beginPath(); c.ellipse(0, 0, Math.abs(i) * 2.2 + 0.01, 12, 0, 0, TAU); c.stroke(); }
      c.fillStyle = '#04070d'; c.fillRect(-12, 0.4, 24, 1.1); c.restore(); b.strip(-11.4, 0.85, 22.8, 0.12, alpha('#ffd9a0', 0.8));
      c.lineWidth = 0.4; c.strokeStyle = b.col; c.beginPath(); c.arc(0, 0, 12, 0, TAU); c.stroke();
      const d = c.createRadialGradient(-3.6, -5.6, 0.2, -4.2, -5.2, 3.9); d.addColorStop(0, '#05080f'); d.addColorStop(0.8, '#2a3345'); d.addColorStop(1, '#8e99ad'); c.fillStyle = d; c.beginPath(); c.arc(-4.2, -5.4, 3.7, 0, TAU); c.fill(); c.lineWidth = 0.25; c.stroke();
      for (let i = 0; i < 8; i++) { const a = TAU / 8 * i; b.line([[-4.2 + Math.cos(a) * 1, -5.4 + Math.sin(a) * 1], [-4.2 + Math.cos(a) * 3.4, -5.4 + Math.sin(a) * 3.4]], 0.09, '#5d6a80'); }
      b.glow(-4.2, -5.4, 2, b.col); b.gun(-4.2, -5.4);
      for (let i = 0; i < 90; i++) { const a = b.R() * TAU, r = Math.sqrt(b.R()) * 11.3, x = Math.cos(a) * r, y = Math.sin(a) * r; if (Math.hypot(x + 4.2, y + 5.4) > 4) { b.e.fillStyle = alpha('#ffe9b0', 0.25 + b.R() * 0.6); b.e.fillRect(x, y, 0.14, 0.14); } } } },
    star: { half: 21, size: 372, wpn: 'mega', d(b, H) { for (const x of [-7.5, -4, 0, 4, 7.5]) b.engine(x, 12, x ? 1.35 : 1.7); b.hull([[0, -17], [11, 12], [-11, 12]], H); b.hull([[0, -12], [7.6, 10.4], [-7.6, 10.4]], H, { lift: 0.7 }); b.hull([[0, -5], [4.8, 9], [-4.8, 9]], H, { lift: 0.8 }); b.box(-3.5, 4, 7, 5, H, { lift: 1.1 }); b.hull([[-2.2, 5], [2.2, 5], [3, 7.8], [-3, 7.8]], '#e4ebf5', { lift: 1 }); b.strip(-2, 5.3, 4, 0.35, '#bff0ff'); b.stripe([[-5, 3], [5, 3], [5.4, 4.2], [-5.4, 4.2]]); b.stripe([[9.6, 8.6], [11, 12], [8.4, 12]]); b.stripe([[-9.6, 8.6], [-11, 12], [-8.4, 12]]); for (const [x, y] of [[2.8, -3], [4.4, 1.4], [6, 6]]) { b.turret(x + 1.3, y, 0.62, H); b.turret(-x - 1.3, y, 0.62, H); } for (let i = 0; i < 26; i++) { const y = -13 + i, x = (y + 17) * 11 / 29 - 0.5; for (const k of [x, -x]) if (b.R() < 0.8) { b.e.fillStyle = alpha('#ffe9b0', 0.8); b.e.fillRect(k - 0.1, y, 0.2, 0.4); } } b.glow(0, -10, 1.8, '#9be7ff'); b.spr.guns.unshift({ x: 17, y: 0 }); } },
    liner: { half: 18, size: 176, wpn: 'pulse', d(b) { b.engine(-2.4, 12, 1.5); b.engine(2.4, 12, 1.5); b.round(-5, -14, 10, 26, 5, '#e8edf5'); b.round(-3, -10, 6, 19, 3, '#cfd8e6', { lift: 0.8 }); b.stripe([[-5, 6], [5, 6], [5, 7.4], [-5, 7.4]]); for (const x of [4.2, 2.2]) b.wins(x, -9, 9, 0.75, '#ffe2a0'); b.disc(0, -6, 1.8, 2.6, '#3a7fb0', { plates: 0, edge: 0.15 }); b.glow(0, -6, 2, '#8fdcff', 0.6); } },
    hospital: { half: 17, size: 160, wpn: 'pulse', d(b) { b.engine(-3, 10, 1.6); b.engine(3, 10, 1.6); b.round(-8, -11, 16, 21, 7, '#eef2f8'); b.round(-6, -8.5, 12, 15.5, 5, '#dfe6f0', { lift: 0.8 }); for (const k of [b.c, b.e]) { k.fillStyle = k === b.e ? alpha('#ff3a4d', 0.35) : '#ff4a5c'; k.fillRect(-1.6, -6, 3.2, 11); k.fillRect(-5.5, -2.1, 11, 3.2); } b.wins(7, -5, 6, 1); } },
    ark: { half: 18, size: 190, wpn: 'pulse', d(b, H) { b.engine(-3, 6, 1.7); b.engine(3, 6, 1.7); b.disc(0, 0, 13, 5, H); b.disc(0, -2, 7, 6.2, '#28563a', { lift: 0.8, plates: 0 }); for (let i = 0; i < 26; i++) { const a = b.R() * TAU, r = Math.sqrt(b.R()) * 5; b.c.fillStyle = ['#6fbf5a', '#4b9a48', '#8fd970'][i % 3]; b.c.beginPath(); b.c.arc(Math.cos(a) * r, -2 + Math.sin(a) * r * 0.85, 0.5 + b.R() * 0.6, 0, TAU); b.c.fill(); } b.c.fillStyle = 'rgba(210,245,255,.2)'; b.c.beginPath(); b.c.ellipse(-2.4, -3, 2.4, 3.8, 0.3, 0, TAU); b.c.fill(); b.glow(0, -2, 6, '#9dffb8', 0.25); for (const x of [-10, 10]) { b.box(x - 1.2, -1.5, 2.4, 3, H, { lift: 0.5 }); b.glow(x, 0, 0.9, '#ffe9b0'); } } },
    hauler: { half: 20, size: 168, wpn: 'pulse', d(b) { b.engine(-4, 11, 1.7); b.engine(4, 11, 1.7); for (const s of [-1, 1]) b.line([[7 * s, -4], [10 * s, -14], [5 * s, -12]], 1.3, '#8b95a6'); b.box(-9, -5, 18, 16, '#a98a52'); for (const y of [0, 3.4, 6.8]) for (const x of [-8, -2.5, 3]) b.box(x, y, 5, 3, ['#7a6a50', '#8d5f3c', '#59677a'][Math.floor(b.R() * 3)], { lift: 0.5, edge: 0.14 }); b.box(-3, -4.4, 6, 3.4, '#c9d3df', { lift: 0.6 }); b.strip(-2.2, -3.9, 4.4, 0.4, '#ffd77a'); b.stripe([[-9, -1.2], [9, -1.2], [9, -0.4], [-9, -0.4]]); } },
    collector: { half: 19, size: 160, wpn: 'pulse', d(b, H) { b.engine(0, 10, 2); b.hull([[-11, -13], [11, -13], [4, -2], [4, 10], [-4, 10], [-4, -2]], H); b.disc(0, -12, 9, 2, '#3a1d5c', { plates: 0 }); b.glow(-4, -12, 3, '#b25cff', 0.8); b.glow(4, -12, 3, '#b25cff', 0.8); b.round(-2.4, 0, 4.8, 8.6, 1.6, H, { lift: 0.7 }); b.stripe([[-1.5, 2], [1.5, 2], [1.5, 7], [-1.5, 7]]); b.wins(3.3, 0, 9, 1); } },
    yard: { half: 20, size: 200, wpn: 'pulse', d(b, H) { b.engine(-5, 11, 1.6); b.engine(5, 11, 1.6); for (const l of [[[-10, -12], [10, 11]], [[10, -12], [-10, 11]], [[-10, 0], [10, 0]]]) b.line(l, 0.8, '#6d788c'); for (const x of [-11, 9]) b.box(x, -12, 2, 23, H); b.box(-10, 9, 20, 2.4, H); b.box(-12, -14, 24, 2.5, H, { lift: 0.5 }); b.stripe([[-12, -13.6], [12, -13.6], [12, -12.8], [-12, -12.8]]); b.box(-3, -3, 6, 6, DARK, { lift: 0.8 }); b.glow(6, -8, 1.6, '#ffc23d'); b.glow(-6, 5, 1.6, '#ffc23d'); b.wins(10, -10, 8, 1.2); } },
    ares: { half: 22, size: 392, wpn: 'kinetic', d(b) { const H = '#d5dde8'; b.engine(-2.8, 13.6, 1.5); b.engine(0, 14, 1.5); b.engine(2.8, 13.6, 1.5); for (const s of [-1, 1]) { b.line([[4 * s, 0], [10.4 * s, 1]], 1, '#6d788c'); b.box(12 * s - 2, -4, 4, 10, '#6b7689'); for (const y of [-2, 1, 4]) b.glow(12 * s, y, 1, '#7ff0ff'); b.gun(12 * s, -4); } b.sym([[4.5, 4], [10, 13], [4.5, 13]], '#a7b2c1'); b.sym([[4, -12], [8, -9], [4, -8]], '#a7b2c1'); b.hull(p => { p.moveTo(0, -18); p.quadraticCurveTo(4.2, -15, 4.5, -8); p.lineTo(4.5, 13); p.lineTo(-4.5, 13); p.lineTo(-4.5, -8); p.quadraticCurveTo(-4.2, -15, 0, -18); }, H, { box: [-4.5, 4.5, -18, 13], lift: 0.6 }); b.c.strokeStyle = 'rgba(20,30,50,.4)'; b.c.lineWidth = 0.1; for (let y = -10; y < 13; y += 1.6) { b.c.beginPath(); b.c.moveTo(-4.5, y); b.c.lineTo(4.5, y); b.c.stroke(); } b.stripe([[-4.5, -2], [4.5, -2], [4.5, -0.4], [-4.5, -0.4]]); b.strip(-1.8, -12, 3.6, 0.5, '#bff0ff'); b.wins(2.6, -10, -4, 0.8); b.wins(3.2, 2, 11, 1); } },
    prometeo: { half: 23, size: 400, wpn: 'lance', d(b, H) { b.engine(0, 14, 2.1); const ring = (a0, a1, w, col) => { for (const k of [b.c]) { k.lineWidth = w; k.strokeStyle = col; k.beginPath(); k.ellipse(0, 2, 12, 4.5, 0, a0, a1); k.stroke(); } }; ring(Math.PI, TAU, 2, '#4b566c'); ring(Math.PI, TAU, 0.4, b.col); b.disc(0, 9, 7, 3, H, { dark: 0.1 }); b.box(-9, -4, 3, 3, H); b.box(6, -4, 3, 3, H); b.line([[-7, -2.5], [7, -2.5]], 0.6, '#6d788c'); b.hull([[0, -20], [2, -10], [2.5, 14], [-2.5, 14], [-2, -10]], H, { lift: 0.7 }); ring(0, Math.PI, 2.2, '#8793a8'); ring(0, Math.PI, 0.5, b.col); b.e.lineWidth = 0.5; b.e.strokeStyle = alpha('#9fd0ff', 0.9); b.e.beginPath(); b.e.ellipse(0, 2, 12, 4.5, 0, 0, TAU); b.e.stroke(); for (const y of [-14, -10, -6]) b.strip(-1, y, 2, 0.4, '#9fd0ff'); b.glow(0, -19, 2.4, '#bfe0ff'); b.wins(1.6, 4, 12, 0.9); b.stripe([[-2.4, 8], [2.4, 8], [2.5, 9.4], [-2.5, 9.4]]); b.gun(0, -20); } },
    tsar: { half: 20, size: 372, wpn: 'nuke', d(b, H) { for (const x of [-7, 0, 7]) b.engine(x, 13, x ? 2 : 2.3); b.hull([[0, -15], [9, -9], [15, 4], [11, 13], [-11, 13], [-15, 4], [-9, -9]], '#747b78'); b.hull([[0, -12.6], [7, -7.6], [11.6, 3.4], [8.6, 11.2], [-8.6, 11.2], [-11.6, 3.4], [-7, -7.6]], '#858c88', { lift: 0.8 }); b.disc(0, 3.6, 4.6, 8, '#5a606a', { lift: 1.1 }); b.c.fillStyle = '#ffd54a'; for (const a of [-0.5, 1.6, 3.7]) { b.c.beginPath(); b.c.moveTo(0, 0); b.c.arc(0, 0, 2.3, a, a + 1.05); b.c.closePath(); b.c.fill(); } b.stripe([[-13, 6], [-7, 6], [-7, 8], [-12.4, 8]]); b.stripe([[13, 6], [7, 6], [7, 8], [12.4, 8]]); for (const [x, y] of [[4.5, -6.4], [7.6, -1.2], [9.4, 3]]) { b.turret(x, y, 1, '#8d948f'); b.turret(-x, y, 1, '#8d948f'); } b.glow(0, -11, 2, '#ff5a4f'); b.wins(10.6, 5, 10, 0.8); b.wins(6, 8, 11, 0.8); b.spr.guns.unshift({ x: 13, y: 0 }); } },
    dragon: { half: 22, size: 386, wpn: 'jade', d(b) { const H = '#c8a55a', J = '#3f8f74'; b.engine(-4, 14, 1.7); b.engine(4, 14, 1.7); b.sym([[8, -2], [16, -8], [14, 4]], J); b.sym([[8, 2], [13.4, 5], [9, 9]], J, { dark: 0.1 }); for (const [y, w] of [[10, 5], [4, 7], [-2, 8]]) { b.hull([[-w, y - 3.2], [w, y - 3.2], [w - 1.5, y + 3.2], [-w + 1.5, y + 3.2]], H, { lift: 0.9 }); b.hull([[-w * 0.5, y - 2.4], [w * 0.5, y - 2.4], [0, y + 2.6]], J, { lift: 0.4, plates: 4, edge: 0.15 }); } b.line([[3, -13], [6.5, -17], [8, -15.6]], 0.6, '#ffe2a0'); b.line([[-3, -13], [-6.5, -17], [-8, -15.6]], 0.6, '#ffe2a0'); b.hull([[0, -17], [2.4, -14.6], [5, -11], [6, -5], [-6, -5], [-5, -11], [-2.4, -14.6]], H, { lift: 1 }); b.hull([[0, -14.6], [2, -10], [0, -6], [-2, -10]], '#a8323a', { plates: 2, edge: 0.15 }); b.glow(-2.6, -11, 1.5, '#6fffc0'); b.glow(2.6, -11, 1.5, '#6fffc0'); b.wins(6.2, -3, 1, 0.8); b.wins(5, 3, 6, 0.8); b.gun(0, -17); } },
    monitor: { half: 21, size: 214, wpn: 'mortar', d(b, H) { b.engine(-5, 10, 2); b.engine(5, 10, 2); b.hull([[-9, -4], [-6, -9], [6, -9], [9, -4], [10, 10], [-10, 10]], H, { dark: 0.05 }); b.hull([[-6, -3], [6, -3], [7, 8], [-7, 8]], H, { lift: 0.9 }); b.box(-2.2, -18, 4.4, 17, '#59647a', { lift: 0.8 }); b.box(-2.9, -18, 5.8, 2.4, '#3b4559'); b.box(-2.8, -9, 5.6, 1.6, '#3b4559'); b.glow(0, -17.6, 1.8, '#ff6a3a', 0.8); b.stripe([[-7, 2], [7, 2], [7, 4.4], [-7, 4.4]]); b.wins(8.4, -2, 8, 0.9); b.spr.guns.length = 0; b.gun(0, -18.4); } },
    marines: { half: 17, size: 128, wpn: 'pulse', d(b, H) { for (const [x, y] of [[0, -6], [-8, 5], [8, 5]]) b.at(x, y, 1, () => { b.engine(0, 5, 1.6); b.hull([[0, -7], [4, -2], [4, 5], [-4, 5], [-4, -2]], H); b.hull([[0, -5.4], [2.2, -1.6], [2.2, 3.6], [-2.2, 3.6], [-2.2, -1.6]], DARK, { lift: 0.5 }); b.stripe([[-3, 0], [3, 0], [3, 1.6], [-3, 1.6]]); b.glow(0, -3, 0.9, '#ffe9b0'); }); } },
    engineers: { half: 20, size: 136, wpn: 'pulse', d(b, H) { b.engine(-4, 9.4, 1.8); b.engine(4, 9.4, 1.8); b.hull([[-8, -3], [8, -3], [10, 9], [-10, 9]], H); b.box(-5, 0, 10, 7, H, { lift: 0.7 }); b.hull([[-5, -3], [5, -3], [0, -17]], '#ffc23d', { plates: 0 }); for (const [a, c] of [[-4, -3], [-3, -2.2], [-2, -1.2]]) b.line([[a, -5 + (a + 4) * -3.6], [-a, -3.6 + (a + 4) * -3.6]], 0.5, '#7a5510'); b.stripe([[-8, 2], [8, 2], [8.4, 4.4], [-8.4, 4.4]]); } },
    tanks: { half: 17, size: 150, wpn: 'pulse', d(b, H) { b.engine(-5, 10, 1.8); b.engine(5, 10, 1.8); b.hull([[-12, -2], [-8, -10], [8, -10], [12, -2], [12, 10], [-12, 10]], DARK); for (const x of [-6, 3.6]) b.box(x, -4, 2.4, 10, '#262d3a', { lift: 0.4 }); b.box(-4, -3.4, 8, 8.6, H, { lift: 0.7 }); b.disc(0, 0.6, 3, 3, H, { lift: 0.7 }); b.line([[0, -1], [0, -9]], 1, '#aab4c4'); b.stripe([[-2, 1.6], [2, 1.6], [2, 2.6], [-2, 2.6]]); for (const x of [-10.4, 10.4]) b.glow(x, -2, 1, '#ffc23d'); b.gun(0, -9); } },
    mech: { half: 18, size: 150, wpn: 'pulse', d: (b, H) => mech(b, H) },
    titan: { half: 18, size: 210, wpn: 'heavy', d: (b, H) => { mech(b, H, true); } },
    sentinel: { half: 18, size: 164, wpn: 'pulse', d(b, H) { b.engine(-8, 12, 1.3); b.engine(8, 12, 1.3); b.sym([[2, 5], [5, 5], [12, 13], [7, 13]], '#7d889b'); b.box(-6, -6, 12, 11, H); b.box(-10, -15, 3, 10, '#59647a'); b.box(7, -15, 3, 10, '#59647a'); b.hull([[-11, -3], [0, -7], [11, -3], [8, 7], [0, 10], [-8, 7]], H, { lift: 0.9 }); b.stripe([[-8, -1], [0, -4], [8, -1], [7.4, 1], [0, -2], [-7.4, 1]]); b.box(-3, -11, 6, 4, H, { lift: 0.6 }); b.strip(-2.5, -10, 5, 1, '#7ff0ff'); b.gun(-8.5, -15); b.gun(8.5, -15); } },
  };
  function mech(b, H, titan) {
    b.engine(-4, 12, 1.5); b.engine(4, 12, 1.5);
    b.sym([[1, 4], [4, 4], [6, 13], [2, 13]], '#7d889b');
    b.sym([[7, -7], [11, -7], [11, 4], [7, 4]], H); for (const x of [-9, 9]) { b.box(x - 1, -11.5, 2, 6, '#3b4559', { lift: 0.4 }); b.gun(x, -11.5); }
    b.hull([[-7, -8], [7, -8], [6, 4], [-6, 4]], H, { lift: 0.7 }); b.stripe([[-5, -4], [5, -4], [5, -1.6], [-5, -1.6]]);
    b.box(-3, -13, 6, 5, H, { lift: 0.7 }); b.strip(-2, -11.5, 4, 1, '#7ff0ff'); b.glow(0, 1.4, 1.6, '#7ff0ff', 0.8);
    if (titan) for (const x of [-9, 9]) b.box(x - 1.6, -4.4, 3.2, 5, '#59647a', { lift: 0.8 });
  }
  const ALIENS = {
    xil: { half: 18, size: 170, wpn: 'acid', d(b) { const c = b.c; for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) { b.line([[4 * s, i * 4], [9 * s, i * 5 - 3], [13 * s, i * 6 + 2]], 1.1, '#3c5a24'); b.line([[4 * s, i * 4], [9 * s, i * 5 - 3], [13 * s, i * 6 + 2]], 0.35, b.col, true); } for (const s of [-1, 1]) b.line([[1.6 * s, -8], [3.4 * s, -13], [0.8 * s, -14.5]], 0.8, '#8fbf4a'); b.hull(p => p.ellipse(0, 4, 5.4, 8, 0, 0, TAU), '#4a6a2a', { box: [-5.4, 5.4, -4, 12] }); for (const y of [0, 3, 6, 9]) { c.strokeStyle = 'rgba(10,20,4,.7)'; c.lineWidth = 0.4; c.beginPath(); c.ellipse(0, y, 4.8 - Math.abs(y - 4) * 0.35, 1.3, 0, 0, Math.PI); c.stroke(); b.glow(0, y + 0.6, 1.1, b.col, 0.7); } b.disc(0, -5, 4.4, 4.4, '#5b7f34', { lift: 0.8 }); for (const x of [-2, 2]) b.glow(x, -7, 1.5, '#eaff8a'); b.gun(0, -13); } },
    vorr: { half: 18, size: 220, wpn: 'crystal', d(b) { const f = (pts, a) => { const c = b.c; c.fillStyle = a; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); }; for (const s of [-1, 1]) { f([[5 * s, 2], [13 * s, -6], [10 * s, 6]], '#6a1f5c'); f([[5 * s, 2], [13 * s, -6], [11 * s, 0]], '#c94bb0'); f([[4 * s, 6], [10 * s, 12], [3 * s, 11]], '#7a2769'); } f([[0, -14], [9, 0], [0, 14], [-9, 0]], '#7a2769'); f([[0, -14], [-9, 0], [-2.4, -1]], '#ff9cec'); f([[0, -14], [-2.4, -1], [3, 1]], '#d657bb'); f([[0, -14], [3, 1], [9, 0]], '#8d2f79'); f([[-9, 0], [-2.4, -1], [0, 14]], '#b8449f'); f([[-2.4, -1], [3, 1], [0, 14]], '#8a2d76'); f([[3, 1], [9, 0], [0, 14]], '#451239'); b.line([[0, -14], [9, 0], [0, 14], [-9, 0], [0, -14]], 0.4, b.col, true); b.line([[0, -14], [-2.4, -1], [0, 14], [3, 1], [0, -14]], 0.18, '#ffd6f7', true); b.glow(0, 0, 5, b.col, 0.9); b.gun(0, -14); } },
    umb: { half: 16, size: 176, wpn: 'slug', d(b) { b.engine(-4, 8, 1.6); b.engine(4, 8, 1.6); b.hull([[0, -11], [4, -4], [11, -2], [5, 3], [7, 11], [0, 6], [-7, 11], [-5, 3], [-11, -2], [-4, -4]], '#8a6238', { ec: '#ff9a3c' }); b.hull([[0, -8], [2.6, -2], [2, 4.6], [-2, 4.6], [-2.6, -2]], '#6d5a4a', { lift: 0.8 }); b.box(3.4, -2.4, 4, 2.6, '#59504a', { lift: 0.5 }); b.box(-6.8, -0.8, 3.2, 2, '#7a3f2a', { lift: 0.5 }); for (const s of [-1, 1]) b.line([[6 * s, -2.8], [9 * s, -7.5]], 0.6, '#c9b28a'); b.line([[1, -7.6], [1, -13]], 0.7, '#9a8b74'); b.glow(0, -4, 1.8, '#ff6a2a'); b.glow(4.6, 6.4, 0.9, '#ff9a3c'); b.gun(0, -12); b.gun(9, -7); b.gun(-9, -7); } },
  };
  const NEST = { half: 21, size: 300, wpn: 'acid', d(b) { const c = b.c, n = 16; const pt = (i, r) => [Math.cos(TAU / n * i) * r, Math.sin(TAU / n * i) * r]; const sp = []; for (let i = 0; i < n; i++) sp.push(pt(i, i % 2 ? 9 : 15.5 + b.R() * 3)); b.hull(sp, '#4a3a58', { plates: 90 }); const g = c.createRadialGradient(-3, -2, 1, 0, 0, 10); g.addColorStop(0, shade(b.col, -0.35)); g.addColorStop(0.6, '#2a1a36'); g.addColorStop(1, '#120a1a'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 9.4, 0, TAU); c.fill(); for (let i = 0; i < n; i += 2) b.line([pt(i, 5), pt(i + b.R() - 0.5, 9), pt(i, 14)], 0.35, b.col, true); for (let i = 0; i < 15; i++) { const a = b.R() * TAU, r = 3.4 + b.R() * 5; b.glow(Math.cos(a) * r, Math.sin(a) * r, 0.7 + b.R() * 1.1, b.col, 0.9); } b.glow(0, 0, 5, b.col); b.gun(0, -12); b.gun(-5, -11); b.gun(5, -11); } };

  const cache = new Map();
  const specOf = x => (x.kind === 'nest' ? NEST : x.type === 'alien' ? ALIENS[x.race] || ALIENS.umb : SHIPS[x.type] || SHIPS.scout);
  // sprite di una nave: x = { type, race, kind }, col = colore di fazione, fid = fazione, px = lunghezza in pixel reali
  function sprite(x, col, fid, px) {
    const s = specOf(x), res = Math.min(26, Math.max(4, Math.ceil(px / (s.half * 1.7) / 3) * 3));
    const k = [x.kind === 'nest' ? 'nest' : x.type, x.race || '', col, fid || '', res].join('|');
    if (!cache.has(k)) {
      if (cache.size > 40) cache.delete(cache.keys().next().value);
      cache.set(k, make(s.half, res, hash(x.type || 'nest'), b => { b.col = col; s.d(b, HULL[fid] || '#aab3c2'); }));
    }
    return cache.get(k);
  }
  window.Ships = { sprite, spec: specOf, types: Object.keys(SHIPS) };
})();
