// Motore di gioco lato server: stato autoritativo, azioni, IA, alieni.
const D = require('../shared/data.js');
const R = require('../shared/rules.js');
const { key, dist, neighbors } = D;

const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const weighted = obj => { const e = Object.entries(obj); let t = e.reduce((s, [, w]) => s + w, 0) * Math.random(); for (const [k, w] of e) { if ((t -= w) <= 0) return k; } return e[0][0]; };
const hasMod = (u, id) => !!(u && u.mods && u.mods.includes(id));
const modFx = (u, k) => ((u && u.mods) || []).reduce((t, id) => t + (D.SPECIALS[id].fx[k] || 0), 0) + ((u && u.up) || []).reduce((t, id) => t + (D.UPGRADES[id].fx[k] || 0), 0);

// ---------- diplomazia ----------
const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
function relOf(g, a, b) {
  if (a === b) return 'self';
  if (a === null || a === undefined || b === null || b === undefined || a < 0 || b < 0) return 'neutral';
  const r = (g.dip || {})[pairKey(a, b)];
  return r ? r.st : 'neutral';
}
// t è un bersaglio lecito per s? (gli alieni sempre; tregua e alleanza proteggono)
function foe(g, s, t) {
  if (t === s || t === null || t === undefined) return false;
  if (t < 0 || s < 0) return true;
  const r = relOf(g, s, t);
  return r !== 'truce' && r !== 'alliance';
}
const allied = (g, a, b) => a === b || relOf(g, a, b) === 'alliance';
function setRel(g, a, b, st, until) {
  g.dip = g.dip || {};
  if (st === 'neutral') delete g.dip[pairKey(a, b)];
  else g.dip[pairKey(a, b)] = { st, since: g.turn, until: until || null };
}
const resVal = r => Object.entries(r || {}).reduce((t, [k, v]) => t + (D.RES_VALUE[k] || 0) * v, 0);
function cleanRes(r) {
  const o = {};
  for (const k of D.TRADE_RES) { const v = Math.floor(+((r || {})[k]) || 0); if (v > 0) o[k] = Math.min(v, 9999); }
  return o;
}
const resText = r => Object.entries(r || {}).map(([k, v]) => `${v} ${D.RES_NAME[k].toLowerCase()}`).join(', ');
function offerText(o) {
  if (o.kind === 'truce') return `tregua di ${D.TRUCE_TURNS} turni`;
  if (o.kind === 'alliance') return 'alleanza';
  const gv = resText(o.give), gt = resText(o.get);
  if (gv && gt) return `scambio di ${gv} in cambio di ${gt}`;
  if (gv) return `tributo di ${gv}`;
  return `richiesta di ${gt}`;
}
function military(g, s) { return g.units.filter(u => u.s === s && u.atk > 0).reduce((t, u) => t + u.atk * 2 + u.hp / 2, 0); }
function notify(g, s, title, text, extra) { return pushEvent(g, s, Object.assign({ type: 'dip', title, text }, extra || {})); }

function diplo(g, s, a) {
  if (g.phase !== 'play') return 'La partita non è in corso.';
  const pl = g.players[s];
  if (!pl || !pl.alive) return 'La tua fazione è fuori dalla partita.';
  g.offers = g.offers || [];
  const me = g.seats[s].name;
  if (a.type === 'dipPropose') {
    const t = +a.to;
    if (!(t >= 0 && t < g.players.length) || t === s || !g.players[t].alive) return 'Fazione non valida.';
    const kind = a.kind, rel = relOf(g, s, t);
    if (!['truce', 'alliance', 'trade'].includes(kind)) return 'Proposta non valida.';
    if (kind === 'truce' && rel !== 'neutral') return rel === 'truce' ? 'Avete già una tregua in corso.' : 'Siete già alleati.';
    if (kind === 'alliance' && rel === 'alliance') return 'Siete già alleati.';
    if (g.offers.filter(o => o.from === s).length >= 4) return 'Hai già 4 proposte in attesa: aspetta le risposte.';
    if (g.offers.some(o => o.from === s && o.to === t && o.kind === kind && kind !== 'trade')) return 'Hai già fatto questa proposta: aspetta la risposta.';
    const give = kind === 'trade' ? cleanRes(a.give) : {}, get = kind === 'trade' ? cleanRes(a.get) : {};
    if (kind === 'trade' && !Object.keys(give).length && !Object.keys(get).length) return 'Indica cosa offri e cosa chiedi.';
    if (!R.canAfford(pl.res, give)) return 'Non hai le risorse che offri.';
    const o = { id: (g.offerSeq = (g.offerSeq || 0) + 1), from: s, to: t, kind, give, get, turn: g.turn, exp: g.turn + D.OFFER_TURNS };
    g.offers.push(o);
    log(g, `${me} propone a ${g.seats[t].name}: ${offerText(o)}.`, s);
    if (g.seats[t].ai) aiAnswer(g, o);
    else notify(g, t, 'Proposta diplomatica', `${me} (${D.FACTIONS[g.seats[s].fid].name}) ti propone: ${offerText(o)}.`, { offer: o.id, from: s });
    return null;
  }
  if (a.type === 'dipAnswer') {
    const o = g.offers.find(x => x.id === +a.id && x.to === s);
    if (!o) return 'La proposta non è più valida.';
    return resolveOffer(g, o, !!a.yes);
  }
  if (a.type === 'dipCancel') {
    const o = g.offers.find(x => x.id === +a.id && x.from === s);
    if (!o) return 'Proposta non trovata.';
    g.offers = g.offers.filter(x => x !== o);
    return null;
  }
  if (a.type === 'dipBreak') {
    const t = +a.to;
    if (relOf(g, s, t) !== 'alliance') return 'Non siete alleati.';
    setRel(g, s, t, 'truce', g.turn + D.BREAK_TRUCE);
    log(g, `${me} rompe l'alleanza con ${g.seats[t].name}: per ${D.BREAK_TRUCE} turni resta una tregua.`, s);
    notify(g, t, 'Alleanza rotta', `${me} ha rotto l'alleanza. Per ${D.BREAK_TRUCE} turni resta una tregua, poi potrà attaccarti.`);
    return null;
  }
  return 'Azione diplomatica sconosciuta.';
}
function resolveOffer(g, o, yes, why) {
  const A = g.seats[o.from].name, B = g.seats[o.to].name;
  if (!yes) {
    g.offers = g.offers.filter(x => x !== o);
    log(g, `${B} rifiuta la proposta di ${A} (${offerText(o)}).`, o.to);
    notify(g, o.from, 'Proposta rifiutata', `${B} ha rifiutato: ${offerText(o)}.${why ? ' ' + why : ''}`);
    return null;
  }
  const pa = g.players[o.from], pb = g.players[o.to];
  if (o.kind === 'trade') {
    if (!R.canAfford(pa.res, o.give)) { g.offers = g.offers.filter(x => x !== o); return `${A} non ha più le risorse offerte: la proposta è annullata.`; }
    if (!R.canAfford(pb.res, o.get)) return 'Non hai le risorse richieste.';
    for (const [k, v] of Object.entries(o.give)) { pa.res[k] -= v; pb.res[k] += v; }
    for (const [k, v] of Object.entries(o.get)) { pb.res[k] -= v; pa.res[k] += v; }
  } else if (o.kind === 'truce') setRel(g, o.from, o.to, 'truce', g.turn + D.TRUCE_TURNS);
  else setRel(g, o.from, o.to, 'alliance');
  g.offers = g.offers.filter(x => x !== o && !(o.kind !== 'trade' && x.kind !== 'trade' && pairKey(x.from, x.to) === pairKey(o.from, o.to)));
  log(g, `${B} accetta la proposta di ${A}: ${offerText(o)}.`, o.to);
  notify(g, o.from, 'Proposta accettata', `${B} ha accettato: ${offerText(o)}.`);
  return null;
}

// l'IA valuta una proposta: [accetta, motivo del rifiuto]
function aiWants(g, ai, o) {
  const seat = g.seats[ai], st = seat.style || 'balanced', df = seat.diff || 'normal';
  const myMil = military(g, ai) + 1, hisMil = military(g, o.from);
  const myScore = score(g, ai) + 1, hisScore = score(g, o.from);
  const r = Math.random();
  const smart = df !== 'easy', memo = g.players[ai].dipMemo = g.players[ai].dipMemo || {}, m = memo[o.from] = memo[o.from] || {};
  if (o.kind === 'trade') {
    const pay = resVal(o.get), gain = resVal(o.give);
    if (!R.canAfford(g.players[ai].res, o.get)) return [false, 'Non ha abbastanza risorse.'];
    if (!pay) return [true];
    if (!gain) {
      if (smart && g.turn < (m.tribute || 0)) return [false, 'Ha già pagato un tributo di recente.'];
      const ok = hisMil > myMil * (st === 'conquer' ? 2.2 : 1.5) && pay <= 40 + g.turn;
      if (ok) m.tribute = g.turn + 10;
      return [ok, 'Non si lascia intimidire.'];
    }
    let th = st === 'trade' ? 0.95 : st === 'conquer' ? 1.3 : 1.12;
    th += df === 'hard' ? 0.1 : df === 'easy' ? -0.15 : 0;
    if (allied(g, ai, o.from)) th -= 0.1;
    return [gain >= pay * th, 'Lo scambio non le conviene.'];
  }
  const bonus = { trade: 0.3, science: 0.2, expand: 0.1, balanced: 0, conquer: -0.35 }[st] || 0;
  const dfb = df === 'easy' ? 0.25 : df === 'hard' ? -0.15 : 0;
  if (smart) {
    // normale e difficile: niente insistenza, niente pace con chi sta per vincere o con chi stanno battendo
    if (g.turn < (m.no || 0)) return [false, 'Ha già risposto di no: non cambierà idea per qualche turno.'];
    const no = why => { m.no = g.turn + 5; return [false, why]; };
    const annihil = g.opts && g.opts.victory === 'annihil';
    if (!annihil && hisScore > D.WIN_SCORE * 0.6 && hisScore >= myScore) return no('Sei troppo vicino alla vittoria: preferisce fermarti.');
    if (Object.values(g.hexes).some(h => h.obj && h.obj.col && h.obj.owner === o.from && h.obj.col.inv && h.obj.col.inv.s === ai)) return no('Le sue truppe stanno già combattendo su una tua colonia.');
    if (o.kind === 'truce' && g.turn < (m.truce || 0)) return no('Vi siete appena accordati: un\'altra tregua così presto non le interessa.');
    if (o.kind === 'truce' && df === 'hard' && g.turn > 8 && myMil > hisMil * 1.3) return no('Si sente più forte: non ha motivo di fermarsi.');
    if (o.kind === 'alliance' && closesGame(g, ai, o.from)) return no('L\'alleanza chiuderebbe la partita: vuole vincere da sola.');
    const [ok, why] = aiMood();
    if (!ok) return no(why);
    if (o.kind === 'truce') m.truce = g.turn + D.TRUCE_TURNS + 8;
    return [true];
  }
  return aiMood();
  function aiMood() {
    if (o.kind === 'truce') {
      const p = 0.45 + bonus + dfb + (hisMil > myMil * 1.2 ? 0.25 : hisMil < myMil * 0.6 ? -0.2 : 0) + (hisScore > myScore * 1.4 ? -0.2 : 0);
      return [r < p, 'Per ora preferisce tenersi le mani libere.'];
    }
    const rel = (g.dip || {})[pairKey(ai, o.from)];
    if (!rel || rel.st !== 'truce' || g.turn - rel.since < 2) return [false, 'Prima di un\'alleanza vuole una tregua di almeno 2 turni.'];
    const p = 0.35 + bonus + dfb + (hisScore > myScore * 1.3 ? -0.4 : 0);
    return [r < p, 'Non si fida abbastanza per un\'alleanza.'];
  }
}
// annientamento: con questa alleanza sarebbero tutti alleati e la partita finirebbe
function closesGame(g, a, b) {
  if (!g.opts || g.opts.victory !== 'annihil') return false;
  const alive = g.players.map((p, i) => i).filter(i => g.players[i].alive);
  return alive.every(x => alive.every(y => allied(g, x, y) || pairKey(x, y) === pairKey(a, b)));
}
function aiAnswer(g, o) {
  const [ok, why] = aiWants(g, o.to, o);
  resolveOffer(g, o, ok, ok ? '' : why);
}
// l'IA prende l'iniziativa: tregue quando è in difficoltà, scambi, alleanze
function aiDiplomacy(g, s) {
  const pl = g.players[s], seat = g.seats[s], st = seat.style || 'balanced';
  if (g.turn - (pl.lastDip || -9) < 4 || g.turn < 5) return;
  const others = g.players.map((p, i) => i).filter(i => i !== s && g.players[i].alive);
  const propose = (to, kind, give, get) => { pl.lastDip = g.turn; return diplo(g, s, { type: 'dipPropose', to, kind, give, get }); };
  // colpita di recente da qualcuno più forte: chiede una tregua
  for (const t of others) {
    const hit = (pl.hitBy || {})[t];
    if (hit && g.turn - hit <= 2 && relOf(g, s, t) === 'neutral' && st !== 'conquer' && military(g, t) > military(g, s) * 1.1) return propose(t, 'truce');
  }
  // tregua lunga: propone un'alleanza
  for (const t of others) {
    const r = (g.dip || {})[pairKey(s, t)];
    if (r && r.st === 'truce' && g.turn - r.since >= 4 && st !== 'conquer' && (seat.diff === 'easy' || !closesGame(g, s, t)) && Math.random() < (st === 'trade' ? 0.5 : 0.2)) return propose(t, 'alliance');
  }
  // scambio: offre ciò che abbonda per ciò che manca
  if (st === 'trade' || Math.random() < 0.25) {
    const net = playerTotals(g, s).net;
    const rich = D.TRADE_RES.filter(k => pl.res[k] > 120).sort((a, b) => pl.res[b] - pl.res[a])[0];
    const poor = D.TRADE_RES.filter(k => k !== rich && (net[k] < 0 || pl.res[k] < 15)).sort((a, b) => net[a] - net[b])[0];
    const t = others.filter(i => foe(g, s, i) === false || st === 'trade' || Math.random() < 0.5).sort(() => Math.random() - 0.5)[0];
    if (rich && poor && t !== undefined && !g.offers.some(o => o.from === s)) {
      const giveN = 30, getN = Math.max(5, Math.round(giveN * D.RES_VALUE[rich] / D.RES_VALUE[poor] * 0.8));
      return propose(t, 'trade', { [rich]: giveN }, { [poor]: getN });
    }
  }
  // una tregua con chi non ha accordi, ogni tanto
  if (st !== 'conquer' && Math.random() < (seat.diff === 'hard' ? 0.05 : 0.12)) {
    const t = others.filter(i => relOf(g, s, i) === 'neutral')[0];
    if (t !== undefined) return propose(t, 'truce');
  }
}

// ---------- eventi galattici ----------
const gevOn = (g, id) => (g.gev || []).find(e => e.id === id && e.start <= g.turn && e.end >= g.turn);
function inStorm(g, u) { const e = gevOn(g, 'ion'); return e && dist(u, e) <= e.rad; }
function startGalEvent(g, forced) {
  g.gev = g.gev || [];
  const hexes = Object.values(g.hexes);
  const caps = g.players.map(p => g.hexes[p.capital]);
  const farFromCaps = h => caps.every(c => dist(c, h) >= 3);
  const free = h => !h.obj && !h.neb && !g.units.some(u => u.q === h.q && u.r === h.r);
  const pool = Object.keys(D.GEVENTS).filter(k => !gevOn(g, k) && !(k === 'crisis' && gevOn(g, 'boom')) && !(k === 'boom' && gevOn(g, 'crisis')));
  if (forced && !pool.includes(forced)) return null;
  const id = forced || pick(pool);
  const E0 = D.GEVENTS[id];
  const ev = { id, start: g.turn, end: g.turn + Math.max(0, E0.dur - 1) };
  let where = '';
  if (id === 'ion') {
    const c = pick(hexes.filter(h => farFromCaps(h) && dist(h, { q: 0, r: 0 }) <= g.radius - 2));
    if (!c) return null;
    Object.assign(ev, { q: c.q, r: c.r, rad: 3 });
    where = `La tempesta è centrata su ${placeOf(c)} e si estende per 3 settori.`;
  } else if (id === 'raid') {
    const alive = g.players.map((p, i) => i).filter(i => g.players[i].alive);
    if (!alive.length) return null;
    const v = alive.sort((a, b) => score(g, b) - score(g, a))[0];
    const cols = hexes.filter(h => h.obj && h.obj.owner === v && h.obj.col);
    const col = cols.find(h => key(h.q, h.r) !== g.players[v].capital) || cols[0];
    if (!col) return null;
    const spots = hexes.filter(h => dist(h, col) === 2 && passable(g, h, -1) && !g.units.some(u => u.q === h.q && u.r === h.r) && !(h.obj && h.obj.kind === 'star'));
    const n = Math.min(spots.length, 2 + (g.turn > 40 ? 1 : 0));
    if (!n) return null;
    for (const sp of shuffle(spots).slice(0, n)) addAlien(g, 'umb', sp.q, sp.r);
    Object.assign(ev, { q: col.q, r: col.r, victim: v });
    where = `${n} navi predone puntano sulla colonia di ${g.seats[v].name} su ${col.obj.name}.`;
    report(g, v, `Incursione dei Predoni: ${n} navi nemiche vicino a ${col.obj.name}!`);
  } else if (id === 'relic') {
    const c = pick(hexes.filter(h => free(h) && farFromCaps(h)));
    if (!c) return null;
    c.obj = { kind: 'wreck', name: 'Reliquia dei Precursori', age: 0, alien: true, relic: true };
    Object.assign(ev, { q: c.q, r: c.r });
    where = `La reliquia è alla deriva in ${placeOf(c)}: il primo che la recupera con una nave ottiene il bottino.`;
    for (let i = 0; i < g.players.length; i++) revealAround(g, i, c, 0);
  } else if (id === 'meteor') {
    const spots = shuffle(hexes.filter(h => free(h) && farFromCaps(h))).slice(0, 3);
    if (!spots.length) return null;
    for (const h of spots) { h.obj = { kind: 'asteroids', name: 'Meteore ' + genName(), dens: 2 + rnd(2) }; D.fieldInit(h.obj); }
    where = `Nuovi campi di asteroidi: ${spots.map(h => placeOf(h)).join(', ')}.`;
    ev.spots = spots.map(h => key(h.q, h.r));
  }
  if (E0.dur) g.gev.push(ev);
  g.lastGev = g.turn;
  g.gevHist = (g.gevHist || []).concat([{ id, turn: g.turn, end: ev.end, where }]).slice(-10);
  log(g, `Evento galattico: ${E0.n}. ${where}`.trim());
  g.seats.forEach((x, i) => { if (!x.ai) pushEvent(g, i, { type: 'gal', key: id, title: E0.n, text: E0.d, where, dur: E0.dur, q: ev.q, r: ev.r }); });
  return ev;
}
// inizio di un nuovo giro: scadenze diplomatiche ed eventi
function newRound(g) {
  for (const [k, r] of Object.entries(g.dip || {})) {
    if (r.until && r.until <= g.turn) {
      delete g.dip[k];
      const [a, b] = k.split('|').map(Number);
      log(g, `La tregua tra ${g.seats[a].name} e ${g.seats[b].name} è scaduta.`);
      notify(g, a, 'Tregua scaduta', `La tregua con ${g.seats[b].name} è finita: ora potete di nuovo attaccarvi.`);
      notify(g, b, 'Tregua scaduta', `La tregua con ${g.seats[a].name} è finita: ora potete di nuovo attaccarvi.`);
    }
  }
  g.offers = (g.offers || []).filter(o => o.exp >= g.turn && g.players[o.from].alive && g.players[o.to].alive);
  for (const e of (g.gev || []).filter(e => e.end < g.turn)) log(g, `Fine dell'evento galattico: ${D.GEVENTS[e.id].n}.`);
  g.gev = (g.gev || []).filter(e => e.end >= g.turn);
  const on = !g.opts || g.opts.events !== false;
  if (on && g.turn >= 6 && g.turn - (g.lastGev || 0) >= 4 && Math.random() < 0.35) startGalEvent(g);
}
const RES0 = () => ({ cr: 0, met: 0, en: 0, food: 0, water: 0, rare: 0, sci: 0 });

const SYL = ['ka', 've', 'lo', 'mi', 'ra', 'tor', 'xen', 'ul', 'phi', 'dra', 'nos', 'ce', 'ta', 'rion', 'sa', 'bel', 'ix', 'or', 'quel', 'zar', 'an', 'the', 'mu', 'ky'];
const GREEK = ['Alfa', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Theta', 'Sigma', 'Omega', 'Prime', 'Minor', 'Maior'];
const SHIPNAMES = ['Aurora', 'Vostok-9', 'Perseveranza', 'Long March VII', 'Icaro', 'Endurance II', 'Shenlong', 'Pioneer Z', 'Mira', 'Odissea'];
function genName() {
  let s = ''; const n = 2 + rnd(2);
  for (let i = 0; i < n; i++) s += pick(SYL);
  s = s[0].toUpperCase() + s.slice(1);
  return Math.random() < 0.45 ? s + ' ' + pick(GREEK) : s;
}

const HOME_SLOTS = [[-7, 0], [7, 0], [7, -7], [-7, 7]];

// ---------- creazione mappa ----------
function makeTiles(ptype, size) {
  const rad = D.SIZES[size].rad;
  const tiles = [];
  for (let q = -rad; q <= rad; q++) for (let r = -rad; r <= rad; r++) {
    if (Math.abs(q + r) > rad) continue;
    tiles.push({ q, r, t: weighted(D.PTYPES[ptype].terr), rev: false, b: null, ev: false });
  }
  return tiles;
}

function makeBody(kind, ptype, size, name) {
  const pt = D.PTYPES[ptype];
  const rich = {};
  for (const k in pt.rich) rich[k] = Math.max(0, Math.min(3, pt.rich[k] + rnd(3) - 1));
  const sz = D.SIZES[size];
  const grav = +(sz.grav[0] + Math.random() * (sz.grav[1] - sz.grav[0])).toFixed(2);
  const temp = Math.round(pt.temp[0] + Math.random() * (pt.temp[1] - pt.temp[0]));
  return {
    kind, ptype, size, name, rich, grav, temp, atmo: pick(pt.atmo), seed: rnd(1e6),
    ring: ptype === 'gas' && Math.random() < 0.6,
    tiles: makeTiles(ptype, size), owner: null, col: null, natives: null,
  };
}

function homeSlots(RAD) { const h = RAD - 2; return [[-h, 0], [h, 0], [h, -h], [-h, h]]; }
function genMap(nSeats, RAD) {
  const hexes = {};
  RAD = RAD || D.MAP_RADIUS;
  const HOME_SLOTS = homeSlots(RAD);
  for (let q = -RAD; q <= RAD; q++) for (let r = -RAD; r <= RAD; r++) {
    if (Math.abs(q + r) > RAD) continue;
    hexes[key(q, r)] = { q, r, obj: null, neb: false };
  }
  const homes = HOME_SLOTS.slice(0, Math.max(nSeats, 1));
  const reserved = new Set();
  for (const [q, r] of HOME_SLOTS) {
    reserved.add(key(q, r));
    for (const [a, b] of neighbors(q, r)) reserved.add(key(a, b));
  }
  // stella centrale
  hexes[key(0, 0)].obj = { kind: 'star', name: 'Nucleo Helion', cls: 'Gigante blu' };
  const free = Object.values(hexes).filter(h => !reserved.has(key(h.q, h.r)) && !(h.q === 0 && h.r === 0));
  shuffle(free);
  const ptypes = ['rock', 'desert', 'ocean', 'ice', 'volcano', 'jungle', 'gas', 'gas'];
  for (const h of free) {
    if (h.obj) continue;
    const x = Math.random();
    if (x < 0.02) h.obj = { kind: 'star', name: genName(), cls: pick(['Nana rossa', 'Nana gialla', 'Stella di neutroni']) };
    else if (x < 0.12) {
      const pt = pick(ptypes);
      h.obj = makeBody('planet', pt, pt === 'gas' ? 3 : 1 + rnd(3), genName());
    } else if (x < 0.17) h.obj = { kind: 'wreck', name: 'Relitto ' + pick(SHIPNAMES), age: 20 + rnd(300) };
    else if (x < 0.25) { h.obj = { kind: 'asteroids', name: 'Fascia ' + genName(), dens: 1 + rnd(3) }; D.fieldInit(h.obj); }
    if (!h.obj && Math.random() < 0.09) h.neb = true;
  }
  // satelliti accanto ai pianeti
  for (const h of Object.values(hexes)) {
    if (!h.obj || h.obj.kind !== 'planet') continue;
    const nm = 1 + (h.obj.ptype === 'gas' ? rnd(3) : rnd(2));
    let i = 0;
    for (const [q, r] of shuffle(neighbors(h.q, h.r))) {
      if (i >= nm) break;
      const n = hexes[key(q, r)];
      if (!n || n.obj || reserved.has(key(q, r)) || Math.random() < 0.45) continue;
      n.obj = makeBody('moon', Math.random() < 0.55 ? 'moonrock' : 'moonice', Math.random() < 0.8 ? 1 : 2, h.obj.name + ' ' + ['I', 'II', 'III'][i]);
      n.obj.parent = key(h.q, h.r);
      i++;
    }
  }
  // capitali
  for (let i = 0; i < homes.length; i++) {
    const [q, r] = homes[i];
    const body = makeBody('planet', pick(['rock', 'jungle', 'ocean']), 3, genName());
    body.rich = { met: 2, water: 2, food: 2, rare: 1 };
    hexes[key(q, r)].obj = body;
    hexes[key(q, r)].neb = false;
    // un mondo vicino per partire
    const ring = Object.values(hexes).filter(h => dist(h, { q, r }) === 2 && !h.obj && !(h.q === 0 && h.r === 0));
    const h2 = pick(ring);
    if (h2) h2.obj = makeBody('moon', 'moonrock', 2, body.name + ' I');
    const ring3 = Object.values(hexes).filter(h => dist(h, { q, r }) === 3 && !h.obj);
    const h3 = pick(ring3);
    if (h3) h3.obj = { kind: 'wreck', name: 'Relitto ' + pick(SHIPNAMES), age: 40 };
  }
  // nativi su alcuni pianeti lontani dalle capitali
  const farFromHome = h => HOME_SLOTS.every(([q, r]) => dist(h, { q, r }) >= 4);
  for (const h of Object.values(hexes)) {
    if (h.obj && (h.obj.kind === 'planet' || h.obj.kind === 'moon') && !h.obj.owner && farFromHome(h) && Math.random() < 0.3) {
      const n = pick(D.NATIVES);
      h.obj.natives = { n: n.n, d: n.d, hp: n.hp, max: n.hp };
    }
  }
  // nidi alieni
  const nestCands = shuffle(Object.values(hexes).filter(h => !h.obj && farFromHome(h) && dist(h, { q: 0, r: 0 }) >= 2));
  const races = Object.keys(D.ALIENS);
  const nNests = Math.round(6 * Object.keys(hexes).length / 271);
  for (let i = 0; i < nNests && i < nestCands.length; i++) {
    const h = nestCands[i];
    const race = races[i % races.length];
    h.obj = { kind: 'nest', race, name: 'Nido ' + D.ALIENS[race].n, hp: 22, max: 22, timer: 5 + rnd(5) };
  }
  return { hexes, homes };
}

// ---------- partita ----------
function newGame(code) {
  return { code, phase: 'lobby', created: Date.now(), touched: Date.now(), seats: [], turn: 0, cur: 0, hexes: {}, units: [], nextId: 1, log: [], winner: null, players: [], ver: 0 };
}

function log(g, msg, seat) {
  if (g._quiet) return; // azioni di routine dell'IA
  g.log.push({ t: g.turn, msg, s: seat === undefined ? null : seat });
  if (g.log.length > 200) g.log.splice(0, g.log.length - 200);
}

function addUnit(g, type, s, q, r) {
  const sd = D.SHIPS[type];
  const u = { id: g.nextId++, type, s, q, r, hp: sd.hp, max: sd.hp, atk: sd.atk, mp: 0, attacked: false, acted: false };
  g.units.push(u);
  return u;
}
function addAlien(g, race, q, r) {
  const a = D.ALIENS[race];
  const u = { id: g.nextId++, type: 'alien', race, s: -1, q, r, hp: a.hp, max: a.hp, atk: a.atk, mp: a.mp, attacked: false };
  g.units.push(u);
  return u;
}

function colonize(g, s, h, viaCard, ark) {
  const p = h.obj;
  p.owner = s;
  const center = p.tiles.find(t => t.q === 0 && t.r === 0);
  if (!D.TERR[center.t].build) center.t = D.PTYPES[p.ptype].gas ? 'nube' : 'piana';
  center.b = 'hq';
  for (const t of p.tiles) if (dist(t, center) <= (ark ? 2 : 1)) t.rev = true;
  if (ark) {
    for (const bid of ['solar', 'hydro']) {
      const t = p.tiles.find(t => t.rev && !t.b && D.canBuildOn(bid, t.t, p.ptype));
      if (t) { t.b = bid; t.lv = 1; }
    }
  }
  const st = R.colonyStats(p, R.faction(g.players[s]));
  p.col = { hp: st.maxhp, founded: g.turn };
  g.players[s].colonies = (g.players[s].colonies || 0) + 1;
  log(g, `${g.seats[s].name} fonda una colonia su ${p.name}${viaCard ? ' (squadra di sbarco)' : ''}.`, s);
}

function startGame(g) {
  const n = g.seats.length;
  g.opts = Object.assign({ victory: 'std', size: 'm' }, g.opts || {});
  g.radius = D.GALAXY[g.opts.size].rad;
  g.dip = {}; g.offers = []; g.gev = []; g.gevHist = [];
  const styles = Object.keys(D.AISTYLE).filter(k => k !== 'rnd');
  for (const seat of g.seats) if (seat.ai) {
    seat.diff = D.AIDIFF[seat.diff] ? seat.diff : 'normal';
    seat.style0 = D.AISTYLE[seat.style] ? seat.style : 'rnd';
    seat.style = seat.style0 === 'rnd' ? pick(styles) : seat.style0;
  }
  const { hexes, homes } = genMap(n, g.radius);
  g.hexes = hexes;
  g.units = [];
  g.players = g.seats.map((seat, s) => {
    const fac = D.FACTIONS[seat.fid];
    const [q, r] = homes[s];
    const deck = shuffle([...D.START_DECK, ...fac.cards]);
    return {
      fid: seat.fid, res: { cr: 60 + 4 * s, met: 40, en: 20, food: 20, water: 15, rare: 4, sci: 10 },
      cp: 0, deck, hand: [], discard: [], explored: {}, capital: key(q, r),
      stats: { salvage: 0, kills: 0, sciSpent: 0 }, freeBuilds: 0, halfBuild: false, market: [], alive: true, techs: [], specials: [pick(Object.keys(D.SPECIALS).filter(k => D.SPECIALS[k].rar === 'c'))], doctrines: [],
    };
  });
  g.turn = 1;
  g.players.forEach((pl, s) => {
    const h = g.hexes[pl.capital];
    colonize(g, s, h);
    const p = h.obj;
    // edifici iniziali
    const free = p.tiles.filter(t => t.rev && !t.b && D.TERR[t.t].build);
    const place = (bid) => { const t = free.find(t => !t.b && D.canBuildOn(bid, t.t, p.ptype)); if (t) t.b = bid; };
    place('port'); place('solar'); place('mine');
    if (D.FACTIONS[pl.fid].id === 'nasa') place('lab');
    p.col.hp = R.colonyStats(p, R.faction(pl)).maxhp;
    addUnit(g, 'scout', s, h.q, h.r);
    addUnit(g, 'colony', s, h.q, h.r);
    addUnit(g, 'cruiser', s, h.q, h.r);
    if (D.FACTIONS[pl.fid].id === 'ros') addUnit(g, 'cruiser', s, h.q, h.r);
    refillMarket(pl);
  });
  g.phase = 'play';
  g.turn = 1;
  g.cur = 0;
  log(g, 'La corsa al dominio dello spazio profondo è iniziata.');
  g.players.forEach((pl, s) => updateVision(g, s));
  beginTurn(g, 0);
  runAIs(g);
}

function refillMarket(pl) {
  while (pl.market.length < 4) pl.market.push(pick(D.MARKET_POOL));
}

// ---------- visione ----------
function visibleSet(g, s) {
  const pl = g.players[s];
  const fac = R.faction(pl);
  const vis = new Set();
  const addR = (c, rad) => {
    for (let dq = -rad; dq <= rad; dq++) for (let dr = -rad; dr <= rad; dr++) {
      if (Math.abs(dq + dr) > rad) continue;
      const k = key(c.q + dq, c.r + dr);
      if (g.hexes[k]) vis.add(k);
    }
  };
  // gli alleati condividono quello che vedono
  const sees = o => o === s || (o !== null && o !== undefined && o >= 0 && allied(g, s, o));
  const facOf = o => (o === s ? fac : R.faction(g.players[o]));
  for (const u of g.units) if (sees(u.s)) addR(u, D.SHIPS[u.type].vis + D.mod(facOf(u.s), 'vision') + modFx(u, 'vis'));
  for (const h of Object.values(g.hexes)) {
    if (h.obj && h.obj.col && h.obj.col.inv && h.obj.col.inv.s === s) addR(h, 1);
    if (h.obj && sees(h.obj.owner) && h.obj.col) addR(h, R.colonyStats(h.obj, facOf(h.obj.owner)).vis);
  }
  return vis;
}
function updateVision(g, s) {
  const pl = g.players[s];
  for (const k of visibleSet(g, s)) pl.explored[k] = 1;
}
function revealAround(g, s, c, rad) {
  const pl = g.players[s];
  for (const h of Object.values(g.hexes)) if (dist(h, c) <= rad) pl.explored[h.q + ',' + h.r] = 1;
}

// ---------- turni ----------
function playerTotals(g, s) {
  const pl = g.players[s];
  const fac = R.faction(pl);
  const tot = { net: RES0(), store: 100, hand: 0, cp: 0, factories: 0, colonies: [], buildings: 0 };
  for (const h of Object.values(g.hexes)) {
    if (!h.obj || h.obj.owner !== s) continue;
    const st = R.colonyStats(h.obj, fac);
    tot.colonies.push(h);
    // le zone occupate dalle truppe nemiche non producono
    const free = h.obj.col && h.obj.col.inv ? 1 - h.obj.col.inv.ctl / 100 : 1;
    for (const k in tot.net) tot.net[k] += st.net[k] > 0 ? Math.round(st.net[k] * free) : st.net[k];
    tot.store += st.store; tot.hand += st.hand; tot.cp += st.cp; tot.factories += st.factories; tot.buildings += st.buildings;
  }
  // eventi galattici sulle entrate
  if (gevOn(g, 'flare')) tot.net.en += 3 * tot.colonies.length;
  const crm = gevOn(g, 'crisis') ? 0.7 : gevOn(g, 'boom') ? 1.3 : 1;
  if (crm !== 1 && tot.net.cr > 0) tot.net.cr = Math.round(tot.net.cr * crm);
  for (const u of g.units) {
    if (u.s === s && u.mining) {
      const h = g.hexes[key(u.q, u.r)];
      if (h.obj && h.obj.kind === 'asteroids') { const y = D.mineYield(u, h.obj); tot.net.met += y.met; tot.net.rare += y.rare; }
      else if (h.neb && D.SHIPS[u.type].nebula) for (const k in D.NEBULA_YIELD) tot.net[k] += D.NEBULA_YIELD[k];
    }
    if (u.s === s && D.SHIPS[u.type] && D.SHIPS[u.type].trade) {
      const h = g.hexes[key(u.q, u.r)];
      if (h.obj && h.obj.owner === s && h.obj.col) { tot.net.cr += D.SHIPS[u.type].trade; tot.trade = (tot.trade || 0) + D.SHIPS[u.type].trade; }
    }
  }
  const dfx = D.doctrineFx(pl);
  tot.handSize = 5 + D.mod(fac, 'hand') + Math.min(2, tot.hand) + (dfx.hand || 0);
  tot.cpMax = 3 + D.mod(fac, 'cp') + Math.min(3, tot.cp) + (dfx.cp || 0);
  return tot;
}

function collectIncome(g, s, mult) {
  const pl = g.players[s];
  const tot = playerTotals(g, s);
  const net = tot.net;
  // energia, cibo e acqua si bilanciano pianeta per pianeta (edifici spenti, vedi R.planetBalance):
  // qui arrivano solo le eccedenze delle colonie
  for (const k in net) {
    let v = net[k];
    if (v > 0) v = Math.round(v * (mult || 1));
    pl.res[k] = Math.max(0, pl.res[k] + v);
    if (D.CAPPED.includes(k)) pl.res[k] = Math.min(tot.store, pl.res[k]);
  }
  // avvisa quando su un pianeta si spengono o si riaccendono edifici
  const fac = R.faction(pl);
  for (const h of tot.colonies) {
    const st = R.colonyStats(h.obj, fac);
    const sig = st.off.map(o => o.i).join(',');
    const old = h.obj.col.offSig || '';
    if (sig !== old) {
      const was = old ? old.split(',').map(Number) : [];
      const now = st.off.filter(o => !was.includes(o.i));
      const back = was.filter(i => !st.off.some(o => o.i === i) && h.obj.tiles[i] && h.obj.tiles[i].b);
      const RN = k => D.RES_NAME[k].toLowerCase();
      if (now.length) report(g, s, `Su ${h.obj.name} si ${now.length === 1 ? 'è spento' : 'sono spenti'} ${now.map(o => `${D.BUILD[o.b].n} (manca ${RN(o.k)})`).join(', ')}. Produci più ${[...new Set(now.map(o => RN(o.k)))].join(' e ')} su quel pianeta.`);
      if (back.length) report(g, s, `Su ${h.obj.name} ${back.length === 1 ? 'è tornato' : 'sono tornati'} in funzione: ${back.map(i => D.BUILD[h.obj.tiles[i].b].n).join(', ')}.`);
      h.obj.col.offSig = sig;
    }
  }
  return tot;
}

function drawCards(pl, n) {
  for (let i = 0; i < n; i++) {
    if (!pl.deck.length) { pl.deck = shuffle(pl.discard); pl.discard = []; }
    if (!pl.deck.length) return;
    pl.hand.push(pl.deck.pop());
  }
}

// ---------- cantieri ----------
function report(g, s, msg) {
  if (s < 0 || !g.players[s]) return;
  const pl = g.players[s];
  pl.report = pl.report || [];
  pl.report.push(msg);
  if (pl.report.length > 30) pl.report.shift();
}
function buildQueue(p) {
  return p.tiles.map((t, i) => ({ t, i })).filter(x => x.t.c).sort((a, b) => a.t.c.o - b.t.c.o);
}
function startBuild(g, s, p, t, bid) {
  const pl = g.players[s];
  const cost = R.buildCost(bid, pl);
  for (const k in cost) pl.res[k] -= cost[k];
  if (pl.freeBuilds > 0) pl.freeBuilds--; else pl.halfBuild = false;
  const time = Math.max(1, D.buildTime(bid) - (D.doctrineFx(pl).fastBuild || 0));
  t.c = { b: bid, left: time, tot: time, o: g.nextId++, paid: cost };
}
function finishBuild(g, s, p, t) {
  const bid = t.c.b, lv = t.c.lv;
  const before = R.colonyStats(p, R.faction(g.players[s])).def;
  if (lv) { t.lv = lv; delete t.c; } else { t.b = bid; t.lv = 1; delete t.c; }
  const st = R.colonyStats(p, R.faction(g.players[s]));
  if (st.def > before) p.col.hp += st.def - before;
  p.col.hp = Math.min(p.col.hp, st.maxhp);
  report(g, s, lv ? `Potenziamento completato su ${p.name}: ${D.BUILD[bid].n} di livello ${lv}.` : `Costruzione completata su ${p.name}: ${D.BUILD[bid].n}.`);
}
// navi cantiere ferme sulla colonia: un cantiere in più
function colExt(g, h) {
  const n = g.units.filter(u => u.s === h.obj.owner && u.q === h.q && u.r === h.r && D.SHIPS[u.type] && D.SHIPS[u.type].yard).length;
  return { slots: Math.min(1, n) };
}
function colStats(g, h, pl) { return R.colonyStats(h.obj, R.faction(pl), colExt(g, h)); }
function startUpgrade(g, s, p, t) {
  const pl = g.players[s];
  const lv = (t.lv || 1) + 1;
  const cost = R.upgradeCost(t.b, lv, pl);
  for (const k in cost) pl.res[k] -= cost[k];
  pl.halfBuild = false;
  const time = Math.max(1, D.upgradeTime(t.b, lv) - (D.doctrineFx(pl).fastBuild || 0));
  t.c = { b: t.b, lv, left: time, tot: time, o: g.nextId++, paid: cost };
}
function hasShipOrQueued(g, s, sid) {
  if (g.units.some(u => u.s === s && u.type === sid)) return true;
  return Object.values(g.hexes).some(h => h.obj && h.obj.owner === s && h.obj.col && (h.obj.col.yard || []).some(x => x.ship === sid));
}
// cantiere navale: le navi in ordine avanzano, tante in parallelo quanti gli scali (livello dello spazioporto)
function progressShipyards(g, s) {
  const fac = R.faction(g.players[s]);
  for (const h of Object.values(g.hexes)) {
    const p = h.obj;
    if (!p || p.owner !== s || !p.col || !(p.col.yard || []).length) continue;
    const st = R.colonyStats(p, fac);
    const docks = D.DOCKS[Math.min(3, st.port)] || 0;
    if (!docks) continue;
    const enemy = g.units.some(u => u.q === h.q && u.r === h.r && foe(g, s, u.s) && u.atk > 0);
    if (enemy) { report(g, s, `Il cantiere di ${p.name} è bloccato: navi nemiche in orbita.`); continue; }
    for (const it of p.col.yard.slice(0, docks)) it.left--;
    for (const it of p.col.yard.filter(x => x.left <= 0)) {
      addUnit(g, it.ship, s, h.q, h.r);
      const sd = D.SHIPS[it.ship];
      if (sd.super) {
        log(g, `${g.seats[s].name} vara il ${sd.n} su ${p.name}! Tutta la galassia trema.`, s);
        g.players.forEach((p2, s2) => { if (s2 !== s) report(g, s2, `${g.seats[s].name} ha varato il ${sd.n} su ${p.name}.`); });
      } else log(g, `${g.seats[s].name} vara ${sd.n} su ${p.name}.`, s);
      report(g, s, `Varo completato su ${p.name}: ${sd.n}.`);
    }
    p.col.yard = p.col.yard.filter(x => x.left > 0);
  }
}
// silos missilistici: colpiscono le navi nemiche vicine all'inizio del turno del proprietario
function fireSilos(g, s) {
  const fac = R.faction(g.players[s]);
  for (const h of Object.values(g.hexes)) {
    const p = h.obj;
    if (!p || p.owner !== s || !p.col) continue;
    const st = R.colonyStats(p, fac);
    if (!st.silo) continue;
    const tg = g.units.filter(u => foe(g, s, u.s) && dist(u, h) <= 1).sort((a, b) => a.hp - b.hp).slice(0, 2);
    for (const u of tg) {
      u.hp -= st.silo;
      if (u.hp <= 0) { killUnit(g, u); g.players[s].stats.kills++; report(g, s, `I silos di ${p.name} distruggono ${unitName(u)}.`); log(g, `I silos di ${p.name} (${nameOf(g, s)}) distruggono ${unitName(u)}.`, s); if (u.s >= 0) report(g, u.s, `${unitName(u)} distrutto dai silos missilistici di ${p.name}.`); }
      else { report(g, s, `I silos di ${p.name} colpiscono ${unitName(u)} per ${st.silo} danni.`); if (u.s >= 0) report(g, u.s, `${unitName(u)} colpito dai silos di ${p.name}: ${st.silo} danni.`); }
    }
  }
}
function progressBuilds(g, s) {
  const fac = R.faction(g.players[s]);
  for (const h of Object.values(g.hexes)) {
    if (!h.obj || h.obj.owner !== s || !h.obj.tiles) continue;
    const p = h.obj;
    const slots = R.colonyStats(p, fac, colExt(g, h)).slots;
    for (const { t } of buildQueue(p).slice(0, slots)) {
      t.c.left--;
      if (t.c.left <= 0) finishBuild(g, s, p, t);
    }
  }
}

// ---------- rotte ----------
function findPath(g, u, target) {
  const start = key(u.q, u.r), goal = key(target.q, target.r);
  if (start === goal) return [];
  const gh = g.hexes[goal];
  if (!passable(g, gh, u.s)) return null;
  const costs = new Map([[start, 0]]), prev = new Map();
  const queue = [[u.q, u.r, 0]];
  while (queue.length) {
    queue.sort((a, b) => a[2] - b[2]);
    const [q, r, c] = queue.shift();
    const k = key(q, r);
    if (k === goal) break;
    if (c > costs.get(k)) continue;
    for (const [nq, nr] of neighbors(q, r)) {
      const nk = key(nq, nr), h = g.hexes[nk];
      if (!passable(g, h, u.s)) continue;
      const nc = c + (h.neb && !hasMod(u, 'sail') ? 2 : 1);
      if (costs.has(nk) && costs.get(nk) <= nc) continue;
      costs.set(nk, nc); prev.set(nk, k); queue.push([nq, nr, nc]);
    }
  }
  if (!costs.has(goal)) return null;
  const path = [];
  for (let k = goal; k !== start; k = prev.get(k)) path.unshift({ k, c: costs.get(k) });
  return path;
}
function followRoute(g, u) {
  if (!u.dest) return;
  const path = findPath(g, u, u.dest);
  const destName = (() => { const h = g.hexes[key(u.dest.q, u.dest.r)]; return h && h.obj && h.obj.name ? h.obj.name : `settore ${u.dest.q}, ${u.dest.r}`; })();
  if (!path) { report(g, u.s, `${D.SHIPS[u.type].n}: rotta verso ${destName} bloccata, nave ferma.`); delete u.dest; return; }
  let best = null;
  for (const st of path) if (st.c <= u.mp) best = st;
  if (!best && path.length && u.mp >= 1) best = { k: path[0].k, c: u.mp };
  if (best) {
    const [q, r] = best.k.split(',').map(Number);
    u.mp -= best.c; u.q = q; u.r = r;
  }
  if (u.q === u.dest.q && u.r === u.dest.r) { delete u.dest; report(g, u.s, `${D.SHIPS[u.type].n}: arrivo a ${destName}.`); }
}

// ---------- squadre ----------
function squadAt(g, u) {
  if (!u.sq) return [u];
  return g.units.filter(x => x.s === u.s && x.sq === u.sq && x.q === u.q && x.r === u.r);
}
function squadMembers(g, s, sq) { return g.units.filter(x => x.s === s && x.sq === sq); }
function cleanSquads(g, s) {
  const count = {};
  for (const u of g.units) if (u.s === s && u.sq) count[u.sq] = (count[u.sq] || 0) + 1;
  for (const u of g.units) if (u.s === s && u.sq && count[u.sq] < 2) delete u.sq;
}
// rotta di gruppo: la squadra avanza alla velocità della nave più lenta
function followSquadRoute(g, grp) {
  const lead = grp[0];
  if (!lead.dest) return;
  const budget = Math.min(...grp.map(x => x.mp));
  const save = lead.mp; lead.mp = budget;
  const path = findPath(g, lead, lead.dest);
  lead.mp = save;
  const destName = (() => { const h = g.hexes[key(lead.dest.q, lead.dest.r)]; return h && h.obj && h.obj.name ? h.obj.name : `settore ${lead.dest.q}, ${lead.dest.r}`; })();
  if (!path) { report(g, lead.s, `Squadra: rotta verso ${destName} bloccata, squadra ferma.`); grp.forEach(x => delete x.dest); return; }
  let best = null;
  for (const st of path) if (st.c <= budget) best = st;
  if (!best && path.length && budget >= 1) best = { k: path[0].k, c: budget };
  if (best) { const [q, r] = best.k.split(',').map(Number); grp.forEach(x => { x.mp -= best.c; x.q = q; x.r = r; }); }
  if (lead.q === lead.dest.q && lead.r === lead.dest.r) { grp.forEach(x => delete x.dest); report(g, lead.s, `Squadra: arrivo a ${destName}.`); }
}
function followAllRoutes(g, s) {
  const done = new Set();
  for (const u of g.units.filter(x => x.s === s && x.dest)) {
    if (done.has(u)) continue;
    if (u.sq) {
      const grp = squadAt(g, u).filter(x => x.dest && x.dest.q === u.dest.q && x.dest.r === u.dest.r);
      grp.forEach(x => done.add(x));
      if (grp.length > 1) { followSquadRoute(g, grp); continue; }
    }
    done.add(u); followRoute(g, u);
  }
}

function beginTurn(g, s) {
  const pl = g.players[s];
  if (!pl.alive) return;
  const fac = R.faction(pl);
  const seat = g.seats[s];
  const tot = collectIncome(g, s, seat.ai ? (D.AIDIFF[seat.diff || 'normal'] || D.AIDIFF.normal).inc : 1);
  pl.cp = tot.cpMax;
  pl.handSize = tot.handSize;
  if (pl.hand.length < tot.handSize) drawCards(pl, tot.handSize - pl.hand.length);
  for (const u of g.units) if (u.s === s) {
    u.mp = D.SHIPS[u.type].mp + D.mod(fac, 'move') + (u.type === 'scout' ? D.mod(fac, 'scoutMove') + (D.doctrineFx(pl).scoutMove || 0) : 0) + modFx(u, 'move');
    u.attacked = false; u.acted = false; u.jumped = false;
    if (modFx(u, 'regen')) u.hp = Math.min(u.max, u.hp + modFx(u, 'regen'));
  }
  // eventi galattici sulle navi
  const flare = gevOn(g, 'flare') && Object.values(g.hexes).filter(h => h.obj && h.obj.kind === 'star');
  let stormed = 0, burned = 0;
  for (const u of g.units) if (u.s === s) {
    if (inStorm(g, u)) { u.mp = Math.max(1, Math.floor(u.mp / 2)); u.hp = Math.max(1, u.hp - 1); stormed++; }
    if (flare && flare.some(h => dist(h, u) <= 1)) { u.hp = Math.max(1, u.hp - 2); burned++; }
  }
  if (stormed) report(g, s, `Tempesta ionica: ${stormed} ${stormed === 1 ? 'nave ha' : 'navi hanno'} metà dei passi e perde 1 punto di scafo.`);
  if (burned) report(g, s, `Brillamento stellare: ${burned} ${burned === 1 ? 'nave vicina' : 'navi vicine'} a una stella ${burned === 1 ? 'perde' : 'perdono'} 2 punti di scafo.`);
  progressBuilds(g, s);
  progressShipyards(g, s);
  fireSilos(g, s);
  // estrazione: la resa è già entrata con le entrate, qui si consumano le riserve
  // navi ospedale
  for (const hs of g.units.filter(x => x.s === s && D.SHIPS[x.type] && D.SHIPS[x.type].heal)) {
    for (const u of g.units) if (u.s === s && dist(u, hs) <= 1 && u.hp < u.max) u.hp = Math.min(u.max, u.hp + D.SHIPS[hs.type].heal);
  }
  for (const u of g.units.filter(x => x.s === s && x.mining)) {
    const h = g.hexes[key(u.q, u.r)];
    if (h.neb && D.SHIPS[u.type].nebula && !h.obj) { u.mined = (u.mined || 0) + D.NEBULA_YIELD.en; u.lastYield = { ...D.NEBULA_YIELD }; report(g, s, `${unitName(u)}: +${D.NEBULA_YIELD.en} energia e +${D.NEBULA_YIELD.sci} scienza dalla nebulosa.`); continue; }
    if (!h.obj || h.obj.kind !== 'asteroids') { delete u.mining; continue; }
    const y = D.mineYield(u, h.obj);
    h.obj.res.met -= y.met; h.obj.res.rare -= y.rare;
    u.mined = (u.mined || 0) + y.met;
    u.lastYield = y;
    if (h.obj.res.met <= 0) {
      report(g, s, `${unitName(u)}: +${y.met} metalli${y.rare ? ', +' + y.rare + ' terre rare' : ''}. ${h.obj.name} è esaurita: estrazione terminata.`);
      log(g, `${h.obj.name} è stata esaurita da ${g.seats[s].name}.`, s);
      h.obj = null; delete u.mining;
    } else report(g, s, `${unitName(u)}: +${y.met} metalli${y.rare ? ', +' + y.rare + ' terre rare' : ''} da ${h.obj.name} (riserva ${h.obj.res.met} metalli). Continua a estrarre.`);
  }
  followAllRoutes(g, s);
  groundBattles(g, s);
  // le colonie si riparano (non mentre si combatte sul pianeta)
  for (const h of tot.colonies) {
    if (!h.obj.col || h.obj.col.inv) continue;
    const st = R.colonyStats(h.obj, fac);
    h.obj.col.hp = Math.min(st.maxhp, h.obj.col.hp + 3);
    for (const u of h.obj.col.troops || []) { u.acted = false; u.hp = Math.min(u.max, u.hp + 2); }
  }
  updateVision(g, s);
}

function nextSeat(g) {
  const n = g.seats.length;
  let s = g.cur;
  for (let i = 0; i < n; i++) {
    s = (s + 1) % n;
    if (s === 0) { aliensTurn(g); g.turn++; newRound(g); }
    if (g.players[s].alive) return s;
  }
  return g.cur;
}

function endTurn(g) {
  g.players[g.cur].report = [];
  const prev = g.cur;
  g.cur = nextSeat(g);
  checkVictory(g, g.cur <= prev);
  if (g.phase !== 'play') return;
  beginTurn(g, g.cur);
  runAIs(g);
}

function runAIs(g) {
  let guard = 0;
  while (g.phase === 'play' && g.seats[g.cur].ai && guard++ < 50) {
    aiTurn(g, g.cur);
    g.players[g.cur].report = [];
    const prev = g.cur;
    g.cur = nextSeat(g);
    checkVictory(g, g.cur <= prev);
    if (g.phase !== 'play') return;
    beginTurn(g, g.cur);
  }
}

function score(g, s) {
  const pl = g.players[s];
  let cols = 0, blds = 0;
  for (const h of Object.values(g.hexes)) if (h.obj && h.obj.owner === s) { cols++; blds += h.obj.tiles.reduce((n, t) => n + (t.b ? t.lv || 1 : 0), 0); }
  return cols * 5 + blds + pl.stats.salvage * 2 + pl.stats.kills * 2 + Math.floor(pl.stats.sciSpent / 10);
}

function checkVictory(g, roundEnd) {
  if (g.phase !== 'play') return;
  // eliminazioni
  g.players.forEach((pl, s) => {
    if (!pl.alive) return;
    const hasCol = Object.values(g.hexes).some(h => h.obj && h.obj.owner === s);
    const hasColShip = g.units.some(u => u.s === s && D.SHIPS[u.type] && D.SHIPS[u.type].colonizer);
    if (!hasCol && !hasColShip) { pl.alive = false; log(g, `${g.seats[s].name} è stata eliminata dalla corsa.`, s); for (const h of Object.values(g.hexes)) if (h.obj && h.obj.col && h.obj.col.inv && h.obj.col.inv.s === s) delete h.obj.col.inv; }
  });
  const alive = g.players.map((p, s) => s).filter(s => g.players[s].alive);
  const scores = g.players.map((p, s) => score(g, s));
  let w = null;
  const best = alive.reduce((b, s) => (b === null || scores[s] > scores[b] ? s : b), null);
  const annihil = g.opts && g.opts.victory === 'annihil';
  if (!annihil && roundEnd && best !== null && scores[best] >= D.WIN_SCORE) w = best; // il round si chiude sempre: tutti giocano lo stesso numero di turni
  else if (g.turn > (annihil ? D.ANNIHIL_MAX_TURNS : D.MAX_TURNS)) w = best;
  else if (alive.length === 1 && g.seats.length > 1) w = alive[0];
  else if (annihil && alive.length > 1 && alive.every(a => alive.every(b => allied(g, a, b)))) { w = best; log(g, 'Le fazioni rimaste sono tutte alleate: l\'alleanza domina la galassia.'); }
  else if (alive.length === 0) w = -1;
  else if (!alive.some(i => !g.seats[i].ai)) w = best;
  if (w !== null) {
    g.phase = 'over';
    g.winner = w;
    log(g, w >= 0 ? `${g.seats[w].name} (${D.FACTIONS[g.seats[w].fid].name}) conquista il dominio dello spazio profondo!` : 'Gli alieni hanno avuto la meglio su tutte le fazioni.');
  }
}

// ---------- movimento ----------
function unitAt(g, q, r) { return g.units.filter(u => u.q === q && u.r === r); }

function passable(g, h, s) {
  if (!h) return false;
  if (h.obj && (h.obj.kind === 'star' || h.obj.kind === 'nest')) return false;
  return !g.units.some(u => u.q === h.q && u.r === h.r && u.s !== s && !allied(g, s, u.s));
}

function reachable(g, u) {
  const res = new Map();
  const start = key(u.q, u.r);
  res.set(start, 0);
  const queue = [[u.q, u.r, 0]];
  while (queue.length) {
    queue.sort((a, b) => a[2] - b[2]);
    const [q, r, c] = queue.shift();
    for (const [nq, nr] of neighbors(q, r)) {
      const k = key(nq, nr);
      const h = g.hexes[k];
      if (!passable(g, h, u.s)) continue;
      let nc = c + (h.neb && !hasMod(u, 'sail') ? 2 : 1);
      // con almeno un passo si entra sempre in un settore adiacente, anche in una nebulosa (consuma tutti i passi)
      if (c === 0 && u.mp >= 1) nc = Math.min(nc, u.mp);
      if (nc > u.mp) continue;
      if (res.has(k) && res.get(k) <= nc) continue;
      res.set(k, nc);
      queue.push([nq, nr, nc]);
    }
  }
  res.delete(start);
  return res;
}

// ---------- combattimento ----------
function hostileTargets(g, s, h) {
  // cosa si può attaccare in un esagono
  const t = [];
  for (const u of g.units) if (u.q === h.q && u.r === h.r && foe(g, s, u.s)) t.push({ kind: 'unit', u });
  if (h.obj && h.obj.kind === 'nest') t.push({ kind: 'nest' });
  if (h.obj && h.obj.natives && h.obj.natives.hp > 0) t.push({ kind: 'natives' });
  if (h.obj && foe(g, s, h.obj.owner) && h.obj.col) t.push({ kind: 'colony' });
  return t;
}

function killUnit(g, u) { g.units = g.units.filter(x => x !== u); if (u.sq && u.s >= 0) cleanSquads(g, u.s); }
function nameOf(g, s) { return s < 0 ? 'Gli alieni' : g.seats[s].name; }
function unitName(u) { return u.type === 'alien' ? D.ALIENS[u.race].n : D.SHIPS[u.type].n; }
function placeOf(h) { return h.obj && h.obj.name ? h.obj.name : `settore ${h.q}, ${h.r}`; }

// ---------- eventi per i pannelli (combattimento, bottino) ----------
function pushEvent(g, s, ev) {
  if (s < 0 || !g.players[s] || !g.seats[s] || g.seats[s].ai) return null;
  const pl = g.players[s];
  pl.events = pl.events || [];
  g.evSeq = (g.evSeq || 0) + 1;
  Object.assign(ev, { id: g.evSeq, turn: g.turn, act: g._act || 0 });
  ev.loot = ev.loot || { res: {}, cards: [], specials: [] };
  ev.notes = ev.notes || [];
  pl.events.push(ev);
  if (pl.events.length > 15) pl.events.shift();
  return ev;
}
// evento della stessa azione a cui agganciare il bottino, oppure uno nuovo
function lootEvent(g, s, title, src) {
  if (s < 0 || !g.seats[s] || g.seats[s].ai) return null;
  const pl = g.players[s];
  const last = pl.events && pl.events[pl.events.length - 1];
  if (last && g._act && last.act === g._act) return last;
  return pushEvent(g, s, { type: 'loot', title, src });
}
function addLoot(g, s, k, v, title, src) {
  const ev = lootEvent(g, s, title, src);
  if (!ev) return;
  if (k === 'card') ev.loot.cards.push(v);
  else if (k === 'special') ev.loot.specials.push(v);
  else if (k === 'note') ev.notes.push(v);
  else if (k === 'pts') ev.loot.pts = (ev.loot.pts || 0) + v;
  else ev.loot.res[k] = (ev.loot.res[k] || 0) + v;
}
function withAct(g, fn) {
  if (g._act) return fn();
  g._act = (g._actSeq = (g._actSeq || 0) + 1) + 1e6;
  try { return fn(); } finally { g._act = 0; }
}
function unitInfo(g, u) {
  return { name: unitName(u), seat: u.s, owner: nameOf(g, u.s), type: u.type, race: u.race, hp: Math.max(0, u.hp), max: u.max, atk: u.atk, mods: (u.mods || []).map(m => D.SPECIALS[m].n) };
}
function targetInfo(g, h, tg) {
  if (tg.kind === 'unit') return unitInfo(g, tg.u);
  if (tg.kind === 'nest') return { name: h.obj.name, kind: 'nest', race: h.obj.race, seat: -1, owner: 'Alieni', hp: h.obj.hp, max: h.obj.max, atk: 3 };
  if (tg.kind === 'natives') { const n = h.obj.natives; return { name: n.n, kind: 'natives', seat: -1, owner: 'Nativi di ' + h.obj.name, hp: n.hp, max: n.max, atk: 3 }; }
  const p = h.obj, st = R.colonyStats(p, R.faction(g.players[p.owner]));
  return { name: 'Colonia su ' + p.name, kind: 'colony', seat: p.owner, owner: nameOf(g, p.owner), hp: p.col.hp, max: st.maxhp, def: st.def, ptype: p.ptype };
}
function afterInfo(g, h, tg, before) {
  const a = Object.assign({}, before);
  if (tg.kind === 'unit') { a.dead = !g.units.includes(tg.u); a.hp = a.dead ? 0 : Math.max(0, tg.u.hp); }
  else if (tg.kind === 'nest') { a.dead = !(h.obj && h.obj.kind === 'nest'); a.hp = a.dead ? 0 : h.obj.hp; }
  else if (tg.kind === 'natives') { a.dead = !(h.obj && h.obj.natives); a.hp = a.dead ? 0 : h.obj.natives.hp; }
  else {
    if (!h.obj.col) { a.dead = true; a.hp = 0; a.razed = true; }
    else if (h.obj.owner !== before.seat) { a.dead = true; a.conquered = true; a.hp = h.obj.col.hp; }
    else a.hp = h.obj.col.hp;
  }
  return a;
}
// ambientazione dello scontro per la scena animata: corpo celeste, navi di scorta e difese planetarie che sparano davvero.
// Va calcolata prima dei danni, quando tutte le navi sono ancora al loro posto.
function sceneInfo(g, h, tg, att, guns, support) {
  const body = o => (o && o.ptype ? { ptype: o.ptype, seed: o.seed, ring: !!o.ring, moon: o.kind === 'moon', name: o.name } : null);
  const o = h.obj, sc = { neb: !!h.neb, where: o && o.name ? o.name : `settore ${h.q}, ${h.r}` };
  if (o && o.ptype) sc.planet = Object.assign(body(o), { col: !!o.col, side: tg.kind !== 'unit' ? 'r' : o.col ? (tg.u.s === o.owner ? 'r' : att.s === o.owner ? 'l' : 'c') : 'c' });
  else if (o && o.kind !== 'nest') sc.obj = { kind: o.kind, cls: o.cls, dens: o.dens };
  if (guns) sc.gunsR = { atk: guns.atk, ret: guns.ret, name: guns.name };
  if (tg.kind === 'unit' && att.s >= 0) {
    const at = g.hexes[key(att.q, att.r)], here = planetGuns(g, h, att.s), pg = here || planetGuns(g, at, att.s);
    if (pg && pg.atk) { sc.gunsL = { atk: pg.atk, name: pg.name }; if (!here) sc.planet = Object.assign(body(at.obj), { col: true, side: 'l' }); }
  }
  if (tg.kind === 'unit') sc.escort = g.units.filter(u => u !== tg.u && u.s === tg.u.s && u.q === h.q && u.r === h.r).slice(0, 6).map(u => ({ type: u.type, race: u.race }));
  if (support && support.length) sc.wing = support.map(u => ({ type: u.type }));
  return sc;
}
// registra un combattimento per attaccante e difensore
function combatEvent(g, att, attAfter, defB, defA, info, h, evAtt) {
  const base = { type: 'combat', where: info.scene.where, att, attAfter, def: defB, defAfter: defA, ...info };
  if (evAtt) { const keep = { id: evAtt.id, turn: evAtt.turn, act: evAtt.act, loot: evAtt.loot, notes: evAtt.notes }; Object.assign(evAtt, JSON.parse(JSON.stringify(base)), { role: 'att', id: keep.id, turn: keep.turn, act: keep.act, loot: keep.loot, notes: info.notes.concat(keep.notes) }); }
  else if (att.seat >= 0) pushEvent(g, att.seat, Object.assign({ role: 'att' }, JSON.parse(JSON.stringify(base))));
  if (defB.seat >= 0 && defB.seat !== att.seat) pushEvent(g, defB.seat, Object.assign({ role: 'def', act: -1 }, JSON.parse(JSON.stringify(base))));
}

// ---------- tiro di combattimento: attacco + dado contro difesa + dado ----------
const d6 = () => 1 + rnd(6);
function attackBonuses(u) {
  const b = [];
  for (const m of u.mods || []) if (D.SPECIALS[m].fx.atk) b.push({ n: D.SPECIALS[m].n, v: D.SPECIALS[m].fx.atk });
  for (const m of u.up || []) if (D.UPGRADES[m].fx.atk) b.push({ n: D.UPGRADES[m].n, v: D.UPGRADES[m].fx.atk });
  return b;
}
function defenseOf(g, h, tg) { 
  if (tg.kind === 'unit') {
    const u = tg.u;
    if (u.type === 'alien') return { base: D.ALIENS[u.race].def || 0, bon: [] };
    const bon = (u.up || []).filter(m => D.UPGRADES[m].fx.def).map(m => ({ n: D.UPGRADES[m].n, v: D.UPGRADES[m].fx.def }));
    const fd = D.mod(R.faction(g.players[u.s]), 'shipDef');
    if (fd) bon.unshift({ n: 'Scafi robusti (fazione)', v: fd });
    // in orbita su una propria colonia: le difese del pianeta coprono la nave
    if (h.obj && h.obj.col && h.obj.owner === u.s && u.q === h.q && u.r === h.r) {
      const st = R.colonyStats(h.obj, R.faction(g.players[u.s]));
      const v = Math.min(4, 1 + Math.floor(st.def / 4));
      bon.push({ n: 'Copertura planetaria', v });
    }
    return { base: D.SHIPS[u.type].def || 0, bon };
  }
  if (tg.kind === 'nest') return { base: D.NEST_DEF, bon: [] };
  if (tg.kind === 'natives') return { base: D.NATIVE_DEF, bon: [] };
  const p = h.obj, st = R.colonyStats(p, R.faction(g.players[p.owner]));
  const bon = st.def > 0 ? [{ n: `Difese della colonia (${st.def})`, v: Math.min(6, Math.floor(st.def / 3)) }] : [];
  const os = orbitFleet(g, h, p.owner);
  if (os.n) bon.push({ n: `Flotta in orbita (${os.n} ${os.n === 1 ? 'nave' : 'navi'})`, v: Math.min(5, Math.ceil(os.atk / 4)) });
  if (p.col.wall >= g.turn) bon.push({ n: 'Grande Muraglia stellare', v: 5 });
  return { base: 1, bon };
}
// difese di superficie che partecipano alle battaglie navali nell'orbita di una propria colonia:
// atk = bonus ai tiri del difensore, ret = danni a chi attacca le sue navi. Calano con l'integrità.
function planetGuns(g, h, s) {
  const p = h && h.obj;
  if (s < 0 || !p || !p.col || p.owner !== s) return null;
  const st = R.colonyStats(p, R.faction(g.players[s])), k = Math.max(0, p.col.hp) / st.maxhp;
  const atk = Math.min(6, Math.round((st.def / 3 + st.ret / 2) * k)), ret = Math.min(10, Math.round((st.def / 3 + st.ret) * k));
  return atk || ret ? { atk, ret, ion: st.ion, name: p.name } : null;
}
// navi armate di un giocatore in orbita su un esagono (non consumano azioni)
function orbitFleet(g, h, s, exclude) {
  const us = g.units.filter(u => u.s === s && u.q === h.q && u.r === h.r && u.atk > 0 && !(exclude && exclude.has(u)) && !(D.SHIPS[u.type] && D.SHIPS[u.type].gatk && !D.SHIPS[u.type].sup));
  return { n: us.length, atk: us.reduce((t, u) => t + u.atk, 0), units: us, orbit: us.reduce((t, u) => t + ((D.SHIPS[u.type] && D.SHIPS[u.type].orbit) || 0), 0) };
}
// a = unità attaccante; restituisce il dettaglio completo del tiro
function combatRoll(g, a, h, tg, support) {
  const bon = a.type === 'alien' ? [] : attackBonuses(a);
  const base = a.atk - bon.reduce((t, x) => t + x.v, 0);
  if (support && support.length) bon.push({ n: `Supporto di squadra (${support.length} ${support.length === 1 ? 'nave' : 'navi'})`, v: D.SQUAD_BONUS * support.length });
  const df = defenseOf(g, h, tg);
  // battaglia tra navi nell'orbita di una colonia di chi attacca: spara anche il pianeta
  if (tg.kind === 'unit' && a.s >= 0) {
    const pg = planetGuns(g, h, a.s) || planetGuns(g, g.hexes[key(a.q, a.r)], a.s);
    if (pg && pg.atk) bon.push({ n: `Difese di ${pg.name}`, v: pg.atk });
  }
  const victim = tg.kind === 'unit' ? tg.u.s : tg.kind === 'colony' ? h.obj.owner : -1;
  if (a.s === -1 && victim >= 0) {
    const ad = D.doctrineFx(g.players[victim]).alienDmg;
    if (ad) df.bon.push({ n: 'Patto xenologico', v: -ad });
  }
  const planet = tg.kind === 'colony' || tg.kind === 'nest' || tg.kind === 'natives';
  if (a.s >= 0 && planet) {
    const os = orbitFleet(g, h, a.s, g._grp || new Set([a]));
    if (os.n) bon.push({ n: `Navi in orbita (${os.n})`, v: Math.min(D.ORBIT_SUP_CAP, Math.ceil(os.atk / 3)) });
    const sd = modFx(a, 'siegeDmg');
    if (sd) bon.push({ n: 'Bombe orbitali', v: sd });
    if (tg.kind === 'colony' && modFx(a, 'pierce')) { const k = df.bon.findIndex(x => x.n.startsWith('Difese della colonia')); if (k >= 0) { df.bon.splice(k, 1); bon.push({ n: 'Missili penetranti', v: 0 }); } }
  }
  const aRoll = d6(), dRoll = d6();
  const aTot = base + bon.reduce((t, x) => t + x.v, 0) + aRoll;
  const dTot = df.base + df.bon.reduce((t, x) => t + x.v, 0) + dRoll;
  let dmg = Math.max(1, aTot - dTot + 3);
  const crit = aRoll === 6, evade = dRoll === 6 && !crit;
  const mods = [];
  if (crit) { dmg += 2; mods.push({ n: 'Colpo critico', t: '+2 danni' }); }
  if (evade) { dmg = Math.max(1, Math.ceil(dmg / 2)); mods.push({ n: 'Manovra evasiva', t: 'danni dimezzati' }); }
  const sg = a.type !== 'alien' && D.SHIPS[a.type] && D.SHIPS[a.type].siege;
  if (sg && (tg.kind === 'colony' || tg.kind === 'nest' || tg.kind === 'natives')) { dmg *= sg; mods.push({ n: 'Bombardamento orbitale', t: `danni ×${sg}` }); }
  if (a.s === -1 && tg.kind === 'colony') {
    const st = R.colonyStats(h.obj, R.faction(g.players[h.obj.owner]));
    if (st.xeno) { dmg = Math.ceil(dmg / 2); mods.push({ n: 'Laboratorio xenologico', t: 'danni alieni dimezzati' }); }
  }
  return { base, bon, aRoll, aTot, dBase: df.base, dBon: df.bon, dRoll, dTot, crit, evade, mods, dmg };
}

function damageTarget(g, s, h, tg, dmg, attacker) {
  const vo = tg.kind === 'unit' ? tg.u.s : tg.kind === 'colony' && h.obj ? h.obj.owner : null;
  if (s >= 0 && vo !== null && vo !== undefined && vo >= 0 && vo !== s) { const vp = g.players[vo]; vp.hitBy = vp.hitBy || {}; vp.hitBy[s] = g.turn; }
  if (tg.kind === 'unit') {
    // le difese del pianeta rispondono al fuoco insieme alla nave attaccata, anche se la nave viene distrutta
    const pg = attacker && !(attacker.s >= 0 && modFx(attacker, 'emp')) ? planetGuns(g, h, tg.u.s) : null;
    const pret = pg ? pg.ret : 0;
    if (pret && pg.ion && attacker.s >= 0) attacker.mp = 0;
    tg.u.hp -= dmg;
    if (tg.u.hp <= 0) {
      killUnit(g, tg.u);
      if (s >= 0) {
        g.players[s].stats.kills++; onKill(g, s);
        const pl = g.players[s];
        const loot = tg.u.type === 'alien' ? { cr: 4 + rnd(5), rare: 1 + rnd(2), sci: 2 + rnd(3) } : { cr: 4 + rnd(4), met: 6 + rnd(7) };
        for (const k in loot) { pl.res[k] += loot[k]; addLoot(g, s, k, loot[k]); }
        addLoot(g, s, 'pts', 2);
      }
      log(g, `${nameOf(g, s)} distrugge ${unitName(tg.u)}${tg.u.s >= 0 ? ' di ' + nameOf(g, tg.u.s) : ''}.`, s);
      if (tg.u.s >= 0 && h.obj === null && Math.random() < 0.5) { h.obj = { kind: 'wreck', name: 'Relitto ' + unitName(tg.u), age: 0 }; if (s >= 0) addLoot(g, s, 'note', 'Il nemico ha lasciato un relitto: recuperalo con un esploratore.'); }
      return pret;
    }
    return (tg.u.atk > 0 ? Math.max(1, Math.floor(tg.u.atk / 2) + rnd(2)) : 0) + pret;
  }
  if (tg.kind === 'nest') {
    h.obj.hp -= dmg;
    if (h.obj.hp <= 0) {
      log(g, `${nameOf(g, s)} distrugge il ${h.obj.name}.`, s);
      const race = h.obj.race;
      if (s >= 0) { g.players[s].stats.kills += 3; g.players[s].res.sci += 15; addLoot(g, s, 'sci', 15, 'Nido distrutto'); addLoot(g, s, 'pts', 6); addLoot(g, s, 'note', 'Il nido è distrutto e lascia dei resti da recuperare.'); onKill(g, s); }
      h.obj = { kind: 'wreck', name: 'Resti del ' + h.obj.name, age: 0, alien: true };
      if (s >= 0) giveSpecial(g, s, 'r', 'dal nido distrutto', race === 'vorr' && Math.random() < 0.4 ? 'vorrheart' : null);
      return 0;
    }
    return 3;
  }
  if (tg.kind === 'natives') {
    const n = h.obj.natives;
    n.hp -= dmg;
    if (n.hp <= 0) {
      log(g, `${nameOf(g, s)} sottomette i ${n.n} su ${h.obj.name}.`, s);
      h.obj.natives = null;
      if (s >= 0) { g.players[s].stats.kills++; g.players[s].res.sci += 8; addLoot(g, s, 'sci', 8); addLoot(g, s, 'pts', 2); addLoot(g, s, 'note', `Il mondo ${h.obj.name} ora si può colonizzare.`); }
      return 0;
    }
    return 3;
  }
  if (tg.kind === 'colony') {
    const p = h.obj;
    const owner = p.owner;
    const st = R.colonyStats(p, R.faction(g.players[owner]));
    p.col.hp -= dmg;
    const os = orbitFleet(g, h, owner);
    let ret = Math.floor(st.def / 2) + st.ret + Math.min(6, Math.ceil(os.atk / 3));
    if (attacker && attacker.s >= 0 && modFx(attacker, 'emp')) ret = 0;
    else if (ret > 0 && st.ion && attacker && attacker.s >= 0 && g.units.includes(attacker) && !(g._grp && g._grp.has(attacker))) attacker.mp = 0;
    // le navi di un giocatore spengono le difese ma non conquistano: per quello servono le truppe
    if (s >= 0) {
      if (p.col.hp < 1) { p.col.hp = 1; report(g, owner, `Le difese di ${p.name} sono annientate: il pianeta è esposto a uno sbarco.`); }
      return ret;
    }
    if (p.col.hp <= 0 && (p.col.mods || []).includes('chrono')) { p.col.hp = 1; report(g, owner, `Lo Scudo temporale ha salvato la colonia su ${p.name}.`); return ret; }
    if (p.col.hp <= 0) {
      log(g, `La colonia di ${nameOf(g, owner)} su ${p.name} è stata rasa al suolo da ${nameOf(g, s).toLowerCase()}.`, owner);
      report(g, owner, `La colonia su ${p.name} è stata distrutta.`);
      p.owner = null; p.col = null;
      for (const t of p.tiles) { t.b = null; delete t.c; }
      return 0;
    }
    return ret;
  }
  return 0;
}

function captureColony(g, s, h, hp) {
  const p = h.obj, owner = p.owner;
  p.owner = s;
  p.col.hp = hp;
  g.players[s].stats.kills += 2;
  addLoot(g, s, 'pts', 9);
  log(g, `${nameOf(g, s)} conquista la colonia di ${nameOf(g, owner)} su ${p.name}!`, s);
  report(g, owner, `Hai perso la colonia su ${p.name}: conquistata da ${nameOf(g, s)}.`);
  for (const t of p.tiles) delete t.c;
  delete p.col.yard;
  addLoot(g, s, 'note', `Colonia su ${p.name} conquistata!`);
}

// ---------- guerra di terra ----------
const isTroop = u => !!(D.SHIPS[u.type] && D.SHIPS[u.type].gatk);
const garrisonCap = st => D.GARRISON_SLOTS + (st.blv.barracks || 0);
// dominio dell'orbita: nessuna nave nemica nel settore e almeno una nave da guerra propria sul posto
function orbitControl(g, s, h) {
  const here = g.units.filter(x => x.q === h.q && x.r === h.r);
  return !here.some(x => foe(g, s, x.s)) && here.some(x => x.s === s && x.atk > 0 && D.SHIPS[x.type] && D.SHIPS[x.type].conquer);
}
// guarnigione di una colonia o dei nativi: militia cala con il controllo nemico, fixed no
function garrisonOf(g, h, breach) {
  const p = h.obj;
  if (p.natives) { const v = Math.round(p.natives.hp / 2) + 2; return { base: v, militia: 0, fixed: v, parts: [{ n: p.natives.n, v }] }; }
  const st = R.colonyStats(p, R.faction(g.players[p.owner]));
  const inv = p.col.inv, ctl = inv ? inv.ctl : 0;
  const cap = g.players[p.owner].capital === key(h.q, h.r);
  const morale = 0.5 + 0.5 * Math.max(0, p.col.hp) / st.maxhp;
  const militia = Math.max(1, Math.round((D.GARRISON_BASE + Math.floor(st.buildings / D.GARRISON_BLD) + (cap ? D.GARRISON_CAPITAL : 0)) * morale));
  const mNow = Math.max(1, Math.round(militia * (1 - ctl / 200)));
  const parts = [{ n: cap ? 'Milizia della capitale' : 'Milizia dei coloni', v: mNow }];
  if (st.gdef) {
    parts.push({ n: 'Caserme e bunker', v: st.gdef });
    if (breach) parts.push({ n: 'Breccia dei genieri', v: -Math.min(st.gdef, breach) });
  }
  if (st.def >= 4) parts.push({ n: `Difese della colonia (${st.def})`, v: Math.max(1, Math.round(st.def / 4 * morale)) });
  if (p.col.wall >= g.turn) parts.push({ n: 'Grande Muraglia stellare', v: 6 });
  const troops = p.col.troops || [];
  if (troops.length) parts.push(...R.troopParts(troops, p.ptype, true));
  const base = Math.max(1, R.sumParts(parts));
  return { base, militia, fixed: Math.max(0, base - mNow), parts };
}
const breachOf = troops => troops.reduce((t, x) => t + (D.SHIPS[x.type].breach || 0), 0);
const orbitUnits = (g, s, h) => g.units.filter(u => u.s === s && u.q === h.q && u.r === h.r && u.atk > 0 && !isTroop(u));
const troopInfo = list => list.map(x => ({ type: x.type, name: unitName(x), hp: x.hp, max: x.max }));
// perché non si può sbarcare qui? null = si può
function landingError(g, s, h) {
  const p = h.obj;
  if (!p || !(p.kind === 'planet' || p.kind === 'moon')) return 'Le truppe possono sbarcare solo su un pianeta o un satellite.';
  if (p.natives) return null;
  if (!p.col || !foe(g, s, p.owner)) return 'Qui non c\'è niente da invadere: serve una colonia nemica o un pianeta con nativi.';
  if (!orbitControl(g, s, h)) return 'Serve il dominio dell\'orbita: elimina le navi nemiche e porta almeno una nave da guerra sopra il pianeta.';
  const inv = p.col.inv;
  if (inv && inv.s !== s) return `Sul pianeta stanno già combattendo le truppe di ${nameOf(g, inv.s)}.`;
  const st = R.colonyStats(p, R.faction(g.players[p.owner]));
  if (!inv && p.col.hp > st.maxhp * D.LAND_HP) return `Le difese del pianeta sono ancora attive: bombardale finché l'integrità scende a ${Math.floor(st.maxhp * D.LAND_HP)} o meno (ora ${p.col.hp}).`;
  return null;
}
// previsione di un'invasione con dadi medi (non cambia la partita)
function invasionForecast(g, s, h, troops, stance) {
  const p = h.obj;
  const why = landingError(g, s, h);
  if (!p || !(p.natives || p.col)) return { ok: false, why, win: false };
  const inv = p.col && p.col.inv && p.col.inv.s === s ? p.col.inv : null;
  const all = (inv ? inv.troops : []).concat(troops);
  const gar = garrisonOf(g, h, breachOf(all)), orbit = R.orbitSupport(orbitUnits(g, s, h));
  const force = R.sumParts(R.troopParts(all, p.ptype)) + orbit;
  if (p.natives) return { ok: !why, why, force, gar: gar.base, turns: 1, win: force > gar.base };
  const f = R.groundForecast(all, p.ptype, orbit, gar, { ctl: inv ? inv.ctl : 0, stance: stance || (inv && inv.stance), chrono: (p.col.mods || []).includes('chrono') });
  return { ok: !why, why, force, gar: gar.base, turns: f.turns, win: f.win };
}
function doInvade(g, s, u) {
  const h = g.hexes[key(u.q, u.r)];
  const why = landingError(g, s, h);
  if (why) return why;
  const troops = g.units.filter(x => x.s === s && x.q === h.q && x.r === h.r && isTroop(x) && !x.acted);
  if (!troops.length) return 'Nessuna truppa pronta a sbarcare in quest\'orbita.';
  if (h.obj.natives) return withAct(g, () => fightNatives(g, s, h, troops));
  const p = h.obj, reinforce = !!p.col.inv;
  for (const x of troops) { killUnit(g, x); delete x.sq; delete x.dest; delete x.mining; }
  if (!reinforce) p.col.inv = { s, ctl: 0, troops: [], stance: 'advance', since: g.turn };
  p.col.inv.troops.push(...troops);
  const vp = g.players[p.owner]; vp.hitBy = vp.hitBy || {}; vp.hitBy[s] = g.turn;
  log(g, `${nameOf(g, s)} ${reinforce ? 'invia rinforzi' : 'sbarca'} su ${p.name}: ${troops.length} unità di terra.`, s);
  // i rinforzi si uniscono alla battaglia dal prossimo round: un solo round per turno
  if (p.col.inv.fought !== g.turn) groundRound(g, h);
  return null;
}
// i nativi si affrontano in un solo scontro
function fightNatives(g, s, h, troops) {
  const p = h.obj, nn = p.natives.n;
  const parts = R.troopParts(troops, p.ptype);
  const sup = R.orbitSupport(orbitUnits(g, s, h));
  if (sup) parts.push({ n: 'Appoggio dall\'orbita', v: sup });
  const gar = garrisonOf(g, h), aRoll = d6(), dRoll = d6();
  const A = R.sumParts(parts), aTot = A + aRoll, dTot = gar.base + dRoll, win = aTot > dTot;
  const ev = lootEvent(g, s, `Sbarco su ${p.name}`, `${troops.length} unità di terra`);
  const inv = { parts, gar: gar.parts, aRoll, dRoll, aTot, dTot, win, troops: troopInfo(troops) };
  const loss = win ? Math.max(1, Math.round(dTot * 0.25)) : Math.max(2, dTot - aTot + 3);
  for (const x of troops) { x.acted = true; x.mp = 0; }
  const lost = R.applyLoss(troops, loss);
  for (const x of lost) killUnit(g, x);
  const lossTxt = `Le truppe subiscono ${loss} danni${lost.length ? '; perse: ' + lost.map(unitName).join(', ') : ''}.`;
  if (win) {
    p.natives = null;
    promote(troops);
    g.players[s].stats.kills++; g.players[s].res.sci += 8; addLoot(g, s, 'sci', 8); addLoot(g, s, 'pts', 2);
    if (ev) ev.notes.unshift(`I ${nn} sono stati sconfitti: ${p.name} ora si può colonizzare. ${lossTxt}`);
  } else {
    p.natives.hp = Math.max(1, p.natives.hp - Math.ceil(A / 3));
    if (ev) ev.notes.unshift(`Lo sbarco è respinto (${aTot} contro ${dTot}). ${lossTxt} I nativi sono indeboliti.`);
  }
  log(g, `${nameOf(g, s)}: sbarco ${win ? 'riuscito' : 'respinto'} su ${p.name} (${aTot} contro ${dTot}).`, s);
  if (ev) ev.inv = inv;
  return null;
}
// un bombardamento atomico dimezza le truppe a terra, di chiunque siano
function bombTroops(p) { for (const x of (p.col.troops || []).concat(p.col.inv ? p.col.inv.troops : [])) x.hp = Math.max(1, Math.floor(x.hp / 2)); }
// esperienza: +1 forza a ogni vittoria, fino a 3
function promote(troops) { for (const x of troops) if (x.hp > 0) x.vet = Math.min(D.VET_MAX, (x.vet || 0) + 1); }
// le truppe tornano in orbita
function reembark(g, h, list) {
  for (const x of list) { x.q = h.q; x.r = h.r; x.mp = 0; x.acted = true; x.attacked = true; g.units.push(x); }
}
// un round di battaglia: allo sbarco e poi all'inizio di ogni turno dell'invasore
function groundRound(g, h) {
  const p = h.obj, inv = p.col.inv, s = inv.s, owner = p.owner;
  return withAct(g, () => {
    inv.fought = g.turn;
    const orbit = orbitControl(g, s, h);
    const parts = R.troopParts(inv.troops, p.ptype);
    const sup = R.orbitSupport(orbitUnits(g, s, h));
    if (sup) parts.push({ n: 'Appoggio dall\'orbita', v: sup });
    if (!orbit) parts.push({ n: 'Rifornimenti tagliati: orbita persa', v: -Math.round(R.sumParts(parts) * (1 - D.SUPPLY_CUT)) });
    const gar = garrisonOf(g, h, breachOf(inv.troops));
    const aRoll = d6(), dRoll = d6();
    const aTot = R.sumParts(parts) + aRoll, dTot = gar.base + dRoll, before = inv.ctl;
    const step = R.groundStep(aTot, dTot, inv.stance, (p.col.mods || []).includes('chrono'));
    if (!orbit) step.aLoss += inv.troops.length;
    inv.ctl = Math.max(0, Math.min(100, inv.ctl + step.delta));
    const troopsB = troopInfo(inv.troops);
    const def = p.col.troops || [];
    const lostA = R.applyLoss(inv.troops, step.aLoss), lostD = R.applyLoss(def, step.dLoss);
    inv.troops = inv.troops.filter(x => x.hp > 0);
    p.col.troops = def.filter(x => x.hp > 0);
    p.col.hp = Math.max(1, p.col.hp - Math.ceil(aTot / 6));
    const wiped = !inv.troops.length;
    const win = !wiped && inv.ctl >= 100 && orbit;
    if (lostD.length) g.players[s].stats.kills += lostD.length;
    if (lostA.length) g.players[owner].stats.kills += lostA.length;
    const names = l => l.map(unitName).join(', ');
    const notes = [`Controllo del pianeta: ${before}% → ${inv.ctl}%.`,
      `Invasori: ${step.aLoss} danni${lostA.length ? ', perse: ' + names(lostA) : ''}. ${def.length ? `Presidio: ${step.dLoss} danni${lostD.length ? ', perse: ' + names(lostD) : ''}.` : 'Nessuna truppa di presidio: combatte solo la milizia.'}`];
    if (!orbit) notes.push('Gli invasori hanno perso il dominio dell\'orbita: combattono al 70% della forza, subiscono logoramento e non possono completare la conquista.');
    if (win) notes.unshift(`${p.name} è conquistata con tutti i suoi edifici. Le truppe sopravvissute restano come presidio.`);
    else if (wiped) notes.unshift('L\'invasione è respinta: tutte le truppe sbarcate sono perdute.');
    const info = { parts, gar: gar.parts, aRoll, dRoll, aTot, dTot, troops: troopsB, garTroops: troopInfo(def), ctl0: before, ctl: inv.ctl, stance: inv.stance, end: win ? 'win' : wiped ? 'lost' : null, s, owner };
    const mk = (seat, role) => pushEvent(g, seat, { type: 'loot', title: `Battaglia su ${p.name}`, src: `${nameOf(g, s)} contro ${nameOf(g, owner)}`, notes: notes.slice(), inv: { ...info, role, win: role === 'att' ? win || (!wiped && inv.ctl > before) : wiped || (!win && inv.ctl <= before) } });
    mk(owner, 'def');
    mk(s, 'att');
    if (!win) report(g, owner, wiped ? `Hai respinto l'invasione di ${nameOf(g, s)} su ${p.name}.` : `Battaglia su ${p.name}: ${nameOf(g, s)} controlla il ${inv.ctl}% del pianeta.`);
    report(g, s, win ? `${p.name} è tua!` : wiped ? `Le tue truppe su ${p.name} sono state annientate.` : `Battaglia su ${p.name}: controlli il ${inv.ctl}% del pianeta.`);
    log(g, win ? `Le truppe di ${nameOf(g, s)} prendono il controllo totale di ${p.name}.` : wiped ? `L'invasione di ${nameOf(g, s)} su ${p.name} è respinta.` : `Battaglia su ${p.name}: ${nameOf(g, s)} controlla il ${inv.ctl}%.`, s);
    if (win) {
      promote(inv.troops);
      captureColony(g, s, h, Math.max(5, p.col.hp));
      const st = R.colonyStats(p, R.faction(g.players[s]));
      p.col.hp = Math.min(st.maxhp, p.col.hp);
      p.col.troops = inv.troops;
      delete p.col.inv;
      updateVision(g, s);
    } else if (wiped) {
      promote(p.col.troops);
      delete p.col.inv;
    }
  });
}
// battaglie in corso di un giocatore, all'inizio del suo turno
function groundBattles(g, s) {
  for (const h of Object.values(g.hexes)) {
    const inv = h.obj && h.obj.col && h.obj.col.inv;
    if (!inv || inv.s !== s) continue;
    if (!foe(g, s, h.obj.owner)) { // pace firmata nel frattempo: le truppe si ritirano
      reembark(g, h, inv.troops); delete h.obj.col.inv;
      report(g, s, `Le tue truppe lasciano ${h.obj.name}: non sei più in guerra con ${nameOf(g, h.obj.owner)}.`);
      report(g, h.obj.owner, `Le truppe di ${nameOf(g, s)} lasciano ${h.obj.name}.`);
    } else if (inv.fought !== g.turn) groundRound(g, h);
  }
}
// ordini alle truppe a terra
function groundAct(g, s, a) {
  const pl = g.players[s];
  if (a.type === 'garrison') {
    const u = myUnit(g, s, a.unit);
    if (!u || !isTroop(u)) return 'Serve un\'unità di terra.';
    const h = g.hexes[key(u.q, u.r)], p = h.obj;
    if (!p || p.owner !== s || !p.col) return 'Le truppe si schierano solo su una tua colonia.';
    if (u.acted) return 'Questa unità ha già agito in questo turno.';
    const cap = garrisonCap(R.colonyStats(p, R.faction(pl)));
    p.col.troops = p.col.troops || [];
    if (p.col.troops.length >= cap) return `Il presidio di ${p.name} è al completo (${cap}): costruisci o potenzia una caserma.`;
    killUnit(g, u); delete u.sq; delete u.dest;
    p.col.troops.push(u);
    log(g, `${nameOf(g, s)} schiera ${unitName(u)} su ${p.name}.`, s);
    return null;
  }
  const h = g.hexes[a.hex], p = h && h.obj;
  if (!p || !p.col) return 'Colonia non trovata.';
  if (a.type === 'embark' || a.type === 'levy') {
    if (p.owner !== s) return 'Non è una tua colonia.';
    p.col.troops = p.col.troops || [];
    if (a.type === 'embark') {
      const u = p.col.troops[a.i];
      if (!u) return 'Unità non trovata.';
      if (p.col.inv || g.units.some(x => x.q === h.q && x.r === h.r && foe(g, s, x.s))) return 'Il pianeta è sotto attacco: le truppe non possono imbarcarsi.';
      p.col.troops.splice(a.i, 1);
      reembark(g, h, [u]);
      return null;
    }
    const st = R.colonyStats(p, R.faction(pl));
    if (!st.blv.barracks) return 'Serve una caserma attiva su questo pianeta.';
    if (p.col.levy === g.turn) return 'La leva di questo turno è già stata fatta.';
    if (p.col.troops.length >= garrisonCap(st)) return 'Il presidio è al completo: potenzia la caserma.';
    if (!R.canAfford(pl.res, D.LEVY_COST)) return 'Risorse insufficienti per la leva.';
    for (const k in D.LEVY_COST) pl.res[k] -= D.LEVY_COST[k];
    const u = addUnit(g, 'marines', s, h.q, h.r);
    killUnit(g, u);
    p.col.troops.push(u);
    p.col.levy = g.turn;
    log(g, `${nameOf(g, s)} arruola fanteria su ${p.name}.`, s);
    return null;
  }
  const inv = p.col.inv;
  if (!inv || inv.s !== s) return 'Non hai truppe che combattono su questo pianeta.';
  if (a.type === 'stance') {
    if (!Object.prototype.hasOwnProperty.call(D.STANCES, a.stance)) return 'Ordine sconosciuto.';
    inv.stance = a.stance;
    return null;
  }
  if (!orbitControl(g, s, h)) return 'Senza il dominio dell\'orbita le truppe non possono ritirarsi.';
  reembark(g, h, inv.troops);
  delete p.col.inv;
  log(g, `${nameOf(g, s)} ritira le truppe da ${p.name}.`, s);
  report(g, p.owner, `Le truppe di ${nameOf(g, s)} si ritirano da ${p.name}.`);
  return null;
}

// IA: truppe, sbarchi e presidi. war = l'IA è in fase di conquista
function aiGround(g, s, war) {
  const pl = g.players[s], fac = R.faction(pl);
  const hexes = Object.values(g.hexes);
  const mine = hexes.filter(h => h.obj && h.obj.owner === s && h.obj.col);
  const cap = garrisonCap;
  // difesa: leva dove il nemico è sbarcato o sta assediando
  for (const h of mine) {
    const st = R.colonyStats(h.obj, fac);
    if (h.obj.col.inv || (h.obj.col.hp < st.maxhp * 0.6 && g.units.some(x => foe(g, s, x.s) && x.s >= 0 && dist(x, h) <= 1))) act(g, s, { type: 'levy', hex: key(h.q, h.r) });
  }
  // ordini alle truppe già sbarcate
  for (const h of hexes) {
    const inv = h.obj && h.obj.col && h.obj.col.inv;
    if (!inv || inv.s !== s) continue;
    const win = st => invasionForecast(g, s, h, [], st).win;
    act(g, s, { type: 'stance', hex: key(h.q, h.r), stance: win('assault') ? 'assault' : win('advance') ? 'advance' : 'dig' });
  }
  const troops = () => g.units.filter(x => x.s === s && isTroop(x));
  // bersaglio: la colonia nemica già sotto le proprie navi da guerra, altrimenti la più vicina a casa
  const home = capitalHex(g, s);
  const tgs = hexes.filter(h => h.obj && h.obj.col && foe(g, s, h.obj.owner));
  const held = h => g.units.some(x => x.s === s && x.atk > 0 && !isTroop(x) && x.q === h.q && x.r === h.r);
  tgs.sort((a, b) => held(b) - held(a) || dist(a, home || a) - dist(b, home || b));
  const tg = tgs[0];
  for (const u of troops()) {
    if (!g.units.includes(u) || u.acted) continue;
    if (war && tg && held(tg)) {
      if (dist(u, tg) > 0) moveToward(g, u, tg);
      continue;
    }
    // senza bersaglio: raduno e presidio in patria
    const post = mine.filter(h => (h.obj.col.troops || []).length < cap(R.colonyStats(h.obj, fac)) - (war ? 2 : 0)).sort((a, b) => dist(a, u) - dist(b, u))[0];
    if (post && dist(post, u) > 0) moveToward(g, u, post);
    if (post && dist(post, u) === 0) act(g, s, { type: 'garrison', unit: u.id });
  }
  if (tg && held(tg)) {
    const here = troops().filter(x => x.q === tg.q && x.r === tg.r && !x.acted);
    if (here.length && !landingError(g, s, tg) && (tg.obj.col.inv || invasionForecast(g, s, tg, here).win)) act(g, s, { type: 'invade', unit: here[0].id });
  }
  // addestramento: un gruppo da sbarco quando si va in guerra, qualche presidio altrimenti
  const want = war ? 5 : 1;
  if (troops().length < want) {
    for (const h of mine) {
      const st = R.colonyStats(h.obj, fac);
      if (!st.port || !st.blv.barracks || (h.obj.col.yard || []).length >= 3) continue;
      const list = war ? shuffle(['titan', 'mech', 'tanks', 'engineers']).concat('marines') : ['sentinel', 'marines'];
      const queued = (h.obj.col.yard || []).filter(x => D.SHIPS[x.ship].gatk).length;
      if (troops().length + queued >= want) break;
      const factories = playerTotals(g, s).factories;
      if (list.some(sid => R.canAfford(pl.res, R.shipCost(sid, pl, factories)) && !act(g, s, { type: 'buildShip', hex: key(h.q, h.r), ship: sid }))) break;
    }
  }
}

function doAttack(g, u, h, dmgOverride, support) {
  const tgs = hostileTargets(g, u.s, h);
  if (!tgs.length) return 'Nessun bersaglio ostile qui.';
  return withAct(g, () => {
    const tg = tgs[0];
    const roll = dmgOverride ? null : combatRoll(g, u, h, tg, support);
    const dmg = dmgOverride || roll.dmg;
    const label = tg.kind === 'unit' ? unitName(tg.u) : tg.kind === 'nest' ? h.obj.name : tg.kind === 'natives' ? h.obj.natives.n : 'colonia su ' + h.obj.name;
    const att = unitInfo(g, u), defB = targetInfo(g, h, tg);
    if (support && support.length) att.squad = support.map(x => unitName(x));
    // l'evento di combattimento viene creato prima, così il bottino si aggancia a lui
    const ev = att.seat >= 0 ? pushEvent(g, att.seat, { type: 'combat', role: 'att' }) : null;
    const guns = tg.kind === 'unit' && !dmgOverride && !modFx(u, 'emp') ? planetGuns(g, h, tg.u.s) : null;
    const scene = sceneInfo(g, h, tg, u, guns, support);
    const ret = damageTarget(g, u.s, h, tg, dmg, u);
    const defA = afterInfo(g, h, tg, defB);
    log(g, `${nameOf(g, u.s)}: ${unitName(u)} colpisce ${label} per ${dmg} danni${ret ? `, contrattacco di ${ret}` : ''}.`, u.s);
    const noRet = !!(ret && (dmgOverride || hasMod(u, 'plasma')));
    if (ret && !noRet) {
      u.hp -= ret;
      if (u.hp <= 0) { killUnit(g, u); log(g, `${unitName(u)} di ${nameOf(g, u.s)} è andato perduto.`, u.s); }
    }
    const attAfter = Object.assign({}, att, { hp: Math.max(0, u.hp), dead: !g.units.includes(u) });
    const notes = [];
    if (dmgOverride) notes.push(`Attacco speciale da carta: ${dmgOverride} danni fissi, senza dadi e senza contrattacco.`);
    else if (hasMod(u, 'plasma') && ret) notes.push('Il Rostro al plasma impedisce il contrattacco.');
    if (tg.kind === 'colony' && defB.def) notes.push(`Le difese della colonia (${defB.def}) generano il contrattacco.`);
    if (tg.kind === 'colony' && defA.hp <= 1) notes.push('Le difese del pianeta sono annientate, ma le navi non bastano per conquistarlo: servono truppe da sbarco.');
    if (guns && guns.ret) notes.push(`Battaglia in orbita: le difese di ${guns.name} hanno sparato insieme al difensore (${guns.ret} danni nel contrattacco).`);
    combatEvent(g, att, attAfter, defB, defA, { scene, dmg, roll, fixed: dmgOverride || 0, ret: noRet ? 0 : ret, retBlocked: noRet ? ret : 0, notes }, h, ev);
    return null;
  });
}

// attacco di squadra: ogni nave armata della squadra spara con il proprio dado, poi il bersaglio risponde una volta
function doSquadAttack(g, grp, h) {
  const s = grp[0].s;
  if (!hostileTargets(g, s, h).length) return 'Nessun bersaglio ostile qui.';
  return withAct(g, () => {
    const tg = hostileTargets(g, s, h)[0];
    const lead = grp[0];
    const label = tg.kind === 'unit' ? unitName(tg.u) : tg.kind === 'nest' ? h.obj.name : tg.kind === 'natives' ? h.obj.natives.n : 'colonia su ' + h.obj.name;
    const defB = targetInfo(g, h, tg);
    const members = grp.map(x => Object.assign(unitInfo(g, x), { id: x.id }));
    const att = Object.assign(unitInfo(g, lead), { name: `Squadra ${lead.sq}`, squad: true, members, hp: members.reduce((t, m) => t + m.hp, 0), max: members.reduce((t, m) => t + m.max, 0) });
    const ev = pushEvent(g, s, { type: 'combat', role: 'att' });
    const shots = [];
    const guns = tg.kind === 'unit' && !modFx(lead, 'emp') ? planetGuns(g, h, tg.u.s) : null;
    const scene = sceneInfo(g, h, tg, lead, guns, null);
    let ret = 0, total = 0;
    g._grp = new Set(grp);
    for (const x of grp) {
      if (afterInfo(g, h, tg, defB).dead) break;
      const roll = combatRoll(g, x, h, tg, null);
      ret = damageTarget(g, s, h, tg, roll.dmg, x);
      total += roll.dmg;
      x.attacked = true; x.mp = Math.max(0, x.mp - 1);
      shots.push({ id: x.id, name: unitName(x), type: x.type, roll, dmg: roll.dmg, tHp: afterInfo(g, h, tg, defB).hp });
    }
    g._grp = null;
    const defA = afterInfo(g, h, tg, defB);
    if (defA.dead && tg.kind !== 'unit') ret = 0; // le difese del pianeta rispondono anche se la nave è distrutta
    log(g, `${nameOf(g, s)}: la squadra ${lead.sq} (${shots.length} navi) colpisce ${label} per ${total} danni${ret ? `, contrattacco di ${ret}` : ''}.`, s);
    // il contrattacco colpisce la nave più robusta della squadra, che fa da scudo alle altre
    const alive = grp.filter(x => g.units.includes(x)).sort((a, b) => b.hp - a.hp);
    const victim = alive[0];
    const noRet = !!(ret && victim && hasMod(victim, 'plasma'));
    let retTo = null;
    if (ret && victim && !noRet) {
      retTo = { id: victim.id, name: unitName(victim) };
      victim.hp -= ret;
      if (victim.hp <= 0) { killUnit(g, victim); log(g, `${unitName(victim)} di ${nameOf(g, s)} è andato perduto.`, s); }
      else if (tg.kind === 'colony' && h.obj && h.obj.col && R.colonyStats(h.obj, R.faction(g.players[h.obj.owner])).ion && !grp.some(x => modFx(x, 'emp'))) victim.mp = 0;
    }
    const mAfter = grp.map(x => ({ id: x.id, hp: g.units.includes(x) ? Math.max(0, x.hp) : 0, dead: !g.units.includes(x) }));
    const attAfter = Object.assign({}, att, { members: mAfter, hp: mAfter.reduce((t, m) => t + m.hp, 0), dead: mAfter.every(m => m.dead) });
    const notes = [`Attacco di squadra: ${shots.length} navi hanno sparato, ognuna con il proprio dado.`];
    if (retTo) notes.push(`Il contrattacco colpisce la nave più robusta della squadra (${retTo.name}).`);
    if (noRet) notes.push('Il Rostro al plasma impedisce il contrattacco.');
    if (tg.kind === 'colony' && defB.def) notes.push(`Le difese della colonia (${defB.def}) generano il contrattacco.`);
    if (tg.kind === 'colony' && defA.hp <= 1) notes.push('Le difese del pianeta sono annientate, ma le navi non bastano per conquistarlo: servono truppe da sbarco.');
    if (guns && guns.ret) notes.push(`Battaglia in orbita: le difese di ${guns.name} hanno sparato insieme al difensore (${guns.ret} danni nel contrattacco).`);
    combatEvent(g, att, attAfter, defB, defA, { scene, dmg: total, roll: shots[0] ? shots[0].roll : null, shots, fixed: 0, ret: noRet ? 0 : ret, retBlocked: noRet ? ret : 0, retTo, notes }, h, ev);
    return null;
  });
}

// ---------- carte speciali ----------
function giveSpecial(g, s, minRar, why, forced) {
  if (s < 0) return;
  const pl = g.players[s];
  const id = forced || D.rollSpecial(Math.random, minRar);
  pl.specials = pl.specials || [];
  pl.specials.push(id);
  const sp = D.SPECIALS[id];
  log(g, `${g.seats[s].name} ottiene la carta speciale «${sp.n}» (${D.RARITY[sp.rar].n.toLowerCase()})${why ? ' ' + why : ''}.`, s);
  report(g, s, `Nuova carta speciale: «${sp.n}» (${D.RARITY[sp.rar].n.toLowerCase()}). Equipaggiala dalla sezione Speciali.`);
  addLoot(g, s, 'special', id, 'Nuova carta speciale', why || '');
}
function onKill(g, s) {
  if (s < 0) return;
  const b = D.doctrineFx(g.players[s]).bounty;
  if (b) { g.players[s].res.cr += b; addLoot(g, s, 'cr', b, 'Taglia'); }
}

// ---------- relitti ----------
function salvage(g, s, h, mult) {
  return withAct(g, () => salvage0(g, s, h, mult));
}
function salvage0(g, s, h, mult) {
  const pl = g.players[s];
  lootEvent(g, s, 'Relitto recuperato', h.obj.name);
  const m = (mult || 1) * D.mod(R.faction(pl), 'salvage');
  const loot = { cr: 10 + rnd(16), met: 8 + rnd(13), rare: rnd(5), sci: 3 + rnd(6) };
  if (h.obj.alien) { loot.rare += 4; loot.sci += 8; }
  const relic = !!h.obj.relic;
  if (relic) { loot.cr += 20; loot.rare += 8; loot.sci += 25; }
  const parts = [];
  for (const k in loot) { const v = Math.round(loot[k] * m); if (v > 0) { pl.res[k] += v; parts.push(v + ' ' + D.RES_NAME[k].toLowerCase()); addLoot(g, s, k, v); } }
  let extra = '';
  if (Math.random() < 0.3) { const c = pick(D.MARKET_POOL); pl.hand.push(c); extra = ` e la carta «${D.CARDS[c].n}»`; addLoot(g, s, 'card', c); }
  pl.stats.salvage++;
  log(g, `${g.seats[s].name} recupera ${h.obj.name}: ${parts.join(', ')}${extra}.`, s);
  if (relic) { giveSpecial(g, s, 'r', 'dalla reliquia dei Precursori'); log(g, `${g.seats[s].name} si impossessa della Reliquia dei Precursori!`, s); }
  else if (Math.random() < (h.obj.alien ? 0.6 : 0.25)) giveSpecial(g, s, h.obj.alien ? 'r' : null, 'dal relitto');
  const nm = h.obj.name;
  h.obj = null;
  if (!relic && Math.random() < 0.15) {
    const spot = neighbors(h.q, h.r).map(([q, r]) => g.hexes[key(q, r)]).find(n => n && !n.obj && !g.units.some(u => u.q === n.q && u.r === n.r));
    if (spot) { addAlien(g, 'umb', spot.q, spot.r); log(g, `Un'imboscata di Predoni Umbrali attendeva tra i resti di ${nm}!`, s); addLoot(g, s, 'note', 'Attenzione: un\'imboscata di Predoni Umbrali attendeva tra i resti!'); }
  }
}

// ---------- azioni del giocatore ----------
// ---------- super nave: abilità ----------
function abilReady(g, u, ab) { return !u.cd || !u.cd[ab] || g.turn >= u.cd[ab]; }
function useAbility(g, s, a) {
  const pl = g.players[s];
  const u = myUnit(g, s, a.unit);
  if (!u) return 'Nave non trovata.';
  const sd = D.SHIPS[u.type], ab = D.ABIL[a.ab];
  if (!ab || !(sd.abil || []).includes(a.ab)) return 'Questa nave non ha questa capacità.';
  if (!abilReady(g, u, a.ab)) return `${ab.n} di nuovo pronto al turno ${u.cd[a.ab]}.`;
  const h = ab.self ? g.hexes[key(u.q, u.r)] : g.hexes[key(a.q, a.r)];
  if (!h) return 'Bersaglio non valido.';
  if (dist(u, h) > ab.range) return `Bersaglio troppo lontano (massimo ${ab.range} esagoni).`;
  const setCd = () => { u.cd = u.cd || {}; u.cd[a.ab] = g.turn + ab.cd; };
  if (a.ab === 'hyper') {
    if (!pl.explored[key(h.q, h.r)]) return 'Puoi saltare solo in un settore esplorato.';
    if (!passable(g, h, s)) return 'Destinazione invalicabile o occupata.';
    if (u.sq) { delete u.sq; cleanSquads(g, s); }
    u.q = h.q; u.r = h.r; u.mp = 0; u.jumped = true; delete u.dest; delete u.mining;
    setCd();
    log(g, `${g.seats[s].name}: il ${sd.n} compie un salto iperspaziale.`, s);
    updateVision(g, s);
    return null;
  }
  if (u.attacked) return 'La nave ha già fatto fuoco in questo turno.';
  return withAct(g, () => {
    const o = h.obj;
    if (a.ab === 'annihilate') {
      if (!o || o.kind !== 'moon') return 'Il bersaglio deve essere una luna.';
      if (o.owner === s) return 'Non puoi distruggere una tua colonia.';
      if (o.owner !== null && o.owner !== undefined && g.players[o.owner].capital === key(h.q, h.r)) return 'Il nucleo di una capitale resiste al disintegratore.';
      const owner = o.owner;
      const ev = lootEvent(g, s, 'Disintegratore lunare', sd.n);
      h.obj = { kind: 'asteroids', name: 'Detriti di ' + o.name, dens: 3, res: { met: 260, rare: 30 }, resMax: { met: 260, rare: 30 } };
      if (owner !== null && owner !== undefined) {
        pl.stats.kills += 3;
        addLoot(g, s, 'pts', 6);
        report(g, owner, `Il ${sd.n} di ${g.seats[s].name} ha polverizzato la tua colonia su ${o.name}.`);
      }
      for (const x of g.units.filter(x => x.q === h.q && x.r === h.r && foe(g, s, x.s))) { x.hp -= 8; if (x.hp <= 0) killUnit(g, x); }
      if (ev) ev.notes.push(`${o.name} è stata ridotta in polvere: ora è un campo di asteroidi ricchissimo (260 metalli, 30 terre rare).`);
      log(g, `${g.seats[s].name} disintegra la luna ${o.name} con il ${sd.n}!`, s);
    } else if (a.ab === 'nuke') {
      if (o && o.kind === 'nest') {
        damageTarget(g, s, h, { kind: 'nest' }, 9999, u);
        addLoot(g, s, 'note', 'Il nido è stato vaporizzato dal bombardamento atomico.', 'Bombardamento atomico', sd.n);
      } else if (o && (o.kind === 'planet' || o.kind === 'moon') && o.natives) {
        damageTarget(g, s, h, { kind: 'natives' }, 9999, u);
        addLoot(g, s, 'note', `I nativi di ${o.name} sono stati annientati.`, 'Bombardamento atomico', sd.n);
      } else if (o && o.col && foe(g, s, o.owner)) {
        let n = 0;
        for (const t of o.tiles) { if (t.c) delete t.c; if (t.b && t.b !== 'hq') { t.b = null; delete t.lv; n++; } }
        delete (o.tiles.find(t => t.b === 'hq') || {}).lv;
        o.col.hp = 1; bombTroops(o);
        pl.stats.kills += 2;
        addLoot(g, s, 'pts', 4, 'Bombardamento atomico', sd.n);
        addLoot(g, s, 'note', `Su ${o.name} sono state rase al suolo ${n} strutture: resta solo il modulo di comando, con 1 punto di integrità.`);
        report(g, o.owner, `Bombardamento atomico del ${sd.n} di ${g.seats[s].name}: su ${o.name} sono state distrutte ${n} strutture.`);
      } else return 'Bersaglio non valido: serve una colonia nemica, un pianeta con nativi o un nido.';
      log(g, `${g.seats[s].name} scatena un bombardamento atomico su ${o.name}!`, s);
    } else if (a.ab === 'rain' || a.ab === 'tsar') {
      // area: il settore bersaglio e i 6 attorno
      const area = Object.values(g.hexes).filter(x => dist(x, h) <= 1);
      const isEnemyCol = x => x.obj && x.obj.col && foe(g, s, x.obj.owner);
      const hitsSomething = area.some(x => isEnemyCol(x) || (x.obj && (x.obj.kind === 'nest' || x.obj.natives)) || g.units.some(v => v.q === x.q && v.r === x.r && foe(g, s, v.s)));
      if (!hitsSomething) return 'Nessun bersaglio nemico in quell\'area.';
      const ev = lootEvent(g, s, ab.n, sd.n);
      const dmgU = a.ab === 'rain' ? 10 : 15;
      let killed = 0, razed = 0, hit = 0;
      for (const x of area) {
        for (const v of g.units.filter(v => v.q === x.q && v.r === x.r && foe(g, s, v.s))) { hit++; if (v.hp <= dmgU) killed++; damageTarget(g, s, x, { kind: 'unit', u: v }, dmgU, u); }
        const o = x.obj;
        if (!o) continue;
        if (o.kind === 'nest') damageTarget(g, s, x, { kind: 'nest' }, a.ab === 'rain' ? 12 : 9999, u);
        else if (o.natives) damageTarget(g, s, x, { kind: 'natives' }, a.ab === 'rain' ? 12 : 9999, u);
        else if (isEnemyCol(x)) {
          if (a.ab === 'rain') { o.col.hp = Math.max(1, o.col.hp - 12); hit++; report(g, o.owner, `La Pioggia orbitale di ${g.seats[s].name} ha colpito ${o.name}: 12 danni.`); }
          else {
            let n = 0;
            for (const t of o.tiles) { if (t.c) delete t.c; if (t.b && t.b !== 'hq') { t.b = null; delete t.lv; n++; } }
            delete (o.tiles.find(t => t.b === 'hq') || {}).lv;
            o.col.hp = 1; bombTroops(o); razed++;
            pl.stats.kills += 2; addLoot(g, s, 'pts', 4);
            report(g, o.owner, `La Zar Bomba di ${g.seats[s].name} ha raso al suolo ${n} strutture su ${o.name}.`);
            if (ev) ev.notes.push(`${o.name}: ${n} strutture rase al suolo.`);
          }
        }
      }
      if (ev) ev.notes.push(a.ab === 'rain' ? `Colpit${hit === 1 ? 'o 1 bersaglio' : `i ${hit} bersagli`} nell'area, ${killed} ${killed === 1 ? 'nave distrutta' : 'navi distrutte'}.` : (x => x ? x.replace(/^./, c => c.toUpperCase()) + '.' : 'L\'esplosione ha colpito nidi e nativi nell\'area.')([razed ? `${razed} ${razed === 1 ? 'colonia rasa' : 'colonie rase'} al suolo` : '', killed ? `${killed} ${killed === 1 ? 'nave distrutta' : 'navi distrutte'}` : ''].filter(Boolean).join(', ')));
      log(g, `${g.seats[s].name} scatena la ${ab.n} su ${placeOf(h)}!`, s);
    } else if (a.ab === 'lance') {
      const o = h.obj;
      const foes = g.units.filter(v => v.q === h.q && v.r === h.r && foe(g, s, v.s)).sort((x, y) => y.atk - x.atk || y.hp - x.hp);
      const ev = lootEvent(g, s, ab.n, sd.n);
      if (foes.length) { const v = foes[0]; const nm = unitName(v); damageTarget(g, s, h, { kind: 'unit', u: v }, 30, u); if (ev) ev.notes.push(g.units.includes(v) ? `${nm} colpito per 30 danni.` : `${nm} vaporizzato dal raggio.`); }
      else if (o && o.kind === 'nest') damageTarget(g, s, h, { kind: 'nest' }, 30, u);
      else if (o && o.natives) damageTarget(g, s, h, { kind: 'natives' }, 30, u);
      else if (o && o.col && foe(g, s, o.owner)) {
        o.col.hp = Math.max(1, o.col.hp - 25);
        const bs = o.tiles.filter(t => t.b && t.b !== 'hq');
        const gone = [];
        for (let i = 0; i < 2 && bs.length; i++) { const t = bs.splice(rnd(bs.length), 1)[0]; gone.push(D.BUILD[t.b].n); t.b = null; delete t.lv; delete t.c; }
        if (ev) ev.notes.push(`${o.name}: 25 danni${gone.length ? ', distrutti ' + gone.join(' e ') : ''}.`);
        report(g, o.owner, `Il Raggio di Prometeo di ${g.seats[s].name} ha colpito ${o.name}${gone.length ? ': distrutti ' + gone.join(' e ') : ''}.`);
        pl.stats.kills++; addLoot(g, s, 'pts', 2);
      } else return 'Bersaglio non valido: serve una nave nemica, una colonia nemica, un nido o dei nativi.';
      for (const x of Object.values(g.hexes)) if (dist(x, h) <= 2) pl.explored[key(x.q, x.r)] = true;
      log(g, `${g.seats[s].name} colpisce ${placeOf(h)} con il ${ab.n}.`, s);
    } else if (a.ab === 'dragon') {
      const ev = lootEvent(g, s, ab.n, sd.n);
      let nu = 0, nc = 0;
      for (const v of g.units) if (v.s === s && dist(v, u) <= 3 && v.hp < v.max) { v.hp = v.max; nu++; }
      for (const x of Object.values(g.hexes)) {
        if (!x.obj || !x.obj.col || x.obj.owner !== s || dist(x, u) > 3) continue;
        const st = R.colonyStats(x.obj, R.faction(pl));
        x.obj.col.hp = st.maxhp; x.obj.col.wall = g.turn + 2; nc++;
      }
      if (ev) ev.notes.push(`${nu === 0 ? 'Nessuna nave da riparare' : nu === 1 ? 'Riparata 1 nave' : `Riparate ${nu} navi`}. ${nc ? `${nc} ${nc === 1 ? 'colonia protetta' : 'colonie protette'} dalla Muraglia fino al turno ${g.turn + 2}: +5 difesa e +6 guarnigione.` : 'Nessuna colonia entro 3 esagoni.'}`);
      log(g, `${g.seats[s].name} alza la ${ab.n}.`, s);
      setCd();
      const le = pl.events && pl.events[pl.events.length - 1];
      if (le && le.act === g._act) { le.sup = a.ab; le.ship = u.type; }
      return null;
    } else return 'Capacità sconosciuta.';
    setCd();
    u.attacked = true; u.mp = Math.max(0, u.mp - 1);
    const le = pl.events && pl.events[pl.events.length - 1];
    if (le && le.act === g._act) { le.sup = a.ab; le.ship = u.type; }
    return null;
  });
}

function capitalHex(g, s) {
  const c = g.hexes[g.players[s].capital];
  if (c.obj && c.obj.owner === s) return c;
  return Object.values(g.hexes).find(h => h.obj && h.obj.owner === s) || c;
}

function myUnit(g, s, id) { return g.units.find(u => u.id === id && u.s === s); }

function playCard(g, s, a) {
  const pl = g.players[s];
  const id = pl.hand[a.i];
  if (!id) return 'Carta non valida.';
  const c = D.CARDS[id];
  if (pl.cp < c.cp) return 'Punti Comando insufficienti.';
  const u = a.unit ? myUnit(g, s, a.unit) : null;
  const h = a.hex ? g.hexes[a.hex] : null;
  const fac = R.faction(pl);
  const need = (cond, msg) => { if (!cond) throw new Error(msg); };
  try {
    switch (id) {
      case 'boost': need(u, 'Seleziona una tua nave.'); u.mp += 3; break;
      case 'mining': pl.res.met += 14; break;
      case 'funding': pl.res.cr += 20; break;
      case 'cells': pl.res.en += 14; break;
      case 'supply': pl.res.food += 10; pl.res.water += 8; break;
      case 'scan': need(h, 'Seleziona un esagono.'); revealAround(g, s, h, 4); break;
      case 'rapid': pl.halfBuild = true; break;
      case 'missile': {
        need(u, 'Seleziona una tua nave.');
        const t = g.units.find(x => foe(g, s, x.s) && dist(x, u) <= 1);
        need(t, 'Nessuna nave nemica o aliena accanto alla nave selezionata.');
        doAttack(g, u, g.hexes[key(t.q, t.r)], 6);
        break;
      }
      case 'shields': need(u, 'Seleziona una tua nave.'); u.hp += 5; break;
      case 'repair': need(u, 'Seleziona una tua nave.'); u.hp = Math.max(u.hp, u.max); break;
      case 'landing': {
        need(u, 'Seleziona una tua nave che si trova su un pianeta o satellite.');
        const hh = g.hexes[key(u.q, u.r)];
        need(hh.obj && (hh.obj.kind === 'planet' || hh.obj.kind === 'moon') && hh.obj.owner === null, 'La nave deve essere su un pianeta o satellite libero.');
        need(!hh.obj.natives, 'I nativi impediscono lo sbarco.');
        colonize(g, s, hh, true);
        break;
      }
      case 'eureka': pl.res.sci += 12; break;
      case 'plan': drawCards(pl, 2); break;
      case 'diplo': {
        if (h && h.obj && h.obj.natives) { log(g, `${g.seats[s].name} stabilisce un contatto pacifico con i ${h.obj.natives.n}.`, s); h.obj.natives = null; break; }
        need(u, 'Seleziona un pianeta con nativi, oppure una nave accanto a un alieno.');
        const t = g.units.find(x => x.s === -1 && dist(x, u) <= 1);
        need(t, 'Nessun alieno accanto alla nave selezionata.');
        killUnit(g, t);
        log(g, `${g.seats[s].name} convince ${D.ALIENS[t.race].n} a ritirarsi.`, s);
        break;
      }
      case 'spy': {
        const others = g.players.map((p, i) => i).filter(i => i !== s && g.players[i].alive && foe(g, s, i));
        need(others.length, 'Nessuna fazione da spiare (tregue e alleanze proteggono).');
        const v = others.reduce((b, i) => (g.players[i].res.cr > g.players[b].res.cr ? i : b));
        const vp = g.players[v];
        const cr = Math.min(15, vp.res.cr), sci = Math.min(8, vp.res.sci);
        vp.res.cr -= cr; vp.res.sci -= sci; pl.res.cr += cr; pl.res.sci += sci;
        log(g, `${g.seats[s].name} ruba ${cr} crediti e ${sci} scienza a ${g.seats[v].name}.`, s);
        break;
      }
      case 'yard': { const c2 = capitalHex(g, s); addUnit(g, 'cruiser', s, c2.q, c2.r); break; }
      case 'probe': { const c2 = capitalHex(g, s); addUnit(g, 'scout', s, c2.q, c2.r); break; }
      case 'bomb': {
        need(h, 'Seleziona il bersaglio.');
        need(g.units.some(x => x.s === s && dist(x, h) <= 1), 'Serve una tua nave sopra o accanto al bersaglio.');
        const tgs = hostileTargets(g, s, h).filter(t => t.kind !== 'unit');
        need(tgs.length, 'Nessun nido, nativo o colonia nemica nell\'esagono.');
        damageTarget(g, s, h, tgs[0], 8, null);
        log(g, `${g.seats[s].name} bombarda ${h.obj ? h.obj.name : 'il bersaglio'} dall'orbita.`, s);
        break;
      }
      case 'trade': need(pl.res.cr >= 15, 'Servono 15 crediti.'); pl.res.cr -= 15; pl.res.rare += 6; break;
      case 'salvage': {
        need(u, 'Seleziona una tua nave.');
        const w = Object.values(g.hexes).find(x => x.obj && x.obj.kind === 'wreck' && dist(x, u) <= 2);
        need(w, 'Nessun relitto entro 2 esagoni.');
        salvage(g, s, w, 2);
        break;
      }
      case 'terraform': {
        need(h && h.obj && h.obj.owner === s, 'Seleziona una tua colonia.');
        h.obj.rich.food = Math.min(3, h.obj.rich.food + 1); h.obj.rich.water = Math.min(3, h.obj.rich.water + 1);
        break;
      }
      case 'overclock': {
        need(h && h.obj && h.obj.owner === s, 'Seleziona una tua colonia.');
        const st = R.colonyStats(h.obj, fac);
        for (const k in st.net) if (st.net[k] > 0) pl.res[k] += st.net[k];
        break;
      }
      case 'reuse': for (const x of g.units) if (x.s === s) x.mp += 2; break;
      case 'constell': {
        for (const x of Object.values(g.hexes)) if (x.obj && x.obj.owner === s) { revealAround(g, s, x, 4); pl.res.cr += 6; }
        break;
      }
      case 'telescope': {
        const c2 = g.hexes[pl.capital];
        for (const x of Object.values(g.hexes)) if (x.obj && (x.obj.kind === 'planet' || x.obj.kind === 'moon') && dist(x, c2) <= 7) pl.explored[key(x.q, x.r)] = 1;
        break;
      }
      case 'lunar': { pl.res.sci += 15; const c2 = capitalHex(g, s); addUnit(g, 'colony', s, c2.q, c2.r); break; }
      case 'soyuz': for (const x of g.units) if (x.s === s) { x.hp = Math.max(x.hp, x.max); x.mp += 1; } break;
      case 'station': {
        pl.res.met += 15;
        for (const x of Object.values(g.hexes)) if (x.obj && x.obj.owner === s) x.obj.col.hp = R.colonyStats(x.obj, fac).maxhp;
        break;
      }
      case 'palace': pl.freeBuilds += 2; break;
      case 'silk': for (const x of Object.values(g.hexes)) if (x.obj && x.obj.owner === s) { pl.res.cr += 5; pl.res.food += 2; } break;
      default: return 'Carta sconosciuta.';
    }
  } catch (e) { return e.message; }
  pl.cp -= c.cp;
  pl.hand.splice(a.i, 1);
  pl.discard.push(id);
  log(g, `${g.seats[s].name} gioca «${c.n}».`, s);
  updateVision(g, s);
  return null;
}

function act(g, s, a) {
  if (g.phase !== 'play') return 'La partita non è in corso.';
  // la diplomazia si fa anche fuori dal proprio turno
  if (typeof a.type === 'string' && a.type.startsWith('dip')) return withAct(g, () => diplo(g, s, a));
  if (g.cur !== s) return 'Non è il tuo turno.';
  const pl = g.players[s];
  g._act = ['endTurn', 'forceEnd'].includes(a.type) ? 0 : (g._actSeq = (g._actSeq || 0) + 1);
  const err = (() => {
    switch (a.type) {
      case 'move': {
        const u = myUnit(g, s, a.unit);
        if (!u) return 'Nave non trovata.';
        const k = key(a.q, a.r);
        const grp = a.solo ? [u] : squadAt(g, u);
        for (const x of grp) {
          const reach = reachable(g, x);
          if (!reach.has(k)) return grp.length > 1 ? `${unitName(x)} della squadra non ha abbastanza movimento: la squadra si muove alla velocità della nave più lenta.` : 'Destinazione fuori portata.';
          x._c = reach.get(k);
        }
        for (const x of grp) { x.mp -= x._c; delete x._c; x.q = a.q; x.r = a.r; delete x.dest; delete x.mining; }
        updateVision(g, s);
        return null;
      }
      case 'route': {
        const u = myUnit(g, s, a.unit);
        if (!u) return 'Nave non trovata.';
        const grp = squadAt(g, u);
        if (a.cancel) { grp.forEach(x => delete x.dest); return null; }
        const h = g.hexes[key(a.q, a.r)];
        if (!h) return 'Destinazione non valida.';
        if (!findPath(g, u, h)) return 'Nessun percorso possibile verso quella destinazione.';
        grp.forEach(x => { x.dest = { q: a.q, r: a.r }; delete x.mining; });
        if (grp.length > 1) followSquadRoute(g, grp); else followRoute(g, u);
        updateVision(g, s);
        return null;
      }
      case 'attack': {
        const u = myUnit(g, s, a.unit);
        if (!u) return 'Nave non trovata.';
        if (u.atk <= 0) return 'Questa nave non ha armi.';
        if (u.attacked) return 'Questa nave ha già attaccato in questo turno.';
        const h = g.hexes[key(a.q, a.r)];
        if (!h || dist(u, h) > 1) return 'Il bersaglio deve essere adiacente o nello stesso esagono.';
        const grp = u.sq && !a.solo ? [u, ...squadAt(g, u).filter(x => x !== u && x.atk > 0 && !x.attacked)] : [u];
        if (grp.length > 1) return doSquadAttack(g, grp, h);
        const e = doAttack(g, u, h, null, null);
        if (e) return e;
        u.attacked = true; u.mp = Math.max(0, u.mp - 1);
        return null;
      }
      case 'squad': {
        const u = myUnit(g, s, a.unit);
        if (!u) return 'Nave non trovata.';
        if (a.op === 'form') {
          const here = g.units.filter(x => x.s === s && x.q === u.q && x.r === u.r && (x === u || x.type !== 'colony'));
          if (here.length < 2) return 'Servono almeno due tue navi nello stesso settore.';
          const sq = u.sq || here.find(x => x.sq) && here.find(x => x.sq).sq || (g.sqSeq = (g.sqSeq || 0) + 1);
          here.forEach(x => { x.sq = sq; });
          log(g, `${g.seats[s].name} forma la squadra ${sq} con ${here.length} navi.`, s);
        } else if (a.op === 'leave') { delete u.sq; delete u.dest; }
        else if (a.op === 'disband') { const sq = u.sq; g.units.forEach(x => { if (x.s === s && x.sq === sq) delete x.sq; }); }
        cleanSquads(g, s);
        return null;
      }
      case 'repair': case 'upgrade': {
        const u = myUnit(g, s, a.unit);
        if (!u) return 'Nave non trovata.';
        const h = g.hexes[key(u.q, u.r)];
        if (!h.obj || h.obj.owner !== s || !h.obj.col || !R.colonyStats(h.obj, R.faction(pl)).port) return 'La nave deve trovarsi su una tua colonia con uno Spazioporto.';
        if (a.type === 'repair') {
          if (u.hp >= u.max) return 'La nave è già integra.';
          const cost = D.repairCost(u);
          if (!R.canAfford(pl.res, cost)) return 'Risorse insufficienti per la riparazione.';
          for (const k in cost) pl.res[k] -= cost[k];
          u.hp = u.max;
          log(g, `${g.seats[s].name} ripara ${unitName(u)} allo spazioporto di ${h.obj.name}.`, s);
          return null;
        }
        const up = D.UPGRADES[a.up];
        if (!up) return 'Potenziamento sconosciuto.';
        if (!(pl.techs || []).includes(up.tech)) return `Prima serve la ricerca «${D.TECHS[up.tech].n}».`;
        u.up = u.up || [];
        if (u.up.includes(a.up)) return 'Questa nave ha già questo potenziamento.';
        if (up.armed && u.atk <= 0) return 'Serve una nave armata.';
        if (!D.canUpgrade(u, a.up)) return up.mech ? 'Questo potenziamento è solo per i mech.' : 'Questo potenziamento è solo per le forze di terra.';
        if (!R.canAfford(pl.res, up.cost)) return 'Risorse insufficienti.';
        for (const k in up.cost) pl.res[k] -= up.cost[k];
        u.up.push(a.up);
        if (up.fx.atk) u.atk += up.fx.atk;
        if (up.fx.hull) { u.max += up.fx.hull; u.hp += up.fx.hull; }
        if (up.fx.move) u.mp += up.fx.move;
        log(g, `${g.seats[s].name} installa ${up.n} su ${unitName(u)}.`, s);
        updateVision(g, s);
        return null;
      }
      case 'salvage': {
        const u = myUnit(g, s, a.unit);
        if (!u) return 'Nave non trovata.';
        const h = g.hexes[key(u.q, u.r)];
        if (!h.obj || h.obj.kind !== 'wreck') return 'Qui non c\'è un relitto.';
        if (u.acted) return 'La nave ha già agito.';
        salvage(g, s, h, hasMod(u, 'drone') ? 2 : 1);
        u.acted = true;
        return null;
      }
      case 'mine': {
        const u = myUnit(g, s, a.unit);
        if (!u) return 'Nave non trovata.';
        const h = g.hexes[key(u.q, u.r)];
        const neb = h.neb && !h.obj && D.SHIPS[u.type].nebula;
        if (!neb && (!h.obj || h.obj.kind !== 'asteroids')) return D.SHIPS[u.type].nebula ? 'Serve un campo di asteroidi o una nebulosa.' : 'Qui non ci sono asteroidi.';
        if (a.stop) { delete u.mining; return null; }
        if (u.mining) return 'La nave sta già estraendo.';
        if (!neb) { D.fieldInit(h.obj); if (h.obj.res.met <= 0) return 'Il campo è esaurito.'; }
        u.mining = true; u.miningSince = g.turn; u.mined = 0; u.acted = true; u.mp = 0; delete u.dest;
        if (u.sq) { delete u.sq; cleanSquads(g, s); }
        log(g, `${g.seats[s].name}: ${unitName(u)} avvia ${neb ? 'la raccolta nella nebulosa' : "l'estrazione su " + h.obj.name}.`, s);
        return null;
      }
      case 'colonize': {
        const u = myUnit(g, s, a.unit);
        if (!u || !D.SHIPS[u.type].colonizer) return 'Serve una nave colonia.';
        const h = g.hexes[key(u.q, u.r)];
        if (!h.obj || !(h.obj.kind === 'planet' || h.obj.kind === 'moon')) return 'Si può colonizzare solo un pianeta o un satellite.';
        if (h.obj.owner !== null) return 'Questo mondo è già colonizzato.';
        if (h.obj.natives) return 'I nativi ostili impediscono lo sbarco: pacificali o sconfiggili.';
        killUnit(g, u);
        colonize(g, s, h, false, D.SHIPS[u.type].ark);
        updateVision(g, s);
        return null;
      }
      case 'explore': {
        const h = g.hexes[a.hex];
        if (!h || !h.obj || h.obj.owner !== s) return 'Non è una tua colonia.';
        const p = h.obj;
        const t = p.tiles[a.tile];
        if (!t || t.rev) return 'Zona non valida.';
        if (!p.tiles.some(o => o.rev && dist(o, t) === 1)) return 'Puoi esplorare solo le zone vicine a quelle già esplorate.';
        if (p.col.exp === g.turn) return 'Questa colonia ha già inviato una spedizione in questo turno.';
        if (pl.res.en < 3) return 'Servono 3 energia per una spedizione.';
        pl.res.en -= 3;
        p.col.exp = g.turn;
        t.rev = true;
        let msg = `Spedizione su ${p.name}: scoperto ${D.TERR[t.t].n.toLowerCase()}.`;
        if (t.t === 'rovine' && !t.ev) {
          t.ev = true;
          lootEvent(g, s, 'Rovine aliene esplorate', p.name);
          const x = Math.random();
          if (x < 0.4) { pl.res.sci += 15; msg += ' Archivi alieni decifrati: +15 scienza.'; addLoot(g, s, 'sci', 15); addLoot(g, s, 'note', 'Archivi alieni decifrati.'); }
          else if (x < 0.7) { const c = pick(D.MARKET_POOL); pl.hand.push(c); msg += ` Tecnologia perduta: carta «${D.CARDS[c].n}».`; addLoot(g, s, 'card', c); addLoot(g, s, 'note', 'Una tecnologia perduta diventa una carta.'); }
          else if (x < 0.78) { pl.res.rare += 8; msg += ' Un deposito di terre rare: +8.'; addLoot(g, s, 'rare', 8); addLoot(g, s, 'note', 'Un deposito di terre rare.'); }
          else if (x < 0.9) { msg += ' Un manufatto alieno intatto!'; addLoot(g, s, 'note', 'Un manufatto alieno intatto!'); giveSpecial(g, s, null, 'dalle rovine'); }
          else { p.col.hp = Math.max(1, p.col.hp - 5); msg += ' Una trappola antica danneggia la colonia (-5 integrità).'; addLoot(g, s, 'note', 'Una trappola antica danneggia la colonia: -5 integrità.'); }
        }
        log(g, msg, s);
        return null;
      }
      case 'build': {
        const h = g.hexes[a.hex];
        if (!h || !h.obj || h.obj.owner !== s) return 'Non è una tua colonia.';
        const p = h.obj;
        const t = p.tiles[a.tile];
        if (!t || !t.rev) return 'Zona non esplorata.';
        if (t.b || t.c) return 'Zona già occupata.';
        if (!D.canBuildOn(a.b, t.t, p.ptype)) return 'Non si può costruire qui.';
        if (!D.isUnlocked(a.b, pl.techs)) return `Prima devi completare la ricerca «${D.TECHS[D.techFor(a.b)].n}».`;
        if (buildQueue(p).length >= D.MAX_QUEUE) return `La coda di costruzione di ${p.name} è piena (${D.MAX_QUEUE}).`;
        const slotsNow = colStats(g, h, pl).slots;
        if (p.col.ord && p.col.ord.t === g.turn && p.col.ord.n >= slotsNow) return `${p.name} ha già ricevuto ${slotsNow === 1 ? 'un ordine' : slotsNow + ' ordini'} in questo turno: una colonia avvia al massimo un ordine per cantiere a turno. Costruisci una Fabbrica per avere più cantieri.`;
        const cost = R.buildCost(a.b, pl);
        if (!R.canAfford(pl.res, cost)) return 'Risorse insufficienti.';
        const sus = R.sustainCheck(p, R.faction(pl), +a.tile, a.b);
        if (sus) return sus.msg;
        startBuild(g, s, p, t, a.b);
        if (!p.col.ord || p.col.ord.t !== g.turn) p.col.ord = { t: g.turn, n: 0 };
        p.col.ord.n++; t.c.t = g.turn;
        log(g, `${g.seats[s].name} avvia la costruzione di ${D.BUILD[a.b].n} su ${p.name}.`, s);
        return null;
      }
      case 'levelup': {
        const h = g.hexes[a.hex];
        if (!h || !h.obj || h.obj.owner !== s || !h.obj.col) return 'Non è una tua colonia.';
        const p = h.obj;
        const t = p.tiles[a.tile];
        if (!t || !t.b) return 'Qui non c\'è un edificio.';
        if (t.c) return 'Questo edificio è già in lavorazione.';
        const lv = (t.lv || 1) + 1;
        if (!D.BUILD[t.b].lv) return 'Questo edificio non si può potenziare.';
        if (lv > D.MAX_LV) return 'L\'edificio è già al livello massimo.';
        if (!D.canLevel(t.b, lv, pl.techs)) return `Il livello 3 richiede la ricerca «${D.TECHS[D.LV3_TECH].n}».`;
        if (buildQueue(p).length >= D.MAX_QUEUE) return `La coda di costruzione di ${p.name} è piena (${D.MAX_QUEUE}).`;
        const slotsNow = colStats(g, h, pl).slots;
        if (p.col.ord && p.col.ord.t === g.turn && p.col.ord.n >= slotsNow) return `${p.name} ha già usato tutti gli ordini di questo turno.`;
        const cost = R.upgradeCost(t.b, lv, pl);
        if (!R.canAfford(pl.res, cost)) return 'Risorse insufficienti.';
        const sus = R.sustainCheck(p, R.faction(pl), +a.tile, t.b, lv);
        if (sus) return sus.msg;
        startUpgrade(g, s, p, t);
        if (!p.col.ord || p.col.ord.t !== g.turn) p.col.ord = { t: g.turn, n: 0 };
        p.col.ord.n++; t.c.t = g.turn;
        log(g, `${g.seats[s].name} potenzia ${D.BUILD[t.b].n} al livello ${lv} su ${p.name}.`, s);
        return null;
      }
      case 'ability': return useAbility(g, s, a);
      case 'invade': { const u = myUnit(g, s, a.unit); if (!u) return 'Nave non trovata.'; return doInvade(g, s, u); }
      case 'garrison': case 'embark': case 'levy': case 'stance': case 'withdraw': return groundAct(g, s, a);
      case 'cancelShip': {
        const h = g.hexes[a.hex];
        if (!h || !h.obj || h.obj.owner !== s || !h.obj.col) return 'Non è una tua colonia.';
        const q = h.obj.col.yard || [], it = q[a.i];
        if (!it) return 'Ordine non trovato.';
        for (const k in it.paid) pl.res[k] += it.paid[k];
        q.splice(a.i, 1);
        return null;
      }
      case 'demolish': {
        const h = g.hexes[a.hex];
        if (!h || !h.obj || h.obj.owner !== s) return 'Non è una tua colonia.';
        const t = h.obj.tiles[a.tile];
        if (t && t.c) {
          for (const k in t.c.paid || {}) pl.res[k] += t.c.paid[k];
          if (t.c.t === g.turn && h.obj.col.ord && h.obj.col.ord.t === g.turn) h.obj.col.ord.n = Math.max(0, h.obj.col.ord.n - 1);
          delete t.c; return null;
        }
        if (!t || !t.b || t.b === 'hq') return 'Niente da demolire.';
        const b = D.BUILD[t.b];
        pl.res.met += Math.floor((b.cost.met || 0) / 2);
        t.b = null; delete t.lv;
        return null;
      }
      case 'buildShip': {
        const h = g.hexes[a.hex];
        if (!h || !h.obj || h.obj.owner !== s) return 'Non è una tua colonia.';
        const st = R.colonyStats(h.obj, R.faction(pl));
        if (!st.port) return 'Serve uno spazioporto in questa colonia.';
        if (!D.SHIPS[a.ship]) return 'Nave sconosciuta.';
        const miss = R.shipReqs(a.ship, st, pl, hasShipOrQueued(g, s, a.ship)).find(x => !x.ok);
        if (miss) return `Requisito mancante: ${miss.t}.`;
        if (g.units.some(u => u.q === h.q && u.r === h.r && foe(g, s, u.s))) return 'L\'orbita è occupata da nemici.';
        const cost = R.shipCost(a.ship, pl, playerTotals(g, s).factories);
        if (!R.canAfford(pl.res, cost)) return 'Risorse insufficienti.';
        const q = h.obj.col.yard = h.obj.col.yard || [];
        if (q.length >= D.SHIP_QUEUE) return `Il cantiere navale di ${h.obj.name} ha già ${D.SHIP_QUEUE} navi in ordine.`;
        for (const k in cost) pl.res[k] -= cost[k];
        const t = D.shipTime(a.ship, R.faction(pl));
        q.push({ ship: a.ship, left: t, tot: t, paid: cost, o: g.nextId++ });
        log(g, `${g.seats[s].name} ordina ${D.SHIPS[a.ship].n} al cantiere di ${h.obj.name} (${t} turn${t === 1 ? 'o' : 'i'}).`, s);
        return null;
      }
      case 'play': return playCard(g, s, a);
      case 'buy': {
        const id = pl.market[a.i];
        if (!id) return 'Carta non valida.';
        const price = D.CARDS[id].price;
        if (pl.res.sci < price) return 'Scienza insufficiente.';
        pl.res.sci -= price; pl.stats.sciSpent += price;
        pl.discard.push(id);
        pl.market.splice(a.i, 1);
        refillMarket(pl);
        log(g, `${g.seats[s].name} sviluppa la tecnologia «${D.CARDS[id].n}».`, s);
        return null;
      }
      case 'research': {
        pl.techs = pl.techs || [];
        const tc = D.TECHS[a.tech];
        if (!tc) return 'Ricerca sconosciuta.';
        if (pl.techs.includes(a.tech)) return 'Ricerca già completata.';
        if (!D.canResearch(a.tech, pl.techs)) return 'Prima completa le ricerche richieste.';
        if (pl.res.sci < tc.cost) return 'Scienza insufficiente.';
        pl.res.sci -= tc.cost; pl.stats.sciSpent += tc.cost;
        pl.techs.push(a.tech);
        log(g, `${g.seats[s].name} completa la ricerca «${tc.n}».`, s);
        return null;
      }
      case 'equip': {
        pl.specials = pl.specials || []; pl.doctrines = pl.doctrines || [];
        const id = pl.specials[a.i];
        if (!id) return 'Carta speciale non valida.';
        const sp = D.SPECIALS[id];
        if (sp.slot === 'ship') {
          const u = myUnit(g, s, a.unit);
          if (!u) return 'Scegli una tua nave.';
          u.mods = u.mods || [];
          if (u.mods.length >= D.shipSlots(u.type)) return `Questa nave ha già ${D.shipSlots(u.type)} moduli installati.`;
          if (sp.armed && D.SHIPS[u.type].atk <= 0) return 'Questo modulo serve solo su navi armate.';
          u.mods.push(id);
          if (sp.fx.atk) u.atk += sp.fx.atk;
          if (sp.fx.hull) { u.max += sp.fx.hull; u.hp += sp.fx.hull; }
          if (sp.fx.move) u.mp += sp.fx.move;
        } else if (sp.slot === 'colony') {
          const h = g.hexes[a.hex];
          if (!h || !h.obj || h.obj.owner !== s || !h.obj.col) return 'Scegli una tua colonia.';
          h.obj.col.mods = h.obj.col.mods || [];
          if (h.obj.col.mods.length >= D.COLONY_SLOTS) return 'Questa colonia ha già un protocollo attivo.';
          h.obj.col.mods.push(id);
        } else {
          if (pl.doctrines.length >= D.DOCTRINE_SLOTS) return `Hai già ${D.DOCTRINE_SLOTS} dottrine attive: rimuovine una.`;
          pl.doctrines.push(id);
        }
        pl.specials.splice(a.i, 1);
        log(g, `${g.seats[s].name} equipaggia «${sp.n}».`, s);
        updateVision(g, s);
        return null;
      }
      case 'unequip': {
        pl.specials = pl.specials || [];
        if (a.kind === 'doctrine') {
          const id = (pl.doctrines || [])[a.j];
          if (!id) return 'Dottrina non valida.';
          pl.doctrines.splice(a.j, 1); pl.specials.push(id);
        } else if (a.kind === 'colony') {
          const h = g.hexes[a.hex];
          if (!h || !h.obj || h.obj.owner !== s || !h.obj.col || !(h.obj.col.mods || [])[a.j]) return 'Protocollo non valido.';
          pl.specials.push(h.obj.col.mods.splice(a.j, 1)[0]);
        } else return 'I moduli delle navi sono installati in modo permanente.';
        return null;
      }
      case 'proto': {
        if (!R.canAfford(pl.res, D.PROTO_COST)) return `Servono ${D.PROTO_COST.rare} terre rare e ${D.PROTO_COST.sci} scienza.`;
        for (const k in D.PROTO_COST) pl.res[k] -= D.PROTO_COST[k];
        pl.stats.sciSpent += D.PROTO_COST.sci;
        lootEvent(g, s, 'Laboratorio prototipi', 'Nuovo prototipo');
        giveSpecial(g, s, null, 'dal laboratorio prototipi');
        return null;
      }
      case 'jump': {
        const u = myUnit(g, s, a.unit);
        if (!u || !hasMod(u, 'jump')) return 'Questa nave non ha il Salto quantico.';
        if (u.jumped) return 'La nave ha già saltato in questo turno.';
        const h = g.hexes[key(a.q, a.r)];
        if (!h || !pl.explored[key(a.q, a.r)]) return 'Puoi saltare solo in un esagono esplorato.';
        if (dist(u, h) > D.SPECIALS.jump.fx.jump) return 'Destinazione troppo lontana per il salto.';
        if (!passable(g, h, s)) return 'Destinazione occupata o invalicabile.';
        u.q = h.q; u.r = h.r; u.jumped = true; u.mp = 0; delete u.dest; delete u.mining;
        log(g, `${g.seats[s].name}: ${D.SHIPS[u.type].n} compie un salto quantico.`, s);
        updateVision(g, s);
        return null;
      }
      case 'refreshMarket': {
        if (pl.res.sci < 3) return 'Servono 3 scienza.';
        pl.res.sci -= 3; pl.market = []; refillMarket(pl);
        return null;
      }
      case 'discard': {
        if (!pl.hand[a.i]) return 'Carta non valida.';
        pl.discard.push(pl.hand.splice(a.i, 1)[0]);
        return null;
      }
      case 'endTurn': endTurn(g); return null;
      default: return 'Azione sconosciuta.';
    }
  })();
  g._act = 0;
  if (!err) checkVictory(g);
  return err;
}

// ---------- IA delle fazioni ----------
function moveToward(g, u, target) {
  const reach = reachable(g, u);
  let best = null, bd = dist(u, target), bc = 0;
  for (const [k, c] of reach) {
    const [q, r] = k.split(',').map(Number);
    const d = dist({ q, r }, target);
    if (d < bd || (d === bd && best && c < bc)) { best = [q, r]; bd = d; bc = c; }
  }
  if (best) { u.mp -= bc; u.q = best[0]; u.r = best[1]; }
}

// livello facile: IA semplice; normale e difficile usano server/ai.js
function aiTurn(g, s) {
  if ((g.seats[s].diff || 'normal') === 'easy') return aiTurnEasy(g, s);
  aiDiplomacy(g, s);
  return AI.aiTurn(g, s);
}
function aiTurnEasy(g, s) {
  const pl = g.players[s];
  const fac = R.faction(pl);
  const hexes = Object.values(g.hexes);
  const myCols = hexes.filter(h => h.obj && h.obj.owner === s);
  // difficoltà e strategia
  const seat = g.seats[s], DF = D.AIDIFF[seat.diff || 'normal'] || D.AIDIFF.normal, ST = seat.style || 'balanced';
  const aggroTurn = DF.aggro - (ST === 'conquer' ? 10 : 0);
  const atWar = (g.opts && g.opts.victory === 'annihil' && g.turn > 20) || (ST === 'conquer' && g.turn > aggroTurn + 6) || (seat.diff === 'hard' && g.turn > 50);
  aiDiplomacy(g, s);
  // carte senza bersaglio
  for (let i = pl.hand.length - 1; i >= 0; i--) {
    const id = pl.hand[i];
    if (['mining', 'funding', 'cells', 'supply', 'eureka', 'rapid', 'plan', 'silk', 'station', 'palace', 'lunar', 'yard', 'probe', 'reuse', 'constell', 'telescope', 'soyuz'].includes(id) && pl.cp >= D.CARDS[id].cp) {
      playCard(g, s, { i });
    }
  }
  // navi
  const targeted = new Set();
  for (const u of g.units.filter(x => x.s === s)) {
    if (!g.units.includes(u)) continue;
    const here = g.hexes[key(u.q, u.r)];
    const sd = D.SHIPS[u.type];
    if (sd.colonizer) {
      const cands = hexes.filter(h => h.obj && (h.obj.kind === 'planet' || h.obj.kind === 'moon') && h.obj.owner === null && !h.obj.natives && !targeted.has(key(h.q, h.r)) && !g.units.some(x => x.s !== s && x.q === h.q && x.r === h.r));
      cands.sort((a, b) => dist(a, u) - dist(b, u));
      const t = cands[0];
      if (!t) continue;
      targeted.add(key(t.q, t.r));
      if (t !== here) moveToward(g, u, t);
      const h2 = g.hexes[key(u.q, u.r)];
      if (h2 === t) { killUnit(g, u); colonize(g, s, t, false, sd.ark); }
    } else if (u.type === 'scout') {
      const w = hexes.filter(h => h.obj && h.obj.kind === 'wreck').sort((a, b) => dist(a, u) - dist(b, u))[0];
      if (w && dist(w, u) <= 10) {
        moveToward(g, u, w);
        if (u.q === w.q && u.r === w.r) salvage(g, s, w);
      } else {
        const t = pick(hexes);
        moveToward(g, u, t);
      }
    } else if (sd.mine) {
      if (u.mining) continue;
      const a = hexes.filter(h => h.obj && h.obj.kind === 'asteroids' && !g.units.some(x => x !== u && x.mining && x.q === h.q && x.r === h.r)).sort((a, b) => dist(a, u) - dist(b, u))[0];
      if (a && !(a.q === u.q && a.r === u.r)) moveToward(g, u, a);
      if (a && a.q === u.q && a.r === u.r) act(g, s, { type: 'mine', unit: u.id });
    } else if (u.atk > 0 && sd.conquer) {
      // annientamento: dopo il turno 20 l'IA va a caccia di colonie nemiche
      if (atWar && u.hp > 5) {
        const cols = hexes.filter(h => h.obj && h.obj.col && foe(g, s, h.obj.owner)).sort((a, b) => dist(a, u) - dist(b, u));
        const c0 = cols[0];
        if (c0 && dist(c0, u) <= 12) {
          const soft = c0.obj.col.hp <= R.colonyStats(c0.obj, R.faction(g.players[c0.obj.owner])).maxhp * D.LAND_HP;
          if (dist(c0, u) > (soft ? 0 : 1)) moveToward(g, u, c0); // difese abbattute: si prende l'orbita per lo sbarco
          if (dist(c0, u) <= 1 && !u.attacked && (!soft || hostileTargets(g, s, c0)[0].kind === 'unit')) { doAttack(g, u, c0); u.attacked = true; }
          continue;
        }
      }
      const near = hexes.filter(h => dist(h, u) <= 1 && hostileTargets(g, s, h).some(t => t.kind !== 'colony' && (t.kind !== 'unit' || t.u.s === -1 || g.turn > aggroTurn)));
      if (near.length && u.hp > 4) { doAttack(g, u, near[0]); continue; }
      const threats = g.units.filter(x => x.s === -1 && dist(x, u) <= 6);
      const nests = hexes.filter(h => h.obj && (h.obj.kind === 'nest' || (h.obj.natives && dist(h, u) <= 6)));
      const goal = threats.concat(nests).sort((a, b) => dist(a, u) - dist(b, u))[0];
      if (goal && u.hp > 5) {
        moveToward(g, u, goal);
        const tg = hexes.find(h => dist(h, u) <= 1 && hostileTargets(g, s, h).some(t => t.kind !== 'colony' && (t.kind !== 'unit' || t.u.s === -1)));
        if (tg) doAttack(g, u, tg);
      } else if (myCols.length) {
        moveToward(g, u, pick(myCols));
      }
    }
  }
  // costruzioni
  const tot = playerTotals(g, s);
  let builds = Math.max(1, 2 + DF.builds + Math.floor(myCols.length / 3) + (pl.freeBuilds > 0 ? 1 : 0));
  // piano per l'arma segreta: lo spazioporto migliore riceve fabbrica e linea di assemblaggio, poi tutto al livello III
  const forge = (pl.techs || []).length >= 13 ? myCols.map(h => ({ h, st: R.colonyStats(h.obj, fac) })).filter(x => x.st.port).sort((a, b) => b.st.port - a.st.port || b.h.obj.tiles.length - a.h.obj.tiles.length)[0] : null;
  const forgeOrder = forge ? [forge.h, ...shuffle(myCols.filter(h => h !== forge.h))] : shuffle(myCols.slice());
  for (const h of forgeOrder) {
    if (builds <= 0) break;
    const p = h.obj;
    const st = R.colonyStats(p, fac);
    if (buildQueue(p).length >= st.slots) continue;
    const prio = [];
    // bilancio del pianeta: prima energia, acqua e cibo dove mancano
    if (st.bal.en.net < 3 || st.off.some(o => o.k === 'en')) prio.push('fusion', 'geo', 'gascol', 'solar');
    if (st.bal.water.net < 1 || st.off.some(o => o.k === 'water')) prio.push('desal', 'icex');
    if (st.bal.food.net < 2 || st.off.some(o => o.k === 'food')) prio.push('farm', 'hydro');
    prio.push('mine', 'lab', 'hab', 'store', 'turret', 'market', 'refin', 'factory', 'antenna', 'solar', 'farm', 'flak', 'xeno', 'drill', 'bunker', 'shield', 'silo', 'assembly');
    if (ST === 'science') prio.unshift('lab', 'antenna');
    else if (ST === 'trade') prio.unshift('market', 'refin');
    else if (ST === 'expand') prio.unshift('hab', 'farm');
    else if (ST === 'conquer') prio.unshift('factory', 'turret');
    if (!st.port && myCols.length > 2 && Math.random() < (ST === 'conquer' ? 0.5 : 0.2)) prio.unshift('port');
    if (st.port && !p.tiles.some(t => t.b === 'barracks' || (t.c && t.c.b === 'barracks')) && (atWar || g.turn > 25)) prio.unshift('barracks');
    const isForge = forge && forge.h === h;
    if (isForge) for (const b of ['assembly', 'factory']) if (!p.tiles.some(t => t.b === b || (t.c && t.c.b === b))) prio.unshift(b);
    let done = false;
    for (const bid of prio) {
      if (!D.isUnlocked(bid, pl.techs)) continue;
      const cost = R.buildCost(bid, pl);
      if (!R.canAfford(pl.res, cost)) continue;
      let t = p.tiles.find(t => t.rev && !t.b && !t.c && D.canBuildOn(bid, t.t, p.ptype));
      if (!t) {
        const cand = p.tiles.find(t => !t.rev && !t.c && p.tiles.some(o => o.rev && dist(o, t) === 1) && D.canBuildOn(bid, t.t, p.ptype));
        if (cand) { cand.rev = true; t = cand; }
      }
      // sul pianeta dell'arma segreta l'IA demolisce una miniera per fare spazio
      if (!t && isForge && (bid === 'factory' || bid === 'assembly')) {
        t = p.tiles.find(x => (x.b === 'mine' || x.b === 'solar') && !x.c && D.canBuildOn(bid, x.t, p.ptype));
        if (t) { t.b = null; delete t.lv; }
      }
      if (!t) continue;
      if (R.sustainCheck(p, fac, p.tiles.indexOf(t), bid)) continue;
      startBuild(g, s, p, t, bid);
      done = true;
      break;
    }
    // potenziamenti degli edifici avanzati
    if (!done && g.turn > 12 && (isForge || Math.random() < 0.5)) {
      const ups = p.tiles.filter(t => t.b && !t.c && D.BUILD[t.b].lv && D.canLevel(t.b, (t.lv || 1) + 1, pl.techs) && (t.lv || 1) < D.MAX_LV);
      const order = isForge ? ['port', 'factory', 'assembly', 'lab'] : ['port', 'lab', 'factory', 'market', 'shield', 'turret'];
      ups.sort((a, b) => (order.indexOf(a.b) + 10) % 20 - (order.indexOf(b.b) + 10) % 20);
      if (isForge) { const k = ups.filter(t => order.includes(t.b)); if (k.length) ups.splice(0, ups.length, ...k); }
      for (const t of ups) {
        const cost = R.upgradeCost(t.b, (t.lv || 1) + 1, pl);
        if (R.canAfford(pl.res, cost) && pl.res.cr > 80 && !R.sustainCheck(p, fac, p.tiles.indexOf(t), t.b, (t.lv || 1) + 1)) { startUpgrade(g, s, p, t); done = true; break; }
      }
    }
    if (done) builds--;
  }
  // navi nuove
  const port = myCols.map(h => ({ h, st: R.colonyStats(h.obj, fac) })).filter(x => x.st.port).sort((a, b) => b.st.port - a.st.port)[0];
  if (port && !g.units.some(u => u.q === port.h.q && u.r === port.h.r && foe(g, s, u.s))) {
    const count = t => g.units.filter(u => u.s === s && u.type === t).length;
    const want = [];
    const war = g.units.filter(u => u.s === s && u.atk > 0).length - (ST === 'conquer' ? 3 : ST === 'science' || ST === 'trade' ? -1 : 0);
    const secret = Object.keys(D.SHIPS).find(k => D.SHIPS[k].secret && D.SHIPS[k].fac === fac.id);
    if (secret && !hasShipOrQueued(g, s, secret)) want.push(secret);
    if (port.st.port >= 3 && war < 4 + Math.floor(g.turn / 12)) want.push(Math.random() < 0.4 ? 'battleship' : 'destroyer');
    if (port.st.port >= 2 && war < 3 + Math.floor(g.turn / 12)) want.push(pick(['frigate', 'frigate', 'bomber', 'fighter']));
    if (port.st.port >= 2 && count('hauler') < 1 && g.turn > 25) want.push('hauler');
    if (ST === 'expand' ? count('colony') < 2 && myCols.length < 15 : count('colony') < 1 && myCols.length < 10 && g.turn % 3 === 0) want.push('colony');
    if (count('cruiser') < 2 + Math.floor(g.turn / 15)) want.push('cruiser');
    if (count('scout') < 1) want.push('scout');
    if (count('miner') < 1 && g.turn > 6) want.push('miner');
    for (const sid of want) {
      const cost = R.shipCost(sid, pl, tot.factories);
      if (R.shipReqs(sid, port.st, pl, false).some(x => !x.ok)) continue;
      if ((port.h.obj.col.yard || []).length >= 3) break;
      if (R.canAfford(pl.res, cost)) { act(g, s, { type: 'buildShip', hex: key(port.h.q, port.h.r), ship: sid }); break; }
    }
  }
  aiGround(g, s, atWar);
  // super navi e armi segrete: l'IA usa le capacità sul primo bersaglio utile
  for (const u of g.units.filter(x => x.s === s && D.SHIPS[x.type] && (D.SHIPS[x.type].abil || []).length)) {
    for (const ab of D.SHIPS[u.type].abil) {
      if (ab === 'hyper' || !g.units.includes(u)) continue;
      const A = D.ABIL[ab];
      if (A.self) {
        const hurt = g.units.some(v => v.s === s && dist(v, u) <= 3 && v.hp < v.max * 0.6) || myCols.some(h => dist(h, u) <= 3 && h.obj.col.hp < R.colonyStats(h.obj, fac).maxhp * 0.6);
        if (hurt) act(g, s, { type: 'ability', unit: u.id, ab, q: u.q, r: u.r });
        continue;
      }
      const tg = Object.values(g.hexes).filter(h => dist(h, u) <= A.range && h.obj && ((h.obj.col && foe(g, s, h.obj.owner)) || h.obj.kind === 'nest'));
      tg.sort((a, b) => (b.obj.col ? 1 : 0) - (a.obj.col ? 1 : 0));
      for (const h of tg) if (!act(g, s, { type: 'ability', unit: u.id, ab, q: h.q, r: h.r })) break;
    }
  }
  // spazioporto: l'IA ripara e potenzia gli incrociatori
  for (const u of g.units.filter(x => x.s === s && x.atk > 0 && D.SHIPS[x.type].conquer)) {
    const h = g.hexes[key(u.q, u.r)];
    if (!h.obj || h.obj.owner !== s || !h.obj.col || !R.colonyStats(h.obj, fac).port) continue;
    if (u.hp < u.max) act(g, s, { type: 'repair', unit: u.id });
    if (pl.res.cr > 70) for (const id of Object.keys(D.UPGRADES)) if (!(u.up || []).includes(id) && (pl.techs || []).includes(D.UPGRADES[id].tech) && D.canUpgrade(u, id) && R.canAfford(pl.res, D.UPGRADES[id].cost)) { act(g, s, { type: 'upgrade', unit: u.id, up: id }); break; }
  }
  // carte speciali: l'IA equipaggia tutto quello che può
  pl.specials = pl.specials || [];
  for (let i = pl.specials.length - 1; i >= 0; i--) {
    const sp = D.SPECIALS[pl.specials[i]];
    if (sp.slot === 'doctrine') act(g, s, { type: 'equip', i });
    else if (sp.slot === 'colony') { const h = myCols.find(c => !(c.obj.col.mods || []).length); if (h) act(g, s, { type: 'equip', i, hex: key(h.q, h.r) }); }
    else { const u = g.units.find(x => x.s === s && (x.mods || []).length < D.shipSlots(x.type) && (!sp.armed || D.SHIPS[x.type].atk > 0) && (x.type === 'cruiser' || !sp.armed)); if (u) act(g, s, { type: 'equip', i, unit: u.id }); }
  }
  if (pl.res.rare >= 20 && pl.res.sci >= 40) act(g, s, { type: 'proto' });
  // ricerca: prima le tecnologie, poi le carte
  pl.techs = pl.techs || [];
  const avail = Object.keys(D.TECHS).filter(t => D.canResearch(t, pl.techs)).sort((a, b) => D.TECHS[a].cost - D.TECHS[b].cost);
  const canRes = avail.length && pl.res.sci >= D.TECHS[avail[0]].cost;
  if (canRes) act(g, s, { type: 'research', tech: avail[0] });
  // mercato (la scienziata compra carte anche dopo aver ricercato)
  if ((ST === 'science' || !canRes) && pl.res.sci > 30) {
    const i = pl.market.findIndex(id => D.CARDS[id].price <= pl.res.sci - 4);
    if (i >= 0) act(g, s, { type: 'buy', i });
  }
  updateVision(g, s);
}

// ---------- alieni ----------
function aliensTurn(g) {
  const hexes = Object.values(g.hexes);
  for (const h of hexes) {
    if (!h.obj || h.obj.kind !== 'nest') continue;
    h.obj.hp = Math.min(h.obj.max, h.obj.hp + 1);
    if (--h.obj.timer <= 0) {
      h.obj.timer = 7 + rnd(5);
      const nearby = g.units.filter(u => u.s === -1 && dist(u, h) <= 4).length;
      const total = g.units.filter(u => u.s === -1).length;
      if (nearby < 3 && total < 3 + Math.floor(g.turn / 6)) {
        const spot = neighbors(h.q, h.r).map(([q, r]) => g.hexes[key(q, r)]).find(n => n && passable(g, n, -1) && !g.units.some(u => u.q === n.q && u.r === n.r));
        if (spot) addAlien(g, h.obj.race, spot.q, spot.r);
      }
    }
  }
  const aggro = Math.min(6, 3 + Math.floor(g.turn / 10));
  for (const a of g.units.filter(u => u.s === -1)) {
    if (!g.units.includes(a)) continue;
    a.mp = D.ALIENS[a.race].mp;
    const targets = [];
    for (const u of g.units) if (u.s >= 0 && dist(u, a) <= aggro && !hasMod(u, 'holo')) targets.push(u);
    for (const h of hexes) if (h.obj && h.obj.col && h.obj.owner !== null && dist(h, a) <= aggro) targets.push(h);
    targets.sort((x, y) => dist(x, a) - dist(y, a));
    const t = targets[0];
    if (!t) {
      const n = pick(neighbors(a.q, a.r));
      const nh = g.hexes[key(n[0], n[1])];
      if (passable(g, nh, -1) && Math.random() < 0.6) { a.q = nh.q; a.r = nh.r; }
      continue;
    }
    if (dist(t, a) > 1) moveToward(g, a, t);
    if (dist(t, a) <= 1) {
      const h = g.hexes[key(t.q, t.r)];
      const tg = t.type ? { kind: 'unit', u: t } : { kind: 'colony' };
      const victim = t.type ? t.s : h.obj.owner;
      const roll = combatRoll(g, a, h, tg);
      const dmg = roll.dmg;
      const label = t.type ? unitName(t) : 'la colonia su ' + h.obj.name;
      const attI = unitInfo(g, a), defB = targetInfo(g, h, tg);
      const scene = sceneInfo(g, h, tg, a, tg.kind === 'unit' ? planetGuns(g, h, t.s) : null, null);
      const ret = damageTarget(g, -1, h, tg, dmg, a);
      const defA = afterInfo(g, h, tg, defB);
      log(g, `${D.ALIENS[a.race].n} attacca ${label} di ${nameOf(g, victim)} (${dmg} danni).`, victim);
      report(g, victim, `${D.ALIENS[a.race].n} ha attaccato ${label} (${dmg} danni).`);
      if (ret) { a.hp -= ret; if (a.hp <= 0) { killUnit(g, a); log(g, `${D.ALIENS[a.race].n} viene abbattuto dalla risposta difensiva.`, victim); } }
      combatEvent(g, attI, Object.assign({}, attI, { hp: Math.max(0, a.hp), dead: !g.units.includes(a) }), defB, defA, { scene, dmg, roll, fixed: 0, ret, retBlocked: 0, notes: ['Attacco alieno durante il turno degli alieni.'] }, h);
    }
  }
}

// ---------- vista per un giocatore ----------
function viewFor(g, s) {
  const base = { saved: !!g.saved, savedAt: g.savedAt || null, rkey: (g.seats[s] && g.seats[s].rkey) || null, code: g.code, opts: g.opts || { victory: 'std', size: 'm' }, radius: g.radius || 9, phase: g.phase, seats: g.seats.map(x => ({ name: x.name, fid: x.fid, ai: x.ai, host: !!x.host, online: !!x.online, diff: x.ai ? x.diff || 'normal' : undefined, style: x.ai ? (g.phase === 'lobby' ? x.style || 'rnd' : x.style0 === 'rnd' && g.phase !== 'over' ? 'rnd' : x.style) : undefined })), you: s, ver: g.ver, tutorial: !!g.tutorial };
  if (g.phase === 'lobby') return base;
  const pl = g.players[s];
  const vis = s >= 0 ? visibleSet(g, s) : new Set(Object.keys(g.hexes));
  const explored = s >= 0 ? pl.explored : null;
  const hexes = {};
  for (const k in g.hexes) {
    const h = g.hexes[k];
    if (explored && !explored[k]) { hexes[k] = { q: h.q, r: h.r, fog: 2 }; continue; }
    hexes[k] = { ...h, fog: vis.has(k) ? 0 : 1 };
    if (h.obj && h.obj.tiles && h.obj.owner !== s) {
      // la superficie altrui non si vede
      hexes[k] = { ...hexes[k], obj: { ...h.obj, tiles: undefined, nTiles: h.obj.tiles.length, nBuild: h.obj.tiles.filter(t => t.b).length } };
      if (h.obj.col) {
        const { troops, inv, ...col } = h.obj.col, o2 = hexes[k].obj;
        o2.col = col;
        if (inv) col.inv = inv.s === s ? inv : { s: inv.s, ctl: inv.ctl };
        // ricognizione: di una colonia nemica in vista si stimano guarnigione e integrità massima
        if (vis.has(k) && s >= 0) {
          const gr = garrisonOf(g, h);
          o2.intel = { gar: gr.base, militia: gr.militia, fixed: gr.fixed, troops: (troops || []).length, maxhp: R.colonyStats(h.obj, R.faction(g.players[h.obj.owner])).maxhp, why: landingError(g, s, h) };
        }
      }
    }
  }
  const units = g.units.filter(u => vis.has(key(u.q, u.r)));
  const players = g.players.map((p, i) => {
    const o = { fid: p.fid, alive: p.alive, score: score(g, i), colonies: Object.values(g.hexes).filter(h => h.obj && h.obj.owner === i).length, ships: g.units.filter(u => u.s === i).length, hand: p.hand.length };
    if (i === s) Object.assign(o, { res: p.res, cp: p.cp, handCards: p.hand, deck: p.deck.length, discard: p.discard.length, market: p.market, techs: p.techs || [], report: p.report || [], events: p.events || [], specials: p.specials || [], doctrines: p.doctrines || [], freeBuilds: p.freeBuilds, halfBuild: p.halfBuild, capital: p.capital, stats: p.stats, totals: (t => ({ ...t, colonies: t.colonies.map(h => key(h.q, h.r)) }))(playerTotals(g, i)) });
    return o;
  });
  const dip = Object.entries(g.dip || {}).map(([k, r]) => { const [a, b] = k.split('|').map(Number); return { a, b, st: r.st, since: r.since, until: r.until }; });
  const offers = (g.offers || []).filter(o => o.from === s || o.to === s);
  const gev = (g.gev || []).map(e => ({ ...e }));
  return { ...base, turn: g.turn, cur: g.cur, hexes, units, players, log: g.log.slice(-60), winner: g.winner, dip, offers, gev, gevHist: g.gevHist || [] };
}

const AI = require('./ai.js')({ D, R, act, foe, allied, score, visibleSet, playerTotals, defenseOf, hostileTargets, garrisonOf, landingError, invasionForecast, breachOf, garrisonCap, planetGuns, hasMod, modFx, colStats, hasShipOrQueued });

module.exports = { newGame, startGame, act, viewFor, reachable, D, R, endTurn, aiTurn, aiGround, invasionForecast, landingError, orbitControl, garrisonOf, log, startGalEvent, relOf, foe, diplo };
