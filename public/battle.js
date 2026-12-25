// Scena di battaglia animata su canvas: le navi in campo sono quelle vere dello scontro (tipo, numero, fazione, danni).
// L'esito è già deciso dal server: qui si mettono in scena i colpi, gli scudi, le esplosioni e le difese del pianeta.
(function () {
  const { rng, shade, alpha, TAU } = G;
  const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
  const rand = (a, b) => a + Math.random() * (b - a);
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const sfx = k => { if (window.Sfx) window.Sfx.play(k); };

  // ---------- sprite condivisi ----------
  const glows = new Map();
  function glow(col) {
    if (!glows.has(col)) {
      const c = canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.16, alpha(col, 0.95)); g.addColorStop(0.45, alpha(col, 0.32)); g.addColorStop(1, alpha(col, 0));
      x.fillStyle = g; x.fillRect(0, 0, 64, 64); glows.set(col, c);
    }
    return glows.get(col);
  }
  let smokeS = null;
  function smoke() {
    if (!smokeS) {
      smokeS = canvas(64, 64); const x = smokeS.getContext('2d');
      for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, r = i % 2 ? 9 : 4, px = 32 + Math.cos(a) * r, py = 32 + Math.sin(a) * r, g = x.createRadialGradient(px, py, 0, px, py, 20); g.addColorStop(0, 'rgba(58,56,64,.2)'); g.addColorStop(1, 'rgba(30,30,38,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
    }
    return smokeS;
  }
  let noiseS = null;
  // rumore a ottave, per nebulose e superfici
  function noise() {
    if (!noiseS) {
      const N = 512, R = rng(77); noiseS = canvas(N, N); const x = noiseS.getContext('2d'); x.fillStyle = '#808080'; x.fillRect(0, 0, N, N);
      [4, 8, 16, 32, 64, 128].forEach((n, i) => {
        const o = canvas(n, n), q = o.getContext('2d'), d = q.createImageData(n, n);
        for (let k = 0; k < n * n; k++) { const v = R() * 255; d.data[k * 4] = d.data[k * 4 + 1] = d.data[k * 4 + 2] = v; d.data[k * 4 + 3] = 255; }
        q.putImageData(d, 0, 0); x.globalAlpha = 0.5 / (1 + i * 0.22); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(o, 0, 0, N, N);
      });
    }
    return noiseS;
  }
  const shields = new Map();
  // scudo a esagoni, concentrato verso chi spara (verso -x)
  function shield(col) {
    if (!shields.has(col)) {
      const c = canvas(320, 320), x = c.getContext('2d');
      x.save(); x.beginPath(); x.arc(160, 160, 156, 0, TAU); x.clip();
      x.strokeStyle = alpha(col, 0.9); x.lineWidth = 1.6;
      for (let r = 0; r < 15; r++) for (let q = 0; q < 13; q++) { G.hexPath(x, q * 26 + (r % 2) * 13, r * 22.5, 15); x.stroke(); }
      x.globalCompositeOperation = 'destination-in';
      let g = x.createRadialGradient(160, 160, 60, 160, 160, 158); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.75, 'rgba(0,0,0,.45)'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 320, 320);
      x.globalCompositeOperation = 'source-over';
      g = x.createRadialGradient(160, 160, 100, 160, 160, 157); g.addColorStop(0, alpha(col, 0)); g.addColorStop(0.8, alpha(col, 0.28)); g.addColorStop(0.97, alpha(col, 0.95)); g.addColorStop(1, alpha(col, 0)); x.fillStyle = g; x.fillRect(0, 0, 320, 320);
      x.globalCompositeOperation = 'destination-in';
      g = x.createRadialGradient(10, 160, 20, 10, 160, 235); g.addColorStop(0, '#000'); g.addColorStop(0.5, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 320, 320);
      x.restore(); shields.set(col, c);
    }
    return shields.get(col);
  }

  // ---------- insediamenti in superficie: colonia con cupole e batterie, oppure villaggio dei nativi ----------
  function settlement(kind, col, seed) {
    const S = 600, body = canvas(S, S), lights = canvas(S, S), c = body.getContext('2d'), e = lights.getContext('2d'), R = rng(seed || 5);
    for (const k of [c, e]) { k.translate(S / 2, S * 0.72); k.scale(2, 2); }
    const g0 = (x0, y0, x1, y1, a, b) => { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
    const lamp = (x, y, r, k, a = 1) => { e.globalAlpha = a; e.drawImage(glow(k), x - r, y - r, r * 2, r * 2); e.globalAlpha = 1; };
    if (kind === 'natives') {
      for (const [x, h, w] of [[-62, 40, 15], [-36, 66, 19], [-8, 94, 24], [24, 60, 18], [50, 78, 18], [74, 34, 13]]) {
        c.fillStyle = g0(x - w, 0, x + w, 0, '#a07a52', '#2a1a14'); c.beginPath(); c.moveTo(x - w, 8); c.quadraticCurveTo(x - w * 0.5, -h * 0.5, x + (R() - 0.5) * 8, -h); c.quadraticCurveTo(x + w * 0.5, -h * 0.5, x + w, 8); c.closePath(); c.fill();
        c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,.4)'; for (let y = 0; y < h * 0.8; y += 7) { c.beginPath(); c.moveTo(x - w * (1 - y / h) * 0.8, -y); c.lineTo(x + w * (1 - y / h) * 0.8, -y - 2); c.stroke(); }
        lamp(x, -h, 11, col); lamp(x, -h * 0.35, 7, '#ffb04a', 0.9);
      }
      return { body, lights, half: 150, guns: [{ x: -8, y: -94 }, { x: 50, y: -78 }, { x: -36, y: -66 }], cy: 0.72 };
    }
    c.fillStyle = g0(0, 0, 0, 22, '#66728a', '#1a2132'); c.beginPath(); c.moveTo(-108, 14); c.lineTo(-92, 0); c.lineTo(92, 0); c.lineTo(108, 14); c.closePath(); c.fill();
    c.fillStyle = col; c.globalAlpha = 0.8; c.fillRect(-92, 0, 184, 1.6); c.globalAlpha = 1;
    for (const [x, w, h] of [[-34, 11, 44], [-20, 9, 62], [22, 10, 54], [36, 9, 38], [60, 12, 26]]) {
      c.fillStyle = g0(x, 0, x + w, 0, '#b9c5d8', '#2b3448'); c.fillRect(x, -h, w, h); c.fillStyle = col; c.fillRect(x, -h, w, 1.4);
      for (let y = 5; y < h - 3; y += 4) for (let i = 2; i < w - 2; i += 3) if (R() < 0.6) { e.fillStyle = alpha('#ffe2a0', 0.5 + R() * 0.5); e.fillRect(x + i, -y, 1.5, 1.8); }
      lamp(x + w / 2, -h - 1, 4, '#ff6a5a', 0.9);
    }
    const dome = (x, r) => {
      const g = c.createRadialGradient(x - r * 0.4, -r * 0.65, 1, x, 0, r * 1.05); g.addColorStop(0, 'rgba(235,250,255,.95)'); g.addColorStop(0.35, alpha(col, 0.5)); g.addColorStop(1, 'rgba(18,30,52,.92)'); c.fillStyle = g; c.beginPath(); c.arc(x, 0, r, Math.PI, 0); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(230,245,255,.5)'; c.lineWidth = 0.8; for (const k of [0.35, 0.75]) { c.beginPath(); c.ellipse(x, 0, r * k, r, 0, Math.PI, 0); c.stroke(); } c.beginPath(); c.arc(x, 0, r, Math.PI, 0); c.stroke();
      lamp(x, -r * 0.3, r * 0.9, '#ffe2a0', 0.35);
    };
    dome(0, 33); dome(-54, 19); dome(56, 16);
    const guns = [];
    for (const [x, s] of [[-82, 1], [82, 0.9], [-6, 0.8]]) {
      const y = s === 0.8 ? -31 : 0;
      c.fillStyle = g0(x - 9, 0, x + 9, 0, '#aab6ca', '#273044'); c.beginPath(); c.arc(x, y, 9 * s, Math.PI, 0); c.fill();
      c.save(); c.translate(x, y - 5 * s); c.rotate(-0.35); for (const k of [-3, 3]) { c.fillStyle = k < 0 ? '#9aa6bb' : '#4a556a'; c.fillRect(k * s - 1.3, -25 * s, 2.6, 25 * s); } c.restore();
      lamp(x, y - 4, 5, col); guns.push({ x: x - 9 * s, y: y - 29 * s });
    }
    return { body, lights, half: 150, guns, cy: 0.72 };
  }

  // ---------- scena ----------
  class Scene {
    constructor(cv, o) {
      this.cv = cv; this.ctx = cv.getContext('2d'); this.o = o; this.calm = calm();
      this.t = 0; this.slow = 0; this.shake = 0; this.flash = 0; this.zoom = 0; this.q = []; this.parts = []; this.shots = []; this.beams = []; this.rings = []; this.texts = []; this.hits = [];
      this.fast = false; this.R = rng(o.seed || 9); this.size(); this.build(); this.last = 0;
      const loop = ts => {
        if (!cv.isConnected || !cv.clientWidth) { this.stopped = true; return; }
        if (Math.abs(cv.clientWidth - this.cw) > 2 || Math.abs(cv.clientHeight - this.ch) > 2) { this.size(); this.place(); this.paintBack(); }
        const dt = this.last ? Math.min(0.05, (ts - this.last) / 1000) : 0.016; this.last = ts;
        this.step(dt); this.draw(); requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }
    size() {
      const cv = this.cv; this.cw = cv.clientWidth || 1100; this.ch = cv.clientHeight || 440;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(this.cw * this.dpr); cv.height = Math.round(this.ch * this.dpr);
      this.W = this.cw < 700 ? 760 : 1180; this.k = this.cw / this.W; this.H = this.ch / this.k;
    }
    build() {
      const o = this.o, sc = o.scene || {};
      const mk = (x, side, i, role) => ({ id: x.id, x0: x, side, role, i, hp: x.hp === undefined ? 1 : x.hp, max: x.max || 1, col: side === 'l' ? o.colL : o.colR, fid: side === 'l' ? o.fidL : o.fidR, seed: this.R() * 9, dx: 0, roll: 0, rec: 0, fl: 0, boost: 0, inT: null, hurt: [] });
      this.left = o.left.map((x, i) => mk(x, 'l', i, 'main'));
      const wing = (sc.wing || []).map((x, i) => mk(x, 'l', i, 'wing'));
      this.right = [mk(o.right, 'r', 0, 'main')];
      const esc = (sc.escort || []).map((x, i) => mk(x, 'r', i, 'escort'));
      this.ents = [...this.left, ...wing, ...this.right, ...esc]; this.wing = wing;
      const T = this.right[0], P = sc.planet;
      T.fort = T.x0.kind === 'colony' || T.x0.kind === 'natives';
      if (T.fort) T.spr = settlement(T.x0.kind, T.col, P ? P.seed : 5);
      this.planet = P || (T.fort ? { ptype: T.x0.ptype || 'rock', seed: 11, side: 'r', col: T.x0.kind === 'colony' } : null);
      this.base = null;
      if (this.planet && this.planet.col && !T.fort) { const l = this.planet.side === 'l'; this.base = { fort: true, base: true, side: l ? 'l' : 'r', col: l ? o.colL : o.colR, spr: settlement('colony', l ? o.colL : o.colR, this.planet.seed), fl: 0, rec: 0, hp: 1, max: 1, hurt: [], seed: 1 }; }
      this.place(); this.paintBack();
      this.stars = []; for (let i = 0; i < 230; i++) this.stars.push({ x: this.R(), y: this.R(), z: 0.15 + this.R() ** 3, p: this.R() * 9, c: ['#ffffff', '#cfe0ff', '#ffe6c8'][i % 3] });
      this.rocks = [];
      if (sc.obj && sc.obj.kind === 'asteroids') for (let i = 0; i < 12 + (sc.obj.dens || 1) * 6; i++) this.rocks.push(this.rock(i));
    }
    rock(i) {
      const r = 8 + this.R() ** 2 * 40, c = canvas(r * 4, r * 4), x = c.getContext('2d'), n = 11; x.translate(r * 2, r * 2); x.beginPath();
      for (let k = 0; k < n; k++) { const a = k / n * TAU, q = r * 1.5 * (0.7 + this.R() * 0.5); x.lineTo(Math.cos(a) * q, Math.sin(a) * q); } x.closePath();
      const g = x.createLinearGradient(-r, -r * 1.4, r * 0.6, r * 1.5); g.addColorStop(0, '#a89c8c'); g.addColorStop(0.5, '#4d453e'); g.addColorStop(1, '#0d0c10'); x.fillStyle = g; x.fill(); x.clip();
      for (let k = 0; k < 7; k++) { x.fillStyle = `rgba(0,0,0,${0.12 + this.R() * 0.2})`; x.beginPath(); x.arc((this.R() - 0.5) * r * 2.4, (this.R() - 0.5) * r * 2.4, r * (0.1 + this.R() * 0.3), 0, TAU); x.fill(); }
      x.globalAlpha = 0.35; x.globalCompositeOperation = 'overlay'; x.drawImage(noise(), i * 13, 0, 128, 128, -r * 2, -r * 2, r * 4, r * 4);
      return { c, r, x: this.R(), y: 0.08 + this.R() * 0.9, v: 0.004 + r / 9000, rot: this.R() * 6, vr: (this.R() - 0.5) * 0.3, a: 0.45 + r / 90 };
    }
    // schieramento: la nave più grande al centro, le altre attorno senza sovrapporsi
    place() {
      const { W, H } = this, P = this.planet, orbit = P && P.side !== 'c' && !this.right[0].fort;
      const R0 = Math.min(H, W * 0.62);
      if (P) {
        const m = P.side === 'l' ? -1 : 1, fx = v => (m < 0 ? W - v : v);
        if (this.right[0].fort) Object.assign(P, { x: W * 0.99, y: H * 0.42 + R0 * 0.86, r: R0 });
        else if (orbit) Object.assign(P, { x: fx(W * 0.86), y: H * 0.7 + R0 * 0.95, r: R0 * 0.98 });
        else Object.assign(P, { x: W * 0.55, y: H * 0.42, r: R0 * 0.2 });
        const seat = (e, a, s) => { const an = m < 0 ? -Math.PI - a : a; Object.assign(e, { x: P.x + Math.cos(an) * P.r, y: P.y + Math.sin(an) * P.r, ang: an + Math.PI / 2, sc: s, len: 230 * s }); };
        if (this.right[0].fort) seat(this.right[0], -2.2, 1.22); else if (this.base) seat(this.base, -2.13, 0.5);
      }
      const y1 = orbit ? 0.77 : 0.9;
      for (const s of ['l', 'r']) {
        const g = this.ents.filter(e => e.side === s && !e.fort); if (!g.length) continue;
        const n = g.length, base = [1.3, 1.04, 0.92, 0.8, 0.72, 0.64][Math.min(n, 6) - 1] * Math.min(1, H / 430) * (W < 1000 ? 0.86 : 1);
        for (const e of g) { const sp = Ships.spec(e.x0); e.len = Math.min(sp.size * base * (e.role === 'escort' ? 0.78 : 1), W * 0.36, H * 0.8); e.wpn = sp.wpn; e.half = sp.half; }
        const lead = g.slice().sort((a, b) => (b.role === 'main') - (a.role === 'main') || b.len - a.len);
        lead.forEach((e, i) => { const r = Math.ceil(i / 2), u = i % 2 ? -1 : 1; e.y = H * (orbit ? 0.52 : 0.57) + u * r * H * 0.2; e.x = W * (n > 1 ? 0.31 : 0.26) - r * W * 0.085; });
        const hw = e => e.len * 0.42, bx0 = W * 0.02, bx1 = W * 0.47, by0 = H * (n > 1 ? 0.31 : 0.26), by1 = H * y1;
        for (let k = 0; k < 90; k++) {
          for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const a = lead[i], b = lead[j], dx = b.x - a.x, dy = b.y - a.y || 0.1, d = Math.hypot(dx, dy) || 1, need = (hw(a) + hw(b)) * 0.92; if (d < need) { const f = (need - d) / d * 0.3; a.x -= dx * f * 0.6; a.y -= dy * f; b.x += dx * f * 0.6; b.y += dy * f; } }
          for (const e of lead) { const w = Math.min(hw(e), W * 0.18); e.x = clamp(e.x, bx0 + w, bx1 - w * 0.7); const v = Math.min(hw(e) * 0.7, (by1 - by0) / 2); e.y = clamp(e.y, by0 + v, by1 - v); }
        }
        for (const e of g) { if (s === 'r') e.x = W - e.x; e.spr = Ships.sprite(e.x0, e.col, e.fid, e.len * this.k * this.dpr); e.sc = e.len / (e.half * 1.7); e.broken = null; }
      }
      this.order = this.ents.filter(e => !e.fort).sort((a, b) => (a.role === 'escort' ? 0 : 1) - (b.role === 'escort' ? 0 : 1) || b.len - a.len);
    }
    // sfondo fermo: nebulosa coi colori delle due parti, stella, pianeta
    paintBack() {
      const { W, H, o } = this, sc = o.scene || {}, q = 0.5, R = rng((o.seed || 9) + 3);
      const bg = canvas(W * q * 1.1, H * q * 1.1), x = bg.getContext('2d'); x.scale(q, q); x.translate(W * 0.05, H * 0.05);
      x.fillStyle = '#04060d'; x.fillRect(-W, -H, W * 3, H * 3); x.globalCompositeOperation = 'lighter';
      const blob = (px, py, r, col, a) => { const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, alpha(col, a)); g.addColorStop(1, alpha(col, 0)); x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2); };
      const k = sc.neb ? 1.9 : 1;
      blob(W * 0.12, H * 0.4, W * 0.42, o.colL, 0.2 * k); blob(W * 0.88, H * 0.45, W * 0.42, o.colR, 0.2 * k); blob(W * 0.5, H * 0.2, W * 0.36, sc.neb ? '#b25cff' : '#3a4fae', 0.22 * k); blob(W * (0.35 + R() * 0.3), H * 0.95, W * 0.32, sc.neb ? '#3fd3c8' : '#7a3f8a', 0.2 * k);
      x.globalCompositeOperation = 'multiply'; x.drawImage(noise(), R() * 60, R() * 60, 420, 220, -W * 0.05, -H * 0.05, W * 1.1, H * 1.1);
      x.globalCompositeOperation = 'overlay'; x.globalAlpha = 0.9; x.drawImage(noise(), 40, 200, 300, 160, -W * 0.05, -H * 0.05, W * 1.1, H * 1.1); x.globalAlpha = 1;
      x.globalCompositeOperation = 'lighter';
      if (sc.obj && sc.obj.kind === 'star') { const col = { 'Nana rossa': '#ff7a5a', 'Stella di neutroni': '#cfe6ff', 'Gigante blu': '#9cc8ff' }[sc.obj.cls] || '#ffe08a', r = sc.obj.cls === 'Gigante blu' ? 120 : 80; blob(W / 2, H * 0.36, r * 6, col, 0.55); blob(W / 2, H * 0.36, r * 1.8, col, 1); blob(W / 2, H * 0.36, r, '#ffffff', 1); }
      x.globalCompositeOperation = 'source-over';
      if (sc.obj && sc.obj.kind === 'wreck') { x.globalAlpha = 0.5; G.drawWreck(x, W * 0.52, H * 0.34, 90, 7); x.globalAlpha = 1; }
      this.bg = bg; this.pl = null;
      const P = this.planet; if (!P) return;
      const s = Math.min(1.5, this.k * this.dpr), pr = P.r, c = canvas(pr * 3.4 * s, pr * 2.6 * s), y = c.getContext('2d'); y.scale(s, s); y.translate(pr * 1.7, pr * 1.3);
      const [light, dark] = D.PTYPES[P.ptype].col;
      let g = y.createRadialGradient(0, 0, pr * 0.96, 0, 0, pr * 1.16); g.addColorStop(0, alpha(light, 0.6)); g.addColorStop(0.35, alpha(light, 0.18)); g.addColorStop(1, alpha(light, 0)); y.fillStyle = g; y.beginPath(); y.arc(0, 0, pr * 1.16, 0, TAU); y.fill();
      const sp = G.bodySprite({ ptype: P.ptype, seed: P.seed || 11, ring: P.ring, scale: clamp(Math.ceil(pr * s / 50), 1, 7) }), w = 160 * pr / 50; y.drawImage(sp, -w / 2, -w / 2, w, w);
      y.save(); y.beginPath(); y.arc(0, 0, pr, 0, TAU); y.clip(); y.globalCompositeOperation = 'overlay'; y.globalAlpha = 0.75; y.drawImage(noise(), -pr, -pr, pr * 2, pr * 2); y.globalAlpha = 0.5; y.drawImage(noise(), 100, 60, 380, 380, -pr, -pr, pr * 2, pr * 2);
      y.globalAlpha = 1; y.globalCompositeOperation = 'source-over'; const m = P.side === 'l' ? 1 : -1;
      g = y.createRadialGradient(m * pr * 0.35, -pr * 0.55, pr * 0.3, m * pr * 0.1, -pr * 0.1, pr * 1.15); g.addColorStop(0, 'rgba(2,4,12,0)'); g.addColorStop(0.55, 'rgba(2,4,12,.28)'); g.addColorStop(1, 'rgba(2,4,12,.88)'); y.fillStyle = g; y.fillRect(-pr, -pr, pr * 2, pr * 2);
      y.globalCompositeOperation = 'lighter';
      if (P.col) for (let i = 0; i < 90; i++) { const a = -Math.PI / 2 + m * (0.1 + R() * 0.9), d = pr * (0.62 + R() * 0.34), z = 1 + R() * 2.4; y.globalAlpha = 0.25 + R() * 0.5; y.drawImage(glow('#ffc87a'), Math.cos(a) * d - z * 2, Math.sin(a) * d - z * 2, z * 4, z * 4); }
      y.globalAlpha = 1; g = y.createRadialGradient(0, 0, pr * 0.86, 0, 0, pr); g.addColorStop(0, alpha(light, 0)); g.addColorStop(1, alpha(light, 0.5)); y.fillStyle = g; y.fillRect(-pr, -pr, pr * 2, pr * 2); y.restore();
      this.pl = { c, w: pr * 3.4, h: pr * 2.6 };
    }

    // ---------- tempo ----------
    after(s, fn) { this.q.push({ t: this.t + s, fn }); }
    step(real) {
      let dt = real; if (this.slow > 0) { this.slow -= real; dt *= 0.3; }
      this.t += dt;
      const due = this.q.filter(e => e.t <= this.t).sort((a, b) => a.t - b.t); if (due.length) { this.q = this.q.filter(e => e.t > this.t); due.forEach(e => e.fn()); }
      this.shake *= Math.exp(-dt * 5.5); this.flash *= Math.exp(-dt * 7); this.zoom *= Math.exp(-dt * 3);
      for (const e of [...this.ents, ...(this.base ? [this.base] : [])]) {
        e.rec *= Math.exp(-dt * 6); e.fl *= Math.exp(-dt * 7); e.boost = (e.boost || 0) * Math.exp(-dt * 2);
        const dmg = 1 - e.hp / e.max;
        if (!e.dead && e.role === 'main' && dmg > 0.35 && Math.random() < dt * dmg * 26) this.burn(e);
        if (e.dead && Math.random() < dt * (e.fort ? 22 : 12)) this.burn(e);
      }
      for (const p of this.parts) { p.t += dt; const d = Math.exp(-dt * (p.drag || 0)); p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt; if (p.vr) p.rot += p.vr * dt; }
      this.parts = this.parts.filter(p => p.t < p.life); if (this.parts.length > 900) this.parts.splice(0, this.parts.length - 900);
      for (const s of this.shots) {
        s.t += dt; if (s.t < 0) continue; const u = Math.min(1, s.t / s.d), px = s.x, py = s.y;
        const a = 1 - u; s.x = a * a * s.x0 + 2 * a * u * s.cx + u * u * s.x1; s.y = a * a * s.y0 + 2 * a * u * s.cy + u * u * s.y1;
        if (s.x !== px || s.y !== py) s.a = Math.atan2(s.y - py, s.x - px);
        if (s.trail) for (let k = 0; k < 2; k++) this.part({ x: lerp(px, s.x, k / 2), y: lerp(py, s.y, k / 2), vx: rand(-12, 12), vy: rand(-12, 12), life: rand(0.35, 0.8), s0: s.w * 0.9, s1: s.w * 2.6, kind: k ? 'smoke' : 'glow', col: s.col, a: k ? 0.7 : 0.5 });
        if (u >= 1 && !s.done) { s.done = true; if (s.hit) s.hit(s.x, s.y, s.a); }
      }
      this.shots = this.shots.filter(s => !s.done);
      for (const l of [this.beams, this.rings, this.texts, this.hits]) { for (const e of l) e.t += dt; }
      this.beams = this.beams.filter(b => b.t < b.d); this.rings = this.rings.filter(b => b.t < b.d); this.texts = this.texts.filter(b => b.t < b.d); this.hits = this.hits.filter(b => b.t < b.d);
      for (const r of this.rocks) { r.x = (r.x + r.v * dt) % 1.1; r.rot += r.vr * dt; }
    }
    part(p) { if (p.t === undefined) p.t = 0; if (p.rot === undefined) p.rot = 0; this.parts.push(p); }
    // posizione attuale (con galleggiamento, rinculo, ingresso)
    pos(e) {
      if (e.fort) return { x: e.x, y: e.y - 0, roll: 0, sx: 1 };
      const t = this.t, dir = e.side === 'l' ? 1 : -1; let x = e.x + Math.sin(t * 0.5 + e.seed) * 5, y = e.y + Math.sin(t * 0.8 + e.seed * 2) * 5, roll = Math.sin(t * 0.7 + e.seed) * 0.025, sx = 1, tilt = 1;
      x -= dir * e.rec * 16;
      if (e.inT !== null) { const u = clamp((t - e.inT) / 0.85, 0, 1), k = (1 - u) ** 3; x -= dir * k * this.W * (e.side === 'l' ? 0.9 : 0.75); sx = 1 + k * 3.2; }
      if (e.dodge) { const u = (t - e.dodge) / 0.95; if (u >= 1) e.dodge = 0; else { const s = Math.sin(Math.PI * clamp(u, 0, 1)); y -= s * Math.min(70, e.len * 0.32); roll -= s * 0.3; tilt = 1 - s * 0.35; } }
      if (e.adv) x += dir * 34 * (1 - Math.exp(-(t - e.adv) * 1.2));
      return { x, y, roll, sx, tilt };
    }
    muzzle(e, i) {
      const p = this.pos(e), g = e.spr.guns[(i || 0) % e.spr.guns.length], d = e.side === 'l' ? 1 : -1;
      if (e.fort) { const c = Math.cos(e.ang), s = Math.sin(e.ang), gx = g.x * e.sc * (e.side === 'l' ? -1 : 1), gy = g.y * e.sc; return { x: e.x + gx * c - gy * s, y: e.y + gx * s + gy * c }; }
      return { x: p.x + g.x * e.sc * d, y: p.y + g.y * e.sc * 0.9 };
    }
    core(e) { if (!e.fort) return this.pos(e); const n = 30 * e.sc; return { x: e.x + Math.sin(e.ang) * n, y: e.y - Math.cos(e.ang) * n }; }
    aim(e) { const p = this.core(e), r = e.len * (e.fort ? 0.2 : 0.17); return { x: p.x + rand(-r, r), y: p.y + rand(-r, r) * 0.6 }; }

    // ---------- effetti ----------
    burn(e) { if (!e.fort && e.dead && !e.broken) return; if (!e.hurt.length) for (let i = 0; i < 3; i++) e.hurt.push([rand(-0.26, 0.22), rand(-0.12, 0.12)]); const h = e.hurt[Math.floor(Math.random() * e.hurt.length)], p = this.core(e), x = p.x + h[0] * e.len, y = p.y + h[1] * e.len; this.part({ x, y, vx: rand(-14, 14), vy: rand(-34, -8), life: rand(0.5, 1.3), s0: 5, s1: 26, kind: 'smoke', a: 0.8 }); this.part({ x, y, vx: rand(-8, 8), vy: rand(-24, 0), life: rand(0.25, 0.6), s0: e.len * 0.055, s1: 2, kind: 'glow', col: '#ff8a3a', a: 0.9 }); }
    sparks(x, y, n, col, sp, ang) { for (let i = 0; i < n; i++) { const a = ang === undefined ? rand(0, TAU) : ang + rand(-0.9, 0.9), v = rand(0.25, 1) * sp; this.part({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.25, 0.8), s0: rand(1, 2.4), kind: 'spark', col, drag: 2.4 }); } }
    blast(x, y, r, col = '#ff9a3c', quiet) {
      this.part({ x, y, vx: 0, vy: 0, life: 0.32, s0: r * 3.4, s1: r * 1.5, kind: 'glow', col: '#ffe9c0', a: 1 });
      for (let i = 0; i < 9 + r / 7; i++) { const a = rand(0, TAU), v = rand(0.2, 1) * r * 2.6; this.part({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.35, 0.95), s0: r * rand(0.5, 1), s1: r * 0.12, kind: 'glow', col: i % 3 ? col : '#ffd27a', a: 0.85, drag: 3 }); if (i % 2) this.part({ x, y, vx: Math.cos(a) * v * 0.6, vy: Math.sin(a) * v * 0.6 - 8, life: rand(0.8, 1.7), s0: r * 0.4, s1: r * 1.5, kind: 'smoke', a: 0.65, drag: 2 }); }
      this.sparks(x, y, 8 + r / 5, '#ffd9a0', r * 9); if (!quiet) this.ring(x, y, r * 2.4, '#ffc27a', 0.5);
    }
    ring(x, y, r, col, d = 0.7, w = 5) { this.rings.push({ x, y, r, col, d, w, t: 0 }); }
    text(x, y, s, col, size = 46, d = 1.4) { this.texts.push({ x, y: clamp(y, this.H * 0.3, this.H * 0.94), s, col, size, d, t: 0 }); }
    jolt(v) { if (!this.calm) this.shake = Math.min(26, this.shake + v); }
    bright(v) { this.flash = Math.max(this.flash, this.calm ? v * 0.15 : v); }

    // ingresso delle flotte
    intro() {
      if (this.fast) return Promise.resolve();
      this.ents.filter(e => !e.fort).forEach((e, i) => { e.inT = this.t + 0.12 + (e.side === 'r' ? 0.3 : 0) + (e.i + (e.role === 'main' ? 0 : 1)) * 0.13; e.boost = 1; this.after(e.inT - this.t + 0.62, () => { this.ring(e.x, e.y, e.len * 0.5, e.col, 0.55, 3); this.jolt(2.5); }); });
      sfx('warp'); return this.wait(1.45);
    }
    // promessa sul tempo della scena; se la scheda è nascosta il timer di riserva evita di restare bloccati
    wait(s) { if (this.fast) return Promise.resolve(); return new Promise(ok => { this.after(s, ok); (this.pend = this.pend || new Set()).add(ok); setTimeout(ok, s * 1000 * 4 + 1500); }); }
    skip() { this.fast = true; if (this.pend) for (const f of this.pend) f(); this.shots = []; this.beams = []; this.q = []; this.slow = 0; }

    impact(T, sh, o, x, y, main) {
      const F = sh || { side: T.side === 'l' ? 'r' : 'l' }, big = clamp((o.dmg || 3) / 8, 0.4, 2.2);
      T.fl = 1; this.focus = T; this.jolt(main ? 5 + big * 5 : 2);
      const shot = Math.atan2(y - this.core(T).y, x - this.core(T).x);
      if (!o.kill && T.hp > 0) this.hits.push({ e: T, t: 0, d: 0.75, a: this.muzzleAngle(F, T), col: T.col, s: main ? 1 : 0.6 });
      this.sparks(x, y, main ? 26 : 9, '#ffe0a8', 340, main ? undefined : shot);
      this.blast(x, y, (main ? 17 : 9) * (0.7 + big * 0.5), '#ff9a3c', !main);
    }
    muzzleAngle(F, T) { const a = F.x === undefined ? { x: F.side === 'l' ? 0 : this.W, y: this.H / 2 } : F, p = this.core(T); return Math.atan2(a.y - p.y, a.x - p.x); }

    // un colpo: la promessa si risolve quando il colpo arriva
    fire(o) {
      const F = o.from, T = o.to, apply = () => { T.hp = Math.max(0, o.hp); if (o.kill) this.kill(T); };
      if (this.fast) { T.hp = Math.max(0, o.hp); if (o.kill) this.settleDead(T); return Promise.resolve(); }
      const wpn = o.wpn || F.wpn || (F.fort ? (F.x0 && F.x0.kind === 'natives' ? 'slug' : 'base') : 'pulse'), col = { acid: '#a6ff4d', crystal: '#ff4fd8', slug: '#ffb04a', jade: '#6fffc0', nuke: '#ff7a3a', mortar: '#ff8a3a', torpedo: '#ffcf7a', missile: '#ffc48a', lance: '#a9d6ff', kinetic: '#bff4ff', rail: '#9be7ff' }[wpn] || F.col;
      const n = { pulse: 5, heavy: 4, missile: 5, torpedo: 4, kinetic: 6, acid: 5, slug: 7, rail: 1, mortar: 1, nuke: 1, base: 4 }[wpn] || 0;
      const done = [], lead = 0.05; let at;
      const hit = (x, y, last) => { this.impact(T, F, o, x, y, last); if (last) this.big(T, o); };
      const flashAt = m => { this.part({ x: m.x, y: m.y, vx: 0, vy: 0, life: 0.16, s0: F.fort ? 34 : 20 + (F.len || 100) * 0.12, s1: 6, kind: 'glow', col }); };
      const shoot = (i, delay, d, w, extra = {}) => this.after(delay, () => {
        const m = this.muzzle(F, i), a = this.aim(T); F.rec += extra.kick || 0.25; flashAt(m); if (extra.snd) sfx(extra.snd);
        const miss = o.evade && i % 2 === 0 && i < n - 1; if (miss) { a.x += (a.x - m.x) * 0.9; a.y += (a.y - m.y) * 0.9 + 60; }
        const bend = extra.bend ? extra.bend * (i % 2 ? -1 : 1) * rand(0.6, 1.2) : 0;
        this.shots.push({ x0: m.x, y0: m.y, x: m.x, y: m.y, x1: a.x, y1: a.y, cx: lerp(m.x, a.x, 0.35), cy: lerp(m.y, a.y, 0.35) + bend, d: miss ? d * 1.8 : d, t: 0, w, col, kind: extra.kind || 'bolt', trail: extra.trail, a: Math.atan2(a.y - m.y, a.x - m.x), hit: miss ? null : (x, y) => hit(x, y, i === n - 1) });
      });
      if (wpn === 'mega' || wpn === 'lance' || wpn === 'jade' || wpn === 'crystal') {
        const ch = wpn === 'crystal' ? 0.45 : 0.75, w = wpn === 'crystal' ? 9 : wpn === 'lance' ? 13 : 19;
        sfx('charge');
        for (let i = 0; i < 34; i++) this.after(rand(0, ch * 0.8), () => { const m = this.muzzle(F, 0), a = rand(0, TAU), r = rand(40, 110); this.part({ x: m.x + Math.cos(a) * r, y: m.y + Math.sin(a) * r, vx: -Math.cos(a) * r * 2.6, vy: -Math.sin(a) * r * 2.6, life: 0.36, s0: 7, s1: 2, kind: 'glow', col }); });
        for (let i = 0; i < 8; i++) this.after(i * ch / 8, () => { const m = this.muzzle(F, 0); this.part({ x: m.x, y: m.y, vx: 0, vy: 0, life: ch / 4, s0: 12 + i * 9, s1: 16 + i * 9, kind: 'glow', col }); });
        this.after(ch, () => { const a = this.aim(T); F.rec = 1.1; this.beams.push({ F, T, ox: a.x - this.core(T).x, oy: a.y - this.core(T).y, col, w: w * (0.7 + (F.len || 200) / 700), t: 0, d: 0.7 }); this.bright(0.35); this.jolt(8); sfx('mega'); });
        for (let i = 0; i < 5; i++) this.after(ch + 0.1 + i * 0.09, () => { const a = this.aim(T); hit(a.x, a.y, i === 2); });
        at = ch + 0.28;
      } else if (wpn === 'rail') { shoot(0, 0.12, 0.13, 7, { kick: 1.3, snd: 'rail', kind: 'rail' }); at = 0.27; } else if (wpn === 'mortar' || wpn === 'nuke') { shoot(0, 0.15, wpn === 'nuke' ? 0.95 : 0.8, wpn === 'nuke' ? 19 : 15, { kick: 1.6, snd: 'cannon', kind: 'shell', trail: true, bend: wpn === 'nuke' ? 40 : -90 }); at = 0.17 + (wpn === 'nuke' ? 0.95 : 0.8); } else if (wpn === 'missile' || wpn === 'torpedo') { for (let i = 0; i < n; i++) shoot(i, i * 0.09, 0.66, 6, { snd: i % 2 ? '' : 'missile', kind: 'missile', trail: true, bend: wpn === 'torpedo' ? 70 : 150 }); at = (n - 1) * 0.09 + 0.68; } else if (wpn === 'acid') { for (let i = 0; i < n; i++) shoot(i, i * 0.08, 0.5, 11, { snd: i % 2 ? '' : 'acid', kind: 'blob', bend: 50 }); at = (n - 1) * 0.08 + 0.52; } else {
        const g = { heavy: [0.13, 0.27, 7.5, 0.7, 'cannon'], kinetic: [0.06, 0.17, 5.5, 0.35, 'rail'], slug: [0.05, 0.24, 4, 0.2, 'shot'], base: [0.12, 0.3, 7.5, 0.5, 'cannon'] }[wpn] || [0.08, 0.25, 4.5, 0.25, 'shot'];
        for (let i = 0; i < n; i++) shoot(i, i * g[0], g[1], g[2], { kick: g[3], snd: i % 2 && wpn !== 'heavy' ? '' : g[4] }); at = (n - 1) * g[0] + g[1] + 0.02;
      }
      if (o.evade && !T.fort) this.after(Math.max(0, at - 0.42), () => { T.dodge = this.t; T.boost = 1; sfx('evade'); });
      if (o.support) o.support.forEach((s, i) => this.after(0.1 + i * 0.14, () => this.volley(s, T)));
      done.push(this.wait(at + lead)); return Promise.all(done).then(apply);
    }
    // raffica d'appoggio (navi della squadra o difese del pianeta che partecipano al tiro)
    volley(F, T) {
      if (this.fast) return; const col = F.fort ? '#ffe28a' : F.col; sfx(F.fort ? 'cannon' : 'shot');
      for (let i = 0; i < 4; i++) this.after(i * 0.08, () => { const m = this.muzzle(F, i), a = this.aim(T); F.rec += 0.25; this.part({ x: m.x, y: m.y, vx: 0, vy: 0, life: 0.15, s0: 26, s1: 5, kind: 'glow', col }); this.shots.push({ x0: m.x, y0: m.y, x: m.x, y: m.y, x1: a.x, y1: a.y, cx: (m.x + a.x) / 2, cy: (m.y + a.y) / 2, d: 0.26, t: 0, w: F.fort ? 7 : 4.5, col, kind: 'bolt', hit: (x, y) => { this.sparks(x, y, 8, '#ffe0a8', 260); this.blast(x, y, 8, '#ff9a3c', true); T.fl = 0.7; } }); });
    }
    big(T, o) {
      const p = this.core(T), ty = clamp(p.y - T.len * 0.1, this.H * 0.42, this.H * 0.72);
      this.texts = []; sfx(o.kill ? 'boom' : 'hit');
      if (o.crit) { if (!this.calm) this.slow = 0.5; this.bright(0.55); this.jolt(12); this.zoom = 1; this.ring(p.x, p.y, 260, '#ffd77a', 0.8, 7); this.blast(p.x, p.y, 34, '#ffc23d'); this.text(p.x, ty + 50, 'COLPO CRITICO', '#ffd77a', 30, 1.6); sfx('crit'); }
      if (o.evade) this.text(p.x, ty + 46, 'EVASIONE', '#9be7ff', 28, 1.5);
      if (o.dmg) this.text(p.x, ty, '−' + o.dmg, o.evade ? '#cfe9ff' : '#ff6b77', 40 + Math.min(34, o.dmg * 2), 1.5);
    }
    kill(T) {
      if (T.dead) return; const p = this.core(T), L = T.len;
      if (T.fort) { T.dead = true; for (let i = 0; i < 8; i++) this.after(i * 0.11, () => { const a = this.aim(T); this.blast(a.x + rand(-40, 40), a.y + rand(-10, 20), rand(14, 34)); sfx(i % 3 ? 'hit' : 'boom'); }); this.bright(0.6); this.jolt(16); this.ring(p.x, p.y, 300, '#ffb36b', 1, 8); return; }
      T.dying = true;
      for (let i = 0; i < 5; i++) this.after(i * 0.09, () => { const a = this.aim(T); this.blast(a.x, a.y, L * rand(0.05, 0.1)); T.fl = 1; this.jolt(3); });
      this.after(0.5, () => {
        const q = this.pos(T); this.shatter(T); this.zoom = 0.8; this.bright(0.4 + Math.min(0.5, L / 500)); this.jolt(10 + L / 22); sfx('boom');
        this.blast(q.x, q.y, L * 0.22); this.blast(q.x, q.y, L * 0.13, '#ffd27a'); this.ring(q.x, q.y, L * 1.25, '#ffd9a8', 0.9, 9); this.after(0.12, () => this.ring(q.x, q.y, L * 0.8, T.col, 0.8, 4));
        for (let i = 0; i < 26; i++) { const a = rand(0, TAU), v = rand(30, 240); this.part({ x: q.x, y: q.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(1.2, 3.2), s0: rand(2, L * 0.035 + 2), kind: 'chunk', col: i % 4 ? '#3d4658' : T.col, rot: rand(0, 6), vr: rand(-7, 7), drag: 0.7 }); }
      });
    }
    // la nave si spezza in due tronconi incandescenti
    shatter(e) {
      if (e.dead) return; const p = this.pos(e); e.dead = true; e.dying = false; e.tDead = this.t; e.px = p.x; e.py = p.y; e.pr = p.roll;
      const S = e.spr.body.width, R = rng(Math.floor(e.seed * 1000) + 1), cut = []; for (let i = 0; i <= 9; i++) cut.push([S * (0.5 + (R() - 0.5) * 0.14), S * i / 9]);
      e.broken = [0, 1].map(k => {
        const c = canvas(S, S), x = c.getContext('2d'); x.drawImage(e.spr.body, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(8,8,14,.5)'; x.fillRect(0, 0, S, S);
        x.lineJoin = 'round'; for (const [w, col] of [[S * 0.05, 'rgba(255,90,20,.45)'], [S * 0.02, 'rgba(255,190,90,.9)']]) { x.lineWidth = w; x.strokeStyle = col; x.beginPath(); cut.forEach(([a, b]) => x.lineTo(a, b)); x.stroke(); }
        x.globalCompositeOperation = 'destination-in'; x.beginPath(); cut.forEach(([a, b]) => x.lineTo(a, b)); x.lineTo(k ? S : 0, S); x.lineTo(k ? S : 0, 0); x.closePath(); x.fill();
        return { c, vx: (k ? 1 : -1) * rand(0.1, 0.17) * e.len, vy: (k ? -1 : 1) * rand(0.05, 0.14) * e.len, vr: (k ? 1 : -1) * rand(0.18, 0.4) };
      });
    }
    settleDead(e) { if (e.dead) return; if (e.fort) { e.dead = true; e.hp = 0; return; } e.inT = null; this.shatter(e); e.tDead = this.t - 9; }
    // stato finale dello scontro, usato quando si salta l'animazione o si rilegge un rapporto
    settle(l, r) {
      for (const e of this.ents) if (e.inT !== null && this.fast) e.inT = null;
      this.left.forEach((e, i) => { const a = l[i]; if (a) { e.hp = a.dead ? 0 : a.hp; if (a.dead && (this.fast || !e.dying)) this.settleDead(e); } });
      const T = this.right[0]; T.hp = r.dead ? 0 : r.hp; if (r.dead && (this.fast || !T.dying)) this.settleDead(T);
      if (T.dead || T.dying) for (const e of [...this.left, ...this.wing]) if (!e.dead && !e.dying) { e.adv = this.t; e.boost = 1; }
    }

    // ---------- disegno ----------
    ship(x, e) {
      const s = e.spr, w = s.half * 2 * e.sc, dir = e.side === 'l' ? 1 : -1;
      if (e.dead) {
        const t = this.t - e.tDead, k = (1 - Math.exp(-t * 0.8)) * 1.2;
        for (const b of e.broken) { x.save(); x.translate(e.px + dir * b.vx * k, e.py + b.vy * k + Math.sin(this.t * 0.4 + e.seed) * 3); x.scale(dir, 1); x.rotate(e.pr * dir + b.vr * k); x.globalAlpha = 0.92; x.drawImage(b.c, -w / 2, -w / 2, w, w); x.restore(); }
        return;
      }
      const p = this.pos(e); x.save(); x.translate(p.x, p.y); x.scale(dir * p.sx, 1); x.rotate(p.roll * dir); x.scale(1, 0.92 * (p.tilt || 1));
      // fiamme dei motori
      x.globalCompositeOperation = 'lighter';
      for (const n of s.engines) { const r = n.r * e.sc, l = r * (4.2 + Math.sin(this.t * 31 + n.y * 3 + e.seed) * 0.6 + e.boost * 6), ex = n.x * e.sc, ey = n.y * e.sc; x.globalAlpha = 0.75; x.drawImage(glow('#5fb8ff'), ex - l * 1.7, ey - r * 1.5, l * 2.1, r * 3); x.globalAlpha = 0.95; x.drawImage(glow('#d8f2ff'), ex - l * 0.8, ey - r * 0.7, l * 1.1, r * 1.4); }
      x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.drawImage(s.body, -w / 2, -w / 2, w, w);
      x.globalCompositeOperation = 'lighter'; const fl = 0.85 + Math.sin(this.t * 3 + e.seed) * 0.15; x.globalAlpha = fl; x.drawImage(s.lights, -w / 2, -w / 2, w, w); x.globalAlpha = 0.6 * fl; x.drawImage(s.halo, -w / 2, -w / 2, w, w);
      if (e.fl > 0.04) { x.globalAlpha = Math.min(1, e.fl); x.drawImage(s.body, -w / 2, -w / 2, w, w); }
      x.restore();
    }
    fort(x, e) {
      const s = e.spr, w = s.half * 2 * e.sc; x.save(); x.translate(e.x, e.y); x.rotate(e.ang); x.scale(e.side === 'l' ? -1 : 1, 1); x.translate(0, w * (0.5 - s.cy));
      if (e.dead && !s.dark) { s.dark = canvas(s.body.width, s.body.height); const d = s.dark.getContext('2d'); d.drawImage(s.body, 0, 0); d.globalCompositeOperation = 'source-atop'; d.fillStyle = 'rgba(8,8,14,.68)'; d.fillRect(0, 0, s.dark.width, s.dark.height); }
      x.drawImage(e.dead ? s.dark : s.body, -w / 2, -w / 2, w, w);
      x.globalCompositeOperation = 'lighter'; if (!e.dead) x.drawImage(s.lights, -w / 2, -w / 2, w, w); if (e.fl > 0.04) { x.globalAlpha = Math.min(1, e.fl) * 0.8; x.drawImage(s.body, -w / 2, -w / 2, w, w); } x.restore();
    }
    draw() {
      const { ctx: x, W, H } = this, t = this.t, u = this.k * this.dpr;
      x.setTransform(u, 0, 0, u, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
      const still = this.calm ? 0 : 1, cx = Math.sin(t * 0.21) * 9 * still, cy = Math.cos(t * 0.17) * 5 * still;
      const sx = rand(-1, 1) * this.shake, sy = rand(-1, 1) * this.shake, z = 1 + (this.calm ? 0 : this.zoom * 0.045);
      x.drawImage(this.bg, -W * 0.05 + cx * 0.3, -H * 0.05 + cy * 0.3, W * 1.1, H * 1.1);
      for (const s of this.stars) { const px = ((s.x * W * 1.1 - t * s.z * 5 * still) % (W * 1.1) + W * 1.1) % (W * 1.1) - W * 0.05; x.globalAlpha = (0.35 + 0.65 * s.z) * (0.75 + 0.25 * Math.sin(t * 2 + s.p)); x.fillStyle = s.c; const r = 0.7 + s.z * 1.7; x.fillRect(px + cx * s.z, s.y * H + cy * s.z, r, r); }
      x.globalAlpha = 1;
      x.translate(W / 2 + sx, H / 2 + sy); x.scale(z, z); x.translate(-W / 2 + cx * 0.7, -H / 2 + cy * 0.7);
      if (this.pl) x.drawImage(this.pl.c, this.planet.x - this.pl.w / 2, this.planet.y - this.pl.h / 2, this.pl.w, this.pl.h);
      for (const r of this.rocks) { x.save(); x.globalAlpha = Math.min(1, r.a); x.translate((r.x - 0.05) * W, r.y * H); x.rotate(r.rot); x.drawImage(r.c, -r.r, -r.r, r.r * 2, r.r * 2); x.restore(); }
      if (this.base) this.fort(x, this.base); if (this.right[0].fort) this.fort(x, this.right[0]);
      for (const e of this.order) this.ship(x, e);
      // fumo e rottami, poi tutto ciò che emette luce
      for (const p of this.parts) {
        const k = p.t / p.life;
        if (p.kind === 'smoke') { const r = lerp(p.s0, p.s1, k); x.globalAlpha = (p.a || 1) * (1 - k) * Math.min(1, k * 6); x.drawImage(smoke(), p.x - r, p.y - r, r * 2, r * 2); } else if (p.kind === 'chunk') { x.save(); x.globalAlpha = Math.min(1, (1 - k) * 2); x.translate(p.x, p.y); x.rotate(p.rot); x.fillStyle = p.col; x.beginPath(); x.moveTo(-p.s0, -p.s0 * 0.5); x.lineTo(p.s0 * 0.7, -p.s0 * 0.8); x.lineTo(p.s0, p.s0 * 0.4); x.lineTo(-p.s0 * 0.4, p.s0 * 0.8); x.fill(); x.restore(); }
      }
      x.globalCompositeOperation = 'lighter';
      for (const h of this.hits) { const e = h.e; if (e.dead) continue; const p = this.core(e), k = h.t / h.d, r = e.len * (e.fort ? 0.62 : 0.6) * (0.96 + k * 0.08); x.save(); x.translate(p.x, p.y); x.rotate(h.a + Math.PI); x.scale(1, e.fort ? 1 : 0.86); x.globalAlpha = (1 - k) * h.s; x.drawImage(shield(h.col), -r, -r, r * 2, r * 2); x.restore(); }
      for (const p of this.parts) {
        const k = p.t / p.life;
        if (p.kind === 'glow') { const r = Math.max(0.5, lerp(p.s0, p.s1 === undefined ? 0 : p.s1, k)); x.globalAlpha = (p.a || 1) * (1 - k * k); x.drawImage(glow(p.col), p.x - r, p.y - r, r * 2, r * 2); } else if (p.kind === 'spark') { x.globalAlpha = 1 - k; x.strokeStyle = p.col; x.lineWidth = p.s0; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045); x.stroke(); }
      }
      for (const s of this.shots) {
        if (s.t < 0) continue; x.save(); x.translate(s.x, s.y); x.rotate(s.a || 0); x.globalAlpha = 1; const g = glow(s.col), w = s.w;
        if (s.kind === 'bolt') { x.drawImage(g, -w * 9, -w * 1.7, w * 12, w * 3.4); x.drawImage(glow('#ffffff'), -w * 5, -w * 0.6, w * 7, w * 1.2); } else if (s.kind === 'rail') { x.drawImage(g, -w * 40, -w * 1.6, w * 46, w * 3.2); x.drawImage(glow('#ffffff'), -w * 30, -w * 0.5, w * 34, w); } else if (s.kind === 'shell') { x.drawImage(g, -w * 3.4, -w * 3.4, w * 6.8, w * 6.8); x.drawImage(glow('#ffffff'), -w * 1.3, -w * 1.3, w * 2.6, w * 2.6); } else if (s.kind === 'blob') { const q = w * (1.6 + Math.sin(t * 40) * 0.25); x.drawImage(g, -q * 2, -q, q * 3, q * 2); x.drawImage(g, -q, -q, q * 2, q * 2); } else { x.drawImage(g, -w * 5, -w * 1.6, w * 7, w * 3.2); x.globalCompositeOperation = 'source-over'; x.fillStyle = '#e8edf5'; x.fillRect(-w * 1.1, -w * 0.32, w * 2.1, w * 0.64); }
        x.restore();
      }
      for (const b of this.beams) {
        const m = this.muzzle(b.F, 0), c = this.core(b.T), ex = c.x + b.ox, ey = c.y + b.oy, k = b.t / b.d, a = Math.atan2(ey - m.y, ex - m.x), l = Math.hypot(ex - m.x, ey - m.y) * Math.min(1, b.t / 0.07), w = b.w * (k < 0.75 ? 1 : (1 - k) * 4) * (0.9 + Math.sin(t * 70) * 0.1);
        x.save(); x.translate(m.x, m.y); x.rotate(a);
        for (const [f, col, al] of [[3.6, b.col, 0.22], [1.8, b.col, 0.5], [0.95, b.col, 0.9], [0.42, '#ffffff', 1]]) { x.globalAlpha = al; x.fillStyle = col; x.fillRect(0, -w * f / 2, l, w * f); }
        x.globalAlpha = 1; for (const [px, r] of [[0, w * 3], [l, w * 3.6]]) x.drawImage(glow(b.col), px - r, -r, r * 2, r * 2); x.restore();
      }
      for (const r of this.rings) { const k = r.t / r.d, q = r.r * (1 - (1 - k) ** 3); x.globalAlpha = (1 - k) * 0.85; x.strokeStyle = r.col; x.lineWidth = r.w * (1 - k) + 0.5; x.beginPath(); x.ellipse(r.x, r.y, q, q * 0.72, -0.15, 0, TAU); x.stroke(); }
      x.globalCompositeOperation = 'source-over'; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (const s of this.texts) { const k = s.t / s.d, p = k < 0.12 ? 0.6 + k / 0.12 * 0.65 : 1.25 - Math.min(0.25, (k - 0.12) * 2.5); x.save(); x.translate(clamp(s.x, 110, W - 110), s.y - k * 34); x.scale(p, p); x.globalAlpha = k > 0.65 ? (1 - k) / 0.35 : 1; x.font = `700 ${s.size}px "Chakra Petch", sans-serif`; x.lineWidth = 7; x.lineJoin = 'round'; x.strokeStyle = 'rgba(4,6,14,.85)'; x.strokeText(s.s, 0, 0); x.fillStyle = s.col; x.fillText(s.s, 0, 0); x.restore(); }
      x.setTransform(u, 0, 0, u, 0, 0); x.globalAlpha = 1;
      if (!this.vig || this.vigH !== H) { this.vigH = H; const g = x.createRadialGradient(W / 2, H * 0.52, H * 0.45, W / 2, H * 0.52, W * 0.66); g.addColorStop(0, 'rgba(2,3,9,0)'); g.addColorStop(1, 'rgba(2,3,9,.72)'); this.vig = g; }
      x.fillStyle = this.vig; x.fillRect(0, 0, W, H);
      if (this.flash > 0.01) { const f = this.core(this.focus || this.right[0]), r = W * 0.62; x.globalCompositeOperation = 'lighter'; x.globalAlpha = Math.min(1, this.flash * 1.5); x.drawImage(glow('#ffd9a0'), f.x - r, f.y - r, r * 2, r * 2); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; }
    }
  }
  window.Battle = { create: (cv, o) => new Scene(cv, o) };
})();
