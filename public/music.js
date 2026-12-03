// Musica ambient spaziale generata in tempo reale con Web Audio: nessun file audio, composizione originale.
(function () {
  let ac = null, master = null, amb = null, bat = null, verb = null, timers = [], playing = false;
  let vol = 0.5;
  try { const v = parseFloat(localStorage.getItem('dp-vol')); if (!isNaN(v)) vol = v; } catch (e) { /* ignora */ }

  const midi = n => 440 * 2 ** ((n - 69) / 12);
  // progressione lenta: La minore 9, Fa maggiore 7, Do maggiore 7 (add9), Mi minore 7
  const CHORDS = [[45, 57, 60, 64, 71], [41, 53, 57, 60, 64], [48, 55, 59, 62, 64], [40, 52, 55, 59, 62]];
  const BELLS = [69, 72, 74, 76, 79, 81, 84, 86, 88]; // pentatonica di La minore, registro alto
  const CHORD_SEC = 14;

  function impulse(sec, decay) {
    const len = ac.sampleRate * sec, buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay; }
    return buf;
  }

  function setup() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0;
    master.connect(ac.destination);
    amb = ac.createGain(); amb.connect(master);
    bat = ac.createGain(); bat.gain.value = 0; bat.connect(master);
    verb = ac.createConvolver(); verb.buffer = impulse(6, 2.5);
    const wet = ac.createGain(); wet.gain.value = 0.7;
    verb.connect(wet); wet.connect(amb);
  }

  function pad(notes, t0, dur) {
    const filt = ac.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = 0.7;
    filt.frequency.setValueAtTime(400, t0); filt.frequency.linearRampToValueAtTime(1100, t0 + dur * 0.5); filt.frequency.linearRampToValueAtTime(500, t0 + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.09, t0 + dur * 0.35); g.gain.linearRampToValueAtTime(0.0001, t0 + dur + 3);
    filt.connect(g); g.connect(verb); g.connect(amb);
    for (const n of notes) for (const det of [-7, 6]) {
      const o = ac.createOscillator(); o.type = n < 50 ? 'triangle' : 'sawtooth';
      o.frequency.value = midi(n); o.detune.value = det;
      const og = ac.createGain(); og.gain.value = n < 50 ? 0.5 : 0.12;
      o.connect(og); og.connect(filt);
      o.start(t0); o.stop(t0 + dur + 3.5);
    }
  }

  function bell(t0) {
    const n = BELLS[Math.floor(Math.random() * BELLS.length)];
    for (const [mul, amp] of [[1, 0.06], [2.76, 0.015], [5.4, 0.006]]) {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = midi(n) * mul;
      const g = ac.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(amp, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 4);
      o.connect(g); g.connect(verb);
      o.start(t0); o.stop(t0 + 4.2);
    }
  }

  function wind() {
    const len = ac.sampleRate * 4, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 6; bp.frequency.value = 500;
    const lfo = ac.createOscillator(); lfo.frequency.value = 0.03; const lg = ac.createGain(); lg.gain.value = 350;
    lfo.connect(lg); lg.connect(bp.frequency); lfo.start();
    const g = ac.createGain(); g.gain.value = 0.025;
    src.connect(bp); bp.connect(g); g.connect(amb); src.start();
    return [src, lfo];
  }

  let windNodes = null, chordIdx = 0, nextChord = 0;
  function schedule() {
    const now = ac.currentTime;
    while (nextChord < now + 4) {
      pad(CHORDS[chordIdx % CHORDS.length], nextChord, CHORD_SEC);
      chordIdx++; nextChord += CHORD_SEC;
    }
    if (Math.random() < 0.55) bell(now + Math.random() * 2);
  }


  // ---- musica di battaglia: ritmo serrato in Re minore, parte durante gli scontri ----
  const BPM = 138, STEP = 60 / BPM / 2;
  const BARS = [[38, [0, 3, 7]], [34, [0, 4, 7]], [36, [0, 4, 7]], [33, [0, 4, 7]]];
  const KICK = [1, 0, 0, 1, 1, 0, 1, 0], SNARE = [0, 0, 1, 0, 0, 0, 1, 0], BASS = [0, 0, 12, 0, 0, 7, 0, 12];
  let battleOn = false, bTimer = null, bStep = 0, bNext = 0, bNoise = null;
  function bnoise() {
    if (!bNoise) { bNoise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = bNoise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    return bNoise;
  }
  function env(node, t, a, dur) { const g = ac.createGain(); g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); node.connect(g); g.connect(bat); return g; }
  function hitNoise(t, type, freq, a, dur) {
    const s = ac.createBufferSource(); s.buffer = bnoise();
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; s.connect(f);
    env(f, t, a, dur); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  function osc(t, type, freq, a, dur, lp, f2) {
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    let n = o; if (lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); n = f; }
    env(n, t, a, dur); o.start(t); o.stop(t + dur + 0.02);
  }
  function bStepPlay(t, i) {
    const bar = Math.floor(i / 8) % BARS.length, s = i % 8, [root, tri] = BARS[bar];
    if (KICK[s]) osc(t, 'sine', 150, 0.55, 0.28, 0, 42);
    if (SNARE[s]) { hitNoise(t, 'bandpass', 1900, 0.28, 0.16); osc(t, 'triangle', 210, 0.12, 0.08); }
    hitNoise(t, 'highpass', 7500, s % 2 ? 0.07 : 0.035, 0.04);
    osc(t, 'sawtooth', midi(root + BASS[s]), 0.16, STEP * 0.9, 650);
    if (s === 0) for (const iv of tri) { osc(t, 'sawtooth', midi(root + 24 + iv), 0.05, STEP * 3.2, 2000); osc(t, 'square', midi(root + 24 + iv) * 1.004, 0.02, STEP * 3.2, 1600); }
    if (bar === 3 && s >= 4) osc(t, 'square', midi(root + 36 + [0, 4, 7, 12][s - 4]), 0.035, STEP * 0.8, 3000);
  }
  function bSched() {
    while (bNext < ac.currentTime + 0.25) { bStepPlay(bNext, bStep++); bNext += STEP; }
  }
  function battle(v) {
    if (!ac || !playing || v === battleOn) return;
    battleOn = v;
    const t = ac.currentTime;
    for (const [g, to] of [[amb, v ? 0.12 : 1], [bat, v ? 0.75 : 0]]) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(to, t + (v ? 0.6 : 2.2)); }
    if (v) { bStep = 0; bNext = t + 0.05; bSched(); clearInterval(bTimer); bTimer = setInterval(bSched, 60); }
    else { const my = bTimer; setTimeout(() => { if (!battleOn) clearInterval(my); }, 2400); }
  }

  function start() {
    if (!ac) setup();
    ac.resume();
    if (playing) return;
    playing = true;
    nextChord = ac.currentTime + 0.1;
    master.gain.cancelScheduledValues(ac.currentTime);
    master.gain.linearRampToValueAtTime(vol * 0.9, ac.currentTime + 3);
    windNodes = wind();
    schedule();
    timers.push(setInterval(schedule, 2000));
  }
  function stop() {
    if (!playing) return;
    battle(false);
    playing = false;
    timers.forEach(clearInterval); timers = [];
    master.gain.cancelScheduledValues(ac.currentTime);
    master.gain.setValueAtTime(master.gain.value, ac.currentTime);
    master.gain.linearRampToValueAtTime(0, ac.currentTime + 1.5);
    if (windNodes) { const w = windNodes; setTimeout(() => w.forEach(n => n.stop()), 1600); windNodes = null; }
  }
  function setVolume(v) {
    vol = v;
    try { localStorage.setItem('dp-vol', String(v)); } catch (e) { /* ignora */ }
    if (ac && playing) master.gain.setTargetAtTime(v * 0.9, ac.currentTime, 0.2);
  }
  window.Music = { start, stop, setVolume, battle, get playing() { return playing; }, get volume() { return vol; } };
})();
