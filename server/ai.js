// Intelligenza artificiale dei livelli normale e difficile.
// Gioca con le stesse azioni di un giocatore umano (act): stessi costi, stessi ordini per turno, stessa nebbia di guerra.
// Il livello facile usa ancora l'IA semplice in engine.js.
module.exports = E => {
  const { D, R } = E;
  const { key, dist, neighbors } = D;
  const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // aggro: turno da cui attacca le altre fazioni; orders: ordini di costruzione per turno;
  // cols: colonie a cui punta; fleet: navi da guerra volute (base + una ogni «per» turni)
  const LEVEL = {
    normal: { aggro: 16, orders: n => 2 + Math.floor(n / 4), cols: 11, fleet: 2, per: 6, parallel: 1, minRatio: 1.5, upgrades: 2, buy: 1 },
    hard: { aggro: 9, orders: () => 99, cols: 30, fleet: 3, per: 4, parallel: 5, minRatio: 1.2, upgrades: 9, buy: 9 },
  };
  const STYLE = {
    balanced: { fleet: 1, aggro: 0, sci: 1, cr: 1, cols: 1 },
    conquer: { fleet: 1.5, aggro: -4, sci: 0.85, cr: 1, cols: 0.9 },
    expand: { fleet: 0.85, aggro: 2, sci: 1, cr: 1, cols: 1.4 },
    science: { fleet: 0.8, aggro: 4, sci: 1.5, cr: 1, cols: 1 },
    trade: { fleet: 0.8, aggro: 4, sci: 1, cr: 1.35, cols: 1 },
  };
  const RESEARCH = {
    balanced: ['industria', 'comunicazioni', 'difesaplan', 'agricoltura', 'raffinazione', 'automazione', 'geotermia', 'megastrutture', 'robotica'],
    conquer: ['industria', 'difesaplan', 'comunicazioni', 'raffinazione', 'balistica', 'agricoltura', 'automazione', 'megastrutture'],
    expand: ['agricoltura', 'industria', 'comunicazioni', 'difesaplan', 'geotermia', 'automazione', 'raffinazione'],
    science: ['comunicazioni', 'industria', 'agricoltura', 'raffinazione', 'quantica', 'geotermia', 'fusione', 'automazione'],
    trade: ['comunicazioni', 'industria', 'agricoltura', 'difesaplan', 'raffinazione', 'automazione', 'geotermia'],
  };
  const FIX = { en: ['fusion', 'gascol', 'geo', 'solar'], food: ['farm', 'hydro'], water: ['desal', 'icex'] };
  // carte utili da comprare al mercato e quante copie tenerne nel mazzo
  const BUY = { landing: 3, yard: 2, spy: 1, overclock: 1, eureka: 1, plan: 2, funding: 3, diplo: 1 };

  // ---------- quadro della situazione ----------
  function context(g, s) {
    const pl = g.players[s], seat = g.seats[s];
    const c = {
      g, s, pl, fac: R.faction(pl), hard: seat.diff === 'hard', LV: LEVEL[seat.diff] || LEVEL.normal, ST: STYLE[seat.style] || STYLE.balanced, style: seat.style || 'balanced',
      hexes: Object.values(g.hexes), annihil: !!(g.opts && g.opts.victory === 'annihil'), taken: new Set(), spears: [], assigned: new Set(),
    };
    c.aggro = c.LV.aggro + c.ST.aggro;
    refresh(c);
    return c;
  }
  function refresh(c) {
    const { g, s, pl } = c;
    c.vis = E.visibleSet(g, s);
    c.cols = c.hexes.filter(h => h.obj && h.obj.owner === s && h.obj.col);
    c.foes = g.units.filter(u => E.foe(g, s, u.s) && c.vis.has(key(u.q, u.r)));
    c.known = c.hexes.filter(h => h.obj && pl.explored[key(h.q, h.r)]);
    c.enemyCols = c.known.filter(h => h.obj.col && E.foe(g, s, h.obj.owner));
    c.rivalCols = c.known.filter(h => h.obj.col && h.obj.owner !== s);
    // settori pericolosi per le navi disarmate
    c.danger = new Set();
    for (const u of c.foes) if (u.atk > 0) for (const h of c.hexes) if (dist(h, u) <= 1) c.danger.add(key(h.q, h.r));
  }
  const act = (c, a) => E.act(c.g, c.s, a);
  // azioni di routine: non riempiono il diario di tutti i giocatori
  function quiet(c, a) { c.g._quiet = true; try { return E.act(c.g, c.s, a); } finally { delete c.g._quiet; } }
  const mine = c => c.g.units.filter(u => u.s === c.s);
  const isWar = u => u.atk > 0 && !!D.SHIPS[u.type].conquer;
  const isTroopType = u => !!(D.SHIPS[u.type] && D.SHIPS[u.type].gatk);
  const isTroop = u => !!D.SHIPS[u.type].gatk;
  const freeWorld = (c, h) => h.obj && (h.obj.kind === 'planet' || h.obj.kind === 'moon') && h.obj.owner === null && !h.obj.natives && !c.foes.some(u => u.q === h.q && u.r === h.r);
  const threatNear = (c, h, r) => sum(c.foes.filter(u => u.atk > 0 && dist(u, h) <= r), u => u.atk + u.hp / 4);
  const frontier = (c, h) => c.rivalCols.reduce((m, e) => Math.min(m, dist(e, h)), 99);

  // ---------- movimento ----------
  // distanze (in passi) da una nave; le navi civili evitano i settori pericolosi
  function distances(c, u, civil) {
    const { g } = c, sail = E.hasMod(u, 'sail');
    const blocked = new Set(g.units.filter(x => x.s !== c.s && !E.allied(g, c.s, x.s) && c.vis.has(key(x.q, x.r))).map(x => key(x.q, x.r)));
    const start = key(u.q, u.r), cost = new Map([[start, 0]]), prev = new Map(), buckets = [[start]];
    for (let d = 0; d < buckets.length; d++) for (const k of buckets[d] || []) {
      if (cost.get(k) !== d) continue;
      const h = g.hexes[k];
      for (const [q, r] of neighbors(h.q, h.r)) {
        const nk = key(q, r), n = g.hexes[nk];
        if (!n || blocked.has(nk) || (n.obj && (n.obj.kind === 'star' || n.obj.kind === 'nest'))) continue;
        const nd = d + (n.neb && !sail ? 2 : 1) + (civil && c.danger.has(nk) ? 5 : 0);
        if (cost.has(nk) && cost.get(nk) <= nd) continue;
        cost.set(nk, nd); prev.set(nk, k); (buckets[nd] = buckets[nd] || []).push(nk);
      }
    }
    return { cost, prev, start };
  }
  // costo per arrivare a una certa distanza dal bersaglio
  function approach(c, D0, t, within) {
    let best = null;
    const opts = within ? [t, ...neighbors(t.q, t.r).map(([q, r]) => c.g.hexes[key(q, r)]).filter(Boolean)] : [t];
    for (const h of opts) { const k = key(h.q, h.r); if (D0.cost.has(k) && (!best || D0.cost.get(k) < best.d)) best = { k, d: D0.cost.get(k) }; }
    return best;
  }
  // porta l'unità (o la sua squadra) il più avanti possibile verso il settore k
  function advance(c, u, D0, k) {
    if (k === D0.start) return true;
    const path = [];
    for (let x = k; x !== undefined && x !== D0.start; x = D0.prev.get(x)) path.push(x);
    for (const x of path) {
      const h = c.g.hexes[x];
      if (dist(h, u) > 1 && D0.cost.get(x) > u.mp + 5) continue;
      if (!act(c, { type: 'move', unit: u.id, q: h.q, r: h.r })) { c.vis = E.visibleSet(c.g, c.s); return x === k; }
    }
    return false;
  }

  // ---------- flotta ----------
  function groups(c) {
    const by = {};
    for (const u of mine(c)) if (isWar(u)) (by[key(u.q, u.r)] = by[key(u.q, u.r)] || []).push(u);
    const out = [];
    for (const us of Object.values(by)) {
      us.sort((a, b) => b.hp / b.max - a.hp / a.max);
      const fit = us.filter(u => u.hp > u.max * 0.45), hurt = us.filter(u => !fit.includes(u));
      for (let i = 0; i < fit.length; i += 7) out.push(fit.slice(i, i + 7));
      if (hurt.length) out.push(Object.assign(hurt, { hurt: true }));
    }
    for (const u of mine(c)) delete u.sq;
    for (const gr of out) if (gr.length > 1) { const sq = c.g.sqSeq = (c.g.sqSeq || 0) + 1; gr.forEach(u => { u.sq = sq; }); }
    return out.sort((a, b) => sum(b, u => u.hp) - sum(a, u => u.hp));
  }
  // integrità sotto la quale le truppe possono sbarcare
  const softHp = (c, h) => Math.floor(R.colonyStats(h.obj, R.faction(c.g.players[h.obj.owner])).maxhp * D.LAND_HP);
  const landed = (c, h) => h.obj.col && h.obj.col.inv && h.obj.col.inv.s === c.s;
  // truppe libere (non ancora assegnate a un altro sbarco) che bastano a prendere questa colonia,
  // una volta abbattute le difese; null se non bastano
  function landingForce(c, h, gr) {
    const p = h.obj, free = mine(c).filter(u => isTroop(u) && !c.assigned.has(u.id));
    if (landed(c, h)) return forecast(c, h, [], 'advance').win ? [] : free.slice().sort((a, b) => dist(a, h) - dist(b, h)).slice(0, 4);
    if (!free.length || p.col.inv) return null;
    const hp = p.col.hp, chrono = (p.col.mods || []).includes('chrono');
    p.col.hp = Math.min(hp, softHp(c, h));
    const wins = us => R.groundForecast(us, p.ptype, R.orbitSupport(gr), E.garrisonOf(c.g, h, E.breachOf(us)), { stance: 'advance', chrono }).win;
    let out = null;
    if (wins(free)) {
      free.sort((a, b) => dist(a, gr[0]) - dist(b, gr[0]));
      let n = 1;
      while (n < free.length && !wins(free.slice(0, n))) n++;
      out = free.slice(0, n + 1); // una di riserva
    }
    p.col.hp = hp;
    return out;
  }
  // esito medio di un attacco del gruppo su un settore
  function estimate(c, gr, h) {
    const tgs = E.hostileTargets(c.g, c.s, h).filter(t => t.kind !== 'unit' || c.vis.has(key(h.q, h.r)));
    let rounds = 0, loss = 0;
    for (const tg of tgs) {
      const df = E.defenseOf(c.g, h, tg);
      const def = df.base + sum(df.bon, x => x.v), planet = tg.kind !== 'unit';
      const dmg = sum(gr, u => (Math.max(1, u.atk - def + 3 + (planet ? E.modFx(u, 'siegeDmg') : 0)) + 0.7) * (planet && D.SHIPS[u.type].siege || 1));
      let hp, ret, guns = 0;
      if (tg.kind === 'unit') { const pg = gr.every(u => E.modFx(u, 'emp')) ? null : E.planetGuns(c.g, h, tg.u.s); hp = tg.u.hp; guns = pg ? pg.ret : 0; ret = (tg.u.atk > 0 ? tg.u.atk / 2 + 0.5 : 0) + guns; }
      else if (tg.kind === 'nest') { hp = h.obj.hp; ret = 3; }
      else if (tg.kind === 'natives') { hp = h.obj.natives.hp; ret = 3; }
      else { const st = R.colonyStats(h.obj, R.faction(c.g.players[h.obj.owner])); hp = h.obj.col.hp - softHp(c, h); ret = guns = Math.floor(st.def / 2) + st.ret; if (hp <= 0) { rounds += 2; continue; } rounds += 2; }
      const n = Math.max(1, Math.ceil(hp / dmg));
      rounds += n; loss += ret * (n - 1) + guns + (tg.kind === 'unit' ? tg.u.atk * 0.7 * (n - 1) : 0);
    }
    return { n: tgs.length, rounds, loss };
  }
  function targets(c) {
    const { g } = c, out = new Map();
    const add = (h, v, kind) => { const k = key(h.q, h.r), o = out.get(k); if (o) { o.v += v; if (kind === 'colony') o.kind = kind; } else out.set(k, { h, v, kind }); };
    const top = Math.max(...g.players.map((p, i) => (p.alive && i !== c.s ? E.score(g, i) : 0)));
    const lead = o => { const sc = E.score(g, o); return (sc >= top ? 1.25 : 1) * (!c.annihil && sc > D.WIN_SCORE * 0.6 ? (c.hard ? 1.8 : 1.3) : 1); };
    const hit = o => ((c.pl.hitBy || {})[o] || -99) >= g.turn - 6;
    for (const u of c.foes) {
      const h = g.hexes[key(u.q, u.r)];
      const near = c.cols.reduce((m, x) => Math.min(m, dist(x, h)), 99);
      if (u.s >= 0 && g.turn < c.aggro && near > 2 && !hit(u.s)) continue;
      add(h, 4 + (u.s >= 0 ? u.atk * 0.6 : 0) + (near <= 2 && (u.atk > 0 || isTroopType(u)) ? 12 - 3 * near : 0) + (h.obj && h.obj.owner === c.s && h.obj.col && h.obj.col.inv ? 15 : 0), 'unit');
    }
    for (const h of c.known) {
      const o = h.obj;
      if (!o) continue;
      if (o.kind === 'nest') add(h, 13, 'nest');
      else if (o.natives) add(h, 7, 'natives');
      else if (o.col && E.foe(g, c.s, o.owner) && (g.turn >= c.aggro || hit(o.owner))) {
        const cap = g.players[o.owner].capital === key(h.q, h.r);
        add(h, (14 + sum(o.tiles, t => (t.b ? t.lv || 1 : 0)) * 1.1 + (cap ? 8 : 0)) * lead(o.owner) * (c.style === 'conquer' ? 1.3 : 1) * (landed(c, h) ? 3 : 1) * (c.pl.aiGoal === key(h.q, h.r) ? 1.5 : 1), 'colony');
      }
    }
    return [...out.values()];
  }
  function chooseTarget(c, gr, tgs, D0, only) {
    const mp = Math.max(1, Math.min(...gr.map(u => D.SHIPS[u.type].mp + D.mod(c.fac, 'move') + E.modFx(u, 'move')))), hp = sum(gr, u => u.hp);
    let best = null;
    for (const t of tgs) {
      if (only && dist(gr[0], t.h) > 1) continue;
      const a = approach(c, D0, t.h, 1);
      if (!a) continue;
      const est = estimate(c, gr, t.h);
      if (!est.n || (t.kind === 'colony' && !c.spears.some(x => x.h === t.h) && !landingForce(c, t.h, gr))) continue;
      // le navi nemiche attorno al bersaglio contano come rischio
      const guard = sum(c.foes.filter(u => u.atk > 0 && dist(u, t.h) <= 2 && !(u.q === t.h.q && u.r === t.h.r)), u => u.atk);
      const risk = est.loss + guard * 0.6 * est.rounds;
      if (est.rounds > 6 || risk * c.LV.minRatio > hp) continue;
      const turns = Math.max(0, a.d - gr[0].mp) / mp + est.rounds;
      if (turns > 12) continue;
      const v = t.v * (c.taken.has(key(t.h.q, t.h.r)) && t.kind !== 'colony' ? 0.3 : 1) * (1 - 0.6 * risk / hp) / (turns + 1.5);
      if (!best || v > best.val) best = { ...t, val: v, a };
    }
    return best;
  }
  function combatCards(c, gr, h) {
    const has = id => c.pl.hand.indexOf(id), cp = id => c.pl.cp >= D.CARDS[id].cp;
    const hk = key(h.q, h.r);
    const hostile = E.hostileTargets(c.g, c.s, h)[0];
    if (!hostile) return;
    if (hostile.kind !== 'unit' && has('bomb') >= 0 && cp('bomb')) {
      const hp = hostile.kind === 'nest' ? h.obj.hp : hostile.kind === 'natives' ? h.obj.natives.hp : h.obj.col.hp;
      if (hostile.kind !== 'colony' || hp > 8) act(c, { type: 'play', i: has('bomb'), hex: hk });
    }
    if (hostile.kind === 'unit' && has('missile') >= 0 && cp('missile')) act(c, { type: 'play', i: has('missile'), unit: gr[0].id });
    const front = gr.filter(u => c.g.units.includes(u)).sort((a, b) => b.hp - a.hp)[0];
    if (front && has('shields') >= 0 && cp('shields')) act(c, { type: 'play', i: has('shields'), unit: front.id });
    const hurt = gr.find(u => c.g.units.includes(u) && u.max - u.hp >= 6);
    if (hurt && has('repair') >= 0 && cp('repair')) act(c, { type: 'play', i: has('repair'), unit: hurt.id });
  }
  function rallyPoint(c) {
    const ports = c.cols.filter(h => R.colonyStats(h.obj, c.fac).port);
    const pool = ports.length ? ports : c.cols;
    // punto di raduno stabile: cambia solo se è molto più vicino al fronte
    const cost = h => frontier(c, h) - (key(h.q, h.r) === c.pl.aiRally ? 3 : 0) - (h.obj.tiles.length > 40 ? 1 : 0);
    const best = pool.slice().sort((a, b) => cost(a) - cost(b))[0];
    c.pl.aiRally = best && key(best.q, best.r);
    return best;
  }
  function fleet(c) {
    const { g } = c;
    const rally = rallyPoint(c);
    for (const gr of groups(c)) {
      for (let step = 0; step < 4 && g.phase === 'play'; step++) {
        const live = gr.filter(u => g.units.includes(u));
        if (!live.length) break;
        const lead = live[0], ready = live.filter(u => !u.attacked);
        if (gr.hurt) {
          const ports = c.cols.filter(h => R.colonyStats(h.obj, c.fac).port);
          const D0 = distances(c, lead, true);
          const to = (ports.length ? ports : c.cols).map(h => approach(c, D0, h, 0)).filter(Boolean).sort((a, b) => a.d - b.d)[0];
          if (to) advance(c, lead, D0, to.k);
          break;
        }
        const D0 = distances(c, lead);
        const t = ready.length ? chooseTarget(c, ready, targets(c), D0, step > 0 && !lead.mp) : null;
        if (t) {
          if (dist(lead, t.h) > 1) advance(c, lead, D0, t.a.k);
          c.taken.add(key(t.h.q, t.h.r));
          if (t.kind === 'colony' && !c.spears.some(x => x.h === t.h)) {
            const us = landingForce(c, t.h, live) || [];
            us.forEach(u => c.assigned.add(u.id));
            c.spears.push({ h: t.h, lead, us });
            if (c.spears.length === 1) c.pl.aiGoal = key(t.h.q, t.h.r);
          }
          if (dist(lead, t.h) > 1) break;
          if (t.kind === 'colony') {
            // difese abbattute e orbita libera: la flotta si mette sopra il pianeta e copre lo sbarco
            if (!c.foes.some(u => u.q === t.h.q && u.r === t.h.r) && t.h.obj.col.hp <= softHp(c, t.h)) {
              if (dist(lead, t.h)) { const D1 = distances(c, lead), a = approach(c, D1, t.h, 0); if (a) advance(c, lead, D1, a.k); }
              const near = ready.length && chooseTarget(c, ready, targets(c).filter(x => x.kind === 'unit'), distances(c, lead), true);
              if (near) act(c, { type: 'attack', unit: ready[0].id, q: near.h.q, r: near.h.r });
              break;
            }
          }
          combatCards(c, live, t.h);
          const shooter = ready.find(u => g.units.includes(u));
          if (!shooter || act(c, { type: 'attack', unit: shooter.id, q: t.h.q, r: t.h.r })) break;
          refresh(c);
          continue;
        }
        if (lead.mp <= 0) break;
        // relitti di passaggio, altrimenti si raduna con le altre navi
        const w = c.known.filter(h => h.obj && h.obj.kind === 'wreck' && !c.taken.has(key(h.q, h.r))).map(h => ({ h, a: approach(c, D0, h, 0) })).filter(x => x.a && x.a.d <= lead.mp + 3).sort((a, b) => a.a.d - b.a.d)[0];
        if (w && !threatNear(c, lead, 3)) {
          c.taken.add(key(w.h.q, w.h.r));
          if (advance(c, lead, D0, w.a.k)) act(c, { type: 'salvage', unit: lead.id });
          break;
        }
        const to = rally && approach(c, D0, rally, 0);
        if (to) advance(c, lead, D0, to.k);
        break;
      }
    }
    for (const u of mine(c)) delete u.sq;
  }
  // ---------- truppe ----------
  const forecast = (c, h, us, stance) => E.invasionForecast(c.g, c.s, h, us, stance);
  function troops(c) {
    const { g, s } = c;
    // leva dove il nemico è sbarcato o sta assediando; altrove le truppe tornano disponibili
    for (const h of c.cols) {
      const col = h.obj.col, k = key(h.q, h.r), st = R.colonyStats(h.obj, c.fac);
      const siege = c.foes.some(u => u.s >= 0 && dist(u, h) <= 1 && (u.atk > 1 || isTroopType(u)));
      if (col.inv || (siege && col.hp < st.maxhp * 0.75)) act(c, { type: 'levy', hex: k });
      else if (g.turn >= c.aggro && !threatNear(c, h, 4)) for (let i = (col.troops || []).length - 1; i >= (frontier(c, h) <= 5 ? 1 : 0); i--) quiet(c, { type: 'embark', hex: k, i });
    }
    // ordini a chi combatte già a terra
    for (const h of c.hexes) if (h.obj && landed(c, h)) {
      const best = ['assault', 'advance', 'dig'].map(id => ({ id, f: forecast(c, h, [], id) })).filter(x => x.f.win).sort((a, b) => a.f.turns - b.f.turns)[0];
      act(c, { type: 'stance', hex: key(h.q, h.r), stance: best ? best.id : 'dig' });
    }
    const us = mine(c).filter(u => isTroop(u) && !u.acted);
    const rally = rallyPoint(c);
    const menaced = c.cols.filter(h => threatNear(c, h, 2) > 6 || h.obj.col.inv).sort((a, b) => (b.obj.col.inv ? 1 : 0) - (a.obj.col.inv ? 1 : 0) || threatNear(c, b, 2) - threatNear(c, a, 2));
    const natives = c.known.filter(h => h.obj && h.obj.natives && E.garrisonOf(g, h).base + 3 < sum(us, u => D.SHIPS[u.type].gatk));
    for (const u of us) {
      if (!g.units.includes(u)) continue;
      const spear = c.spears.find(x => x.us.includes(u) && g.units.includes(x.lead));
      const D0 = distances(c, u, !spear);
      // segue la flotta d'assalto e la raggiunge sopra il pianeta
      let to = spear && approach(c, D0, spear.lead, 0);
      if (!to) {
        const post = menaced.find(h => (h.obj.col.troops || []).length < E.garrisonCap(R.colonyStats(h.obj, c.fac)) && !h.obj.col.inv && dist(h, u) <= 6);
        const a = post && approach(c, D0, post, 0);
        if (a) { if (advance(c, u, D0, a.k)) act(c, { type: 'garrison', unit: u.id }); continue; }
        const n = natives.map(h => approach(c, D0, h, 0)).filter(x => x && x.d < 12).sort((x, y) => x.d - y.d)[0];
        to = n || (rally && approach(c, D0, rally, 0));
      }
      if (to) advance(c, u, D0, to.k);
    }
    const seen = new Set();
    for (const u of us) {
      const k = key(u.q, u.r), h = g.hexes[k];
      if (!g.units.includes(u) || seen.has(k)) continue;
      seen.add(k);
      if (!h.obj || E.landingError(g, s, h)) continue;
      const here = us.filter(x => g.units.includes(x) && x.q === u.q && x.r === u.r);
      if (landed(c, h) || forecast(c, h, here, 'assault').win) act(c, { type: 'invade', unit: u.id });
    }
    refresh(c);
  }

  // ---------- esplorazione, colonie, miniere ----------
  function worldValue(c, h) {
    const o = h.obj;
    return o.size * 1.2 + (o.rich.food + o.rich.water + o.rich.met) * 0.4 - (threatNear(c, h, 2) ? 6 : 0);
  }
  function pickWorld(c, D0, mp, taken) {
    let best = null;
    for (const h of c.known) {
      if (!freeWorld(c, h) || taken.has(key(h.q, h.r))) continue;
      const a = approach(c, D0, h, 0);
      if (!a) continue;
      const v = Math.ceil(a.d / mp) * 1.6 - worldValue(c, h) * 0.5;
      if (!best || v < best.v) best = { h, a, v };
    }
    return best;
  }
  function civilians(c) {
    const { g, pl } = c;
    const claimed = new Set();
    // carta «Squadra di sbarco»: una colonia dove arriva una qualsiasi nave
    for (let guard = 0; guard < 4; guard++) {
      const i = pl.hand.indexOf('landing');
      if (i < 0 || pl.cp < D.CARDS.landing.cp || c.cols.length >= maxCols(c) + 3) break;
      let best = null;
      for (const u of mine(c)) {
        if (D.SHIPS[u.type].colonizer || u.mining || u.sq) continue;
        const D0 = distances(c, u, true);
        for (const h of c.known) {
          if (!freeWorld(c, h)) continue;
          const a = approach(c, D0, h, 0);
          if (!a || a.d > u.mp) continue;
          const v = worldValue(c, h) + (u.type === 'scout' ? 0.5 : 0);
          if (!best || v > best.v) best = { u, h, D0, a, v };
        }
      }
      if (!best || !advance(c, best.u, best.D0, best.a.k) || act(c, { type: 'play', i, unit: best.u.id })) break;
      best.u.mp = 0;
      refresh(c);
    }
    for (const u of mine(c).filter(x => D.SHIPS[x.type].colonizer)) {
      const D0 = distances(c, u, true);
      const t = pickWorld(c, D0, 2 + D.mod(c.fac, 'move'), claimed);
      if (!t) continue;
      claimed.add(key(t.h.q, t.h.r));
      const boost = pl.hand.indexOf('boost');
      if (boost >= 0 && pl.cp >= 1 && t.a.d > u.mp && t.a.d <= u.mp + 3) act(c, { type: 'play', i: boost, unit: u.id });
      if (advance(c, u, D0, t.a.k)) { act(c, { type: 'colonize', unit: u.id }); refresh(c); }
    }
    const RAD = (g.radius || 9) - 2;
    const slots = [[-RAD, 0], [RAD, 0], [RAD, -RAD], [-RAD, RAD]].slice(0, g.players.length).map(([q, r]) => g.hexes[key(q, r)]).filter(h => h && !pl.explored[key(h.q, h.r)]);
    c.lost = g.turn > 5 && slots.length ? slots : null;
    for (const u of mine(c).filter(x => x.type === 'scout')) {
      for (let step = 0; step < 3 && u.mp > 0 && g.units.includes(u); step++) {
        const D0 = distances(c, u, true);
        const w = c.known.filter(h => h.obj && h.obj.kind === 'wreck' && !c.taken.has(key(h.q, h.r))).map(h => ({ h, a: approach(c, D0, h, 0) })).filter(x => x.a).sort((a, b) => a.a.d - b.a.d)[0];
        if (w && !u.acted && w.a.d <= (c.lost ? 6 : 12)) {
          c.taken.add(key(w.h.q, w.h.r));
          if (!advance(c, u, D0, w.a.k)) break;
          act(c, { type: 'salvage', unit: u.id });
          refresh(c);
          continue;
        }
        const goal = frontierHex(c, u, D0, claimed);
        if (!goal) break;
        claimed.add(goal);
        advance(c, u, D0, goal);
        refresh(c);
      }
    }
    for (const u of mine(c).filter(x => D.SHIPS[x.type].mine && !x.mining)) {
      const D0 = distances(c, u, true);
      const f = fields(c).map(h => ({ h, a: approach(c, D0, h, 0) })).filter(x => x.a && !claimed.has(x.a.k)).sort((a, b) => a.a.d / 3 - a.h.obj.dens - (b.a.d / 3 - b.h.obj.dens))[0];
      if (!f) continue;
      claimed.add(f.a.k);
      if (advance(c, u, D0, f.a.k)) act(c, { type: 'mine', unit: u.id });
    }
  }
  const fields = c => c.known.filter(h => h.obj && h.obj.kind === 'asteroids' && !c.danger.has(key(h.q, h.r)) && !c.g.units.some(x => x.mining && x.q === h.q && x.r === h.r) && c.cols.some(x => dist(x, h) <= 6));
  // settore raggiungibile da cui si scopre di più, senza allontanarsi troppo; a mappa nota si ferma su un mondo libero
  function frontierHex(c, u, D0, claimed) {
    const ex = c.pl.explored;
    let best = null;
    for (const [k, d] of D0.cost) {
      if (!d || d > 24 || claimed.has(k)) continue;
      const h = c.g.hexes[k];
      const n = neighbors(h.q, h.r).filter(([q, r]) => { const x = key(q, r); return c.g.hexes[x] && !ex[x]; }).length + (ex[k] ? 0 : 1);
      if (!n) continue;
      const home = c.cols.reduce((m, x) => Math.min(m, dist(x, h)), 99);
      // dopo i primi turni va a cercare le capitali avversarie, che stanno agli angoli della galassia
      const slot = c.lost ? Math.min(...c.lost.map(x => dist(x, h))) : 0;
      const v = n - Math.max(0, d - u.mp) * (c.lost ? 0.6 : 1.2) - slot * 0.9 - home * (c.g.turn < 12 ? 0.35 : 0.05) + Math.min(d, u.mp) * 0.5;
      if (!best || v > best.v) best = { k, v };
    }
    if (best) return best.k;
    const w = pickWorld(c, D0, 4, claimed);
    return w && w.a.d ? w.a.k : null;
  }
  const maxCols = c => Math.round(c.LV.cols * c.ST.cols);

  // ---------- carte ----------
  function economyCards(c) {
    const { g, pl } = c;
    const rich = (h => h && key(h.q, h.r))(c.cols.map(h => ({ h, v: sum(Object.values(R.colonyStats(h.obj, c.fac).net), v => Math.max(0, v)) })).sort((a, b) => b.v - a.v).map(x => x.h)[0]);
    const natives = c.known.filter(h => h.obj && h.obj.natives).sort((a, b) => Math.min(...c.cols.map(x => dist(x, a))) - Math.min(...c.cols.map(x => dist(x, b))))[0];
    const scouts = mine(c).filter(u => u.type === 'scout').length;
    const value = {
      plan: () => 9, lunar: () => 9, palace: () => 8, yard: () => 7, diplo: () => (natives ? 6 : 0), constell: () => c.cols.length * 1.2, silk: () => c.cols.length * 1.5,
      overclock: () => 5, spy: () => (g.players.some((p, i) => i !== c.s && p.alive && E.foe(g, c.s, i)) ? 5 : 0), funding: () => 5, eureka: () => 4.5, mining: () => (pl.res.met > 150 ? 1 : 3.5),
      supply: () => (pl.res.food < 40 || pl.res.water < 25 ? 4.5 : 0.5), cells: () => (pl.res.en < 25 ? 3 : 0.5), station: () => 3.5, rapid: () => 2.5, probe: () => (scouts < 2 ? 4 : 0.3),
      trade: () => (pl.res.rare < 12 && pl.res.cr > 80 ? 2 : 0), terraform: () => 1.2, telescope: () => 2, scan: () => 0.4,
    };
    for (let guard = 0; guard < 12; guard++) {
      const o = pl.hand.map((id, i) => ({ id, i, v: value[id] && D.CARDS[id].cp <= pl.cp ? value[id]() / Math.max(0.5, D.CARDS[id].cp) : 0 })).filter(x => x.v > 0).sort((a, b) => b.v - a.v)[0];
      if (!o) break;
      const hex = o.id === 'diplo' ? natives && key(natives.q, natives.r) : rich;
      if (act(c, { type: 'play', i: o.i, hex })) break;
      if (o.id === 'rapid') break;
    }
    refresh(c);
  }
  // scarta ciò che non serve, così al prossimo turno pesca carte nuove
  function discards(c) {
    const { pl } = c;
    for (let i = pl.hand.length - 1; i >= 0; i--) if (!(pl.hand[i] === 'landing' && c.known.some(h => freeWorld(c, h)))) act(c, { type: 'discard', i });
  }

  // ---------- ricerca, mercato, carte speciali ----------
  function research(c) {
    const { g, pl } = c;
    pl.techs = pl.techs || [];
    const deck = id => pl.deck.concat(pl.hand, pl.discard).filter(x => x === id).length;
    const worlds = c.known.filter(h => freeWorld(c, h)).length;
    let bought = 0;
    for (let guard = 0; guard < 12; guard++) {
      const want = pl.market.map((id, i) => ({ id, i })).filter(x => deck(x.id) < (BUY[x.id] || 0) && (x.id !== 'landing' || worlds > 1) && (x.id === 'landing' || pl.techs.length > 1)).sort((a, b) => Object.keys(BUY).indexOf(a.id) - Object.keys(BUY).indexOf(b.id))[0];
      if (want && bought < c.LV.buy && pl.res.sci >= D.CARDS[want.id].price) { bought++; if (act(c, { type: 'buy', i: want.i })) break; continue; }
      const avail = Object.keys(D.TECHS).filter(t => D.canResearch(t, pl.techs));
      if (!avail.length) break;
      const list = RESEARCH[c.style] || RESEARCH.balanced;
      const next = list.find(t => avail.includes(t)) || avail.sort((a, b) => D.TECHS[a].cost - D.TECHS[b].cost)[0];
      if (pl.res.sci < D.TECHS[next].cost || act(c, { type: 'research', tech: next })) break;
    }
    const done = Object.keys(D.TECHS).every(t => pl.techs.includes(t));
    const keep = done ? 130 : 0;
    if (pl.res.rare >= (done ? 95 : 28) && pl.res.sci >= D.PROTO_COST.sci + keep) act(c, { type: 'proto' });
    // a ricerche finite la scienza in più vale comunque punti
    if (done && !c.annihil) for (let k = 0; k < 8 && pl.res.sci > keep + 16; k++) if (act(c, { type: 'buy', i: 0 })) break;
  }
  function specials(c) {
    const { pl, g } = c;
    pl.specials = pl.specials || [];
    for (let i = pl.specials.length - 1; i >= 0; i--) {
      const id = pl.specials[i], sp = D.SPECIALS[id];
      if (sp.slot === 'doctrine') quiet(c, { type: 'equip', i });
      else if (sp.slot === 'colony') {
        const h = c.cols.filter(x => !(x.obj.col.mods || []).length).sort((a, b) => b.obj.tiles.filter(t => t.b).length - a.obj.tiles.filter(t => t.b).length)[0];
        if (h) quiet(c, { type: 'equip', i, hex: key(h.q, h.r) });
      } else {
        const role = ['drone', 'swarm'].includes(id) ? 'scout' : id === 'sonic' ? 'mine' : 'war';
        const u = mine(c).filter(x => (x.mods || []).length < D.shipSlots(x.type) && (role === 'scout' ? x.type === 'scout' : role === 'mine' ? D.SHIPS[x.type].mine : isWar(x))).sort((a, b) => b.max + b.atk * 2 - a.max - a.atk * 2)[0];
        if (u) quiet(c, { type: 'equip', i, unit: u.id });
      }
    }
    // riparazioni e potenziamenti allo spazioporto
    let left = c.LV.upgrades;
    for (const u of mine(c).filter(u => isWar(u) || isTroop(u)).sort((a, b) => b.max - a.max)) {
      const h = g.hexes[key(u.q, u.r)];
      if (!h.obj || h.obj.owner !== c.s || !h.obj.col || !R.colonyStats(h.obj, c.fac).port) continue;
      if (u.hp < u.max) quiet(c, { type: 'repair', unit: u.id });
      for (const id of isTroop(u) ? ['exo', 'rail'] : ['guns', 'armor', 'fusion', 'shield', 'pbombs', 'pierce', 'emp', 'engines']) {
        const up = D.UPGRADES[id];
        if (!D.canUpgrade(u, id) || left <= 0 || (u.up || []).includes(id) || !pl.techs.includes(up.tech) || pl.res.cr < up.cost.cr + 60 || pl.res.met < up.cost.met + 50) continue;
        if (!quiet(c, { type: 'upgrade', unit: u.id, up: id })) left--;
      }
    }
  }

  // ---------- economia ----------
  // quanto vale adesso un'unità di ogni risorsa
  function weights(c) {
    const r = c.pl.res, net = c.tot.net;
    // crediti e metalli servono insieme: vale di più quello che scarseggia
    const ratio = (r.met + 5 * net.met + 40) / (r.cr + 5 * net.cr + 40);
    const low = (v, a, b) => (v < a ? 1.6 : v < b ? 0.8 : 0.2);
    return {
      cr: c.ST.cr * clamp(0.4 + ratio * 0.6, 0.45, 1.5), met: clamp(1.1 / ratio, 0.1, 2.4), sci: 1.5 * c.ST.sci,
      rare: c.pl.techs.length > 14 && r.rare < 90 ? 5 : r.rare < 15 ? 3 : r.rare < 50 ? 1.6 : 0.6, food: low(r.food, 40, 90), water: low(r.water, 25, 60), en: low(r.en, 25, 70) * 0.6,
    };
  }
  function flowValue(w, f) { return Object.keys(w).reduce((t, k) => t + w[k] * ((f.prod[k] || 0) - (f.use[k] || 0) * (k === 'en' ? 0.5 : 1)), 0); }
  // pianeta dove preparare l'arma segreta della fazione
  function forgeOf(c) {
    if (c.pl.techs.length < 14) return null;
    return c.cols.map(h => ({ h, st: R.colonyStats(h.obj, c.fac) })).filter(x => x.st.port).sort((a, b) => b.st.port * 10 + b.h.obj.tiles.length - a.st.port * 10 - a.h.obj.tiles.length).map(x => x.h)[0];
  }
  function buildOptions(c, h, w, forge) {
    const { g, pl, tot } = c, p = h.obj, st = R.colonyStats(p, c.fac), cap = pl.capital === key(h.q, h.r);
    const H = c.annihil ? 26 : clamp(34 - g.turn * 0.5, 12, 26);
    const P = c.annihil ? 2 : 7 + g.turn * 0.35 + (c.myScore > 130 ? 25 : 0);
    const planned = b => p.tiles.filter(t => t.b === b || (t.c && t.c.b === b)).length;
    const fr = frontier(c, h), press = threatNear(c, h, 3);
    const need = (cap ? 0.6 : g.turn > 7 ? 0.35 : 0.2) + (fr <= 5 ? 0.5 : fr <= 9 ? 0.2 : 0) + (press ? 0.8 : 0) + (g.turn > 12 ? 0.2 : 0);
    const isPort = st.port || planned('port');
    const extra = (bid, lv) => {
      const b = D.BUILD[bid], up = lv > 1;
      let x = 0;
      if (b.def || b.ret) x += need * ((b.def || 0) + (b.ret || 0) * 1.5) * 0.6 / (1 + st.def / 14);
      if (b.gdef) x += need * b.gdef * 0.3 / (1 + st.gdef / 4);
      if (b.silo && fr <= 7) x += need * 2;
      if (up) {
        if (bid === 'port' && (h === c.mainPort || pl.res.cr > 800)) x += 7;
        if (forge === h && ['port', 'factory', 'assembly'].includes(bid)) x += 60;
        return x;
      }
      if (bid === 'factory') x += (st.slots < 3 && p.tiles.filter(t => !t.b).length > 5 ? 5 : 0) + (tot.factories < 3 ? 2 : 0);
      if (b.cp && c.cpCount < 3) x += 4;
      if (b.hand && tot.hand < 2 && !c.handQueued) x += 5;
      if (bid === 'port') x += planned('port') ? -20 : !c.ports ? 100 : c.ports < 1 + c.cols.length / (pl.res.cr > 800 ? 2.5 : 5) && (fr < 12 || pl.res.cr > 800) ? (pl.res.cr > 800 ? 10 : 4) : -6;
      if (bid === 'store') x += Math.max(pl.res.met, pl.res.food) > tot.store * 0.75 ? 5 : 0;
      if (bid === 'barracks') x += isPort && !planned('barracks') && !c.barracks ? (g.turn >= c.aggro - 6 ? 14 : 2) : -5;
      if (['antenna', 'xeno', 'barracks', 'bunker', 'silo', 'ion', 'shield', 'relay', 'assembly'].includes(bid) && planned(bid)) x -= 4;
      if (forge === h && ['factory', 'assembly'].includes(bid) && !planned(bid)) x += 60;
      return x;
    };
    const out = [];
    const push = (bid, i, lv) => {
      const t = p.tiles[i], cost = lv > 1 ? R.upgradeCost(bid, lv, pl) : R.buildCost(bid, pl);
      const f = R.buildingFlow(p, { t: t.t, b: bid, lv }, c.fac);
      let v = flowValue(w, f);
      if (lv > 1) v -= flowValue(w, R.buildingFlow(p, { t: t.t, b: bid, lv: lv - 1 }, c.fac));
      const time = lv > 1 ? D.upgradeTime(bid, lv) : D.buildTime(bid);
      const total = Object.keys(cost).reduce((n, k) => n + cost[k] * (k === 'rare' ? 2.5 : 1), 0) + 2;
      out.push({ h, bid, i, lv, cost, v: ((v + extra(bid, lv)) * Math.max(4, H - time) + P) / total });
    };
    const flows = new Map();
    for (const bid of Object.keys(D.BUILD)) {
      if (D.BUILD[bid].nobuild || !D.isUnlocked(bid, pl.techs)) continue;
      let best = -1, bv = -1e9;
      p.tiles.forEach((t, i) => {
        if (!t.rev || t.b || t.c || !D.canBuildOn(bid, t.t, p.ptype)) return;
        const bonus = D.TERR[t.t].bonus && D.BUILD[bid].bonus !== t.t ? 0.5 : 0;
        const k = bid + t.t;
        if (!flows.has(k)) flows.set(k, flowValue(w, R.buildingFlow(p, { t: t.t, b: bid, lv: 1 }, c.fac)));
        const v = flows.get(k) - bonus;
        if (v > bv) { bv = v; best = i; }
      });
      if (best >= 0) push(bid, best, 1);
    }
    p.tiles.forEach((t, i) => { if (t.b && !t.c && D.BUILD[t.b].lv && (t.lv || 1) < D.MAX_LV && D.canLevel(t.b, (t.lv || 1) + 1, pl.techs)) push(t.b, i, (t.lv || 1) + 1); });
    return out;
  }
  function order(c, o, depth) {
    const { pl } = c, p = o.h.obj;
    if (depth > 3) return false;
    if (!R.canAfford(pl.res, o.cost)) return false;
    const sus = R.sustainCheck(p, c.fac, o.i, o.bid, o.lv);
    if (!sus) return !quiet(c, o.lv > 1 ? { type: 'levelup', hex: key(o.h.q, o.h.r), tile: o.i } : { type: 'build', hex: key(o.h.q, o.h.r), tile: o.i, b: o.bid });
    // manca energia, cibo o acqua su questo pianeta: prima costruisce la fonte che serve
    const fixes = c.opts.filter(x => x.h === o.h && x.lv === 1 && x.bid !== o.bid && FIX[sus.k].includes(x.bid) && !p.tiles[x.i].b && !p.tiles[x.i].c);
    fixes.sort((a, b) => FIX[sus.k].indexOf(a.bid) - FIX[sus.k].indexOf(b.bid));
    for (const f of fixes) if (order(c, f, depth + 1)) return true;
    return false;
  }
  const slotsLeft = (c, h) => {
    const n = E.colStats(c.g, h, c.pl).slots, ord = h.obj.col.ord;
    return Math.min(n - h.obj.tiles.filter(t => t.c).length, n - (ord && ord.t === c.g.turn ? ord.n : 0));
  };
  function economy(c) {
    const { g, pl } = c;
    // spedizioni: serve sempre qualche zona libera su cui costruire
    for (const h of c.cols) {
      const p = h.obj, free = p.tiles.filter(t => t.rev && !t.b && !t.c && D.TERR[t.t].build).length;
      if (free > 3 || pl.res.en < 14) continue;
      const i = p.tiles.findIndex(t => !t.rev && p.tiles.some(o => o.rev && dist(o, t) === 1));
      if (i >= 0) quiet(c, { type: 'explore', hex: key(h.q, h.r), tile: i });
    }
    c.tot = E.playerTotals(g, c.s);
    // pianeti pieni e metalli in abbondanza: una miniera lascia il posto a qualcosa di più utile
    if (pl.res.met > 1200 && g.turn > 25) {
      const h = c.cols.find(x => !x.obj.tiles.some(t => t.c || (t.rev && !t.b && D.TERR[t.t].build)) && x.obj.tiles.some(t => t.b === 'mine'));
      if (h) quiet(c, { type: 'demolish', hex: key(h.q, h.r), tile: h.obj.tiles.findIndex(t => t.b === 'mine') });
    }
    const w = weights(c);
    c.myScore = E.score(g, c.s);
    const all = c.cols.map(h => ({ h, st: R.colonyStats(h.obj, c.fac) }));
    c.ports = all.filter(x => x.h.obj.tiles.some(t => t.b === 'port' || (t.c && t.c.b === 'port'))).length;
    c.mainPort = all.filter(x => x.st.port).sort((a, b) => b.st.port - a.st.port || b.h.obj.tiles.length - a.h.obj.tiles.length).map(x => x.h)[0];
    c.barracks = all.filter(x => x.h.obj.tiles.some(t => t.b === 'barracks' || (t.c && t.c.b === 'barracks'))).length > (pl.res.cr > 1500 ? 2 : 0);
    c.handQueued = all.filter(x => x.h.obj.tiles.some(t => t.c && t.c.b === 'antenna')).length >= 2;
    c.cpCount = c.tot.cp + sum(all, x => x.h.obj.tiles.filter(t => t.c && !t.c.lv && D.BUILD[t.c.b].cp).length);
    const forge = forgeOf(c);
    const reserve = ships(c, forge);
    let left = c.LV.orders(c.cols.length);
    const dead = new Set();
    for (let guard = 0; guard < 80 && left > 0; guard++) {
      c.opts = [];
      const open = c.cols.filter(h => !dead.has(h) && slotsLeft(c, h) > 0);
      if (!open.length) break;
      if (!guard) c.cache = new Map();
      for (const h of open) { if (!c.cache.has(h)) c.cache.set(h, buildOptions(c, h, w, forge)); c.opts.push(...c.cache.get(h)); }
      c.opts.sort((a, b) => b.v - a.v);
      let done = null;
      for (const o of c.opts) {
        if (o.v < 0.55) break;
        if (Object.keys(o.cost).some(k => (pl.res[k] || 0) - o.cost[k] < (o.v > 2.2 ? 0 : reserve[k] || 0))) continue;
        if (order(c, o, 0)) { done = o.h; break; }
      }
      if (!done) break;
      c.cache.delete(done);
      left--;
    }
  }
  // ordini al cantiere navale; restituisce le risorse da tenere da parte per la prossima nave importante
  function ships(c, forge) {
    const { g, pl, tot } = c;
    const own = mine(c);
    const queued = c.cols.flatMap(h => (h.obj.col.yard || []).map(x => x.ship));
    const count = f => own.filter(u => f(D.SHIPS[u.type], u.type)).length + queued.filter(t => f(D.SHIPS[t], t)).length;
    const ports = c.cols.map(h => ({ h, st: R.colonyStats(h.obj, c.fac) })).filter(x => x.st.port && !g.units.some(u => u.q === x.h.q && u.r === x.h.r && E.foe(g, c.s, u.s)));
    if (!ports.length) return {};
    let reserve = {};
    const wealth = Math.max(0, Math.min(pl.res.cr, pl.res.met) - 200) / 150; // più è ricca, più grande è l'esercito che mantiene
    // truppe da sbarco quando si prepara la guerra
    const wantTroops = g.turn < c.aggro - 3 ? 0 : Math.min(c.annihil ? 16 : 9, Math.round((c.hard ? 4 : 3) * c.ST.fleet + g.turn / 14 + wealth / 3));
    const troopCount = () => count(x => x.gatk);
    let saving = false;
    const tryShip = (sid, at) => {
      const cost = R.shipCost(sid, pl, tot.factories), troop = !!D.SHIPS[sid].gatk;
      if (saving && cost.rare) return undefined;
      // i cantieri con la caserma tengono uno scalo libero per le truppe
      const list = (at || ports).slice().sort((a, b) => (a.st.blv.barracks || 0) - (b.st.blv.barracks || 0));
      for (const x of list) {
        const max = D.DOCKS[Math.min(3, x.st.port)] - (x.st.blv.barracks && !troop && troopCount() < wantTroops ? 1 : 0);
        if ((x.h.obj.col.yard || []).length >= max || R.shipReqs(sid, x.st, pl, E.hasShipOrQueued(g, c.s, sid)).some(y => !y.ok)) continue;
        if (!R.canAfford(pl.res, cost)) return cost;
        if (!act(c, { type: 'buildShip', hex: key(x.h.q, x.h.r), ship: sid })) { queued.push(sid); return null; }
      }
      return undefined;
    };
    const secret = Object.keys(D.SHIPS).find(k => D.SHIPS[k].secret && D.SHIPS[k].fac === c.fac.id);
    if (forge && secret && !E.hasShipOrQueued(g, c.s, secret)) {
      const x = tryShip(secret);
      if (x) { saving = true; reserve = x; } // mette da parte il necessario, soprattutto le terre rare
    }
    const worlds = c.known.filter(h => freeWorld(c, h) && !c.danger.has(key(h.q, h.r)) && c.cols.some(x => dist(x, h) <= 9));
    const dying = !c.annihil && Math.max(...g.players.map((p, i) => (p.alive ? E.score(g, i) : 0))) > 150;
    const wantCol = () => !dying && count(x => x.colonizer) < Math.min(c.LV.parallel, 1 + Math.floor(c.cols.length / 2), worlds.length) && c.cols.length + count(x => x.colonizer) < maxCols(c);
    const press = Math.max(0, ...c.cols.map(h => threatNear(c, h, 4)));
    const war = () => count((x, t) => x.conquer && x.atk > 0);
    const wantWar = Math.min(c.annihil ? 36 : 16, Math.round((c.LV.fleet + g.turn / c.LV.per) * c.ST.fleet + press / 12 + wealth));
    const warType = () => {
      const best = Math.max(...ports.map(x => x.st.port)), n = war();
      const list = best >= 3 ? (n % 4 === 0 ? ['battleship'] : n % 4 === 1 ? (c.enemyCols.length ? ['monitor', 'bomber'] : []) : []).concat('destroyer', 'frigate') : best >= 2 ? (n % 3 === 2 && c.enemyCols.length ? ['bomber', 'frigate'] : ['frigate']) : [];
      return list.concat('cruiser');
    };
    const buyTroop = () => { for (const sid of ['titan', 'mech', 'tanks', 'marines']) { const x = tryShip(sid); if (x === null) return true; if (x && !reserve.cr) reserve = x; } return false; };
    const buyWar = () => { for (const sid of warType()) { const x = tryShip(sid); if (x === null) return true; if (x && !reserve.cr) reserve = x; } return false; };
    if (count((x, t) => t === 'scout') < (g.turn < 25 ? 2 : 1)) tryShip('scout');
    for (let guard = 0; guard < 14; guard++) {
      // una nave colonia in viaggio non deve mai mancare, se la flotta minima c'è
      if (press <= 14 && war() >= Math.min(wantWar, 2 + g.turn / 10) && !count(x => x.colonizer) && wantCol() && tryShip('colony') === null) continue;
      if (war() < Math.max(Math.min(2, wantWar), Math.floor(wantWar * (g.turn < c.aggro - 3 ? 0.4 : 0.65))) || press > 14 && war() < wantWar + 2) { if (buyWar()) continue; }
      if (war() >= 3 && troopCount() < Math.min(3, wantTroops) && buyTroop()) continue;
      if (wantCol()) { const x = tryShip('colony'); if (x === null) continue; if (x) { reserve = x; break; } }
      if (war() >= 2 && troopCount() < wantTroops && buyTroop()) continue;
      if (war() < wantWar && buyWar()) continue;
      break;
    }
    if (count(x => x.mine) < Math.min(c.hard ? 3 : 2, fields(c).length + own.filter(u => u.mining).length) && g.turn > 3 && pl.res.met < 200) tryShip('miner');
    return reserve;
  }

  // ---------- armi speciali ----------
  function abilities(c) {
    const { g } = c;
    for (const u of mine(c).filter(x => (D.SHIPS[x.type].abil || []).length)) for (const ab of D.SHIPS[u.type].abil) {
      if (ab === 'hyper' || !g.units.includes(u)) continue;
      const A = D.ABIL[ab];
      if (A.self) {
        if (mine(c).some(v => dist(v, u) <= 3 && v.hp < v.max * 0.6) || c.cols.some(h => dist(h, u) <= 3 && h.obj.col.hp < R.colonyStats(h.obj, c.fac).maxhp * 0.6)) act(c, { type: 'ability', unit: u.id, ab, q: u.q, r: u.r });
        continue;
      }
      const tg = c.known.filter(h => h.obj && dist(h, u) <= A.range && ((h.obj.col && E.foe(g, c.s, h.obj.owner)) || h.obj.kind === 'nest')).sort((a, b) => (b.obj.col ? b.obj.tiles.filter(t => t.b).length : 0) - (a.obj.col ? a.obj.tiles.filter(t => t.b).length : 0));
      for (const h of tg) if (!act(c, { type: 'ability', unit: u.id, ab, q: h.q, r: h.r })) break;
    }
    refresh(c);
  }

  function aiTurn(g, s) {
    const c = context(g, s), pl = c.pl;
    pl.techs = pl.techs || [];
    const free = id => { const i = pl.hand.indexOf(id); if (i >= 0 && pl.cp >= D.CARDS[id].cp) act(c, { type: 'play', i }); };
    free('plan');
    if (mine(c).filter(u => u.mp > 0).length > 3) { free('reuse'); free('soyuz'); }
    const steps = [abilities, fleet, troops, civilians, economyCards, specials, research, economy, specials, discards];
    for (const f of steps) { if (g.phase !== 'play' || !pl.alive) return; if (f !== discards) refresh(c); f(c); }
  }
  return { aiTurn };
};
