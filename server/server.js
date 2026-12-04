// Server HTTP senza dipendenze: file statici, lobby, azioni di gioco, aggiornamenti in tempo reale (Server-Sent Events).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const E = require('./engine.js');
const Auth = require('./auth.js');
const { D } = E;

const PORT = +process.env.PORT || 8080;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const ROOT = path.join(__dirname, '..');
// AUTH=0 disattiva gli account (come nelle versioni precedenti, utile in rete locale)
const AUTH = process.env.AUTH !== '0';
const games = new Map(); // code -> game
const streams = new Map(); // code -> Set<{res, token}>

// ---------- persistenza ----------
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { /* ignora */ }
const SAVE = path.join(DATA_DIR, 'games.json');
try {
  const saved = JSON.parse(fs.readFileSync(SAVE, 'utf8'));
  for (const g of saved) { g.seats.forEach(s => (s.online = false)); games.set(g.code, g); }
  console.log(`Caricate ${games.size} partite salvate.`);
} catch (e) { /* nessun salvataggio */ }
const auth = AUTH ? Auth.create(DATA_DIR) : null;
let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    // le partite salvate non scadono; le altre restano 30 giorni dall'ultima mossa
    for (const [c, g] of games) if (!g.saved && Date.now() - g.touched > 30 * 24 * 3600 * 1000) games.delete(c);
    fs.writeFile(SAVE + '.tmp', JSON.stringify([...games.values()]), err => {
      if (!err) fs.rename(SAVE + '.tmp', SAVE, () => {});
    });
  }, 1500);
}

// ---------- utilità ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', c => { b += c; if (b.length > 1e5) { reject(new Error('troppo grande')); req.destroy(); } });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch (e) { reject(e); } });
  });
}
const newCode = () => { let c; do { c = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join(''); } while (games.has(c)); return c; };
const newToken = () => crypto.randomBytes(16).toString('hex');
// chiave di ripresa: corta, da scrivere a mano su un altro computer (es. K7QX-M2PA)
const newKey = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let k; do { k = Array.from({ length: 8 }, () => A[crypto.randomInt(32)]).join(''); k = k.slice(0, 4) + '-' + k.slice(4); } while ([...games.values()].some(g => g.seats.some(x => x.rkey === k))); return k; };
const cleanName = n => String(n || '').replace(/[<>]/g, '').trim().slice(0, 20) || 'Comandante';
function seatOf(g, token) { return g.seats.findIndex(s => s.token === token); }

function broadcast(g) {
  g.ver++;
  g.touched = Date.now();
  const set = streams.get(g.code);
  if (set) for (const c of set) {
    const s = seatOf(g, c.token);
    c.res.write(`data: ${JSON.stringify(E.viewFor(g, s))}\n\n`);
  }
  scheduleSave();
}

function setOnline(g) {
  const set = streams.get(g.code) || new Set();
  g.seats.forEach(s => { s.online = s.ai || [...set].some(c => c.token === s.token); });
}

// riassunto delle partite di un account, per la schermata iniziale
function listGames(list) {
  const out = [];
  for (const x of list) {
    const g = games.get(x.code);
    if (!g) continue;
    const i = seatOf(g, x.token);
    if (i < 0) continue;
    const me = g.seats[i];
    out.push({ code: g.code, token: x.token, name: me.name, fid: me.fid, phase: g.phase, turn: g.turn || 0, opts: g.opts, others: g.seats.filter((y, j) => j !== i).map(y => y.name), saved: !!g.saved, savedAt: g.savedAt, key: me.rkey || null, winner: g.winner === undefined ? null : g.winner, last: Math.max(x.at || 0, g.touched || 0) });
  }
  return out;
}

// ---------- API ----------
async function api(req, res, url) {
  // le richieste che modificano qualcosa devono arrivare da questa stessa pagina (protezione CSRF)
  if (req.method === 'POST' && req.headers.origin) {
    let oh = '';
    try { oh = new URL(req.headers.origin).host; } catch (e) { /* origine non valida */ }
    const hosts = [req.headers.host, req.headers['x-forwarded-host']].filter(Boolean);
    if (!hosts.includes(oh)) return send(res, 403, { error: 'Origine della richiesta non consentita.' });
  }
  if (url.pathname.startsWith('/api/auth/')) {
    if (!auth) return send(res, 200, { user: null, disabled: true });
    if (req.method !== 'POST' && url.pathname !== '/api/auth/me') return send(res, 405, { error: 'Metodo non permesso.' });
    let b = {};
    if (req.method === 'POST') { try { b = await readBody(req); } catch (e) { return send(res, 400, { error: 'Richiesta non valida.' }); } }
    return auth.handle(req, res, url, b, send, { listGames });
  }
  const user = auth ? auth.userOf(req) : null;
  if (auth && !user) return send(res, 401, { error: 'Accedi con il tuo account per giocare.', auth: true });
  if (auth && auth.pub(user).mustSetup2fa) return send(res, 403, { error: 'Su questo server è obbligatoria l\'autenticazione a due fattori: attivala dalla schermata iniziale.', setup2fa: true });
  if (req.method === 'GET' && url.pathname === '/api/stream') {
    const g = games.get((url.searchParams.get('code') || '').toUpperCase());
    const token = url.searchParams.get('token') || '';
    if (!g || seatOf(g, token) < 0) return send(res, 404, { error: 'Partita non trovata.' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    const client = { res, token };
    if (!streams.has(g.code)) streams.set(g.code, new Set());
    streams.get(g.code).add(client);
    setOnline(g);
    broadcast(g);
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => {
      clearInterval(ping);
      streams.get(g.code)?.delete(client);
      setOnline(g);
      broadcast(g);
    });
    return;
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'Metodo non permesso.' });
  let body;
  try { body = await readBody(req); } catch (e) { return send(res, 400, { error: 'Richiesta non valida.' }); }

  if (url.pathname === '/api/create') {
    const code = newCode();
    const g = E.newGame(code);
    const token = newToken();
    g.seats.push({ name: cleanName(body.name), fid: 0, ai: false, token, host: true });
    // tutorial guidato: una partita già pronta contro un'IA facile in una galassia piccola
    if (body.tutorial) {
      const fid = Math.max(0, Math.min(3, +body.fid || 0));
      g.seats[0].fid = fid;
      g.seats.push({ name: 'IA ' + D.FACTIONS[(fid + 2) % 4].name, fid: (fid + 2) % 4, ai: true, token: newToken(), diff: 'easy', style: 'balanced' });
      g.opts = { victory: 'std', size: 's', events: true };
      g.tutorial = true;
      E.startGame(g);
    }
    games.set(code, g);
    scheduleSave();
    if (auth) auth.linkGame(user, code, token);
    return send(res, 200, { code, token });
  }
  if (url.pathname === '/api/resume') {
    const k = String(body.key || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const key = k.slice(0, 4) + '-' + k.slice(4, 8);
    for (const g of games.values()) {
      const seat = g.seats.find(x => x.rkey === key);
      if (seat) { if (auth) auth.linkGame(user, g.code, seat.token); return send(res, 200, { code: g.code, token: seat.token }); }
    }
    return send(res, 404, { error: 'Chiave di ripresa non valida o partita non più disponibile.' });
  }
  const g = games.get(String(body.code || '').toUpperCase());
  if (!g) return send(res, 404, { error: 'Partita non trovata. Controlla il codice.' });

  if (url.pathname === '/api/join') {
    if (body.token && seatOf(g, body.token) >= 0) { if (auth) auth.linkGame(user, g.code, body.token); return send(res, 200, { code: g.code, token: body.token }); }
    if (g.phase !== 'lobby') return send(res, 400, { error: 'La partita è già iniziata.' });
    if (g.seats.length >= 4) return send(res, 400, { error: 'La partita è piena (4 giocatori).' });
    const used = g.seats.map(s => s.fid);
    const fid = [0, 1, 2, 3].find(f => !used.includes(f));
    const token = newToken();
    g.seats.push({ name: cleanName(body.name), fid, ai: false, token });
    broadcast(g);
    if (auth) auth.linkGame(user, g.code, token);
    return send(res, 200, { code: g.code, token });
  }

  const s = seatOf(g, body.token);
  if (s < 0) return send(res, 403, { error: 'Non fai parte di questa partita.' });
  const isHost = !!g.seats[s].host;

  if (url.pathname === '/api/save') {
    const seat = g.seats[s];
    if (!seat.rkey) seat.rkey = newKey();
    g.saved = true; g.savedAt = Date.now();
    if (g.phase === 'play') E.log(g, `${seat.name} ha salvato la partita.`);
    broadcast(g);
    return send(res, 200, { ok: true, key: seat.rkey, savedAt: g.savedAt });
  }

  if (url.pathname === '/api/lobby') {
    if (g.phase !== 'lobby') return send(res, 400, { error: 'La partita è già iniziata.' });
    const a = body.action;
    if (a === 'faction') {
      const fid = +body.fid;
      if (!(fid >= 0 && fid < 4)) return send(res, 400, { error: 'Fazione non valida.' });
      const target = body.seat !== undefined && isHost ? +body.seat : s;
      if (!g.seats[target] || (target !== s && !g.seats[target].ai)) return send(res, 400, { error: 'Posto non valido.' });
      const other = g.seats.findIndex((x, i) => i !== target && x.fid === fid);
      if (other >= 0) g.seats[other].fid = g.seats[target].fid; // scambio
      g.seats[target].fid = fid;
    } else if (a === 'addAI') {
      if (!isHost) return send(res, 403, { error: 'Solo chi ha creato la partita può aggiungere l\'IA.' });
      if (g.seats.length >= 4) return send(res, 400, { error: 'Posti esauriti.' });
      const used = g.seats.map(x => x.fid);
      const fid = [0, 1, 2, 3].find(f => !used.includes(f));
      g.seats.push({ name: 'IA ' + D.FACTIONS[fid].name, fid, ai: true, token: newToken(), diff: 'normal', style: 'rnd' });
    } else if (a === 'aiset') {
      const t = +body.seat;
      if (!isHost) return send(res, 403, { error: 'Solo chi ha creato la partita può configurare l\'IA.' });
      if (!g.seats[t] || !g.seats[t].ai) return send(res, 400, { error: 'Posto non valido.' });
      if (body.diff && D.AIDIFF[body.diff]) g.seats[t].diff = body.diff;
      if (body.style && D.AISTYLE[body.style]) g.seats[t].style = body.style;
    } else if (a === 'remove') {
      const t = +body.seat;
      if (!isHost || !g.seats[t] || g.seats[t].host) return send(res, 403, { error: 'Non puoi rimuovere questo posto.' });
      g.seats.splice(t, 1);
    } else if (a === 'options') {
      if (!isHost) return send(res, 403, { error: 'Solo chi ha creato la partita può cambiare le opzioni.' });
      g.opts = Object.assign({ victory: 'std', size: 'm', events: true }, g.opts || {});
      if (body.events !== undefined) g.opts.events = !!body.events;
      if (body.victory && D.VICTORY[body.victory]) g.opts.victory = body.victory;
      if (body.size && D.GALAXY[body.size]) g.opts.size = body.size;
    } else if (a === 'start') {
      if (!isHost) return send(res, 403, { error: 'Solo chi ha creato la partita può avviarla.' });
      E.startGame(g);
    } else return send(res, 400, { error: 'Azione sconosciuta.' });
    broadcast(g);
    return send(res, 200, { ok: true });
  }

  if (url.pathname === '/api/act') {
    let err;
    try {
      if (body.type === 'forceEnd') {
        if (!isHost) err = 'Solo l\'host può saltare il turno di un giocatore assente.';
        else if (g.seats[g.cur].online) err = 'Il giocatore di turno è collegato.';
        else { E.log(g, `${g.seats[g.cur].name} è assente: turno saltato dall'host.`); E.endTurn(g); }
      } else err = E.act(g, s, body);
    } catch (e) {
      console.error(e);
      err = 'Errore interno: ' + e.message;
    }
    if (err) return send(res, 400, { error: err });
    broadcast(g);
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'Non trovato.' });
}

function serveStatic(req, res, url) {
  const p = url.pathname.startsWith('/shared/') ? url.pathname : '/public' + (url.pathname === '/' ? '/index.html' : url.pathname);
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT + path.sep) || !(file.includes(path.sep + 'public' + path.sep) || file.includes(path.sep + 'shared' + path.sep))) {
    res.writeHead(404); return res.end('Non trovato');
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Non trovato'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/healthz') { res.writeHead(200); return res.end('ok'); }
  if (url.pathname.startsWith('/api/')) return api(req, res, url).catch(e => { console.error(e); send(res, 500, { error: 'Errore interno.' }); });
  serveStatic(req, res, url);
}).listen(PORT, () => console.log(`Dominio Profondo in ascolto su http://0.0.0.0:${PORT}` + (AUTH ? ' (account e 2FA attivi)' : ' (account disattivati)')));
