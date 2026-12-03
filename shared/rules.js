// Regole condivise (server e browser): statistiche colonia, costi, punteggio.
(function (root) {
  const D = typeof module !== 'undefined' && module.exports ? require('./data.js') : root.D;
  const R = {};
  const RICH = [0.5, 1, 1.5, 2];
  R.richMult = r => RICH[Math.max(0, Math.min(3, r | 0))];

  R.faction = pl => D.FACTIONS[pl.fid];

  R.colonyStats = (p, fac, ext) => {
    const z = () => ({ cr: 0, met: 0, en: 0, food: 0, water: 0, rare: 0, sci: 0 });
    const prod = z(), use = z();
    let slots = 1, up = 0, store = 0, def = 0, ret = 0, gdef = 0, hpb = 0, silo = 0, ion = false, vis = 2, hand = 0, cp = 0, factories = 0, buildings = 0, levels = 0, port = 0, xeno = false;
    const blv = {};
    for (const t of p.tiles || []) {
      if (!t.b) continue;
      const b = D.BUILD[t.b];
      const lv = t.lv || 1, lm = D.LV_MULT[lv];
      buildings++; levels += lv;
      blv[t.b] = Math.max(blv[t.b] || 0, lv);
      for (const k in b.prod || {}) {
        let v = b.prod[k] * lm;
        if (b.bonus && b.bonus === t.t) v *= 2;
        if (b.r && k === b.r) v *= R.richMult(p.rich[b.r]);
        prod[k] += v;
      }
      for (const k in b.use || {}) use[k] += b.use[k];
      ret += Math.round((b.ret || 0) * lm); gdef += Math.round((b.gdef || 0) * lm); hpb += Math.round((b.hpb || 0) * lm); silo += Math.round((b.silo || 0) * lm); if (b.ion) ion = true;
      up += Math.round((b.up || 0) * D.LV_UP[lv]); store += Math.round((b.store || 0) * lm); def += Math.round((b.def || 0) * lm); vis += Math.round((b.vis || 0) * (lv > 1 ? 1 + (lv - 1) / 3 : 1));
      hand += b.hand || 0; cp += b.cp || 0;
      if (t.b === 'factory') factories++;
      if (t.b === 'factory' || t.b === 'assembly') slots++;
      if (t.b === 'port') port = Math.max(port, lv);
      if (t.b === 'xeno') xeno = true;
    }
    for (const id of (p.col && p.col.mods) || []) {
      const fx = D.SPECIALS[id].fx;
      for (const k in fx.prod || {}) prod[k] += fx.prod[k];
      def += fx.def || 0; slots += fx.slots || 0;
    }
    if (fac) {
      for (const k of ['cr', 'met', 'food', 'sci']) prod[k] *= D.mod(fac, k);
      def *= D.mod(fac, 'def');
      vis += D.mod(fac, 'vision');
    }
    use.food += 1; // i coloni mangiano
    const net = z();
    for (const k in net) net[k] = Math.round(prod[k] - use[k] - (k === 'en' ? up : 0));
    for (const k in prod) prod[k] = Math.round(prod[k]);
    def = Math.round(def);
    const queue = (p.tiles || []).filter(t => t.c).length;
    const ys = (ext && ext.slots) || 0;
    return { slots: Math.min(4 + ys, slots + ys), yardSlots: ys, queue, prod, use, up, net, store, def, ret, gdef, silo, ion, hpb, maxhp: 15 + def + hpb, vis, hand, cp, factories, buildings, levels, port, blv, xeno };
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

  R.canAfford = (res, cost) => Object.keys(cost).every(k => (res[k] || 0) >= cost[k]);

  R.costText = cost => Object.keys(cost).map(k => cost[k] + ' ' + D.RES_NAME[k].toLowerCase()).join(', ') || 'gratis';

  if (typeof module !== 'undefined' && module.exports) module.exports = R;
  else root.R = R;
})(typeof window !== 'undefined' ? window : globalThis);
