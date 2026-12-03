// Regole condivise (server e browser): statistiche colonia, costi, punteggio.
(function (root) {
  const D = typeof module !== 'undefined' && module.exports ? require('./data.js') : root.D;
  const R = {};
  const RICH = [0.5, 1, 1.5, 2];
  R.richMult = r => RICH[Math.max(0, Math.min(3, r | 0))];

  R.faction = pl => D.FACTIONS[pl.fid];

  R.colonyStats = (p, fac) => {
    const z = () => ({ cr: 0, met: 0, en: 0, food: 0, water: 0, rare: 0, sci: 0 });
    const prod = z(), use = z();
    let slots = 1, up = 0, store = 0, def = 0, vis = 2, hand = 0, cp = 0, factories = 0, buildings = 0, port = false, xeno = false;
    for (const t of p.tiles || []) {
      if (!t.b) continue;
      const b = D.BUILD[t.b];
      buildings++;
      for (const k in b.prod || {}) {
        let v = b.prod[k];
        if (b.bonus && b.bonus === t.t) v *= 2;
        if (b.r && k === b.r) v *= R.richMult(p.rich[b.r]);
        prod[k] += v;
      }
      for (const k in b.use || {}) use[k] += b.use[k];
      up += b.up || 0; store += b.store || 0; def += b.def || 0; vis += b.vis || 0;
      hand += b.hand || 0; cp += b.cp || 0;
      if (t.b === 'factory') factories++;
      if (t.b === 'factory' || t.b === 'assembly') slots++;
      if (t.b === 'port') port = true;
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
    return { slots: Math.min(4, slots), queue, prod, use, up, net, store, def, maxhp: 15 + def, vis, hand, cp, factories, buildings, port, xeno };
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
