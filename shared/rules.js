// Regole condivise (server e browser): statistiche colonia, costi, punteggio.
(function (root) {
  const D = typeof module !== 'undefined' && module.exports ? require('./data.js') : root.D;
  const R = {};
  const RICH = [0.5, 1, 1.5, 2];
  R.richMult = r => RICH[Math.max(0, Math.min(3, r | 0))];

  R.faction = pl => D.FACTIONS[pl.fid];

  // Bilancio per pianeta: energia, cibo e acqua non arrivano da altre colonie.
  // Se un pianeta va in deficit, si spengono gli edifici che consumano quella risorsa,
  // nell'ordine di R.OFF_GROUPS (prima ricerca e antenne, per ultimi cibo e acqua),
  // e nello stesso gruppo prima quello che consuma di più. Il modulo di comando non si spegne mai.
  R.BAL = ['en', 'food', 'water'];
  R.OFF_GROUPS = ['Ricerca', 'Riceventi', 'Stabilimenti', 'Fabbriche', 'Estrazione', 'Stoccaggio', 'Difesa', 'Cibo', 'Acqua'];
  const offGroup = (bid) => { const b = D.BUILD[bid]; if (b.prod && b.prod.water) return 'Acqua'; return b.cat; };
  R.offRank = bid => { const i = R.OFF_GROUPS.indexOf(offGroup(bid)); return i < 0 ? 0 : i; };
  // produzione e consumi di un singolo edificio
  R.buildingFlow = (p, t, fac) => {
    const b = D.BUILD[t.b], lv = t.lv || 1, lm = D.LV_MULT[lv];
    const prod = {}, use = {};
    for (const k in b.prod || {}) {
      let v = b.prod[k] * lm;
      if (b.bonus && b.bonus === t.t) v *= 2;
      if (b.r && k === b.r) v *= R.richMult(p.rich[b.r]);
      if (fac && ['cr', 'met', 'food', 'sci'].includes(k)) v *= D.mod(fac, k);
      prod[k] = v;
    }
    for (const k in b.use || {}) use[k] = (use[k] || 0) + b.use[k];
    if (b.up) use.en = (use.en || 0) + b.up * D.LV_UP[lv];
    return { prod, use };
  };
  // quali edifici restano spenti per mancanza di energia, cibo o acqua sul pianeta
  R.planetBalance = (p, fac) => {
    const items = [];
    const bal = { en: 0, food: -1, water: 0 }; // i coloni mangiano 1 cibo
    const prodB = { en: 0, food: 0, water: 0 }, useB = { en: 0, food: 1, water: 0 };
    (p.tiles || []).forEach((t, i) => {
      if (!t.b) return;
      const f = R.buildingFlow(p, t, fac);
      items.push({ i, b: t.b, ...f });
      for (const k of R.BAL) { bal[k] += (f.prod[k] || 0) - (f.use[k] || 0); prodB[k] += f.prod[k] || 0; useB[k] += f.use[k] || 0; }
    });
    for (const id of (p.col && p.col.mods) || []) for (const k of R.BAL) { const v = (D.SPECIALS[id].fx.prod || {})[k] || 0; bal[k] += v; prodB[k] += v; }
    const off = new Map(); // indice della zona -> risorsa che manca
    for (let guard = 0; guard < 200; guard++) {
      const short = R.BAL.filter(k => bal[k] < -1e-9);
      if (!short.length) break;
      const drain = x => short.reduce((n, k) => n + Math.max(0, (x.use[k] || 0) - (x.prod[k] || 0)), 0);
      const cands = items.filter(x => !off.has(x.i) && x.b !== 'hq' && drain(x) > 0);
      if (!cands.length) break;
      cands.sort((a, b) => R.offRank(a.b) - R.offRank(b.b) || drain(b) - drain(a) || b.i - a.i);
      const x = cands[0];
      off.set(x.i, short.find(k => (x.use[k] || 0) > (x.prod[k] || 0)));
      for (const k of R.BAL) { bal[k] -= (x.prod[k] || 0) - (x.use[k] || 0); prodB[k] -= x.prod[k] || 0; useB[k] -= x.use[k] || 0; }
    }
    // ripasso: riaccende ciò che ora ci sta (dal più importante), senza mandare nulla in rosso
    for (const x of items.filter(x => off.has(x.i)).sort((a, b) => R.offRank(b.b) - R.offRank(a.b) || a.i - b.i)) {
      if (R.BAL.every(k => bal[k] + (x.prod[k] || 0) - (x.use[k] || 0) >= -1e-9)) {
        off.delete(x.i);
        for (const k of R.BAL) { bal[k] += (x.prod[k] || 0) - (x.use[k] || 0); prodB[k] += x.prod[k] || 0; useB[k] += x.use[k] || 0; }
      }
    }
    const r1 = v => Math.round(v * 10) / 10;
    const out = {};
    for (const k of R.BAL) out[k] = { prod: r1(prodB[k]), use: r1(useB[k]), net: r1(bal[k]) };
    return { off, bal: out };
  };

  R.colonyStats = (p, fac, ext) => {
    const z = () => ({ cr: 0, met: 0, en: 0, food: 0, water: 0, rare: 0, sci: 0 });
    const prod = z(), use = z();
    let slots = 1, up = 0, store = 0, def = 0, ret = 0, gdef = 0, hpb = 0, silo = 0, ion = false, vis = 2, hand = 0, cp = 0, factories = 0, buildings = 0, levels = 0, port = 0, xeno = false;
    const blv = {};
    const pb = R.planetBalance(p, fac);
    (p.tiles || []).forEach((t, i) => {
      if (!t.b) return;
      const b = D.BUILD[t.b];
      const lv = t.lv || 1, lm = D.LV_MULT[lv];
      buildings++; levels += lv;
      if (pb.off.has(i)) return; // spento: non produce, non consuma e non dà altri effetti
      blv[t.b] = Math.max(blv[t.b] || 0, lv);
      const f = R.buildingFlow(p, t, fac);
      for (const k in f.prod) prod[k] += f.prod[k];
      for (const k in b.use || {}) use[k] += b.use[k];
      ret += Math.round((b.ret || 0) * lm); gdef += Math.round((b.gdef || 0) * lm); hpb += Math.round((b.hpb || 0) * lm); silo += Math.round((b.silo || 0) * lm); if (b.ion) ion = true;
      up += Math.round((b.up || 0) * D.LV_UP[lv]); store += Math.round((b.store || 0) * lm); def += Math.round((b.def || 0) * lm); vis += Math.round((b.vis || 0) * (lv > 1 ? 1 + (lv - 1) / 3 : 1));
      hand += b.hand || 0; cp += b.cp || 0;
      if (t.b === 'factory') factories++;
      if (t.b === 'factory' || t.b === 'assembly') slots++;
      if (t.b === 'port') port = Math.max(port, lv);
      if (t.b === 'xeno') xeno = true;
    });
    for (const id of (p.col && p.col.mods) || []) {
      const fx = D.SPECIALS[id].fx;
      for (const k in fx.prod || {}) prod[k] += fx.prod[k];
      def += fx.def || 0; slots += fx.slots || 0;
    }
    if (fac) {
      def *= D.mod(fac, 'def');
      vis += D.mod(fac, 'vision');
    }
    use.food += 1; // i coloni mangiano
    const net = z();
    for (const k in net) net[k] = Math.round(prod[k] - use[k] - (k === 'en' ? up : 0));
    // energia, cibo e acqua: dopo gli spegnimenti il pianeta non va in rosso per colpa degli arrotondamenti
    for (const k of R.BAL) if (pb.bal[k].net >= 0) net[k] = Math.max(0, net[k]);
    for (const k in prod) prod[k] = Math.round(prod[k]);
    def = Math.round(def);
    const queue = (p.tiles || []).filter(t => t.c).length;
    const ys = (ext && ext.slots) || 0;
    const off = [...pb.off.entries()].map(([i, k]) => ({ i, b: p.tiles[i].b, k }));
    return { slots: Math.min(4 + ys, slots + ys), yardSlots: ys, queue, prod, use, up, net, store, def, ret, gdef, silo, ion, hpb, maxhp: 15 + def + hpb, vis, hand, cp, factories, buildings, levels, port, blv, xeno, off, bal: pb.bal };
  };

  // si può costruire (o potenziare) qui senza spegnere niente? null = sì, altrimenti il motivo
  // Le costruzioni in coda contano come già finite.
  R.sustainCheck = (p, fac, tile, bid, lv) => {
    const after = (p.tiles || []).map(t => (t.c ? { ...t, b: t.c.b, lv: t.c.lv || (t.b === t.c.b ? t.lv : 1) } : { ...t }));
    const q = { ...p, tiles: after };
    const base = R.planetBalance(q, fac);
    const hyp = { ...p, tiles: after.map((t, i) => (i === tile ? { ...t, b: bid, lv: lv || 1 } : t)) };
    const res = R.planetBalance(hyp, fac);
    const extra = [...res.off.keys()].filter(i => !base.off.has(i));
    if (!extra.length) return null;
    const k = res.off.get(extra[0]);
    const f = R.buildingFlow(p, { ...after[tile], b: bid, lv: lv || 1 }, fac);
    const old = lv && lv > 1 ? R.buildingFlow(p, { ...after[tile], b: bid, lv: lv - 1 }, fac) : { prod: {}, use: {} };
    const need = Math.round(((f.use[k] || 0) - (f.prod[k] || 0) - ((old.use[k] || 0) - (old.prod[k] || 0))) * 10) / 10;
    const spare = Math.max(0, base.bal[k].net);
    const fix = { en: 'un campo solare o un\'altra centrale', food: 'una serra idroponica o un biodomo', water: 'un estrattore di ghiaccio o una piattaforma di dissalazione' }[k];
    return { k, need, spare, msg: `Su ${p.name} non c'è abbastanza ${D.RES_NAME[k].toLowerCase()}: ${lv && lv > 1 ? 'il potenziamento richiede' : D.BUILD[bid].n + ' richiede'} ${need} in più a turno, ma il pianeta ne ha solo ${Math.round(spare * 10) / 10} in avanzo${(p.tiles || []).some(t => t.c) ? ' (contando le costruzioni in corso)' : ''}. Costruisci prima ${fix} su questo pianeta.` };
  };

  R.buildCost = (bid, pl) => {
    const fac = R.faction(pl);
    const b = D.BUILD[bid];
    if (pl.freeBuilds > 0) return {};
    let m = D.mod(fac, 'build');
    if (pl.halfBuild) m *= 0.5;
    const c = {};
    for (const k in b.cost) c[k] = Math.ceil(b.cost[k] * m);
    return c;
  };

  // costo del potenziamento di un edificio al livello lv
  R.upgradeCost = (bid, lv, pl) => {
    const fac = R.faction(pl);
    const b = D.BUILD[bid];
    let m = D.mod(fac, 'build') * D.LV_COST[lv];
    if (pl.halfBuild) m *= 0.5;
    const c = {};
    for (const k in b.cost) c[k] = Math.ceil(b.cost[k] * m);
    return c;
  };
  // requisiti per varare una nave in una colonia: restituisce l'elenco dei requisiti con lo stato
  R.shipReqs = (sid, st, pl, hasUnique) => {
    const sd = D.SHIPS[sid], out = [];
    const need = sd.port || 1;
    out.push({ ok: st.port >= need, t: `Spazioporto di livello ${need}` + (st.port ? ` (qui: ${st.port})` : '') });
    if (sd.tech) out.push({ ok: (pl.techs || []).includes(sd.tech), t: `Ricerca «${D.TECHS[sd.tech].n}»` });
    for (const b in sd.req || {}) if (b !== 'port') out.push({ ok: (st.blv[b] || 0) >= sd.req[b], t: `${D.BUILD[b].n}${sd.req[b] > 1 ? ' di livello ' + sd.req[b] : ''} su questo pianeta` });
    if (sd.fac) { const f = D.FACTIONS.find(x => x.id === sd.fac); out.unshift({ ok: R.faction(pl).id === sd.fac, t: `Arma segreta di ${f.name}` }); }
    if (sd.allTech) { const n = Object.keys(D.TECHS).length, h = Object.keys(D.TECHS).filter(t => (pl.techs || []).includes(t)).length; out.push({ ok: h >= n, t: `Tutte le ricerche completate (${h}/${n})` }); }
    if (sd.unique) out.push({ ok: !hasUnique, t: 'Una sola per giocatore' });
    return out;
  };
  R.shipCost = (sid, pl, factories) => {
    const fac = R.faction(pl);
    const m = D.mod(fac, 'ship') * (1 - Math.min(0.3, 0.1 * (factories || 0)));
    const c = {};
    for (const k in D.SHIPS[sid].cost) c[k] = Math.ceil(D.SHIPS[sid].cost[k] * m);
    return c;
  };

  // ---------- guerra di terra (calcoli senza dadi, usati da server e browser) ----------
  // forza di una truppa su un certo tipo di pianeta; def = sta difendendo una colonia
  R.troopForce = (u, ptype, def) => {
    const sd = D.SHIPS[u.type];
    let v = (def && sd.gdfn) || sd.gatk || 0;
    v += (u.vet || 0) + (u.up || []).reduce((t, id) => t + (D.UPGRADES[id].fx.gatk || 0), 0);
    v *= (D.GTERR[ptype] || {})[sd.gcls] || 1;
    return Math.max(1, Math.round(v * (0.5 + 0.5 * Math.max(0, u.hp) / u.max)));
  };
  // voci di forza di un gruppo di truppe: singole unità, supporto dei mech, armi combinate
  R.troopParts = (troops, ptype, def) => {
    const parts = troops.map(u => ({ n: D.SHIPS[u.type].n + (u.vet ? ' ' + '★'.repeat(u.vet) : ''), v: R.troopForce(u, ptype, def) }));
    const sup = troops.reduce((t, u) => t + (D.SHIPS[u.type].sup || 0) * Math.min(3, troops.length - 1), 0);
    if (sup) parts.push({ n: 'Supporto dei mech', v: sup });
    const cls = new Set(troops.map(u => D.SHIPS[u.type].gcls)).size;
    if (cls > 1) parts.push({ n: `Armi combinate (${cls} specialità)`, v: cls > 2 ? 5 : 2 });
    return parts;
  };
  R.sumParts = parts => parts.reduce((t, x) => t + x.v, 0);
  // appoggio delle navi in orbita a una battaglia di terra
  R.orbitSupport = units => (units.length ? Math.min(D.GROUND_ORBIT_CAP, Math.ceil(units.reduce((t, u) => t + u.atk, 0) / 3) + units.reduce((t, u) => t + ((D.SHIPS[u.type] || {}).orbit || 0), 0)) : 0);
  // esito di un round: quanto controllo si guadagna e quanti danni prendono le due parti
  R.groundStep = (aTot, dTot, stance, chrono) => {
    const S = D.STANCES[stance] || D.STANCES.advance;
    let delta = Math.max(-25, Math.min(40, 12 + 3 * (aTot - dTot)));
    if (delta > 0) delta *= S.ctl * (chrono ? 0.5 : 1); else if (stance === 'dig') delta /= 2;
    return { delta: Math.round(delta), aLoss: Math.max(1, Math.round(dTot * 0.35 * S.loss)), dLoss: Math.round(aTot * 0.3) };
  };
  // i colpi vanno prima alle unità più corazzate; restituisce le truppe perdute
  R.applyLoss = (troops, loss) => {
    for (const u of troops.slice().sort((a, b) => D.SHIPS[b.type].def - D.SHIPS[a.type].def || b.hp - a.hp)) {
      const x = Math.min(u.hp, loss);
      u.hp -= x; loss -= x;
      if (loss <= 0) break;
    }
    return troops.filter(u => u.hp <= 0);
  };
  // previsione con dadi medi: gar = { militia, fixed } (vedi garrisonOf); orbit = appoggio dall'orbita
  R.groundForecast = (troops, ptype, orbit, gar, opt) => {
    const o = opt || {}, me = troops.map(u => ({ ...u }));
    let ctl = o.ctl || 0, alive = me, n = 0;
    while (alive.length && ctl < 100 && n < 20) {
      n++;
      const st = R.groundStep(R.sumParts(R.troopParts(alive, ptype)) + orbit, Math.round(gar.militia * (1 - ctl / 200)) + gar.fixed, o.stance || 'advance', o.chrono);
      ctl = Math.max(0, Math.min(100, ctl + st.delta));
      if (ctl >= 100) break;
      R.applyLoss(alive, st.aLoss);
      alive = alive.filter(u => u.hp > 0);
    }
    return { win: ctl >= 100, turns: n, ctl };
  };

  R.canAfford = (res, cost) => Object.keys(cost).every(k => (res[k] || 0) >= cost[k]);

  R.costText = cost => Object.keys(cost).map(k => cost[k] + ' ' + D.RES_NAME[k].toLowerCase()).join(', ') || 'gratis';

  if (typeof module !== 'undefined' && module.exports) module.exports = R;
  else root.R = R;
})(typeof window !== 'undefined' ? window : globalThis);
