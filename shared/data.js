// Dati condivisi tra server e browser: fazioni, pianeti, terreni, edifici, navi, alieni, carte.
(function (root) {
  const D = {};

  D.HEX_DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  D.key = (q, r) => q + ',' + r;
  D.dist = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
  D.neighbors = (q, r) => D.HEX_DIRS.map(([dq, dr]) => [q + dq, r + dr]);
  D.MAP_RADIUS = 13;
  // grandezza della galassia e condizioni di vittoria scelte nella sala d'attesa
  D.GALAXY = { s: { n: 'Piccola', rad: 10, d: 'Partite rapide, scontri presto.' }, m: { n: 'Media', rad: 13, d: 'Equilibrata: spazio per espandersi.' }, l: { n: 'Grande', rad: 16, d: 'Esplorazione lunga, imperi vasti.' } };
  D.VICTORY = { std: { n: 'Standard', d: 'Vince chi arriva per primo a 180 punti dominio (o ha più punti al turno 120).' }, annihil: { n: 'Annientamento totale', d: 'Vince l\'ultima fazione rimasta: bisogna conquistare o distruggere tutte le colonie avversarie.' } };
  D.ANNIHIL_MAX_TURNS = 220;

  // Difficoltà e strategie dell'intelligenza artificiale
  D.AIDIFF = {
    easy: { n: 'Facile', inc: 0.8, builds: -1, aggro: 45, d: 'Produce meno, costruisce piano e attacca i giocatori umani solo molto tardi. Accetta volentieri tregue e scambi.' },
    normal: { n: 'Normale', inc: 1, builds: 0, aggro: 16, d: 'Avversario esperto: si espande in fretta, ricerca con un piano, muove le navi in squadra e dal turno 16 circa sbarca sulle colonie nemiche. Entrate uguali alle tue.' },
    hard: { n: 'Difficile', inc: 1.25, builds: 1, aggro: 9, d: 'Entrate +25%. Costruisce in ogni cantiere libero, compra le carte migliori, attacca già dal turno 9 circa con flotta e truppe e prende di mira chi sta per vincere.' },
  };
  D.AISTYLE = {
    rnd: { n: 'A sorpresa', d: 'La strategia viene scelta a caso all\'avvio e si scopre giocando.' },
    balanced: { n: 'Equilibrata', d: 'Un po\' di tutto: colonie, ricerca, flotta e difese.' },
    conquer: { n: 'Conquistatrice', d: 'Flotta numerosa, va presto a caccia di colonie nemiche. Difficile da convincere a firmare la pace.' },
    expand: { n: 'Espansionista', d: 'Fonda colonie a ripetizione e punta su habitat e cibo.' },
    science: { n: 'Scienziata', d: 'Laboratori prima di tutto: completa l\'albero delle ricerche e arriva presto all\'arma segreta.' },
    trade: { n: 'Mercante', d: 'Mercati e raffinerie, propone scambi di risorse e cerca alleanze.' },
  };

  // Diplomazia: stato dei rapporti tra due fazioni
  D.DIP = {
    neutral: { n: 'Nessun accordo', d: 'Potete attaccarvi liberamente.' },
    truce: { n: 'Tregua', d: 'Per alcuni turni nessuno dei due può attaccare l\'altro, nemmeno con carte o armi speciali. Alla scadenza si torna senza accordi.' },
    alliance: { n: 'Alleanza', d: 'Non potete attaccarvi, vedete quello che vede l\'alleato e le vostre navi passano nei settori dell\'altro. Chi rompe l\'alleanza passa prima a una tregua di 3 turni.' },
  };
  D.TRUCE_TURNS = 8; D.BREAK_TRUCE = 3; D.OFFER_TURNS = 2;
  D.TRADE_RES = ['cr', 'met', 'en', 'food', 'water', 'rare', 'sci'];
  D.RES_VALUE = { cr: 1, met: 1, en: 1.2, food: 1, water: 1.2, rare: 3, sci: 1.5 };

  // Eventi galattici casuali
  D.GEVENTS = {
    ion: { n: 'Tempesta ionica', dur: 3, d: 'Una tempesta di particelle cariche avvolge una regione della galassia: le navi al suo interno hanno metà dei passi e perdono 1 punto di scafo a ogni turno.' },
    raid: { n: 'Incursione dei Predoni', dur: 0, d: 'Una banda di Predoni Umbrali compare vicino alle colonie della fazione più ricca di punti.' },
    relic: { n: 'Scoperta aliena', dur: 0, d: 'I sensori rilevano una reliquia dei Precursori alla deriva: chi la recupera con una nave ottiene scienza, terre rare e una carta speciale rara.' },
    crisis: { n: 'Crisi economica', dur: 3, d: 'I mercati della galassia crollano: le entrate di crediti di tutte le fazioni calano del 30%.' },
    boom: { n: 'Boom dei commerci', dur: 3, d: 'Le rotte commerciali sono in fermento: le entrate di crediti di tutte le fazioni crescono del 30%.' },
    meteor: { n: 'Pioggia di meteore', dur: 0, d: 'Uno sciame di meteore si frantuma nella galassia: compaiono nuovi campi di asteroidi da sfruttare.' },
    flare: { n: 'Brillamento stellare', dur: 2, d: 'Le stelle eruttano energia: le colonie producono +3 energia ciascuna, ma le navi vicine a una stella (entro 1 settore) perdono 2 punti di scafo a turno.' },
  };
  D.WIN_SCORE = 180;
  D.MAX_TURNS = 120;

  D.RES = [
    { k: 'cr', n: 'Crediti', c: '#f3cf5a' },
    { k: 'met', n: 'Metalli', c: '#b9c6d4' },
    { k: 'en', n: 'Energia', c: '#7ff0ff' },
    { k: 'food', n: 'Cibo', c: '#8fe07a' },
    { k: 'water', n: 'Acqua', c: '#5aa8ff' },
    { k: 'rare', n: 'Terre rare', c: '#c98bff' },
    { k: 'sci', n: 'Scienza', c: '#ff9ad5' },
  ];
  D.RES_NAME = Object.fromEntries(D.RES.map(r => [r.k, r.n]));
  D.CAPPED = ['met', 'en', 'food', 'water', 'rare'];

  D.FACTIONS = [
    {
      id: 'spacex', name: 'SpaceX', color: '#6fe3ff',
      motto: 'Razzi riutilizzabili e ritmo da startup.',
      pros: ['+1 movimento a tutte le navi', 'Navi costano il 5% in meno'],
      cons: ['-30% produzione di cibo', '-20% difesa delle colonie'],
      mods: { move: 1, ship: 0.95, food: 0.7, def: 0.8 },
      cards: ['reuse', 'constell'],
    },
    {
      id: 'nasa', name: 'NASA', color: '#5b8cff',
      motto: 'Scienza prima di tutto, budget permettendo.',
      pros: ['+20% scienza', '+1 raggio visivo', 'Parte con un laboratorio'],
      cons: ['Navi +15% di costo (budget federale)', '-10% difesa delle colonie'],
      mods: { sci: 1.2, vision: 1, ship: 1.15, def: 0.9 },
      cards: ['telescope', 'lunar'],
    },
    {
      id: 'ros', name: 'Agenzia Spaziale Russa', color: '#ff5a4f',
      motto: 'Robusta, testarda, costruita per durare.',
      pros: ['+50% difesa delle colonie', '+1 difesa a tutte le navi in combattimento', '+50% metalli', 'Navi -15% di costo (Soyuz)', 'Parte con un incrociatore in più'],
      cons: ['-20% cibo', 'Esploratori -1 movimento'],
      mods: { def: 1.5, met: 1.5, food: 0.8, scoutMove: -1, ship: 0.85, shipDef: 1 },
      cards: ['soyuz', 'station'],
    },
    {
      id: 'cnsa', name: 'Agenzia Spaziale Cinese', color: '#ffc23d',
      motto: 'Pianificazione di lungo periodo, costruzione in massa.',
      pros: ['Edifici costano il 35% in meno', '+30% cibo', '+1 Punto Comando per turno', 'Navi varate 1 turno prima (minimo 1)'],
      cons: ['Bottino dai relitti -25%', 'Esploratori -1 movimento'],
      mods: { build: 0.65, food: 1.3, cp: 1, salvage: 0.75, scoutMove: -1, shipTime: -1 },
      cards: ['palace', 'silk'],
    },
  ];
  D.mod = (fac, k) => {
    const v = fac.mods[k];
    if (v !== undefined) return v;
    return ['move', 'vision', 'hand', 'cp', 'scoutMove', 'shipDef', 'shipTime'].includes(k) ? 0 : 1;
  };

  D.PTYPES = {
    rock: { n: 'Roccioso', col: ['#c9a57f', '#4a3626'], terr: { piana: 4, montagna: 3, cratere: 3, cristalli: 1, ghiaccio: 1, rovine: 0.5 }, rich: { met: 2, water: 1, food: 0, rare: 1 }, atmo: ['Sottile', 'Assente'], temp: [-60, 30] },
    desert: { n: 'Desertico', col: ['#f0c27a', '#7a4a20'], terr: { piana: 5, montagna: 2, cratere: 2, cristalli: 1.5, termico: 0.8, rovine: 0.7 }, rich: { met: 1, water: 0, food: 0, rare: 2 }, atmo: ['Secca', 'Sottile'], temp: [20, 90] },
    ocean: { n: 'Oceanico', col: ['#4fb6ee', '#0e2f5a'], terr: { acqua: 6, piana: 2, fertile: 2, ghiaccio: 0.5, rovine: 0.3 }, rich: { met: 1, water: 3, food: 2, rare: 0 }, atmo: ['Respirabile', 'Umida'], temp: [5, 35] },
    ice: { n: 'Ghiacciato', col: ['#f2fbff', '#6d93b5'], terr: { ghiaccio: 6, piana: 2, cratere: 2, cristalli: 1, termico: 0.5 }, rich: { met: 1, water: 3, food: 0, rare: 1 }, atmo: ['Sottile', 'Azoto'], temp: [-180, -40] },
    volcano: { n: 'Vulcanico', col: ['#ff7a32', '#2e0f0a'], terr: { lava: 4, termico: 3, montagna: 3, piana: 1.5, cristalli: 1.5 }, rich: { met: 3, water: 0, food: 0, rare: 2 }, atmo: ['Tossica', 'Solforosa'], temp: [120, 400] },
    jungle: { n: 'Rigoglioso', col: ['#6fdc78', '#15482a'], terr: { fertile: 5, piana: 2, acqua: 2, montagna: 1, rovine: 1 }, rich: { met: 1, water: 2, food: 3, rare: 0 }, atmo: ['Respirabile', 'Densa'], temp: [18, 45] },
    gas: { n: 'Gigante gassoso', col: ['#e0b3ff', '#4a2f7a'], terr: { nube: 8, tempesta: 2 }, rich: { met: 0, water: 1, food: 0, rare: 2 }, atmo: ['Idrogeno', 'Elio'], temp: [-150, -90], gas: true },
    moonrock: { n: 'Luna rocciosa', col: ['#d2d2d2', '#4a4a50'], terr: { cratere: 5, piana: 3, montagna: 2, cristalli: 1, ghiaccio: 1 }, rich: { met: 2, water: 1, food: 0, rare: 1 }, atmo: ['Assente'], temp: [-170, 110], moon: true },
    moonice: { n: 'Luna ghiacciata', col: ['#eefcff', '#5f8ea3'], terr: { ghiaccio: 6, cratere: 3, termico: 1, cristalli: 0.5 }, rich: { met: 1, water: 3, food: 0, rare: 1 }, atmo: ['Assente', 'Vapore'], temp: [-200, -120], moon: true },
  };
  D.SIZES = [null, { n: 'Piccolo', rad: 2, grav: [0.1, 0.4] }, { n: 'Medio', rad: 3, grav: [0.5, 1.1] }, { n: 'Grande', rad: 4, grav: [1.1, 2.4] }];

  D.TERR = {
    piana: { n: 'Pianura', c: '#8c7a63', build: true },
    montagna: { n: 'Montagne', c: '#6a5848', build: true, bonus: 'met' },
    cratere: { n: 'Cratere', c: '#5c5853', build: true },
    ghiaccio: { n: 'Ghiacciaio', c: '#cde6f3', build: true, bonus: 'water' },
    fertile: { n: 'Terreno fertile', c: '#4f9a4b', build: true, bonus: 'food' },
    cristalli: { n: 'Giacimento di cristalli', c: '#9a6fd1', build: true, bonus: 'rare' },
    termico: { n: 'Sorgente termica', c: '#c6693b', build: true, bonus: 'en' },
    rovine: { n: 'Rovine aliene', c: '#4f9f96', build: true, bonus: 'sci' },
    acqua: { n: 'Oceano', c: '#2a6fa8', build: false },
    lava: { n: 'Colata lavica', c: '#d2401c', build: false },
    nube: { n: 'Strato di nubi', c: '#a98bd8', build: true },
    tempesta: { n: 'Vortice di tempesta', c: '#6a4ca0', build: false },
  };

  // prod: produzione per turno, use: consumo, up: consumo energia, store: stoccaggio, def: difesa
  D.BUILD = {
    hq: { n: 'Modulo di comando', cat: 'Comando', prod: { cr: 7, en: 4, food: 2, met: 2, water: 1, sci: 2 }, store: 80, def: 3, nobuild: true, fl: true, d: 'Il cuore della colonia. Viene posato all\'atterraggio.' },
    solar: { n: 'Campo solare', cat: 'Energia', cost: { cr: 6, met: 10 }, prod: { en: 4 }, d: 'Energia pulita, funziona ovunque ci sia suolo.' },
    geo: { n: 'Centrale geotermica', cat: 'Energia', cost: { cr: 12, met: 20 }, prod: { en: 6 }, on: ['termico', 'lava'], bonus: 'termico', lv: 3, d: 'Solo su sorgenti termiche o colate laviche. Doppia resa sulle sorgenti termiche.' },
    fusion: { n: 'Reattore a fusione', cat: 'Energia', cost: { cr: 30, met: 52, rare: 10 }, prod: { en: 16 }, fl: true, lv: 3, d: 'Tanta energia, costa terre rare.' },
    gascol: { n: 'Collettore di gas', cat: 'Energia', cost: { cr: 18, met: 26 }, prod: { en: 9, rare: 1 }, gasOnly: true, lv: 3, d: 'Solo sui giganti gassosi.' },
    mine: { n: 'Miniera', cat: 'Estrazione', cost: { cr: 7, met: 6 }, prod: { met: 3 }, up: 1, bonus: 'montagna', r: 'met', d: 'Doppia resa sulle montagne.' },
    drill: { n: 'Trivella profonda', cat: 'Estrazione', cost: { cr: 21, met: 32 }, prod: { met: 6, rare: 1 }, up: 3, r: 'met', lv: 3, d: 'Estrazione pesante dal sottosuolo.' },
    icex: { n: 'Estrattore di ghiaccio', cat: 'Estrazione', cost: { cr: 7, met: 10 }, prod: { water: 3 }, up: 1, bonus: 'ghiaccio', r: 'water', d: 'Doppia resa sui ghiacciai.' },
    desal: { n: 'Piattaforma di dissalazione', cat: 'Estrazione', cost: { cr: 12, met: 16 }, prod: { water: 6 }, up: 2, on: ['acqua'], r: 'water', d: 'Solo sugli oceani.' },
    refin: { n: 'Raffineria di terre rare', cat: 'Estrazione', cost: { cr: 18, met: 26 }, prod: { rare: 2 }, up: 3, bonus: 'cristalli', r: 'rare', lv: 3, d: 'Doppia resa sui giacimenti di cristalli.' },
    hydro: { n: 'Serra idroponica', cat: 'Cibo', cost: { cr: 7, met: 10 }, prod: { food: 3 }, use: { water: 1 }, up: 1, fl: true, r: 'food', d: 'Coltiva ovunque, consuma acqua.' },
    farm: { n: 'Biodomo agricolo', cat: 'Cibo', cost: { cr: 11, met: 13 }, prod: { food: 4 }, use: { water: 1 }, up: 1, bonus: 'fertile', r: 'food', lv: 3, d: 'Doppia resa su terreno fertile.' },
    store: { n: 'Magazzino', cat: 'Stoccaggio', cost: { cr: 6, met: 13 }, store: 100, fl: true, d: '+100 capacità per ogni risorsa.' },
    cryo: { n: 'Silo criogenico', cat: 'Stoccaggio', cost: { cr: 11, met: 18 }, store: 70, prod: { food: 1 }, up: 1, fl: true, d: '+70 capacità e conserva il cibo.' },
    hab: { n: 'Stabilimento abitativo', cat: 'Stabilimenti', cost: { cr: 12, met: 20 }, prod: { cr: 5 }, use: { food: 2 }, up: 1, fl: true, d: 'Coloni che pagano tasse, ma mangiano.' },
    market: { n: 'Borsa commerciale', cat: 'Stabilimenti', cost: { cr: 18, met: 13 }, prod: { cr: 7 }, up: 1, fl: true, lv: 3, d: 'Commercio interplanetario.' },
    factory: { n: 'Fabbrica', cat: 'Fabbriche', cost: { cr: 15, met: 26 }, prod: { met: 2, cr: 2 }, up: 2, lv: 3, d: 'Produzione industriale. Ogni fabbrica riduce del 10% il costo delle navi (max 30%).' },
    assembly: { n: 'Linea di assemblaggio', cat: 'Fabbriche', cost: { cr: 24, met: 39 }, prod: { cr: 3 }, up: 3, cp: 1, lv: 3, d: '+1 Punto Comando per turno.' },
    port: { n: 'Spazioporto', cat: 'Fabbriche', cost: { cr: 24, met: 39 }, up: 2, fl: true, lv: 3, d: 'Permette di costruire navi in questa colonia.' },
    lab: { n: 'Laboratorio di ricerca', cat: 'Ricerca', cost: { cr: 12, met: 20 }, prod: { sci: 3 }, up: 2, fl: true, bonus: 'rovine', lv: 3, d: 'Scienza per ricerche e carte. Doppia resa sulle rovine aliene.' },
    xeno: { n: 'Centro xenologico', cat: 'Ricerca', cost: { cr: 15, met: 13, rare: 3 }, prod: { sci: 2 }, up: 1, fl: true, lv: 3, d: 'Gli alieni fanno metà danni a questa colonia.' },
    antenna: { n: 'Antenna ricevente', cat: 'Riceventi', cost: { cr: 9, met: 13 }, prod: { sci: 1 }, up: 1, vis: 3, hand: 1, lv: 3, d: '+3 raggio visivo, +1 carta in mano (max +2 in totale).' },
    relay: { n: 'Ripetitore quantico', cat: 'Riceventi', cost: { cr: 21, met: 26, rare: 6 }, prod: { sci: 2 }, up: 2, vis: 2, cp: 1, fl: true, lv: 3, d: '+2 raggio visivo, +1 Punto Comando.' },
    turret: { n: 'Torretta difensiva', cat: 'Difesa', cost: { cr: 9, met: 20 }, def: 4, up: 1, fl: true, lv: 3, d: '+4 difesa: spara a chi attacca la colonia.' },
    qlab: { n: 'Centro di ricerca quantistica', cat: 'Ricerca', cost: { cr: 40, met: 50, rare: 12 }, prod: { sci: 5 }, up: 4, fl: true, lv: 3, d: 'Calcolo quantistico per la fisica avanzata. Serve alla costruzione del Distruttore Iperstellare.' },
    alab: { n: 'Centro di ricerca atomica', cat: 'Ricerca', cost: { cr: 40, met: 60, rare: 10 }, prod: { sci: 3, en: 6 }, up: 2, lv: 3, d: 'Reattori sperimentali e testate atomiche. Serve alla costruzione del Distruttore Iperstellare.' },
    flak: { n: 'Batteria antinave', cat: 'Difesa', cost: { cr: 14, met: 24 }, def: 3, ret: 3, up: 1, fl: true, lv: 3, d: '+3 difesa e +3 danni di contrattacco contro le navi che attaccano la colonia.' },
    bunker: { n: 'Bunker corazzato', cat: 'Difesa', cost: { cr: 16, met: 30 }, gdef: 4, hpb: 8, up: 1, lv: 3, d: '+4 alla guarnigione contro gli sbarchi nemici e +8 integrità massima.' },
    barracks: { n: 'Caserma', cat: 'Difesa', cost: { cr: 14, met: 20, food: 4 }, gdef: 2, up: 1, lv: 3, d: 'Addestra le truppe da sbarco e i mech (con uno spazioporto), permette la leva di fanteria e ospita una truppa di presidio in più per livello. +2 alla guarnigione.' },
    silo: { n: 'Silo missilistico orbitale', cat: 'Difesa', cost: { cr: 28, met: 36, rare: 4 }, def: 2, silo: 4, up: 2, lv: 3, d: 'A ogni tuo turno lancia missili: 4 danni a due navi nemiche entro 1 esagono dalla colonia.' },
    ion: { n: 'Cannone ionico', cat: 'Difesa', cost: { cr: 30, met: 40, rare: 6 }, def: 6, ret: 4, ion: true, up: 3, fl: true, lv: 3, d: '+6 difesa, +4 contrattacco; la nave colpita dal contrattacco resta senza movimento.' },
    shield: { n: 'Scudo planetario', cat: 'Difesa', cost: { cr: 24, met: 39, rare: 5 }, def: 10, up: 4, fl: true, lv: 3, d: '+10 difesa.' },
  };
  D.BUILD_CATS = ['Energia', 'Estrazione', 'Cibo', 'Stoccaggio', 'Stabilimenti', 'Fabbriche', 'Ricerca', 'Riceventi', 'Difesa'];

  // Albero delle ricerche: gli edifici base sono subito disponibili, gli altri si sbloccano con la scienza.
  D.BASE_BUILDINGS = ['solar', 'mine', 'icex', 'hydro', 'store', 'hab', 'lab', 'turret'];
  D.TECHS = {
    geotermia: { n: 'Ingegneria geotermica', cost: 20, req: [], unlocks: ['geo', 'desal'], d: 'Sfrutta il calore del sottosuolo e gli oceani.' },
    agricoltura: { n: 'Agronomia spaziale', cost: 20, req: [], unlocks: ['farm', 'cryo'], d: 'Coltivazioni su larga scala e conservazione.' },
    comunicazioni: { n: 'Radioastronomia', cost: 24, req: [], unlocks: ['antenna', 'market'], d: 'Antenne a lungo raggio e commercio interplanetario.' },
    industria: { n: 'Industria pesante', cost: 30, req: [], unlocks: ['factory', 'drill', 'port'], d: 'Fabbriche, trivelle e spazioporti nelle nuove colonie.' },
    xenologia: { n: 'Xenobiologia', cost: 36, req: ['comunicazioni'], unlocks: ['xeno'], d: 'Studiare gli alieni per difendersi meglio.' },
    raffinazione: { n: 'Metallurgia delle terre rare', cost: 40, req: ['industria'], unlocks: ['refin'], d: 'Estrarre e raffinare i cristalli.' },
    atmosfera: { n: 'Estrazione atmosferica', cost: 40, req: ['geotermia'], unlocks: ['gascol'], d: 'Piattaforme fluttuanti sui giganti gassosi.' },
    automazione: { n: 'Automazione', cost: 50, req: ['industria'], unlocks: ['assembly'], d: 'Linee robotizzate: più Punti Comando.' },
    campi: { n: 'Campi di forza', cost: 60, req: ['raffinazione'], unlocks: ['shield'], d: 'Scudi planetari contro alieni e nemici.' },
    quantica: { n: 'Comunicazione quantica', cost: 70, req: ['comunicazioni', 'raffinazione'], unlocks: ['relay'], d: 'Ripetitori istantanei tra le colonie.' },
    fusione: { n: 'Fusione nucleare', cost: 80, req: ['geotermia', 'raffinazione'], unlocks: ['fusion'], d: 'Energia quasi illimitata.' },
    difesaplan: { n: 'Difesa planetaria', cost: 30, req: ['industria'], unlocks: ['flak', 'bunker', 'barracks'], extra: ['Fanteria da sbarco e mezzi corazzati (con la caserma)', 'Genieri d\'assalto (caserma di livello II)', 'Esoscheletri per le truppe'], d: 'Batterie, bunker e caserme: tieni il tuo pianeta.' },
    balistica: { n: 'Balistica orbitale', cost: 50, req: ['difesaplan', 'raffinazione'], unlocks: ['silo'], d: 'Missili superficie-orbita e armi per colpire i pianeti.' },
    robotica: { n: 'Robotica da combattimento', cost: 60, req: ['automazione', 'difesaplan'], unlocks: [], extra: ['Mech da battaglia e Mech Sentinella (caserma di livello II)', 'Mech Titano (spazioporto e caserma di livello III)', 'Cannoni a rotaia per i mech'], d: 'Robot da battaglia a supporto delle truppe.' },
    ionica: { n: 'Armi ioniche', cost: 75, req: ['campi', 'balistica'], unlocks: ['ion'], d: 'Cannoni che friggono i motori delle navi nemiche.' },
    megastrutture: { n: 'Ingegneria delle megastrutture', cost: 70, req: ['automazione'], unlocks: [], extra: ['Livello 3 degli edifici avanzati', 'Spazioporto di livello 3: corazzate, cacciatorpediniere, Sfera Nera, Arca coloniale, Nave cantiere'], d: 'Strutture colossali: porta gli edifici avanzati al livello 3.' },
    fisicaq: { n: 'Fisica quantistica avanzata', cost: 80, req: ['quantica'], unlocks: ['qlab'], d: 'Entanglement su scala planetaria.' },
    fisicaa: { n: 'Fisica atomica', cost: 80, req: ['fusione'], unlocks: ['alab'], d: 'Testate e reattori di nuova generazione.' },
    iperspazio: { n: 'Motore iperspaziale', cost: 110, req: ['fisicaq', 'fisicaa', 'megastrutture'], unlocks: [], extra: ['Distruttore Iperstellare (nave unica)'], d: 'Piegare lo spazio: il segreto della super nave.' },
  };
  // livelli degli edifici avanzati: produzione, stoccaggio, difesa e vista crescono, il mantenimento pure
  D.MAX_LV = 3;
  D.LV_MULT = [0, 1, 1.6, 2.25];
  D.LV_UP = [0, 1, 1.5, 2];
  D.LV_COST = [0, 1, 1.2, 2];
  D.LV3_TECH = 'megastrutture';
  D.canLevel = (bid, lv, techs) => !!D.BUILD[bid] && (D.BUILD[bid].lv || 1) >= lv && (lv < 3 || (techs || []).includes(D.LV3_TECH));
  D.upgradeTime = (bid, lv) => D.buildTime(bid) + lv - 1;
  D.techLevel = id => 1 + Math.max(0, ...D.TECHS[id].req.map(D.techLevel));
  D.techFor = bid => Object.keys(D.TECHS).find(t => D.TECHS[t].unlocks.includes(bid));
  D.isUnlocked = (bid, techs) => bid === 'hq' || D.BASE_BUILDINGS.includes(bid) || (techs || []).includes(D.techFor(bid));
  // tempi di costruzione in turni: base 1-2, poi uno in più per ogni livello di ricerca
  D.BASE_TIME = { solar: 1, mine: 1, icex: 1, hydro: 1, store: 1, hab: 2, lab: 2, turret: 2 };
  D.buildTime = bid => D.BASE_TIME[bid] || (D.techFor(bid) ? 1 + D.techLevel(D.techFor(bid)) : 1);
  D.MAX_QUEUE = 5;
  D.canResearch = (id, techs) => !!D.TECHS[id] && !(techs || []).includes(id) && D.TECHS[id].req.every(r => (techs || []).includes(r));

  D.canBuildOn = (bid, terrain, ptype) => {
    const b = D.BUILD[bid];
    if (!b || b.nobuild) return false;
    const pt = D.PTYPES[ptype];
    if (pt.gas) return terrain === 'nube' && (b.fl || b.gasOnly);
    if (b.gasOnly) return false;
    if (b.on) return b.on.includes(terrain);
    return !!D.TERR[terrain].build;
  };

  D.SHIPS = {
    scout: { bt: 1, n: 'Esploratore', hp: 4, atk: 1, def: 1, mp: 4, vis: 3, cost: { cr: 20, met: 12 }, d: 'Veloce, vede lontano. Recupera relitti.' },
    colony: { bt: 2, n: 'Nave colonia', hp: 6, atk: 0, def: 0, mp: 2, vis: 2, cost: { cr: 55, met: 40, food: 20, water: 10 }, d: 'Fonda una colonia su un pianeta o satellite libero.' },
    cruiser: { bt: 2, n: 'Incrociatore', hp: 12, atk: 4, def: 2, mp: 3, vis: 2, cost: { cr: 35, met: 35, en: 10 }, d: 'Nave da guerra: attacca alieni, nativi e nemici.' },
    miner: { bt: 1, n: 'Cargo minerario', hp: 6, atk: 0, def: 1, mp: 3, vis: 2, cost: { cr: 25, met: 20 }, mine: 1, d: 'In modalità estrazione su un campo di asteroidi estrae da solo, a ogni turno, 4 + 2 per densità metalli e 1 terra rara.' },
    // spazioporto di livello 2
    fighter: { bt: 1, n: 'Stormo di caccia', hp: 6, atk: 3, def: 1, mp: 5, vis: 2, cost: { cr: 22, met: 14 }, port: 2, conquer: true, d: 'Caccia leggeri e velocissimi: ideali per finire i bersagli e intercettare.' },
    frigate: { bt: 2, n: 'Fregata', hp: 11, atk: 4, def: 2, mp: 4, vis: 2, cost: { cr: 32, met: 26, en: 6 }, port: 2, conquer: true, d: 'Scorta versatile, più rapida di un incrociatore.' },
    bomber: { bt: 2, n: 'Bombardiere', hp: 9, atk: 5, def: 1, mp: 3, vis: 2, cost: { cr: 36, met: 28, rare: 2 }, port: 2, siege: 2, conquer: true, d: 'Danni doppi contro colonie, nidi e nativi. Fragile contro le navi.' },
    liner: { bt: 1, n: 'Nave di linea', hp: 8, atk: 0, def: 1, mp: 4, vis: 2, cost: { cr: 28, met: 18 }, port: 2, trade: 4, d: 'Passeggeri e turisti: ferma su una tua colonia rende +4 crediti a turno.' },
    hospital: { bt: 2, n: 'Nave ospedale', hp: 10, atk: 0, def: 1, mp: 3, vis: 2, cost: { cr: 30, met: 24, food: 6 }, port: 2, heal: 3, d: 'Ripara di 3 punti a turno le tue navi nel suo settore e in quelli vicini.' },
    hauler: { bt: 2, n: 'Rimorchiatore minerario', hp: 10, atk: 0, def: 2, mp: 3, vis: 2, cost: { cr: 34, met: 26 }, port: 2, mine: 2, d: 'Estrae il doppio di un cargo minerario dai campi di asteroidi.' },
    collector: { bt: 2, n: 'Collettore di nebulosa', hp: 8, atk: 0, def: 1, mp: 3, vis: 2, cost: { cr: 30, met: 22 }, port: 2, nebula: true, d: 'Fermo in una nebulosa raccoglie 5 energia e 2 scienza a turno, senza esaurirla.' },
    // spazioporto di livello 3
    destroyer: { bt: 3, n: 'Cacciatorpediniere', hp: 16, atk: 6, def: 3, mp: 4, vis: 3, cost: { cr: 48, met: 44, rare: 4 }, port: 3, conquer: true, d: 'Nave da caccia pesante: veloce e ben armata.' },
    battleship: { bt: 4, n: 'Corazzata', hp: 26, atk: 8, def: 5, mp: 2, vis: 2, cost: { cr: 80, met: 80, rare: 10, en: 20 }, port: 3, conquer: true, d: 'Il pilastro della flotta: lenta, ma quasi inaffondabile.' },
    sphere: { bt: 6, n: 'Sfera Nera', hp: 45, atk: 11, def: 6, mp: 1, vis: 3, cost: { cr: 200, met: 220, rare: 40, en: 60 }, port: 3, tech: 'megastrutture', unique: true, siege: 2, conquer: true, d: 'Stazione da battaglia grande come una luna. Una sola per giocatore; danni doppi contro colonie, nidi e nativi.' },
    ark: { bt: 3, n: 'Arca coloniale', hp: 14, atk: 0, def: 2, mp: 2, vis: 2, cost: { cr: 60, met: 50, food: 25, water: 15 }, port: 3, colonizer: true, ark: true, d: 'Fonda una colonia già avviata: campo solare e serra pronti e più zone esplorate.' },
    yard: { bt: 3, n: 'Nave cantiere', hp: 14, atk: 0, def: 2, mp: 2, vis: 2, cost: { cr: 50, met: 50 }, port: 3, yard: 1, d: 'Ferma su una tua colonia le dà un cantiere in più (fino a 5).' },
    // super nave unica
    star: { bt: 8, n: 'Distruttore Iperstellare', hp: 60, atk: 12, def: 6, mp: 3, vis: 4, cost: { cr: 300, met: 300, rare: 60, en: 120, sci: 80 }, port: 3, tech: 'iperspazio', unique: true, siege: 2, conquer: true, super: true, req: { lab: 3, port: 3, qlab: 1, alab: 1 }, abil: ['annihilate', 'nuke', 'hyper'], d: 'La super nave: disintegra una luna, rade al suolo un pianeta con un bombardamento atomico e salta ovunque con il motore iperspaziale.' },
  };
  // classi delle navi per lo spazioporto
  // forze di terra: gatk = forza d'invasione, sup = supporto alle altre truppe sbarcate
  Object.assign(D.SHIPS, {
    monitor: { bt: 4, n: 'Monitore d\'assedio', hp: 18, atk: 6, def: 3, mp: 2, vis: 2, cost: { cr: 60, met: 56, rare: 6 }, port: 3, tech: 'balistica', siege: 3, orbit: 3, conquer: true, d: 'Artiglieria orbitale: danni ×3 contro colonie, nidi e nativi e +3 a ogni battaglia di terra appoggiata dall\'orbita.' },
    marines: { bt: 1, n: 'Fanteria da sbarco', hp: 6, atk: 0, def: 1, mp: 3, vis: 1, cost: { cr: 16, met: 8, food: 6 }, port: 1, req: { barracks: 1 }, gatk: 4, gcls: 'inf', d: 'Truppe d\'assalto in capsule da sbarco: occupano i pianeti nemici e presidiano i tuoi.' },
    engineers: { bt: 1, n: 'Genieri d\'assalto', hp: 5, atk: 0, def: 1, mp: 3, vis: 1, cost: { cr: 22, met: 14, rare: 1 }, port: 1, req: { barracks: 2 }, gatk: 2, gcls: 'inf', breach: 4, d: 'Esplosivi e trivelle: ogni squadra annulla fino a 4 punti di bunker e caserme nemiche.' },
    tanks: { bt: 2, n: 'Mezzi corazzati da sbarco', hp: 10, atk: 0, def: 2, mp: 3, vis: 1, cost: { cr: 26, met: 22 }, port: 2, req: { barracks: 1 }, gatk: 7, gcls: 'arm', d: 'Carri armati calati dall\'orbita: micidiali in pianura e nel deserto, impacciati su oceani, ghiaccio e giganti gassosi.' },
    mech: { bt: 3, n: 'Mech da battaglia', hp: 14, atk: 2, def: 3, mp: 3, vis: 2, cost: { cr: 40, met: 36, rare: 4 }, port: 2, tech: 'robotica', req: { barracks: 2 }, gatk: 9, sup: 2, gcls: 'mech', d: 'Robot da battaglia: forza 9, +2 a ogni altra truppa schierata con lui, e fa da scudo alla fanteria.' },
    sentinel: { bt: 2, n: 'Mech Sentinella', hp: 16, atk: 0, def: 4, mp: 2, vis: 2, cost: { cr: 36, met: 40, rare: 3 }, port: 2, tech: 'robotica', req: { barracks: 2 }, gatk: 5, gdfn: 11, gcls: 'mech', d: 'Mech da presidio: forza 5 in attacco, ma 11 quando difende una tua colonia.' },
    titan: { bt: 4, n: 'Mech Titano', hp: 24, atk: 4, def: 4, mp: 2, vis: 2, cost: { cr: 80, met: 70, rare: 12, en: 20 }, port: 3, tech: 'robotica', req: { barracks: 3 }, gatk: 16, sup: 3, gcls: 'mech', d: 'Colosso d\'assalto: forza 16, +3 a ogni altra truppa schierata, e incassa i colpi al posto delle altre unità.' },
  });
  D.SHIP_CLS = { war: 'Navi da guerra', civ: 'Navi civili', ind: 'Navi industriali', ground: 'Forze di terra e mech', super: 'Super navi e armi segrete' };
  D.shipCls = sid => { const s = D.SHIPS[sid]; return s.super || s.secret ? 'super' : s.gatk ? 'ground' : s.mine || s.nebula || s.yard ? 'ind' : s.conquer ? 'war' : 'civ'; };
  D.SHIPS.colony.colonizer = true;
  D.SHIPS.cruiser.conquer = true;
  // armi segrete finali: una per fazione, tutte le ricerche e cantiere al massimo
  Object.assign(D.SHIPS, {
    ares: { bt: 10, n: 'Ares Omega', fac: 'spacex', hp: 75, atk: 14, def: 7, mp: 5, vis: 4, cost: { cr: 420, met: 380, rare: 80, en: 160, sci: 120 }, port: 3, unique: true, secret: true, allTech: true, siege: 2, conquer: true, req: { port: 3, factory: 3, assembly: 3 }, abil: ['rain'], d: 'Arma segreta di SpaceX: nave d\'assalto riutilizzabile velocissima che scatena una pioggia di proiettili cinetici dall\'orbita.' },
    prometeo: { bt: 10, n: 'Lancia di Prometeo', fac: 'nasa', hp: 70, atk: 15, def: 7, mp: 3, vis: 7, cost: { cr: 400, met: 360, rare: 90, en: 180, sci: 160 }, port: 3, unique: true, secret: true, allTech: true, siege: 2, conquer: true, req: { port: 3, factory: 3, assembly: 3 }, abil: ['lance'], d: 'Arma segreta della NASA: un osservatorio armato con un raggio a fusione che colpisce a 4 esagoni e vede mezza galassia.' },
    tsar: { bt: 10, n: 'Car\' Orbitale', fac: 'ros', hp: 95, atk: 13, def: 9, mp: 2, vis: 4, cost: { cr: 380, met: 460, rare: 70, en: 150, sci: 110 }, port: 3, unique: true, secret: true, allTech: true, siege: 2, conquer: true, req: { port: 3, factory: 3, assembly: 3 }, abil: ['tsar'], d: 'Arma segreta russa: una fortezza volante corazzata che porta la Zar Bomba, la testata più potente mai costruita.' },
    dragon: { bt: 10, n: 'Drago di Giada', fac: 'cnsa', hp: 85, atk: 13, def: 8, mp: 3, vis: 4, heal: 6, cost: { cr: 400, met: 400, rare: 70, en: 150, sci: 120 }, port: 3, unique: true, secret: true, allTech: true, siege: 2, conquer: true, req: { port: 3, factory: 3, assembly: 3 }, abil: ['dragon'], d: 'Arma segreta cinese: una nave madre che ripara la flotta e alza la Grande Muraglia stellare sulle colonie vicine.' },
  });
  D.ABIL = {
    annihilate: { n: 'Disintegratore lunare', cd: 4, range: 2, d: 'Polverizza una luna entro 2 esagoni: diventa un campo di asteroidi ricchissimo. Se era una colonia nemica, la colonia è perduta.' },
    nuke: { n: 'Bombardamento atomico planetario', cd: 3, range: 2, d: 'Rade al suolo tutte le strutture di un pianeta entro 2 esagoni (resta solo il modulo di comando), annienta i nativi o distrugge un nido.' },
    hyper: { n: 'Salto iperspaziale', cd: 2, range: 99, d: 'Teletrasporto in qualsiasi settore esplorato della galassia.' },
    rain: { n: 'Pioggia orbitale', cd: 3, range: 3, d: 'Proiettili cinetici su un settore entro 3 esagoni e su quelli attorno: 10 danni a ogni nave nemica o aliena, 12 alle colonie nemiche (non le distrugge), ai nidi e ai nativi.' },
    lance: { n: 'Raggio di Prometeo', cd: 2, range: 4, d: 'Un raggio a fusione entro 4 esagoni: 30 danni a una nave, un nido o dei nativi; su una colonia nemica 25 danni e 2 edifici distrutti. Rivela i settori attorno al bersaglio.' },
    tsar: { n: 'Zar Bomba', cd: 4, range: 3, d: 'Una testata colossale su un settore entro 3 esagoni: rade al suolo le colonie nemiche nel settore e in quelli attorno (resta il modulo di comando), annienta nativi e nidi e fa 15 danni a ogni nave nemica.' },
    dragon: { n: 'Grande Muraglia stellare', cd: 3, range: 0, self: true, d: 'Ripara del tutto le tue navi e le tue colonie entro 3 esagoni e per 2 turni dà alle colonie +5 difesa e +6 guarnigione.' },
  };

  D.ALIENS = {
    xil: { n: 'Sciame Xilid', col: '#a6ff4d', hp: 5, atk: 3, def: 1, mp: 3, d: 'Insettoidi telepatici: veloci e fragili, colpiscono in branco.' },
    vorr: { n: 'Colosso Vorr', col: '#ff4fd8', hp: 14, atk: 5, def: 3, mp: 1, d: 'Entità cristalline: lente ma devastanti.' },
    umb: { n: 'Predoni Umbrali', col: '#ff9a3c', hp: 8, atk: 4, def: 2, mp: 2, d: 'Nomadi che vivono tra i relitti e saccheggiano le colonie.' },
  };
  D.NEST_DEF = 2; D.NATIVE_DEF = 2;
  D.NATIVES = [
    { n: 'Nativi Kesh', hp: 10, d: 'Tribù sotterranee che difendono il loro mondo con armi biologiche.' },
    { n: 'Alveare Thorn', hp: 14, d: 'Una mente collettiva che considera ogni atterraggio un\'invasione.' },
    { n: 'Coscienza Lumen', hp: 8, d: 'Esseri di luce: si possono pacificare con il contatto xenologico.' },
  ];

  // Carte. t = categoria, cp = costo in Punti Comando, price = costo in scienza al mercato
  D.CARDS = {
    boost: { n: 'Spinta ionica', t: 'Flotta', cp: 1, price: 6, d: 'La nave selezionata ottiene +3 movimento.' },
    mining: { n: 'Contratto minerario', t: 'Risorse', cp: 1, price: 6, d: '+14 metalli.' },
    funding: { n: 'Finanziamento governativo', t: 'Risorse', cp: 1, price: 6, d: '+20 crediti.' },
    cells: { n: 'Celle a combustibile', t: 'Risorse', cp: 1, price: 6, d: '+14 energia.' },
    supply: { n: 'Rifornimento viveri', t: 'Risorse', cp: 1, price: 6, d: '+10 cibo e +8 acqua.' },
    scan: { n: 'Scansione profonda', t: 'Esplorazione', cp: 1, price: 8, d: 'Rivela 4 esagoni attorno all\'esagono selezionato.' },
    rapid: { n: 'Costruzione rapida', t: 'Costruzione', cp: 1, price: 10, d: 'Il prossimo edificio costa la metà.' },
    missile: { n: 'Salva di missili', t: 'Combattimento', cp: 2, price: 10, d: '6 danni a una nave nemica o aliena adiacente alla nave selezionata.' },
    shields: { n: 'Scudi deflettori', t: 'Combattimento', cp: 1, price: 8, d: '+5 scafo alla nave selezionata, anche oltre il massimo.' },
    repair: { n: 'Riparazioni d\'emergenza', t: 'Flotta', cp: 1, price: 8, d: 'Ripara completamente la nave selezionata.' },
    landing: { n: 'Squadra di sbarco', t: 'Colonizzazione', cp: 2, price: 14, d: 'La nave selezionata fonda una colonia dove si trova, anche se non è una nave colonia (la nave resta).' },
    eureka: { n: 'Svolta scientifica', t: 'Ricerca', cp: 1, price: 8, d: '+12 scienza.' },
    plan: { n: 'Pianificazione strategica', t: 'Comando', cp: 0, price: 8, d: 'Pesca 2 carte.' },
    diplo: { n: 'Contatto xenologico', t: 'Diplomazia', cp: 2, price: 12, d: 'Pacifica i nativi del pianeta selezionato, oppure scaccia una nave aliena adiacente alla nave selezionata.' },
    spy: { n: 'Spionaggio industriale', t: 'Intrigo', cp: 2, price: 12, d: 'Ruba 15 crediti e 8 scienza alla fazione più ricca.' },
    yard: { n: 'Cantiere d\'emergenza', t: 'Flotta', cp: 3, price: 16, d: 'Un incrociatore gratuito nella tua capitale.' },
    probe: { n: 'Lancio di sonda', t: 'Flotta', cp: 1, price: 8, d: 'Un esploratore gratuito nella tua capitale.' },
    bomb: { n: 'Bombardamento orbitale', t: 'Combattimento', cp: 2, price: 12, d: '8 danni a nativi, nido alieno o colonia nemica nell\'esagono selezionato, se una tua nave è lì o accanto.' },
    trade: { n: 'Mercato nero', t: 'Intrigo', cp: 1, price: 8, d: 'Paga 15 crediti, ottieni 6 terre rare.' },
    salvage: { n: 'Squadra di recupero', t: 'Esplorazione', cp: 1, price: 10, d: 'Recupera con bottino doppio un relitto entro 2 esagoni dalla nave selezionata.' },
    terraform: { n: 'Terraformazione', t: 'Costruzione', cp: 2, price: 16, d: 'Aumenta di 1 la ricchezza di cibo e acqua del pianeta selezionato (se è tuo).' },
    overclock: { n: 'Sovraccarico produttivo', t: 'Risorse', cp: 2, price: 14, d: 'Riscuoti subito di nuovo la produzione di una tua colonia selezionata.' },
    // carte di fazione
    reuse: { n: 'Razzi riutilizzabili', t: 'Fazione', cp: 1, fac: 'spacex', d: 'Tutte le tue navi +2 movimento in questo turno.' },
    constell: { n: 'Costellazione satellitare', t: 'Fazione', cp: 2, fac: 'spacex', d: 'Rivela 4 esagoni attorno a ogni tua colonia e +6 crediti per colonia.' },
    telescope: { n: 'Telescopio profondo', t: 'Fazione', cp: 1, fac: 'nasa', d: 'Rivela tutti i pianeti e satelliti entro 7 esagoni dalla capitale.' },
    lunar: { n: 'Programma lunare', t: 'Fazione', cp: 2, fac: 'nasa', d: '+15 scienza e una nave colonia gratuita nella capitale.' },
    soyuz: { n: 'Capsula affidabile', t: 'Fazione', cp: 1, fac: 'ros', d: 'Ripara tutte le tue navi e dà loro +1 movimento.' },
    station: { n: 'Stazione orbitale', t: 'Fazione', cp: 2, fac: 'ros', d: '+15 metalli e tutte le tue colonie tornano a piena integrità.' },
    palace: { n: 'Palazzo celeste', t: 'Fazione', cp: 2, fac: 'cnsa', d: 'I prossimi 2 edifici sono gratuiti.' },
    silk: { n: 'Via della seta stellare', t: 'Fazione', cp: 1, fac: 'cnsa', d: '+5 crediti e +2 cibo per ogni tua colonia.' },
  };
  D.CARD_TYPES = {
    Flotta: '#6fe3ff', Risorse: '#f3cf5a', Esplorazione: '#8fe07a', Costruzione: '#ffa65a', Combattimento: '#ff5f6d',
    Colonizzazione: '#5aa8ff', Ricerca: '#ff9ad5', Comando: '#e9e9f2', Diplomazia: '#b3ff8a', Intrigo: '#c98bff', Fazione: '#ffffff',
  };
  D.START_DECK = ['boost', 'boost', 'mining', 'funding', 'funding', 'cells', 'supply', 'scan', 'rapid', 'missile', 'shields', 'plan'];
  D.MARKET_POOL = Object.keys(D.CARDS).filter(k => !D.CARDS[k].fac);

  // Carte speciali equipaggiabili: restano in gioco finché la nave o la colonia esistono.
  // slot: 'ship' (modulo per una nave), 'colony' (protocollo per una colonia), 'doctrine' (dottrina del comandante, vale ovunque)
  D.RARITY = { c: { n: 'Comune', col: '#c9d2de', w: 70 }, r: { n: 'Rara', col: '#c98bff', w: 25 }, l: { n: 'Leggendaria', col: '#ffc23d', w: 5 } };
  D.SPECIALS = {
    warp: { n: 'Motore a curvatura', slot: 'ship', rar: 'r', d: '+2 movimento a ogni turno.', fx: { move: 2 } },
    railgun: { n: 'Cannone a rotaia', slot: 'ship', rar: 'c', d: '+2 attacco. Serve una nave armata.', fx: { atk: 2 }, armed: true },
    graphene: { n: 'Scafo in grafene', slot: 'ship', rar: 'c', d: '+6 scafo massimo.', fx: { hull: 6 } },
    holo: { n: 'Occultamento olografico', slot: 'ship', rar: 'r', d: 'Gli alieni non vedono questa nave e non la attaccano.', fx: { cloak: 1 } },
    drone: { n: 'Drone di recupero', slot: 'ship', rar: 'c', d: 'Bottino doppio quando questa nave recupera un relitto.', fx: { salvage: 2 } },
    swarm: { n: 'Sonde a sciame', slot: 'ship', rar: 'c', d: '+2 raggio visivo.', fx: { vis: 2 } },
    plasma: { n: 'Rostro al plasma', slot: 'ship', rar: 'r', d: 'Chi viene attaccato da questa nave non può rispondere al fuoco.', fx: { noret: 1 }, armed: true },
    nanorep: { n: 'Nanoriparatori', slot: 'ship', rar: 'c', d: 'Ripara 2 scafo all\'inizio di ogni turno.', fx: { regen: 2 } },
    sonic: { n: 'Trivella a ultrasuoni', slot: 'ship', rar: 'c', d: 'Estrazione dagli asteroidi doppia per questa nave.', fx: { drill: 2 } },
    sail: { n: 'Vela fotonica', slot: 'ship', rar: 'c', d: 'Le nebulose non rallentano questa nave.', fx: { sail: 1 } },
    vorrheart: { n: 'Cuore di Vorr', slot: 'ship', rar: 'l', d: 'Un cristallo vivo strappato a un colosso: +4 attacco e +8 scafo.', fx: { atk: 4, hull: 8 } },
    jump: { n: 'Salto quantico', slot: 'ship', rar: 'l', d: 'Una volta per turno la nave può saltare in un esagono esplorato entro 6, ignorando ostacoli.', fx: { jump: 6 } },
    elevator: { n: 'Ascensore spaziale', slot: 'colony', rar: 'r', d: '+1 cantiere in questa colonia.', fx: { slots: 1 } },
    biocore: { n: 'Bioreattore simbiotico', slot: 'colony', rar: 'c', d: '+4 cibo e +2 acqua a turno.', fx: { prod: { food: 4, water: 2 } } },
    dome: { n: 'Cupola geodetica', slot: 'colony', rar: 'c', d: '+8 difesa.', fx: { def: 8 } },
    databank: { n: 'Banca dati aliena', slot: 'colony', rar: 'r', d: '+4 scienza a turno.', fx: { prod: { sci: 4 } } },
    foundry: { n: 'Fonderia orbitale', slot: 'colony', rar: 'c', d: '+5 metalli a turno.', fx: { prod: { met: 5 } } },
    exchange: { n: 'Borsa galattica', slot: 'colony', rar: 'c', d: '+6 crediti a turno.', fx: { prod: { cr: 6 } } },
    zeropoint: { n: 'Reattore a punto zero', slot: 'colony', rar: 'l', d: '+15 energia a turno, senza consumi.', fx: { prod: { en: 15 } } },
    chrono: { n: 'Scudo temporale', slot: 'colony', rar: 'l', d: 'Gli alieni non possono distruggere la colonia e le truppe nemiche ne prendono il controllo a metà velocità.', fx: { immortal: 1 } },
    scoutdoc: { n: 'Dottrina dei pionieri', slot: 'doctrine', rar: 'c', d: 'Tutti i tuoi esploratori +2 movimento.', fx: { scoutMove: 2 } },
    hive: { n: 'Mente alveare', slot: 'doctrine', rar: 'r', d: '+1 Punto Comando a ogni turno.', fx: { cp: 1 } },
    archive: { n: 'Archivio infinito', slot: 'doctrine', rar: 'r', d: '+1 carta in mano.', fx: { hand: 1 } },
    xenopact: { n: 'Patto xenologico', slot: 'doctrine', rar: 'r', d: 'Gli alieni fanno 1 danno in meno a navi e colonie.', fx: { alienDmg: -1 } },
    wareco: { n: 'Economia di guerra', slot: 'doctrine', rar: 'c', d: '+10 crediti per ogni nemico o alieno distrutto.', fx: { bounty: 10 } },
    chronometry: { n: 'Cronometria', slot: 'doctrine', rar: 'l', d: 'Tutte le costruzioni richiedono 1 turno in meno (minimo 1).', fx: { fastBuild: 1 } },
  };
  // potenziamenti allo spazioporto: si sbloccano con la ricerca, uno per tipo per nave
  D.UPGRADES = {
    sensors: { n: 'Sensori a lungo raggio', tech: 'comunicazioni', cost: { cr: 12, met: 8 }, fx: { vis: 1 }, d: '+1 raggio visivo.' },
    armor: { n: 'Corazza rinforzata', tech: 'industria', cost: { cr: 15, met: 25 }, fx: { def: 1, hull: 3 }, d: '+1 difesa e +3 scafo.' },
    guns: { n: 'Cannoni migliorati', tech: 'raffinazione', cost: { cr: 20, met: 20, rare: 3 }, fx: { atk: 1 }, armed: true, d: '+1 attacco.' },
    engines: { n: 'Propulsori ionici', tech: 'automazione', cost: { cr: 20, met: 15, en: 10 }, fx: { move: 1 }, d: '+1 movimento.' },
    shield: { n: 'Scudi deflettori', tech: 'campi', cost: { cr: 25, met: 20, rare: 5 }, fx: { def: 2 }, d: '+2 difesa.' },
    fusion: { n: 'Testate a fusione', tech: 'fusione', cost: { cr: 30, met: 25, rare: 6 }, fx: { atk: 2 }, armed: true, d: '+2 attacco.' },
    pbombs: { n: 'Bombe orbitali', tech: 'balistica', cost: { cr: 18, met: 16 }, fx: { siegeDmg: 3 }, armed: true, d: '+3 danni contro colonie, nidi e nativi.' },
    pierce: { n: 'Missili penetranti', tech: 'balistica', cost: { cr: 22, met: 18, rare: 3 }, fx: { pierce: 1 }, armed: true, d: 'Ignorano le difese della colonia nel tiro di difesa.' },
    emp: { n: 'Testate EMP', tech: 'ionica', cost: { cr: 24, met: 20, rare: 4 }, fx: { emp: 1 }, armed: true, d: 'La colonia colpita non risponde al fuoco.' },
    exo: { n: 'Esoscheletri potenziati', tech: 'difesaplan', cost: { cr: 16, met: 14 }, fx: { gatk: 2 }, ground: true, d: '+2 forza a terra. Solo per le forze di terra.' },
    rail: { n: 'Cannoni a rotaia', tech: 'robotica', cost: { cr: 28, met: 26, rare: 4 }, fx: { gatk: 4 }, ground: true, mech: true, d: '+4 forza a terra. Solo per i mech.' },
  };
  // un potenziamento si può montare su questo tipo di unità?
  D.canUpgrade = (u, id) => { const up = D.UPGRADES[id], sd = D.SHIPS[u.type]; return !!up && !!sd && (!up.armed || u.atk > 0) && (!up.ground || !!sd.gatk) && (!up.mech || sd.gcls === 'mech'); };
  D.repairCost = (u) => { const miss = Math.max(0, u.max - u.hp); return { cr: miss, met: miss }; };
  D.SQUAD_BONUS = 2;
  // estrazione mineraria: riserve dei campi e resa per turno
  D.fieldInit = o => { if (!o.res) { o.res = { met: 40 * o.dens, rare: 4 * o.dens }; o.resMax = { met: o.res.met, rare: o.res.rare }; } return o.res; };
  D.mineYield = (u, o) => {
    const mm = (D.SHIPS[u.type] && D.SHIPS[u.type].mine) || 0, m = (u.mods || []).includes('sonic') ? 2 : 1;
    D.fieldInit(o);
    return { met: Math.min(o.res.met, (mm ? (4 + 2 * o.dens) * mm : 2 + o.dens) * m), rare: Math.min(o.res.rare, mm * m) };
  };
  D.SLOT_NAME = { ship: 'Modulo nave', colony: 'Protocollo coloniale', doctrine: 'Dottrina' };
  D.NEBULA_YIELD = { en: 5, sci: 2 };
  // cantiere navale: turni di costruzione per nave, scali in parallelo per livello dello spazioporto
  D.shipTime = (sid, fac) => Math.max(1, ((D.SHIPS[sid] && D.SHIPS[sid].bt) || 1) + (fac ? D.mod(fac, 'shipTime') : 0));
  D.DOCKS = [0, 2, 3, 4];
  D.SHIP_QUEUE = 4;
  // guerra di terra
  D.GARRISON_BASE = 4;      // milizia di ogni colonia
  D.GARRISON_BLD = 3;       // un punto di milizia ogni N edifici
  D.GARRISON_CAPITAL = 4;   // milizia in più sulla capitale
  D.GARRISON_SLOTS = 2;     // truppe di presidio, +1 per livello della caserma
  D.LAND_HP = 0.5;          // si sbarca solo se l'integrità è scesa a questa quota
  D.GROUND_ORBIT_CAP = 8;   // appoggio massimo dall'orbita in una battaglia di terra
  D.SUPPLY_CUT = 0.7;       // forza degli invasori se perdono il dominio dell'orbita
  D.VET_MAX = 3;
  D.LEVY_COST = { cr: 24, met: 12, food: 8 };
  D.STANCES = {
    assault: { n: 'Assalto', ctl: 1.4, loss: 1.5, d: 'Controllo +40%, perdite +50%.' },
    advance: { n: 'Avanzata', ctl: 1, loss: 1, d: 'Avanzata regolare.' },
    dig: { n: 'Trincea', ctl: 0, loss: 0.4, d: 'Non avanza, ma le perdite scendono del 60%: utile per aspettare rinforzi.' },
  };
  D.GCLS = { inf: 'Fanteria', arm: 'Corazzati', mech: 'Mech' };
  // resa delle truppe secondo il tipo di pianeta (1 = normale)
  D.GTERR = {
    rock: { arm: 1.25 }, desert: { arm: 1.25 }, ocean: { arm: 0.6 }, ice: { inf: 0.8, arm: 0.8 }, volcano: { inf: 0.8, mech: 1.2 },
    jungle: { inf: 1.25, arm: 0.8 }, gas: { arm: 0.5, mech: 0.8 }, moonrock: { mech: 1.2 }, moonice: { inf: 0.8, mech: 1.2 },
  };
  D.ORBIT_SUP_CAP = 10;
  D.shipSlots = type => (type === 'star' || type === 'sphere' ? 3 : ['cruiser', 'destroyer', 'battleship'].includes(type) ? 2 : 1);
  D.COLONY_SLOTS = 1;
  D.DOCTRINE_SLOTS = 2;
  D.PROTO_COST = { rare: 8, sci: 15 };
  D.rollSpecial = (rnd, minRar) => {
    let x = rnd() * 100, rar = x < 5 ? 'l' : x < 30 ? 'r' : 'c';
    if (minRar === 'r' && rar === 'c') rar = 'r';
    const pool = Object.keys(D.SPECIALS).filter(k => D.SPECIALS[k].rar === rar);
    return pool[Math.floor(rnd() * pool.length)];
  };
  // somma degli effetti delle dottrine di un giocatore
  D.doctrineFx = pl => {
    const fx = {};
    for (const id of (pl && pl.doctrines) || []) for (const k in D.SPECIALS[id].fx) fx[k] = (fx[k] || 0) + D.SPECIALS[id].fx[k];
    return fx;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = D;
  else root.D = D;
})(typeof window !== 'undefined' ? window : globalThis);
