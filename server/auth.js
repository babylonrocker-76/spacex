// Autenticazione senza dipendenze: account con password (scrypt), sessioni con cookie
// e secondo fattore TOTP (RFC 6238, compatibile con Google Authenticator, Authy, 1Password...).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ISSUER = process.env.AUTH_ISSUER || 'Dominio Profondo';
const SESSION_DAYS = +process.env.SESSION_DAYS || 30;
const ALLOW_SIGNUP = process.env.ALLOW_SIGNUP !== '0';
const REQUIRE_2FA = process.env.REQUIRE_2FA === '1';
const COOKIE = 'dp_sid';

// ---------- utilità crittografiche ----------
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
function scrypt(pw, salt) {
  return new Promise((res, rej) => crypto.scrypt(String(pw).normalize('NFKC'), salt, 64, SCRYPT, (e, k) => (e ? rej(e) : res(k))));
}
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const k = await scrypt(pw, salt);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${k.toString('base64')}`;
}
const DUMMY = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');
async function checkPassword(pw, stored) {
  const [, , , , salt, hash] = String(stored || DUMMY).split('$');
  const k = await scrypt(pw, Buffer.from(salt, 'base64'));
  const h = Buffer.from(hash, 'base64');
  return h.length === k.length && crypto.timingSafeEqual(h, k);
}
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// ---------- TOTP ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function unbase32(s) {
  const out = []; let bits = 0, val = 0;
  for (const c of String(s).toUpperCase().replace(/[^A-Z2-7]/g, '')) { val = (val << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function hotp(key, counter, digits = 6) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(c).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digits).padStart(digits, '0');
}
const stepNow = (t = Date.now()) => Math.floor(t / 1000 / 30);
// restituisce il passo temporale accettato (finestra ±1, cioè ±30 secondi) o -1
function verifyTotp(secret, code, t) {
  code = String(code || '').replace(/\D/g, '');
  if (code.length !== 6) return -1;
  const key = unbase32(secret), s = stepNow(t);
  for (const d of [0, -1, 1]) if (safeEq(hotp(key, s + d), code)) return s + d;
  return -1;
}

// ---------- archivio utenti e sessioni ----------
function create(DATA_DIR) {
  const FILE = path.join(DATA_DIR, 'users.json');
  let db = { users: {}, sessions: {} };
  let lastWrite = 0;
  function load() {
    try { db = Object.assign({ users: {}, sessions: {} }, JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch (e) { /* primo avvio */ }
  }
  load();
  // se lo strumento di amministrazione modifica il file a server acceso, lo ricarichiamo
  fs.watchFile(FILE, { interval: 2000 }, st => { if (st.mtimeMs > lastWrite + 50) load(); });
  let timer = null;
  function persist(now) {
    clearTimeout(timer);
    const w = () => {
      const t = Date.now();
      for (const [k, s] of Object.entries(db.sessions)) if (s.exp < t) delete db.sessions[k];
      try {
        fs.writeFileSync(FILE + '.tmp', JSON.stringify(db, null, 1), { mode: 0o600 });
        fs.renameSync(FILE + '.tmp', FILE);
        lastWrite = fs.statSync(FILE).mtimeMs;
      } catch (e) { console.error('Salvataggio utenti non riuscito:', e.message); }
    };
    if (now) w(); else timer = setTimeout(w, 400);
  }

  const pending = new Map(); // token temporaneo dopo la password -> { u, exp, tries }
  const fails = new Map(); // ip|utente -> { n, until, first }
  const ipOf = req => (process.env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
  function limited(k) { const f = fails.get(k); return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 60000) : 0; }
  function fail(k, max = 5) {
    const t = Date.now(); let f = fails.get(k);
    if (!f || t - f.first > 15 * 60000) f = { n: 0, first: t, until: 0 };
    if (++f.n >= max) f.until = t + 15 * 60000;
    fails.set(k, f);
  }
  setInterval(() => { const t = Date.now(); for (const [k, v] of pending) if (v.exp < t) pending.delete(k); for (const [k, v] of fails) if (v.until < t && t - v.first > 15 * 60000) fails.delete(k); }, 60000).unref();

  const norm = u => String(u || '').trim().toLowerCase();
  function cookies(req) {
    const o = {};
    for (const p of String(req.headers.cookie || '').split(';')) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }
    return o;
  }
  const secure = req => process.env.COOKIE_SECURE === '1' || req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted;
  function setCookie(req, res, val, maxAge) {
    res.setHeader('Set-Cookie', `${COOKIE}=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure(req) ? '; Secure' : ''}`);
  }
  function startSession(req, res, uname) {
    const sid = crypto.randomBytes(32).toString('base64url');
    db.sessions[sha256(sid)] = { u: uname, exp: Date.now() + SESSION_DAYS * 864e5, at: Date.now(), ua: String(req.headers['user-agent'] || '').slice(0, 120) };
    db.users[uname].lastLogin = Date.now();
    persist();
    setCookie(req, res, sid, SESSION_DAYS * 86400);
  }
  // utente della richiesta (o null)
  function userOf(req) {
    const sid = cookies(req)[COOKIE];
    if (!sid) return null;
    const s = db.sessions[sha256(sid)];
    if (!s || s.exp < Date.now() || !db.users[s.u]) return null;
    return db.users[s.u];
  }
  const pub = u => ({ name: u.name, totp: !!(u.totp && u.totp.on), recoveryLeft: (u.recovery || []).length, mustSetup2fa: REQUIRE_2FA && !(u.totp && u.totp.on) });

  // collega una partita all'account
  function linkGame(u, code, token) {
    if (!u) return;
    u.games = (u.games || []).filter(x => x.code !== code);
    u.games.unshift({ code, token, at: Date.now() });
    u.games = u.games.slice(0, 30);
    persist();
  }
  function unlinkGame(u, code) { if (!u) return; u.games = (u.games || []).filter(x => x.code !== code); persist(); }

  function newRecovery(u) {
    const codes = Array.from({ length: 8 }, () => { const b = base32(crypto.randomBytes(5)).slice(0, 8).toLowerCase(); return b.slice(0, 4) + '-' + b.slice(4); });
    u.recovery = codes.map(c => sha256(c));
    return codes;
  }
  function useRecovery(u, code) {
    const h = sha256(String(code || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^(.{4})(.{4})$/, '$1-$2'));
    const i = (u.recovery || []).findIndex(x => safeEq(x, h));
    if (i < 0) return false;
    u.recovery.splice(i, 1);
    return true;
  }
  // verifica il secondo fattore: codice dell'app o codice di recupero
  function check2fa(u, code) {
    const st = verifyTotp(u.totp.secret, code);
    if (st >= 0) {
      if (st <= (u.totp.last || 0)) return 'Codice già usato: aspetta il prossimo (cambia ogni 30 secondi).';
      u.totp.last = st; return true;
    }
    if (!/^\d{6}$/.test(String(code || '').replace(/\s/g, '')) && useRecovery(u, code)) return true;
    return false;
  }

  // ---------- API /api/auth/* ----------
  async function handle(req, res, url, body, send, extra) {
    const p = url.pathname.slice('/api/auth/'.length);
    const ip = ipOf(req);
    const me = userOf(req);

    if (p === 'me') return send(res, 200, me ? { user: pub(me), signup: ALLOW_SIGNUP } : { user: null, signup: ALLOW_SIGNUP });

    if (p === 'register') {
      if (!ALLOW_SIGNUP) return send(res, 403, { error: 'Le registrazioni sono chiuse su questo server.' });
      const name = String(body.user || '').trim();
      if (!/^[A-Za-z0-9_.-]{3,20}$/.test(name)) return send(res, 400, { error: 'Il nome utente deve avere da 3 a 20 caratteri: lettere, numeri, punto, trattino o trattino basso.' });
      const pw = String(body.password || '');
      if (pw.length < 8 || pw.length > 200) return send(res, 400, { error: 'La password deve avere almeno 8 caratteri.' });
      if (pw.toLowerCase().includes(norm(name))) return send(res, 400, { error: 'La password non può contenere il nome utente.' });
      if (limited('reg|' + ip)) return send(res, 429, { error: 'Troppe registrazioni da questo indirizzo. Riprova più tardi.' });
      const k = norm(name);
      if (db.users[k]) return send(res, 409, { error: 'Questo nome utente è già in uso.' });
      db.users[k] = { name, pw: await hashPassword(pw), created: Date.now(), games: [], totp: null, recovery: [] };
      fail('reg|' + ip, 3); // massimo 3 account ogni 15 minuti per indirizzo
      startSession(req, res, k);
      persist(true);
      return send(res, 200, { user: pub(db.users[k]) });
    }

    if (p === 'login') {
      const k = norm(body.user);
      const lk = 'login|' + ip + '|' + k;
      const wait = limited(lk) || limited('ip|' + ip);
      if (wait) return send(res, 429, { error: `Troppi tentativi. Riprova tra ${wait} minut${wait === 1 ? 'o' : 'i'}.` });
      const u = db.users[k];
      const ok = await checkPassword(String(body.password || ''), u && u.pw);
      if (!u || !ok) { fail(lk); fail('ip|' + ip, 20); return send(res, 401, { error: 'Nome utente o password non corretti.' }); }
      fails.delete(lk);
      if (u.totp && u.totp.on) {
        const t = crypto.randomBytes(24).toString('base64url');
        pending.set(t, { u: k, exp: Date.now() + 5 * 60000, tries: 0 });
        return send(res, 200, { need2fa: true, pending: t });
      }
      startSession(req, res, k);
      return send(res, 200, { user: pub(u) });
    }

    if (p === '2fa') {
      const pd = pending.get(String(body.pending || ''));
      if (!pd || pd.exp < Date.now()) return send(res, 401, { error: 'Accesso scaduto: inserisci di nuovo la password.', restart: true });
      const u = db.users[pd.u];
      const r = u && u.totp && u.totp.on ? check2fa(u, body.code) : false;
      if (r !== true) {
        if (++pd.tries >= 5) { pending.delete(String(body.pending)); fail('login|' + ip + '|' + pd.u); return send(res, 401, { error: 'Troppi codici errati: inserisci di nuovo la password.', restart: true }); }
        return send(res, 401, { error: typeof r === 'string' ? r : 'Codice non valido. Controlla l\'ora del telefono e riprova.' });
      }
      pending.delete(String(body.pending));
      startSession(req, res, pd.u);
      return send(res, 200, { user: pub(u) });
    }

    if (p === 'logout') {
      const sid = cookies(req)[COOKIE];
      if (sid) { delete db.sessions[sha256(sid)]; persist(); }
      setCookie(req, res, '', 0);
      return send(res, 200, { ok: true });
    }

    // da qui serve essere collegati
    if (!me) return send(res, 401, { error: 'Accedi per continuare.', auth: true });
    const k = norm(me.name);

    if (p === 'totp/setup') {
      if (me.totp && me.totp.on) return send(res, 400, { error: 'L\'autenticazione a due fattori è già attiva.' });
      const secret = base32(crypto.randomBytes(20));
      me.totpPending = { secret, exp: Date.now() + 15 * 60000 };
      persist();
      const label = encodeURIComponent(ISSUER) + ':' + encodeURIComponent(me.name);
      const uri = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=6&period=30`;
      return send(res, 200, { secret: secret.replace(/(.{4})/g, '$1 ').trim(), uri });
    }
    if (p === 'totp/enable') {
      const tp = me.totpPending;
      if (!tp || tp.exp < Date.now()) return send(res, 400, { error: 'Configurazione scaduta: ricomincia dalla scansione del codice QR.' });
      if (limited('totp|' + k)) return send(res, 429, { error: 'Troppi codici errati. Riprova più tardi.' });
      const st = verifyTotp(tp.secret, body.code);
      if (st < 0) { fail('totp|' + k); return send(res, 400, { error: 'Codice non valido. Controlla che l\'ora del telefono sia giusta e riprova.' }); }
      me.totp = { on: true, secret: tp.secret, last: st, since: Date.now() };
      delete me.totpPending;
      const codes = newRecovery(me);
      // per sicurezza chiudiamo le altre sessioni aperte
      const cur = sha256(cookies(req)[COOKIE]);
      for (const [h, s] of Object.entries(db.sessions)) if (s.u === k && h !== cur) delete db.sessions[h];
      persist(true);
      return send(res, 200, { user: pub(me), recovery: codes });
    }
    if (p === 'totp/disable' || p === 'totp/recovery') {
      if (!(me.totp && me.totp.on)) return send(res, 400, { error: 'L\'autenticazione a due fattori non è attiva.' });
      if (limited('totp|' + k)) return send(res, 429, { error: 'Troppi tentativi. Riprova più tardi.' });
      const okPw = await checkPassword(String(body.password || ''), me.pw);
      const r = okPw ? check2fa(me, body.code) : false;
      if (r !== true) { fail('totp|' + k); return send(res, 400, { error: typeof r === 'string' ? r : 'Password o codice non corretti.' }); }
      if (p === 'totp/disable') { me.totp = null; me.recovery = []; persist(true); return send(res, 200, { user: pub(me) }); }
      const codes = newRecovery(me); persist(true);
      return send(res, 200, { user: pub(me), recovery: codes });
    }
    if (p === 'password') {
      if (limited('pw|' + k)) return send(res, 429, { error: 'Troppi tentativi. Riprova più tardi.' });
      if (!(await checkPassword(String(body.old || ''), me.pw))) { fail('pw|' + k); return send(res, 400, { error: 'La password attuale non è corretta.' }); }
      const pw = String(body.password || '');
      if (pw.length < 8 || pw.length > 200) return send(res, 400, { error: 'La nuova password deve avere almeno 8 caratteri.' });
      me.pw = await hashPassword(pw);
      const cur = sha256(cookies(req)[COOKIE]);
      for (const [h, s] of Object.entries(db.sessions)) if (s.u === k && h !== cur) delete db.sessions[h];
      persist(true);
      return send(res, 200, { ok: true });
    }
    if (p === 'games') return send(res, 200, { games: extra.listGames(me.games || []) });
    if (p === 'forget') { unlinkGame(me, String(body.code || '').toUpperCase()); return send(res, 200, { ok: true }); }
    return send(res, 404, { error: 'Non trovato.' });
  }

  return { handle, userOf, linkGame, pub, REQUIRE_2FA, db, persist, hashPassword, norm };
}

module.exports = { create, hotp, verifyTotp, base32, unbase32, hashPassword, checkPassword };
