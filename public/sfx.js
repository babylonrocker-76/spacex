// Effetti sonori sintetizzati in tempo reale con Web Audio: nessun file audio, tutti suoni originali.
// Volume e accensione separati dalla musica, salvati nel browser.
(function () {
  let ac = null, master = null, verbIn = null, noiseB = null;
  let vol = 0.7, on = true;
  try {
    const v = parseFloat(localStorage.getItem('dp-sfx-vol')); if (!isNaN(v)) vol = v;
    on = localStorage.getItem('dp-sfx') !== '0';
  } catch (e) { /* ignora */ }

  function ctx() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
      master = ac.createGain(); master.gain.value = vol;
      master.connect(comp); comp.connect(ac.destination);
      const conv = ac.createConvolver();
      const len = ac.sampleRate * 1.8, buf = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
      conv.buffer = buf;
      verbIn = ac.createGain(); verbIn.gain.value = 0.3;
      verbIn.connect(conv); conv.connect(master);
      noiseB = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  const out = wet => { const g = ac.createGain(); g.connect(master); if (wet) g.connect(verbIn); return g; };

  // un tono con inviluppo; f2 = frequenza finale (glissando)
  function tone({ type = 'sine', f, f2, t = 0, dur = 0.3, a = 0.2, att = 0.005, wet = false, det = 0, lp }) {
    const t0 = ac.currentTime + t;
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t0); o.detune.value = det;
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(a, t0 + att); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = o;
    if (lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); node = f; }
    node.connect(g); g.connect(out(wet));
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  // rumore filtrato; freq2 = frequenza finale del filtro
  function noise({ t = 0, dur = 0.3, a = 0.3, type = 'lowpass', freq = 1000, freq2, Q = 1, att = 0.003, wet = false, curve = 2 }) {
    const t0 = ac.currentTime + t;
    const s = ac.createBufferSource(); s.buffer = noiseB; s.loop = true;
    const f = ac.createBiquadFilter(); f.type = type; f.Q.value = Q; f.frequency.setValueAtTime(freq, t0);
    if (freq2) f.frequency.exponentialRampToValueAtTime(freq2, t0 + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(a, t0 + att);
    g.gain.setTargetAtTime(0.0001, t0 + att, dur / (curve * 2));
    s.connect(f); f.connect(g); g.connect(out(wet));
    s.start(t0, Math.random()); s.stop(t0 + dur + 0.1);
  }
  const PENTA = [1047, 1175, 1319, 1568, 1760, 2093, 2349, 2637];

  const SOUNDS = {
    // dado che rotola: un clic secco
    tick() { tone({ type: 'square', f: 900 + Math.random() * 600, dur: 0.035, a: 0.05 }); noise({ dur: 0.03, a: 0.06, type: 'highpass', freq: 3000 }); },
    // dado che si ferma sul tavolo
    land() { tone({ f: 220, f2: 70, dur: 0.16, a: 0.35 }); noise({ dur: 0.06, a: 0.15, type: 'bandpass', freq: 1800, Q: 2 }); },
    // carica prima dello scontro
    charge() { tone({ type: 'sawtooth', f: 90, f2: 420, dur: 0.7, a: 0.08, att: 0.3, lp: 1400 }); noise({ dur: 0.7, a: 0.08, type: 'bandpass', freq: 300, freq2: 2500, Q: 3, att: 0.4 }); },
    // raggio laser dell'attacco
    shot() {
      tone({ type: 'sawtooth', f: 2200, f2: 180, dur: 0.32, a: 0.13, lp: 4000 });
      tone({ type: 'square', f: 1600, f2: 120, dur: 0.28, a: 0.05, det: 15 });
      noise({ dur: 0.2, a: 0.08, type: 'highpass', freq: 2500 });
    },
    // arrivo delle flotte: salto che rallenta
    warp() { noise({ dur: 1.1, a: 0.28, type: 'bandpass', freq: 3200, freq2: 160, Q: 1.6, att: 0.08, wet: true }); tone({ type: 'sawtooth', f: 520, f2: 55, dur: 0.9, a: 0.09, lp: 1200, wet: true }); tone({ f: 70, f2: 38, t: 0.5, dur: 0.7, a: 0.35 }); },
    // lancio di missili
    missile() { noise({ dur: 0.55, a: 0.2, type: 'bandpass', freq: 500, freq2: 2600, Q: 1.2, att: 0.03 }); tone({ type: 'sawtooth', f: 140, f2: 420, dur: 0.4, a: 0.05, lp: 900 }); },
    // cannone pesante
    cannon() { tone({ f: 190, f2: 42, dur: 0.3, a: 0.4 }); noise({ dur: 0.16, a: 0.3, freq: 2400, freq2: 400 }); tone({ type: 'square', f: 900, f2: 140, dur: 0.12, a: 0.05, lp: 2500 }); },
    // cannone a rotaia: schiocco metallico
    rail() { noise({ dur: 0.09, a: 0.3, type: 'highpass', freq: 3500 }); tone({ type: 'sawtooth', f: 3200, f2: 90, dur: 0.22, a: 0.12, lp: 5000 }); tone({ type: 'triangle', f: 1900, dur: 0.5, a: 0.04, wet: true }); },
    // superlaser
    mega() { tone({ type: 'sawtooth', f: 110, f2: 82, dur: 0.85, a: 0.2, lp: 1800, wet: true }); tone({ type: 'square', f: 660, f2: 520, dur: 0.75, a: 0.05, det: 12, lp: 3000 }); noise({ dur: 0.8, a: 0.22, type: 'bandpass', freq: 1600, freq2: 700, Q: 0.8, wet: true }); tone({ f: 55, dur: 0.9, a: 0.4 }); },
    // armi organiche degli alieni
    acid() { tone({ f: 300, f2: 900, dur: 0.12, a: 0.12 }); noise({ dur: 0.3, a: 0.16, type: 'bandpass', freq: 900, freq2: 250, Q: 5 }); },
    // colpo a segno
    hit() {
      noise({ dur: 0.35, a: 0.45, freq: 1600, freq2: 300 });
      tone({ f: 150, f2: 45, dur: 0.32, a: 0.5 });
      tone({ type: 'triangle', f: 640, dur: 0.45, a: 0.06, wet: true }); tone({ type: 'triangle', f: 957, dur: 0.35, a: 0.04, wet: true });
    },
    // esplosione: bersaglio distrutto
    boom() {
      noise({ dur: 1.6, a: 0.7, freq: 1200, freq2: 90, wet: true, curve: 1.5 });
      tone({ f: 110, f2: 28, dur: 1.2, a: 0.7 });
      for (let i = 0; i < 6; i++) noise({ t: 0.12 + i * 0.11 + Math.random() * 0.06, dur: 0.08, a: 0.18, type: 'bandpass', freq: 800 + Math.random() * 1600, Q: 3 });
    },
    // colpo critico: stilettata che sale
    crit() {
      tone({ type: 'sawtooth', f: 330, f2: 1320, dur: 0.22, a: 0.08, lp: 3000 });
      [1319, 1760, 2637].forEach((f, i) => tone({ type: 'triangle', f, t: 0.18 + i * 0.07, dur: 0.6, a: 0.09, wet: true }));
    },
    // manovra evasiva: fruscio che passa
    evade() { noise({ dur: 0.45, a: 0.25, type: 'bandpass', freq: 400, freq2: 4000, Q: 4, att: 0.12 }); tone({ f: 300, f2: 900, dur: 0.3, a: 0.05 }); },
    // vittoria: fanfara breve
    win() {
      const N = [523, 659, 784];
      N.forEach((f, i) => { tone({ type: 'sawtooth', f, t: i * 0.12, dur: 0.35, a: 0.07, lp: 2600 }); tone({ type: 'triangle', f, t: i * 0.12, dur: 0.35, a: 0.06 }); });
      [523, 659, 784, 1047].forEach(f => { tone({ type: 'sawtooth', f, t: 0.38, dur: 1.4, a: 0.05, att: 0.03, lp: 2200, wet: true }); tone({ type: 'sawtooth', f, t: 0.38, dur: 1.4, a: 0.035, det: 9, lp: 2200 }); });
      tone({ f: 131, t: 0.38, dur: 1.2, a: 0.25 });
      noise({ t: 0.38, dur: 0.8, a: 0.06, type: 'highpass', freq: 6000, wet: true });
    },
    // sconfitta: discesa minore
    lose() {
      [392, 311, 262, 196].forEach((f, i) => tone({ type: 'sawtooth', f, t: i * 0.22, dur: 0.6, a: 0.07, lp: 1100, wet: true }));
      tone({ f: 65, t: 0.66, dur: 1.4, a: 0.3 });
    },
    // bottino di risorse: pioggia di monete
    coins() {
      for (let i = 0; i < 9; i++) {
        const f = PENTA[Math.floor(Math.random() * PENTA.length)], t = i * 0.06 + Math.random() * 0.03;
        tone({ f, t, dur: 0.4, a: 0.08, wet: true }); tone({ f: f * 2.76, t, dur: 0.15, a: 0.02 });
        noise({ t, dur: 0.04, a: 0.05, type: 'highpass', freq: 5000 });
      }
    },
    // carta pescata: fruscio e due note
    card() {
      noise({ dur: 0.22, a: 0.2, type: 'bandpass', freq: 1500, freq2: 6000, Q: 1.5, att: 0.04 });
      tone({ type: 'triangle', f: 1175, t: 0.12, dur: 0.5, a: 0.08, wet: true }); tone({ type: 'triangle', f: 1760, t: 0.22, dur: 0.7, a: 0.08, wet: true });
    },
    // carta speciale o tecnologia aliena: arpeggio magico
    special() {
      [784, 988, 1175, 1568, 1976, 2349, 3136].forEach((f, i) => tone({ type: 'sine', f, t: i * 0.06, dur: 1, a: 0.07, wet: true }));
      [392, 494, 587].forEach(f => tone({ type: 'sawtooth', f, t: 0.1, dur: 1.6, a: 0.03, att: 0.4, lp: 1500, wet: true }));
    },
    // punti dominio
    pts() { tone({ type: 'square', f: 988, dur: 0.1, a: 0.05, lp: 3000 }); tone({ type: 'square', f: 1319, t: 0.09, dur: 0.25, a: 0.05, lp: 3000 }); },
    // risorse in arrivo a inizio turno
    income() { tone({ f: 880, dur: 0.18, a: 0.06, wet: true }); tone({ f: 1319, t: 0.08, dur: 0.3, a: 0.06, wet: true }); },
    // inizio del tuo turno
    turn() { [659, 988].forEach((f, i) => { tone({ f, t: i * 0.14, dur: 0.9, a: 0.09, wet: true }); tone({ f: f * 2, t: i * 0.14, dur: 0.3, a: 0.02 }); }); },
  };

  function play(kind) {
    if (!on || !vol || !SOUNDS[kind]) return;
    try { ctx(); SOUNDS[kind](); } catch (e) { /* audio non disponibile */ }
  }
  function setVolume(v) {
    vol = v;
    try { localStorage.setItem('dp-sfx-vol', String(v)); } catch (e) { /* ignora */ }
    if (master) master.gain.setTargetAtTime(v, ac.currentTime, 0.05);
  }
  function setOn(v) { on = v; try { localStorage.setItem('dp-sfx', v ? '1' : '0'); } catch (e) { /* ignora */ } }
  window.Sfx = { play, setVolume, setOn, get on() { return on; }, get volume() { return vol; } };
})();
