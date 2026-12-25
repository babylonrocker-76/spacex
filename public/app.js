// Client del gioco: connessione al server, lobby, mappa, pannello, carte, superficie.
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { key, dist, neighbors } = D;
  const { SQ3, TAU } = G;
  const HS = 46; // dimensione esagono sulla mappa

  let sess = null;
  try { sess = JSON.parse(sessionStorage.getItem('dp-session') || 'null'); } catch (e) { sess = null; }
  let V = null, es = null, errCount = 0;
  const ui = { sel: null, selUnit: null, cam: { x: 0, y: 0, z: 1 }, placed: false, surf: null, surfTile: null, reach: null, overShown: false, anim: new Map(), prev: new Map() };

  // ---------- rete ----------
  async function post(path, body) {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ error: 'Errore di rete.' }));
    if (!r.ok) {
      const err = new Error(j.error || 'Errore.'); err.restart = !!j.restart;
      if (j.auth && !path.startsWith('/api/auth/')) setTimeout(authLost, 0);
      if (j.setup2fa) setTimeout(openSecurity, 0);
      throw err;
    }
    return j;
  }
  function saveSess() { try { sessionStorage.setItem('dp-session', JSON.stringify(sess)); } catch (e) { /* ignora */ } }
  const TUT_OF = { move: 'move', play: 'card', build: 'build', explore: 'explore', salvage: 'salvage', colonize: 'colony', research: 'research', endTurn: 'end' };
  function act(type, extra) {
    return post('/api/act', { code: sess.code, token: sess.token, type, ...extra })
      .then(() => { did.add(type); if (TUT_OF[type]) { mark(TUT_OF[type]); if (V && V.players) renderPanel(); } })
      .catch(e => toast(e.message, true));
  }
  function connect() {
    if (es) es.close();
    es = new EventSource(`/api/stream?code=${encodeURIComponent(sess.code)}&token=${encodeURIComponent(sess.token)}`);
    loadTut(); loadCoach();
    es.onmessage = e => { errCount = 0; onView(JSON.parse(e.data)); };
    es.onerror = () => {
      if (++errCount > 6) {
        es.close(); es = null; sess = null; saveSess();
        toast('Partita non più disponibile sul server.', true);
        show('home'); authMe().then(renderHome);
      }
    };
    history.replaceState(null, '', '#' + sess.code);
  }

  let toastT = 0;
  function toast(msg, err) {
    const t = $('#toast');
    t.textContent = msg; t.classList.toggle('err', !!err); t.classList.remove('hidden');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 3200);
  }
  function show(id) {
    for (const s of ['home', 'lobby', 'game']) $('#' + s).classList.toggle('hidden', s !== id);
    $('#bg').style.display = id === 'game' ? 'none' : '';
  }

  // ---------- home ----------
  try { $('#name').value = localStorage.getItem('dp-name') || ''; } catch (e) { /* ignora */ }
  const hashCode = location.hash.slice(1).toUpperCase();
  if (hashCode && (!sess || sess.code !== hashCode)) $('#joinCode').value = hashCode;
  const myName = () => { const n = $('#name').value.trim() || 'Comandante'; try { localStorage.setItem('dp-name', n); } catch (e) { /* ignora */ } return n; };
  $('#btnCreate').onclick = async () => {
    try { const r = await post('/api/create', { name: myName() }); sess = { code: r.code, token: r.token }; saveSess(); connect(); } catch (e) { toast(e.message, true); }
  };
  $('#btnJoin').onclick = async () => {
    const code = $('#joinCode').value.trim().toUpperCase();
    if (!code) return toast('Inserisci il codice della partita.', true);
    try { const r = await post('/api/join', { code, name: myName() }); sess = { code: r.code, token: r.token }; saveSess(); connect(); } catch (e) { toast(e.message, true); }
  };
  $('#joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btnJoin').click(); });

  // ---------- partite salvate (su questo browser) ----------
  const loadSaves = () => { try { return JSON.parse(localStorage.getItem('dp-saves') || '[]'); } catch (e) { return []; } };
  const storeSaves = list => { try { localStorage.setItem('dp-saves', JSON.stringify(list.slice(0, 12))); } catch (e) { /* ignora */ } };
  function recordGame(v, extra) {
    if (!sess || !v || !v.seats || v.you === undefined || v.you < 0) return;
    const list = loadSaves();
    const old = list.find(x => x.code === sess.code) || {};
    const me0 = v.seats[v.you];
    const e = Object.assign({}, old, { code: sess.code, token: sess.token, name: me0.name, fid: me0.fid, phase: v.phase, turn: v.turn || 0, opts: v.opts, others: v.seats.filter((x, i) => i !== v.you).map(x => x.name), last: Date.now(), key: v.rkey || old.key || null, saved: !!v.saved, winner: v.winner }, extra || {});
    const sig = JSON.stringify([e.phase, e.turn, e.key, e.saved, e.winner]);
    if (old.sig === sig && Date.now() - (old.last || 0) < 60000) return;
    e.sig = sig;
    storeSaves([e, ...list.filter(x => x.code !== sess.code)]);
  }
  const fmtDate = t => new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  function renderSaves() {
    // con un account, l'elenco arriva dal server (vale su ogni dispositivo) e si unisce a quello di questo browser
    let all = loadSaves();
    if (AU.games) { const codes = new Set(AU.games.map(x => x.code)); all = [...AU.games, ...all.filter(x => !codes.has(x.code))].sort((a, b) => (b.savedAt || b.last || 0) - (a.savedAt || a.last || 0)); }
    const list = all.filter(x => x.winner === null || x.winner === undefined).slice(0, 12);
    if (!list.length) { $('#savedBox').innerHTML = ''; return; }
    $('#savedBox').innerHTML = `<h3>Le tue partite</h3>` + list.map(x => {
      const f = D.FACTIONS[x.fid] || D.FACTIONS[0];
      const gal = x.opts && D.GALAXY[x.opts.size] ? 'galassia ' + D.GALAXY[x.opts.size].n.toLowerCase() : '';
      const vic = x.opts && x.opts.victory === 'annihil' ? 'annientamento' : '';
      return `<div class="svrow" style="--fc2:${f.color}"><span class="svem">${G.emblem(x.fid, 30)}</span><span class="svb"><b>${esc(x.name)} · ${esc(f.name)}</b><small>${x.phase === 'lobby' ? 'Sala d\'attesa' : 'Turno ' + x.turn}${gal ? ' · ' + gal : ''}${vic ? ' · ' + vic : ''}${x.others && x.others.length ? ' · con ' + esc(x.others.join(', ')) : ''}</small><small>${x.saved ? 'Salvata' : 'Giocata'} il ${fmtDate(x.savedAt || x.last)}${x.key ? ` · chiave <code>${esc(x.key)}</code>` : ''}</small></span><button class="small primary" data-resume="${x.code}">Riprendi</button><button class="small ghost" data-forget="${x.code}" title="Togli dall'elenco (la partita resta sul server)">✕</button></div>`;
    }).join('');
    $('#savedBox').querySelectorAll('[data-resume]').forEach(b => b.onclick = () => resumeGame(list.find(x => x.code === b.dataset.resume)));
    $('#savedBox').querySelectorAll('[data-forget]').forEach(b => b.onclick = () => forgetGame(b.dataset.forget));
  }
  function forgetGame(code) {
    storeSaves(loadSaves().filter(x => x.code !== code));
    if (AU.games) { AU.games = AU.games.filter(x => x.code !== code); post('/api/auth/forget', { code }).catch(() => {}); }
    renderSaves();
  }
  async function resumeGame(x) {
    if (!x) return;
    try {
      const r = await post('/api/join', { code: x.code, token: x.token, name: x.name });
      sess = { code: r.code, token: r.token }; saveSess(); ui.placed = false; connect();
    } catch (e) {
      if (/Accedi/.test(e.message)) return;
      toast('Questa partita non è più disponibile sul server.', true);
      forgetGame(x.code);
    }
  }
  $('#btnResume').onclick = async () => {
    const key = $('#resumeKey').value.trim();
    if (!key) return toast('Inserisci la chiave di ripresa (8 caratteri).', true);
    try { const r = await post('/api/resume', { key }); sess = { code: r.code, token: r.token }; saveSess(); ui.placed = false; connect(); } catch (e) { toast(e.message, true); }
  };
  $('#resumeKey').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btnResume').click(); });
  function leaveToHome() {
    if (es) es.close(); es = null; sess = null; saveSess(); V = null;
    history.replaceState(null, '', '#');
    for (const id of ['saveDone', 'info', 'market', 'research', 'special', 'rules', 'surface', 'evt', 'diplo']) { const el = $('#' + id); if (el) el.classList.add('hidden'); }
    show('home'); renderHome();
  }
  $('#btnSave').onclick = async () => {
    try {
      const r = await post('/api/save', { code: sess.code, token: sess.token });
      recordGame(V, { key: r.key, saved: true, savedAt: r.savedAt });
      const multi = V.seats.filter(x => !x.ai).length > 1;
      $('#saveBox').innerHTML = `<div class="svhead">${IC('check')}<div><small class="eyebrow">Turno ${V.turn}</small><h2>Partita salvata</h2></div></div>
        <p>La partita resta sul server e non scade. Su questo browser la trovi nella schermata iniziale, in «Le tue partite», con il pulsante <b>Riprendi</b>.</p>
        <div class="svkey"><small>Chiave di ripresa per continuare da un altro computer o telefono</small><code>${esc(r.key)}</code></div>
        ${multi ? '<p class="hint">Gli altri giocatori possono continuare: quando tocca a te, l\'host può saltare il tuo turno. Rientrando riprendi il tuo posto.</p>' : '<p class="hint">Le fazioni dell\'intelligenza artificiale aspettano il tuo ritorno.</p>'}
        <div class="actions"><button class="primary big" id="svExit">Esci alla schermata iniziale</button><button class="big" id="svStay">Continua a giocare</button></div>`;
      $('#saveDone').classList.remove('hidden');
      $('#svExit').onclick = leaveToHome;
      $('#svStay').onclick = () => $('#saveDone').classList.add('hidden');
    } catch (e) { toast(e.message, true); }
  };
  // ---------- account e autenticazione a due fattori ----------
  const AU = { user: null, disabled: false, mode: 'login', pending: null, recovery: false, games: null };
  async function authMe() {
    try {
      const r = await fetch('/api/auth/me', { headers: { 'Cache-Control': 'no-store' } });
      const j = await r.json();
      AU.disabled = !!j.disabled; AU.user = j.user || null; AU.signup = j.signup !== false;
    } catch (e) { AU.disabled = true; }
  }
  function authLost() {
    if (es) es.close(); es = null; V = null;
    AU.user = null; AU.games = null; AU.mode = 'login'; AU.pending = null;
    for (const id of ['saveDone', 'info', 'market', 'research', 'special', 'rules', 'surface', 'evt', 'security', 'diplo']) { const el = $('#' + id); if (el) el.classList.add('hidden'); }
    show('home'); renderHome();
  }
  function renderHome() {
    const logged = AU.disabled || !!AU.user;
    $('#authPanel').classList.toggle('hidden', logged);
    $('#playPanel').classList.toggle('hidden', !logged);
    if (!logged) return renderAuth();
    const ub = $('#userBar');
    ub.classList.toggle('hidden', AU.disabled);
    if (!AU.disabled) {
      const u = AU.user;
      ub.innerHTML = `<span class="au-who">${IC('user')}<b>${esc(u.name)}</b><em class="au-badge ${u.totp ? 'on' : ''}">${IC('lock')}${u.totp ? '2FA attiva' : '2FA non attiva'}</em></span><button class="small" id="btnSec">Sicurezza</button><button class="small ghost" id="btnLogout">Esci</button>`;
      $('#btnSec').onclick = openSecurity;
      $('#btnLogout').onclick = async () => { try { await post('/api/auth/logout', {}); } catch (e) { /* ignora */ } sess = null; saveSess(); authLost(); toast('Sei uscito dal tuo account.'); };
      if (!$('#name').value.trim()) $('#name').value = u.name;
      if (u.mustSetup2fa) openSecurity();
      loadServerGames();
    }
    renderSaves();
  }
  async function loadServerGames() {
    try { AU.games = (await post('/api/auth/games', {})).games; renderSaves(); } catch (e) { /* ignora */ }
  }
  function renderAuth() {
    const p = $('#authPanel');
    if (AU.pending) {
      p.innerHTML = `<div class="au-head">${IC('lock')}<div><small class="eyebrow">Verifica in due passaggi</small><h2>Codice di sicurezza</h2></div></div>
        <p class="hint big">${AU.recovery ? 'Inserisci uno dei codici di recupero che hai salvato quando hai attivato la verifica. Ogni codice si usa una sola volta.' : 'Apri l\'app di autenticazione sul telefono (Google Authenticator, Authy, Microsoft Authenticator...) e inserisci il codice a 6 cifre di Dominio Profondo.'}</p>
        <form id="auForm" class="au-form" autocomplete="on">
          ${AU.recovery ? '<input id="auCode" class="au-code" maxlength="12" placeholder="xxxx-xxxx" autocomplete="off" aria-label="Codice di recupero" autocapitalize="off" spellcheck="false">'
            : '<input id="auCode" class="au-code" maxlength="7" inputmode="numeric" pattern="[0-9 ]*" placeholder="000000" autocomplete="one-time-code" aria-label="Codice a 6 cifre">'}
          <button class="primary big" type="submit">Verifica e entra</button>
        </form>
        <div class="au-links"><a href="#" id="auAlt">${AU.recovery ? 'Usa il codice dell\'app' : 'Ho perso il telefono: usa un codice di recupero'}</a><a href="#" id="auBack">Torna indietro</a></div>`;
      $('#auAlt').onclick = e => { e.preventDefault(); AU.recovery = !AU.recovery; renderAuth(); };
      $('#auBack').onclick = e => { e.preventDefault(); AU.pending = null; AU.recovery = false; renderAuth(); };
      $('#auForm').onsubmit = async e => {
        e.preventDefault();
        try {
          const r = await post('/api/auth/2fa', { pending: AU.pending, code: $('#auCode').value });
          AU.pending = null; AU.recovery = false; loggedIn(r.user);
          if (r.user.recoveryLeft <= 2) toast(`Ti restano ${r.user.recoveryLeft} codici di recupero: generane di nuovi da «Sicurezza».`, true);
        } catch (err) { toast(err.message, true); if (err.restart) { AU.pending = null; renderAuth(); } else { $('#auCode').select(); } }
      };
      setTimeout(() => $('#auCode').focus(), 30);
      return;
    }
    const reg = AU.mode === 'register';
    p.innerHTML = `<div class="au-tabs" role="tablist"><button type="button" role="tab" class="${reg ? '' : 'on'}" data-m="login">Accedi</button>${AU.signup ? `<button type="button" role="tab" class="${reg ? 'on' : ''}" data-m="register">Crea un account</button>` : ''}</div>
      <h2>${reg ? 'Nuovo comandante' : 'Bentornato, comandante'}</h2>
      <form id="auForm" class="au-form">
        <label for="auUser">Nome utente</label>
        <input id="auUser" maxlength="20" autocomplete="username" autocapitalize="off" spellcheck="false" required>
        <label for="auPw">Password</label>
        <input id="auPw" type="password" maxlength="200" autocomplete="${reg ? 'new-password' : 'current-password'}" required>
        ${reg ? '<label for="auPw2">Ripeti la password</label><input id="auPw2" type="password" maxlength="200" autocomplete="new-password" required><p class="hint">Almeno 8 caratteri. Dopo l\'accesso potrai attivare la verifica in due passaggi con un\'app sul telefono.</p>' : ''}
        <button class="primary big" type="submit">${reg ? 'Crea l\'account e entra' : 'Accedi'}</button>
      </form>
      <p class="hint">${reg ? 'Le tue partite restano legate all\'account: le ritrovi da qualsiasi computer o telefono.' : 'Se hai attivato la verifica in due passaggi, dopo la password ti chiederemo il codice dell\'app.'}</p>`;
    p.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { AU.mode = b.dataset.m; renderAuth(); });
    $('#auForm').onsubmit = async e => {
      e.preventDefault();
      const user = $('#auUser').value.trim(), password = $('#auPw').value;
      if (reg && password !== $('#auPw2').value) return toast('Le due password non coincidono.', true);
      try {
        const r = await post(reg ? '/api/auth/register' : '/api/auth/login', { user, password });
        if (r.need2fa) { AU.pending = r.pending; AU.recovery = false; renderAuth(); return; }
        loggedIn(r.user);
        if (reg) setTimeout(() => toast('Account creato. Ti consigliamo di attivare la verifica in due passaggi da «Sicurezza».'), 300);
      } catch (err) { toast(err.message, true); }
    };
    setTimeout(() => $('#auUser').focus(), 30);
  }
  function loggedIn(user) {
    AU.user = user; AU.games = null;
    if (sess && sess.code) { connect(); return; }
    renderHome();
  }
  // finestra «Sicurezza»: attiva/disattiva il secondo fattore, codici di recupero, password
  function openSecurity() {
    $('#security').classList.remove('hidden');
    renderSecurity();
  }
  function closeSecurity() {
    if (AU.user && AU.user.mustSetup2fa) return toast('Su questo server la verifica in due passaggi è obbligatoria.', true);
    $('#security').classList.add('hidden');
  }
  function secHead(sub) {
    return `<div class="svhead">${IC('lock')}<div><small class="eyebrow">Account ${esc(AU.user.name)}</small><h2>${sub}</h2></div><button class="ghost small au-x" id="secX" aria-label="Chiudi">${IC('x')}</button></div>`;
  }
  function showRecovery(codes, title) {
    const box = $('#secBox');
    box.innerHTML = secHead(title) + `<p>Salva questi <b>codici di recupero</b> in un posto sicuro (stampali o mettili in un gestore di password). Se perdi il telefono, ognuno ti fa entrare <b>una sola volta</b> al posto del codice dell'app. Non li mostreremo più.</p>
      <div class="au-rec">${codes.map(c => `<code>${esc(c)}</code>`).join('')}</div>
      <div class="actions"><button class="big" id="recCopy">Copia i codici</button><button class="big" id="recDl">Scarica come file</button><button class="primary big" id="recOk">Li ho salvati</button></div>`;
    const txt = `Dominio Profondo - codici di recupero per ${AU.user.name}\n\n${codes.join('\n')}\n\nOgni codice si usa una sola volta.\n`;
    $('#recCopy').onclick = () => navigator.clipboard.writeText(txt).then(() => toast('Codici copiati.'), () => toast('Copia non riuscita: selezionali a mano.', true));
    $('#recDl').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' })); a.download = 'dominio-profondo-codici-recupero.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
    $('#recOk').onclick = () => { renderSecurity(); };
    $('#secX').onclick = closeSecurity;
  }
  function renderSecurity() {
    const u = AU.user, box = $('#secBox');
    if (!u) return $('#security').classList.add('hidden');
    const pwForm = `<details class="au-det"><summary>Cambia password</summary><form id="pwForm" class="au-form">
        <input type="text" autocomplete="username" value="${esc(u.name)}" hidden>
        <label for="pwOld">Password attuale</label><input id="pwOld" type="password" autocomplete="current-password" required>
        <label for="pwNew">Nuova password (almeno 8 caratteri)</label><input id="pwNew" type="password" autocomplete="new-password" required>
        <button type="submit">Aggiorna la password</button></form></details>`;
    if (!u.totp) {
      box.innerHTML = secHead('Verifica in due passaggi') + `
        ${u.mustSetup2fa ? '<p class="au-warn">Su questo server la verifica in due passaggi è obbligatoria: attivala per continuare a giocare.</p>' : ''}
        <p>Con la verifica in due passaggi, per entrare servono la password <b>e</b> un codice a 6 cifre che cambia ogni 30 secondi, generato da un'app sul tuo telefono. Anche chi scopre la tua password non può entrare senza il telefono.</p>
        <ol class="au-steps"><li>Installa un'app di autenticazione: Google Authenticator, Microsoft Authenticator, Authy, 1Password o simili.</li><li>Premi «Attiva» e inquadra il codice QR con l'app.</li><li>Scrivi qui il codice a 6 cifre che appare nell'app.</li></ol>
        <div class="actions"><button class="primary big" id="totpGo">Attiva la verifica in due passaggi</button></div>${pwForm}`;
      $('#totpGo').onclick = async () => {
        try {
          const r = await post('/api/auth/totp/setup', {});
          box.innerHTML = secHead('Inquadra il codice QR') + `
            <div class="au-qrrow"><div class="au-qr">${QR.svg(r.uri, 208)}</div>
            <div class="au-qrtxt"><p>Apri l'app di autenticazione, scegli <b>Aggiungi account</b> e inquadra il codice.</p><p class="hint">Non riesci a inquadrarlo? Inserisci a mano questa chiave (tipo «basata sul tempo»):</p><code class="au-secret">${esc(r.secret)}</code>
            <a class="au-open" href="${esc(r.uri)}">Apri nell'app di questo dispositivo</a></div></div>
            <form id="enForm" class="au-form au-inline"><label for="enCode">Codice a 6 cifre mostrato dall'app</label><div class="join-row"><input id="enCode" class="au-code" maxlength="7" inputmode="numeric" autocomplete="one-time-code" placeholder="000000"><button class="primary big" type="submit">Conferma</button></div></form>`;
          $('#secX').onclick = closeSecurity;
          $('#enForm').onsubmit = async e => {
            e.preventDefault();
            try {
              const x = await post('/api/auth/totp/enable', { code: $('#enCode').value });
              AU.user = x.user; renderHome(); showRecovery(x.recovery, 'Verifica attiva');
              toast('Verifica in due passaggi attivata.');
            } catch (err) { toast(err.message, true); $('#enCode').select(); }
          };
          setTimeout(() => $('#enCode').focus(), 30);
        } catch (err) { toast(err.message, true); }
      };
    } else {
      box.innerHTML = secHead('Verifica in due passaggi attiva') + `
        <p class="au-ok">${IC('check')} Il tuo account è protetto: per entrare servono la password e il codice dell'app.</p>
        <p class="hint">Codici di recupero ancora validi: <b>${u.recoveryLeft}</b> su 8.</p>
        <form id="tfForm" class="au-form">
          <input type="text" autocomplete="username" value="${esc(u.name)}" hidden>
          <label for="tfPw">Password</label><input id="tfPw" type="password" autocomplete="current-password" required>
          <label for="tfCode">Codice dell'app (o un codice di recupero)</label><input id="tfCode" maxlength="12" autocomplete="one-time-code" placeholder="000000" required>
          <div class="actions"><button type="submit" data-a="recovery">Genera nuovi codici di recupero</button><button type="submit" class="danger" data-a="disable">Disattiva la verifica</button></div>
        </form>${pwForm}`;
      let which = 'recovery';
      box.querySelectorAll('#tfForm [data-a]').forEach(b => b.onclick = () => { which = b.dataset.a; });
      $('#tfForm').onsubmit = async e => {
        e.preventDefault();
        try {
          const x = await post('/api/auth/totp/' + which, { password: $('#tfPw').value, code: $('#tfCode').value });
          AU.user = x.user; renderHome();
          if (which === 'recovery') showRecovery(x.recovery, 'Nuovi codici di recupero');
          else { renderSecurity(); toast('Verifica in due passaggi disattivata.'); }
        } catch (err) { toast(err.message, true); }
      };
    }
    $('#secX').onclick = closeSecurity;
    $('#pwForm').onsubmit = async e => {
      e.preventDefault();
      try { await post('/api/auth/password', { old: $('#pwOld').value, password: $('#pwNew').value }); toast('Password aggiornata. Le altre sessioni sono state chiuse.'); $('#pwForm').reset(); $('#pwForm').closest('details').open = false; } catch (err) { toast(err.message, true); }
    };
  }
  $('#security').addEventListener('click', e => { if (e.target.id === 'security') closeSecurity(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#security').classList.contains('hidden')) closeSecurity(); });


  // ---------- lobby ----------
  function lobbyCall(action, extra) { return post('/api/lobby', { code: sess.code, token: sess.token, action, ...extra }).catch(e => toast(e.message, true)); }
  // navi grandi disegnate al volo per home e lobby
  const bigShipCache = new Map();
  function bigShip(type, col, size) {
    const k = type + col + size;
    if (!bigShipCache.has(k)) {
      const c = document.createElement('canvas'); c.width = c.height = size * 2;
      const x = c.getContext('2d'); x.scale(2, 2);
      G.drawShip(x, size / 2, size / 2, size * 0.6, { type }, col, 0);
      bigShipCache.set(k, c.toDataURL());
    }
    return bigShipCache.get(k);
  }
  const FAC_SHIP = ['scout', 'cruiser', 'cruiser', 'colony'];
  $('#heroFacs').innerHTML = D.FACTIONS.map((f, i) => `<div class="hf" style="--c:${f.color}"><img src="${bigShip(FAC_SHIP[i], f.color, 120)}" alt=""><span>${G.emblem(i, 22)}${esc(f.name.replace('Agenzia Spaziale ', ''))}</span></div>`).join('');

  function renderLobby() {
    show('lobby');
    const me = V.seats[V.you];
    const isHost = me && me.host;
    $('#lobbyCode').textContent = V.code;
    const slots = V.seats.map((s, i) => {
      const f = D.FACTIONS[s.fid];
      const sel = isHost && s.ai ? `<select data-aifac="${i}" aria-label="Fazione IA">${D.FACTIONS.map((x, j) => `<option value="${j}" ${j === s.fid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : '';
      const st = s.ai ? 'IA ' + (D.AIDIFF[s.diff] || D.AIDIFF.normal).n.toLowerCase() : s.online ? 'Collegato' : 'Non collegato';
      const aiCfg = s.ai ? (isHost ? `<div class="aicfg"><label>Livello<select data-aidiff="${i}" title="${esc((D.AIDIFF[s.diff] || D.AIDIFF.normal).d)}">${Object.entries(D.AIDIFF).map(([k, o]) => `<option value="${k}" ${k === s.diff ? 'selected' : ''}>${esc(o.n)}</option>`).join('')}</select></label><label>Strategia<select data-aistyle="${i}" title="${esc((D.AISTYLE[s.style] || D.AISTYLE.rnd).d)}">${Object.entries(D.AISTYLE).map(([k, o]) => `<option value="${k}" ${k === s.style ? 'selected' : ''}>${esc(o.n)}</option>`).join('')}</select></label></div>` : `<span class="sfac">Strategia: ${esc((D.AISTYLE[s.style] || D.AISTYLE.rnd).n.toLowerCase())}</span>`) : '';
      return `<div class="seat ${i === V.you ? 'me' : ''}" style="--c:${f.color}"><span class="sn">Posto ${i + 1}</span><div class="semb">${G.emblem(s.fid, 44)}</div><div class="who"><b>${esc(s.name)}${i === V.you ? ' <em>tu</em>' : ''}</b><span class="sfac">${esc(f.name)}</span><span class="badges"><i class="${s.ai ? 'ai' : s.online ? 'on' : 'off'}">${st}</i>${s.host ? '<i class="host">Host</i>' : ''}</span>${sel}${aiCfg}</div>${isHost && !s.host ? `<button class="small danger" data-rm="${i}">Rimuovi</button>` : ''}</div>`;
    });
    for (let i = V.seats.length; i < 4; i++) slots.push(`<div class="seat empty"><span class="sn">Posto ${i + 1}</span><div class="semb">+</div><div class="who"><b>Posto libero</b><span class="sfac">Invita un amico con il codice${isHost ? ' o aggiungi l\'IA' : ''}</span></div>${isHost ? '<button class="small" data-addai="1">Aggiungi IA</button>' : ''}</div>`);
    $('#seats').innerHTML = slots.join('');
    $('#factionPick').innerHTML = D.FACTIONS.map((f, i) => {
      const owners = V.seats.filter(s => s.fid === i), mine = me && me.fid === i;
      return `<button class="fcard ${mine ? 'mine' : ''}" style="--c:${f.color}" data-fid="${i}" aria-pressed="${mine}">
        ${mine ? '<span class="ribbon">La tua fazione</span>' : ''}
        <div class="fart"><img class="fship" src="${bigShip(FAC_SHIP[i], f.color, 160)}" alt=""><span class="femb">${G.emblem(i, 56)}</span></div>
        <h4>${esc(f.name)}</h4>
        <p class="motto">«${esc(f.motto)}»</p>
        <div class="fsec good">Punti di forza</div>
        <ul>${f.pros.map(p => `<li class="pro">${IC('check')}<span>${esc(p)}</span></li>`).join('')}</ul>
        <div class="fsec bad">Punti deboli</div>
        <ul>${f.cons.map(p => `<li class="con">${IC('x')}<span>${esc(p)}</span></li>`).join('')}</ul>
        <div class="fsec">Carte esclusive</div>
        <div class="fcards">${f.cards.map(c => `<span title="${esc(D.CARDS[c].d || '')}">${esc(D.CARDS[c].n)}</span>`).join('')}</div>
        <div class="taken ${owners.length ? 'yes' : ''}">${owners.length ? 'Scelta da ' + owners.map(o => esc(o.name)).join(', ') : 'Libera: clicca per sceglierla'}</div>
      </button>`;
    }).join('');
    $('#btnAddAI').style.display = isHost && V.seats.length < 4 ? '' : 'none';
    $('#btnStart').style.display = isHost ? '' : 'none';
    const op = Object.assign({ victory: 'std', size: 'm' }, V.opts || {});
    op.events = op.events === false ? 'off' : 'on';
    const optCard = (grp, k, o, extra) => `<button class="lopt ${op[grp] === k ? 'on' : ''}" data-opt="${grp}" data-v="${k}" ${isHost ? '' : 'disabled'} aria-pressed="${op[grp] === k}"><span class="lopt-ic">${extra}</span><span><b>${esc(o.n)}</b><small>${esc(o.d)}</small></span></button>`;
    const galPic = r => `<svg viewBox="-20 -20 40 40" width="46" height="46"><circle r="${r}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 2"/><circle r="2.5" fill="#ffe08a"/>${[0, 1, 2, 3, 4, 5].slice(0, Math.round(r / 3)).map(i => `<circle cx="${Math.cos(i * 1.7) * r * 0.7}" cy="${Math.sin(i * 1.7) * r * 0.7}" r="1.6" fill="currentColor"/>`).join('')}</svg>`;
    $('#lobbyOpts').innerHTML = `<div class="lgrp"><label>Condizioni di vittoria</label><div class="lrow">${Object.entries(D.VICTORY).map(([k, o]) => optCard('victory', k, o, G.icon(k === 'std' ? 'star' : 'atk'))).join('')}</div></div>
      <div class="lgrp"><label>Eventi galattici casuali</label><div class="lrow">${optCard('events', 'on', { n: 'Attivi', d: 'Tempeste ioniche, pirati, reliquie aliene, crisi e boom economici: ogni partita è diversa.' }, G.icon('warp'))}${optCard('events', 'off', { n: 'Disattivati', d: 'Una galassia tranquilla, senza imprevisti.' }, G.icon('x'))}</div></div>
      <div class="lgrp"><label>Grandezza della galassia</label><div class="lrow">${Object.entries(D.GALAXY).map(([k, o]) => optCard('size', k, { n: o.n, d: `${o.d} Raggio ${o.rad} settori.` }, galPic(k === 's' ? 9 : k === 'm' ? 13 : 17))).join('')}</div></div>
      ${isHost ? '' : '<p class="hint">Le regole le sceglie l\'host.</p>'}`;
    document.querySelectorAll('[data-opt]').forEach(b => b.onclick = () => lobbyCall('options', { [b.dataset.opt]: b.dataset.opt === 'events' ? b.dataset.v === 'on' : b.dataset.v }));
    document.querySelectorAll('[data-aidiff]').forEach(x => x.onchange = () => lobbyCall('aiset', { seat: +x.dataset.aidiff, diff: x.value }));
    document.querySelectorAll('[data-aistyle]').forEach(x => x.onchange = () => lobbyCall('aiset', { seat: +x.dataset.aistyle, style: x.value }));
    $('#lobbyNote').textContent = isHost ? `${V.seats.length} su 4 posti occupati. Puoi avviare anche da solo contro l'IA.` : 'In attesa che l\'host avvii la partita.';
    document.querySelectorAll('[data-fid]').forEach(b => b.onclick = () => lobbyCall('faction', { fid: +b.dataset.fid }));
    document.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => lobbyCall('remove', { seat: +b.dataset.rm }));
    document.querySelectorAll('[data-addai]').forEach(b => b.onclick = () => lobbyCall('addAI'));
    document.querySelectorAll('[data-aifac]').forEach(s => s.onchange = () => lobbyCall('faction', { fid: +s.value, seat: +s.dataset.aifac }));
  }
  $('#btnAddAI').onclick = () => lobbyCall('addAI');
  $('#btnStart').onclick = () => lobbyCall('start');
  $('#btnCopy').onclick = async () => {
    const link = location.origin + '/#' + V.code;
    try { await navigator.clipboard.writeText(link); toast('Link copiato: ' + link); } catch (e) { toast('Condividi questo link: ' + link); }
  };

  // ---------- stato di gioco ----------
  const me = () => V.players[V.you];
  const myFac = () => D.FACTIONS[me().fid];
  const myTurn = () => V.phase === 'play' && V.cur === V.you;
  const unitById = id => V.units.find(u => u.id === id);
  const hexPos = (q, r) => [HS * SQ3 * (q + r / 2), HS * 1.5 * r];
  const facColor = s => (s < 0 ? '#ff4f6a' : D.FACTIONS[V.seats[s].fid].color);

  function onView(v) {
    const prevPhase = V && V.phase;
    // animazioni di movimento
    if (V && V.units) {
      const now = performance.now();
      for (const u of v.units) {
        const p = ui.prev.get(u.id);
        if (p && (p[0] !== u.q || p[1] !== u.r)) ui.anim.set(u.id, { from: hexPos(p[0], p[1]), t: now });
      }
    }
    V = v;
    ui.prev = new Map((V.units || []).map(u => [u.id, [u.q, u.r]]));
    recordGame(v);
    if (V.phase === 'lobby') return renderLobby();
    show('game');
    if (prevPhase === 'lobby' || !ui.placed) { requestAnimationFrame(() => { centerOn(me().capital, 0.95); }); ui.placed = true; }
    const su = ui.selUnit && unitById(ui.selUnit);
    if (!su || su.s !== V.you) ui.selUnit = null;
    computeReach();
    renderGame();
  }

  // ---------- interfaccia di gioco ----------
  function renderGame() {
    const p = me(), f = myFac();
    document.documentElement.style.setProperty('--fc', f.color);
    $('#myFaction').textContent = f.name;
    const net = p.totals.net, cap = p.totals.store;
    $('#resBar').innerHTML = D.RES.map(r => {
      const n = net[r.k] || 0;
      const capped = D.CAPPED.includes(r.k);
      return `<span class="r" title="${esc(r.n)}${capped ? ' (massimo ' + cap + ')' : ''}: ${n >= 0 ? '+' : ''}${n} a turno"><span class="ri" style="color:${r.c}">${G.icon(r.k)}</span><span class="rv"><b class="num">${Math.floor(p.res[r.k])}</b><small class="${n < 0 ? 'neg' : n > 0 ? 'pos' : ''}">${n >= 0 ? '+' : ''}${n}</small><em>${esc(r.n)}</em></span></span>`;
    }).join('');
    const curSeat = V.seats[V.cur];
    const vm = V.opts && V.opts.victory === 'annihil';
    $('#turnInfo').innerHTML = `<span class="tn">Turno <b>${V.turn}</b></span><span class="vmode" title="${esc(D.VICTORY[vm ? 'annihil' : 'std'].d)}">${vm ? 'Annientamento' : '180 punti'} · galassia ${esc(D.GALAXY[(V.opts && V.opts.size) || 'm'].n.toLowerCase())}</span>` + (myTurn() ? '<span class="who me">Tocca a te</span>' : `<span class="who">Tocca a <b>${esc(curSeat.name)}</b></span>`);
    $('#gevBar').innerHTML = gevChips();
    const nInc = (V.offers || []).filter(o => o.to === V.you).length;
    $('#btnDip').textContent = nInc ? `Diplomazia (${nInc})` : 'Diplomazia';
    $('#btnDip').classList.toggle('glow', nInc > 0);
    if (!$('#diplo').classList.contains('hidden') && !document.activeElement.closest('#diplo .dtrade')) renderDiplo();
    $('#btnEnd').disabled = !myTurn();
    // segnale sonoro quando tocca a te (non al primo caricamento della pagina)
    const tk = V.phase === 'play' && myTurn() ? V.turn : null;
    if (tk !== null && ui.turnSfx !== undefined && ui.turnSfx !== tk) { sfx('turn'); setTimeout(() => sfx('income'), 650); }
    ui.turnSfx = tk === null && ui.turnSfx !== undefined ? null : tk;
    renderActions();
    if (myTurn() && p.report && p.report.length && ui.reportTurn !== V.turn) {
      ui.reportTurn = V.turn;
      $('#reportList').innerHTML = p.report.map(r => `<li>${esc(r)}</li>`).join('');
      $('#report').classList.remove('hidden');
    }
    if (!myTurn()) $('#report').classList.add('hidden');
    $('#scores').innerHTML = V.players.map((pl, i) => `<div class="${i === V.cur ? 'cur' : ''}" style="--c:${D.FACTIONS[pl.fid].color}">${G.emblem(pl.fid, 16)}<span>${esc(V.seats[i].name)}${i !== V.you && relC(i) !== 'neutral' ? ` <i class="relmini ${relC(i)}" title="${REL_N[relC(i)]}">${IC(relC(i) === 'alliance' ? 'shake' : 'def')}</i>` : ''}</span><b class="num">${pl.score}</b><span class="off">${pl.colonies} col. · ${pl.ships} navi${pl.alive ? '' : ' · eliminata'}${!V.seats[i].online && !V.seats[i].ai ? ' · offline' : ''}</span></div>`).join('');
    const wb = $('#waitBanner');
    if (V.phase === 'play' && !myTurn()) {
      wb.classList.remove('hidden');
      const amHost = V.seats[V.you].host;
      wb.innerHTML = `In attesa di ${esc(curSeat.name)}…${amHost && !curSeat.online ? ' <button class="small" id="btnForce">Salta il suo turno</button>' : ''}`;
      const bf = $('#btnForce'); if (bf) bf.onclick = () => act('forceEnd');
    } else wb.classList.add('hidden');
    $('#log').innerHTML = V.log.slice(-40).map(l => `<p><span>T${l.t}</span>${esc(l.msg)}</p>`).join('');
    $('#log').scrollTop = 1e6;
    renderPanel();
    renderHand();
    if (!$('#market').classList.contains('hidden')) renderMarket();
    if (!$('#research').classList.contains('hidden')) renderResearch();
    if (!$('#special').classList.contains('hidden')) renderSpecial();
    const nSp = (p.specials || []).length;
    $('#btnSpecial').textContent = nSp ? `Speciali (${nSp})` : 'Speciali';
    $('#btnSpecial').classList.toggle('glow', nSp > 0);
    if (ui.surf) renderSurface();
    checkEvents();
    if (V.phase === 'over' && !ui.overShown) { ui.overShown = true; renderOver(); }
    renderCoach();
  }

  // riquadro "Cosa puoi fare": azioni rimaste nel turno
  function renderActions() {
    const p = me(), mine = myTurn();
    const ships = V.units.filter(u => u.s === V.you);
    const ready = ships.filter(u => u.mp > 0);
    const idle = mine ? idleShips().length : 0;
    let freeOrd = 0, totOrd = 0, exp = 0, cols = 0;
    for (const h of Object.values(V.hexes)) {
      const o = h.obj;
      if (!o || o.owner !== V.you || !o.tiles || !o.col) continue;
      cols++;
      const st = R.colonyStats(o, myFac());
      const used = o.col.ord && o.col.ord.t === V.turn ? o.col.ord.n : 0;
      totOrd += st.slots; freeOrd += Math.max(0, st.slots - used);
      if (o.col.exp !== V.turn) exp++;
    }
    const cpMax = p.totals.cpMax;
    $('#actTitle').textContent = mine ? 'Cosa puoi ancora fare in questo turno' : 'Il prossimo turno avrai';
    const pips = (n, max) => `<span class="bigpips">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
    const row = (ic, label, val, hint, extra) => `<div class="arow" title="${esc(hint)}"><span class="ai">${G.icon(ic)}</span><span class="al">${label}<small>${esc(hint)}</small></span><span class="av">${val}</span>${extra || ''}</div>`;
    const cpNow = mine ? p.cp : cpMax;
    $('#actBox').innerHTML =
      row('build', 'Punti Comando', `${pips(cpNow, cpMax)}<b class="num">${cpNow}/${cpMax}</b>`, 'per giocare le carte') +
      row('move', 'Navi che possono muoversi', `<b class="num">${mine ? ready.length : ships.length}/${ships.length}</b>`, 'puntini sotto la nave = passi',
        mine ? `<button id="btnNext" class="small" ${idle ? '' : 'disabled'} title="Seleziona la prossima nave ferma (tasto N)">Prossima${idle ? ' (' + idle + ')' : ''}</button>` : '') +
      row('colony', 'Ordini di costruzione', `<b class="num">${mine ? freeOrd : totOrd}/${totOrd}</b>`, '1 per cantiere, per colonia') +
      row('planet', 'Spedizioni in superficie', `<b class="num">${mine ? exp : cols}/${cols}</b>`, 'rivelano zone da costruire');
    const bn = $('#btnNext'); if (bn) bn.onclick = nextShip;
  }

  function renderHand() {
    const p = me();
    $('#deckInfo').innerHTML = `mano ${p.handCards.length}/${p.totals.handSize} · mazzo ${p.deck} · scarti ${p.discard}`;
    $('#hand').innerHTML = p.handCards.map((id, i) => cardHTML(id, { i, disabled: !myTurn() || p.cp < D.CARDS[id].cp })).join('') || '<p class="hint">Nessuna carta in mano.</p>';
    document.querySelectorAll('#hand .card').forEach(el => {
      el.onclick = e => {
        if (e.target.closest('.x')) { act('discard', { i: +el.dataset.i }); return; }
        act('play', { i: +el.dataset.i, unit: ui.selUnit, hex: ui.sel });
      };
    });
  }
  function cardHTML(id, o) {
    const c = D.CARDS[id];
    const tc = c.fac ? D.FACTIONS.find(f => f.id === c.fac).color : D.CARD_TYPES[c.t];
    return `<button class="card" style="--tc:${tc}" data-i="${o.i}" ${o.disabled ? 'disabled' : ''} title="${esc(c.n + ': ' + c.d)}">
      <div class="art">${c.fac ? G.emblem(D.FACTIONS.findIndex(f => f.id === c.fac), 34) : G.glyph(c.t)}</div>
      <span class="cp" data-v="${c.cp}">${c.cp}</span><span class="ct">${esc(c.fac ? 'Fazione' : c.t)}</span>
      <span class="ibtn" data-info="card:${id}" title="Dettagli">i</span>
      <div class="cn">${esc(c.n)}</div><div class="cd">${esc(c.d)}</div>
      ${o.price !== undefined ? `<div class="price">${o.price} scienza</div>` : o.i !== undefined && myTurn() ? '<span class="x" title="Scarta">scarta</span>' : ''}
    </button>`;
  }

  // ---------- finestra di dettaglio: navi, carte, carte speciali, potenziamenti ----------
  function infoPortStats() {
    const h = ui.sel && V.hexes[ui.sel];
    const cand = h && h.obj && h.obj.owner === V.you && h.obj.col ? [h] : Object.values(V.hexes).filter(x => x.obj && x.obj.owner === V.you && x.obj.col);
    let best = null;
    for (const x of cand) { const st = colSt(x.obj); if (!best || st.port > best.st.port) best = { h: x, st }; }
    return best;
  }
  function infoShip(sid) {
    const sd = D.SHIPS[sid], p = me(), col = myFac().color;
    const cls = sd.secret ? 'Arma segreta' : D.SHIP_CLS[D.shipCls(sid)];
    const bt = D.shipTime(sid, R.faction(p));
    const cost = R.shipCost(sid, p, p.totals ? p.totals.factories : 0);
    const ps = infoPortStats();
    const queued = Object.values(V.hexes).some(h => h.obj && h.obj.owner === V.you && h.obj.col && (h.obj.col.yard || []).some(x => x.ship === sid));
    const reqs = ps ? R.shipReqs(sid, ps.st, p, V.units.some(u => u.s === V.you && u.type === sid) || queued) : [];
    const RN = ['', 'I', 'II', 'III'];
    const feats = [];
    if (sd.gatk) feats.push(['colony', 'Forza d\'invasione', sd.gatk + (sd.sup ? ` · +${sd.sup} a ogni altra truppa` : '')]);
    if (sd.siege) feats.push(['nuke', 'Assedio', `danni ×${sd.siege} contro colonie, nidi e nativi`]);
    if (sd.orbit) feats.push(['atk', 'Appoggio dall\'orbita', `+${sd.orbit} alle battaglie di terra`]);
    if (sd.gdfn) feats.push(['def', 'Forza in difesa', `${sd.gdfn} quando presidia una tua colonia`]);
    if (sd.breach) feats.push(['nuke', 'Breccia', `annulla fino a ${sd.breach} punti di bunker e caserme`]);
    if (sd.gcls) feats.push(['zones', D.GCLS[sd.gcls], Object.entries(D.GTERR).filter(([, m]) => m[sd.gcls]).map(([t, m]) => `${D.PTYPES[t].n} ${m[sd.gcls] > 1 ? '+' : '−'}${Math.round(Math.abs(m[sd.gcls] - 1) * 100)}%`).join(', ')]);
    if (sd.conquer) feats.push(['atk', 'Nave da guerra', 'conquista il dominio dell\'orbita, necessario per sbarcare le truppe']);
    if (sd.colonizer) feats.push(['colony', 'Colonizzazione', sd.ark ? 'fonda una colonia già attrezzata' : 'fonda nuove colonie']);
    if (sd.mine) feats.push(['mine', 'Estrazione', `resa ×${sd.mine} dagli asteroidi`]);
    if (sd.nebula) feats.push(['en', 'Nebulose', 'raccoglie energia e scienza nelle nebulose']);
    if (sd.trade) feats.push(['cr', 'Commercio', `+${sd.trade} crediti a turno`]);
    if (sd.heal) feats.push(['hull', 'Riparazioni', `+${sd.heal} scafo a turno alle navi vicine`]);
    if (sd.yard) feats.push(['build', 'Cantiere mobile', 'un cantiere in più sulla colonia dove si trova']);
    if (sd.unique) feats.push(['star', 'Unica', 'una sola per giocatore']);
    const abil = (sd.abil || []).map(a => { const A = D.ABIL[a]; return `<div class="iab">${IC(a === 'annihilate' ? 'moon' : a === 'hyper' ? 'warp' : a)}<div><b>${esc(A.n)}</b><small>${A.self ? 'su di sé, raggio 3' : A.range > 50 ? 'tutta la galassia esplorata' : 'portata ' + A.range + ' esagoni'} · ricarica ${A.cd} turni</small><p>${esc(A.d)}</p></div></div>`; }).join('');
    return `<div class="ihead"><img class="ibig" src="${G.shipURL({ type: sid }, col)}" alt=""><div><small class="eyebrow">${esc(cls)}${sd.fac ? ' · ' + esc(D.FACTIONS.find(f => f.id === sd.fac).name) : ''}</small><h2>${esc(sd.n)}</h2><p>${esc(sd.d)}</p>
      <div class="itags"><span class="lvb l${sd.port || 1}">spazioporto ${RN[sd.port || 1]}</span>${sd.tech ? `<span class="lvb">${esc(D.TECHS[sd.tech].n)}</span>` : ''}${sd.req && sd.req.barracks ? `<span class="lvb">caserma ${RN[sd.req.barracks]}</span>` : ''}</div></div></div>
      <div class="stats istats">${stat('hull', 'Scafo', sd.hp)}${stat('atk', 'Attacco', sd.atk || 'nessuno')}${stat('def', 'Difesa', sd.def)}${stat('move', 'Movimento', sd.mp)}${stat('eye', 'Vista', sd.vis || 1)}${stat('hourglass', 'Turni di varo', bt)}${stat('star', 'Slot moduli', D.shipSlots(sid))}</div>
      ${feats.length ? `<h4>Caratteristiche</h4><div class="ifeat">${feats.map(([i, a, b]) => `<div>${IC(i)}<span><b>${esc(a)}</b><small>${esc(b)}</small></span></div>`).join('')}</div>` : ''}
      ${abil ? `<h4>Capacità speciali</h4>${abil}` : ''}
      <h4>Costo</h4><div class="icost">${Object.entries(cost).map(([k, v]) => `<span class="${(p.res[k] || 0) >= v ? '' : 'noc'}">${resIcon(k)}<b>${v}</b> ${esc(D.RES_NAME[k])}<small>hai ${Math.floor(p.res[k] || 0)}</small></span>`).join('')}</div>
      ${reqs.length ? `<h4>Requisiti${ps ? ' su ' + esc(ps.h.obj.name) : ''}</h4><ul class="reqs">${reqs.map(x => `<li class="${x.ok ? 'ok' : 'no'}">${IC(x.ok ? 'check' : 'x')}${esc(x.t)}</li>`).join('')}</ul>` : ''}`;
  }
  function infoCard(id) {
    const c = D.CARDS[id], p = me();
    const fac = c.fac ? D.FACTIONS.find(f => f.id === c.fac) : null;
    const inDeck = D.START_DECK.filter(x => x === id).length;
    const where = fac ? `Carta esclusiva di ${fac.name}` : inDeck ? `Mazzo iniziale (${inDeck} ${inDeck === 1 ? 'copia' : 'copie'})${D.MARKET_POOL.includes(id) ? ', si compra anche al mercato' : ''}` : 'Si compra al mercato';
    const have = (p.handCards || []).filter(x => x === id).length;
    return `<div class="ihead icardh"><div class="icardwrap">${cardHTML(id, {}).replace('<span class="ibtn"', '<span hidden class="ibtn"')}</div><div><small class="eyebrow">Carta · ${esc(fac ? 'Fazione' : c.t)}</small><h2>${esc(c.n)}</h2><p class="ibig-d">${esc(c.d)}</p></div></div>
      <div class="stats istats">${stat('star', 'Punti Comando', c.cp)}${c.price !== undefined ? stat('sci', 'Prezzo al mercato', c.price + ' scienza') : ''}${stat('fleet', 'In mano ora', have)}${stat('research', 'Dove si trova', esc(where))}</div>
      <p class="hint">Alcune carte agiscono sulla nave o sull'esagono selezionato: selezionali prima di giocare la carta.</p>`;
  }
  function infoSpecial(id) {
    const sp = D.SPECIALS[id], rr = D.RARITY[sp.rar];
    const slotTxt = { ship: 'Si installa su una nave, nei suoi slot per i moduli.', colony: 'Si installa su una colonia: un protocollo per colonia.', doctrine: `Vale per tutto l'impero: fino a ${D.DOCTRINE_SLOTS} dottrine attive.` }[sp.slot];
    const fx = Object.entries(sp.fx || {}).map(([k, v]) => `<span class="tag">${esc(k)} ${typeof v === 'number' && v > 0 ? '+' + v : v}</span>`).join('');
    return `<div class="ihead"><div class="ispw">${spCard(id).replace('<i class="ibtn"', '<i hidden class="ibtn"')}</div><div><small class="eyebrow" style="color:${rr.col}">${esc(D.SLOT_NAME[sp.slot])} · ${esc(rr.n)}</small><h2>${esc(sp.n)}</h2><p class="ibig-d">${esc(sp.d)}</p></div></div>
      <div class="stats istats">${stat('star', 'Rarità', `<span style="color:${rr.col}">${esc(rr.n)}</span> · probabilità ${rr.w}%`)}${stat('build', 'Dove si equipaggia', esc(slotTxt))}${sp.armed ? stat('atk', 'Limite', 'solo navi armate') : ''}</div>
      <p class="hint">Le carte speciali si trovano nei relitti, nelle rovine aliene, distruggendo i nidi o con il Laboratorio prototipi, e si equipaggiano dal pulsante «Speciali».</p>`;
  }
  function infoUpgrade(id) {
    const up = D.UPGRADES[id], p = me(), ok = (p.techs || []).includes(up.tech);
    return `<div class="ihead"><span class="ibigic">${IC(up.fx.atk || up.fx.gatk ? 'atk' : up.fx.def || up.fx.hull ? 'def' : up.fx.move ? 'move' : 'eye')}</span><div><small class="eyebrow">Potenziamento di nave · spazioporto</small><h2>${esc(up.n)}</h2><p class="ibig-d">${esc(up.d)}</p></div></div>
      <div class="stats istats">${stat('research', 'Ricerca richiesta', `${esc(D.TECHS[up.tech].n)} ${ok ? '✓' : '(da fare)'}`)}${stat('fleet', 'Navi', up.mech ? 'solo mech' : up.ground ? 'solo forze di terra' : up.armed ? 'solo navi armate' : 'tutte le navi')}</div>
      <h4>Costo</h4><div class="icost">${Object.entries(up.cost).map(([k, v]) => `<span class="${(p.res[k] || 0) >= v ? '' : 'noc'}">${resIcon(k)}<b>${v}</b> ${esc(D.RES_NAME[k])}<small>hai ${Math.floor(p.res[k] || 0)}</small></span>`).join('')}</div>
      <p class="hint">Si installa una sola volta per nave, quando la nave è ferma su una tua colonia con spazioporto.</p>`;
  }
  function openInfo(ref) {
    const [kind, id] = ref.split(':');
    const body = kind === 'ship' && D.SHIPS[id] ? infoShip(id) : kind === 'card' && D.CARDS[id] ? infoCard(id) : kind === 'sp' && D.SPECIALS[id] ? infoSpecial(id) : kind === 'up' && D.UPGRADES[id] ? infoUpgrade(id) : '';
    if (!body) return;
    $('#infoBox').innerHTML = `<button class="iclose" data-iclose aria-label="Chiudi">✕</button>` + body;
    $('#info').classList.remove('hidden');
  }
  const closeInfo = () => $('#info').classList.add('hidden');
  // fase di cattura: il clic su «i» non gioca la carta e non ordina la nave
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-info]');
    if (!t || t.closest('#infoBox')) return;
    e.preventDefault(); e.stopPropagation();
    openInfo(t.dataset.info);
  }, true);
  $('#info').addEventListener('click', e => { if (e.target.id === 'info' || e.target.closest('[data-iclose]')) closeInfo(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#info').classList.contains('hidden')) { e.stopImmediatePropagation(); closeInfo(); } }, true);


  const tutKey = () => 'dp-tut-' + (sess && sess.code);
  let tut = {};
  function loadTut() { try { tut = JSON.parse(localStorage.getItem(tutKey()) || '{}'); } catch (e) { tut = {}; } }
  function saveTut() { try { localStorage.setItem(tutKey(), JSON.stringify(tut)); } catch (e) { /* ignora */ } }
  function mark(k) { if (tut[k]) return; tut[k] = 1; saveTut(); }
  const STEPS = [
    { k: 'select', t: 'Seleziona una nave', h: 'Clicca il tuo pianeta capitale (bandierina del tuo colore). Cliccalo di nuovo per passare da una nave all\'altra.' },
    { k: 'move', t: 'Muovi una nave', h: 'Clic sinistro su una nave per selezionarla, poi clic destro su uno degli esagoni colorati con il puntino per muoverla (sul telefono: tocco lungo). Clic destro su un esagono lontano: la nave ci arriva da sola in più turni. Il clic sinistro non muove mai le navi.' },
    { k: 'card', t: 'Gioca una carta', h: 'Clicca una carta in basso. Il numero nel cerchio sono i Punti Comando che costa.' },
    { k: 'salvage', t: 'Recupera un relitto', h: 'Porta l\'esploratore su un relitto (rottame grigio) e premi «Recupera il relitto» qui nel pannello.' },
    { k: 'build', t: 'Costruisci un edificio', h: 'Clicca la capitale, poi «Apri la superficie». Clicca una zona esplorata e scegli un edificio: inizia con energia e metalli. Ogni edificio richiede qualche turno e ogni colonia ha un cantiere (di più con le fabbriche).' },
    { k: 'explore', t: 'Esplora la superficie', h: 'Nella superficie clicca una zona con il punto interrogativo e invia una spedizione (3 energia).' },
    { k: 'colony', t: 'Fonda una seconda colonia', h: 'Clicca la capitale finché è selezionata la Nave colonia: i mondi liberi si illuminano di verde e qui sotto compare l\'elenco dei più vicini. Portala sopra uno di essi e premi «Fonda colonia».' },
    { k: 'research', t: 'Sblocca una ricerca', h: 'Apri «Ricerca» in alto e spendi scienza per sbloccare nuovi edifici (per esempio Industria pesante). La scienza arriva da laboratori e relitti.' },
    { k: 'end', t: 'Chiudi il turno', h: 'Quando hai finito clicca «Fine turno». Gli avversari giocano, poi tocca agli alieni.' },
  ];
  function tutorialHTML() {
    if (tut.hidden || coachOn()) return '';
    const p = me();
    if (p.stats.salvage > 0) mark('salvage');
    if ((p.techs || []).length) mark('research');
    if (p.colonies >= 2) mark('colony');
    const done = STEPS.filter(x => tut[x.k]).length;
    if (done === STEPS.length) return '';
    const next = STEPS.find(x => !tut[x.k]);
    return `<section class="pc tut"><div class="tut-h"><h3>${G.icon('check')}<span>Primi passi</span></h3><span class="mini">${done}/${STEPS.length}</span><button class="small ghost" data-a="tuthide">Nascondi</button></div>
      <span class="bar"><i style="width:${done / STEPS.length * 100}%"></i></span>
      <p class="now-t">Adesso: ${esc(next.t)}</p><p class="desc">${esc(next.h)}</p>
      <details><summary>Tutti i passi</summary><ol>${STEPS.map(x => `<li class="${tut[x.k] ? 'ok' : x === next ? 'now' : ''}">${esc(x.t)}</li>`).join('')}</ol></details></section>`;
  }

  // ---------- pannello dettagli ----------
  const richBar = (k, v) => `<span>${esc(D.RES_NAME[k])}</span><span class="bar" style="--bc:${D.RES.find(r => r.k === k).c}"><i style="width:${(v / 3) * 100}%"></i></span><span>${['Scarsa', 'Normale', 'Ricca', 'Abbondante'][v]}</span>`;
  const hpBar = (hp, max, c) => `<span class="bar" style="--bc:${c || '#8fe07a'}"><i style="width:${Math.max(0, Math.min(100, (hp / max) * 100))}%"></i></span>`;

  // diplomazia lato client: tregue e alleanze proteggono
  function relC(t) {
    if (t === V.you) return 'self';
    if (t === null || t === undefined || t < 0) return 'neutral';
    const r = (V.dip || []).find(d => (d.a === V.you && d.b === t) || (d.b === V.you && d.a === t));
    return r ? r.st : 'neutral';
  }
  const foeC = t => t !== V.you && t !== null && t !== undefined && (t < 0 || !['truce', 'alliance'].includes(relC(t)));
  const allyC = t => t === V.you || relC(t) === 'alliance';
  function hostilesIn(h) {
    const out = [];
    for (const u of V.units) if (u.q === h.q && u.r === h.r && foeC(u.s)) out.push(u.type === 'alien' ? D.ALIENS[u.race].n : D.SHIPS[u.type].n + ' di ' + V.seats[u.s].name);
    if (h.obj && h.obj.kind === 'nest') out.push(h.obj.name);
    if (h.obj && h.obj.natives) out.push(h.obj.natives.n);
    if (h.obj && foeC(h.obj.owner) && h.obj.col) out.push('la colonia di ' + V.seats[h.obj.owner].name);
    return out;
  }

  // mondi dove si può fondare una colonia
  const isFreeWorld = h => h && h.fog !== 2 && h.obj && (h.obj.kind === 'planet' || h.obj.kind === 'moon') && (h.obj.owner === null || h.obj.owner === undefined) && !h.obj.natives;
  function colonyTargets(u) {
    return Object.values(V.hexes).filter(isFreeWorld).map(h => ({ h, d: dist(h, u) })).sort((a, b) => a.d - b.d);
  }
  function colonyHelp(su) {
    const list = colonyTargets(su).slice(0, 5);
    const here = V.hexes[key(su.q, su.r)];
    let html = `<section class="pc good"><h3>${G.icon('colony')}<span>Dove fondare una colonia</span></h3>`;
    if (isFreeWorld(here)) html += `<p class="desc">Sei sopra <b>${esc(here.obj.name)}</b>: premi «Fonda colonia» qui sopra.</p>`;
    else html += `<ol class="steps"><li>Scegli un mondo libero tra quelli cerchiati di verde sulla mappa (o qui sotto).</li><li>Clicca il mondo (o «Mostra» qui sotto) e poi «Invia qui la nave»: la nave ci arriva da sola, un tratto per turno.</li><li>Quando sei sopra il pianeta o satellite, premi «Fonda colonia».</li></ol>`;
    if (list.length) html += `<div class="rows">${list.map(({ h, d }) => `<div class="row static"><img src="${G.bodyURL(h.obj)}" alt=""><span><b>${esc(h.obj.name)}</b><small>${h.obj.kind === 'moon' ? 'Satellite' : 'Pianeta'} ${esc(D.PTYPES[h.obj.ptype].n.toLowerCase())} · ${d} esagoni · circa ${Math.max(1, Math.ceil(d / Math.max(1, D.SHIPS.colony.mp + D.mod(myFac(), 'move'))))} turni</small></span><button class="small" data-a="goto" data-k="${key(h.q, h.r)}">Mostra</button></div>`).join('')}</div>`;
    else html += `<p class="hint">Nessun mondo libero conosciuto: manda un esploratore a scoprirne altri.</p>`;
    html += `<p class="hint">I mondi con il cerchio arancione hanno nativi ostili: prima vanno sconfitti o pacificati.</p></section>`;
    return html;
  }

  // ---------- componenti del pannello ----------
  const IC = G.icon;
  const card = (title, icon, body, cls) => `<section class="pc ${cls || ''}"><h3>${IC(icon)}<span>${title}</span></h3>${body}</section>`;
  const stat = (icon, label, value, extra) => `<div class="st">${IC(icon)}<span><small>${label}</small><b>${value}</b>${extra || ''}</span></div>`;
  const btn = (a, label, icon, cls, attrs) => `<button class="pbtn ${cls || ''}" data-a="${a}" ${attrs || ''}>${icon ? IC(icon) : ''}<span>${label}</span></button>`;
  const resIcon = k => `<span class="ri" style="color:${D.RES.find(r => r.k === k).c}">${IC(k)}</span>`;
  const pips = v => `<span class="pips3">${[1, 2, 3].map(i => `<i class="${i <= v ? 'on' : ''}"></i>`).join('')}</span>`;
  const unitName = u => (u.type === 'alien' ? D.ALIENS[u.race].n : D.SHIPS[u.type].n);
  const unitCol = u => (u.type === 'alien' ? D.ALIENS[u.race].col : facColor(u.s));
  const placeName = (q, r) => { const h = V.hexes[key(q, r)]; return h && h.obj && h.obj.name ? h.obj.name : `settore ${q}, ${r}`; };

  function renderPanel() {
    const el = $('#panel');
    const su = ui.selUnit && unitById(ui.selUnit);
    // la selezione viene prima; la guida dei primi passi subito dopo
    let html = su ? unitCard(su) + tutorialHTML() : tutorialHTML();
    const h = ui.sel && V.hexes[ui.sel];
    if (!h) html += overviewHTML();
    else if (h.fog === 2) html += card('Settore inesplorato', 'eye', `<p class="desc">Nessun dato su questo settore. Manda un esploratore o usa la carta «Scansione profonda» per scoprire cosa contiene.</p>`);
    else html += hexDetails(h, su);
    el.innerHTML = html;
    el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => panelAction(b.dataset.a, b.dataset));
  }

  const squadHere = su => (su && su.sq ? V.units.filter(x => x.s === su.s && x.sq === su.sq && x.q === su.q && x.r === su.r) : su ? [su] : []);
  const squadImgCache = new Map();
  function squadURL(tk, col) {
    const lineup = [...tk].sort((a, b) => b.atk - a.atk || b.max - a.max).slice(0, 3);
    const k = lineup.map(u => u.type).join() + col;
    if (!squadImgCache.has(k)) {
      const c = document.createElement('canvas'); c.width = c.height = 192;
      const x = c.getContext('2d'); x.scale(2, 2);
      const g = x.createRadialGradient(48, 48, 4, 48, 48, 46); g.addColorStop(0, '#26314a'); g.addColorStop(1, '#101727');
      x.fillStyle = g; G.hexPath(x, 48, 48, 45); x.fill();
      x.strokeStyle = col; x.lineWidth = 2.5; G.hexPath(x, 48, 48, 45); x.stroke();
      x.strokeStyle = G.alpha(col, 0.4); x.lineWidth = 1; G.hexPath(x, 48, 48, 38); x.stroke();
      const pos = [[48, 34, 19], [28, 60, 15], [68, 60, 15]];
      lineup.forEach((u, i) => G.drawShip(x, pos[i][0], pos[i][1], pos[i][2], u, col, 0));
      squadImgCache.set(k, c.toDataURL());
    }
    return squadImgCache.get(k);
  }
  function squadHero(grp) {
    const lead = grp[0], col = facColor(lead.s);
    const counts = {};
    grp.forEach(u => { counts[u.type] = (counts[u.type] || 0) + 1; });
    const comp = Object.entries(counts).map(([t, n]) => `${n} ${D.SHIPS[t].n.toLowerCase()}`).join(', ');
    const hp = grp.reduce((a, u) => a + u.hp, 0), mx = grp.reduce((a, u) => a + u.max, 0);
    const armed = grp.filter(u => u.atk > 0), ready = armed.filter(u => !u.attacked);
    const mp = Math.min(...grp.map(u => u.mp)), mpm = Math.min(...grp.map(mpMax));
    return `<div class="hero"><img src="${squadURL(grp, col)}" alt=""><div><small class="eyebrow">Squadra selezionata</small><h2>Squadra ${lead.sq} · ${grp.length} navi</h2><p class="kind">${esc(comp)}. Si muove e attacca come un'unica flotta.</p></div></div>
      <div class="stats">
        ${stat('hull', 'Scafo totale', `${hp}/${mx}`, `<span class="bar"><i style="width:${Math.min(100, hp / mx * 100)}%;background:${hp / mx > 0.5 ? 'var(--good)' : '#ffc23d'}"></i></span>`)}
        ${stat('move', 'Movimento', `${mp} / ${mpm}`)}
        ${stat('atk', 'Potenza di fuoco', armed.length ? `${ready.length} tir${ready.length === 1 ? 'o' : 'i'} · attacco ${armed.reduce((a, u) => a + u.atk, 0)}` : 'nessuna')}
        ${stat('eye', 'Posizione', esc(placeName(lead.q, lead.r)))}
      </div>${(() => {
        const slow = grp.filter(u => u.mp <= 0), fast = grp.filter(u => u.mp > 0);
        if (!myTurn() || !slow.length || !fast.length) return '';
        return `<p class="hint warn">La squadra si muove alla velocità della nave più lenta: ${esc(slow.map(u => D.SHIPS[u.type].n).join(', '))} ${slow.length === 1 ? 'è ferma' : 'sono ferme'} e ${slow.length === 1 ? 'blocca' : 'bloccano'} le altre.</p><div class="actions">${btn('dropslow', `Lascia indietro ${slow.length === 1 ? 'la nave ferma' : 'le ' + slow.length + ' navi ferme'}`, 'move', 'primary')}</div>`;
      })()}`;
  }

  function unitCard(su) {
    const sd = D.SHIPS[su.type];
    const here = V.hexes[key(su.q, su.r)];
    const acts = [];
    if (myTurn()) {
      if (sd.colonizer && here.obj && (here.obj.kind === 'planet' || here.obj.kind === 'moon') && here.obj.owner === null)
        acts.push(btn('colonize', `Fonda colonia su ${esc(here.obj.name)}`, 'colony', 'primary big', here.obj.natives ? 'disabled title="Nativi ostili presenti"' : ''));
      if (here.obj && here.obj.kind === 'wreck' && !su.acted) acts.push(btn('salvage', 'Recupera il relitto', 'salvage', 'primary'));
    }
    const grp = squadHere(su);
    let html = grp.length > 1 ? squadHero(grp) : `<div class="hero"><img src="${G.shipURL(su, facColor(su.s))}" alt=""><div><small class="eyebrow">Nave selezionata</small><h2>${esc(sd.n)}</h2><p class="kind">${esc(sd.d)}</p></div></div>
      <div class="stats">
        ${stat('hull', 'Scafo', `${su.hp}/${su.max}`, `<span class="bar"><i style="width:${Math.min(100, su.hp / su.max * 100)}%;background:${su.hp / su.max > 0.5 ? 'var(--good)' : '#ffc23d'}"></i></span>`)}
        ${stat('move', 'Movimento', `${su.mp} / ${mpMax(su)}`)}
        ${stat('atk', 'Attacco', su.atk ? su.atk + (su.attacked ? ' (usato)' : '') : 'nessuno')}
        ${isTroop(su) ? stat('colony', 'Forza a terra', `${sd.gatk + (su.vet || 0) + (su.up || []).reduce((t, m) => t + (D.UPGRADES[m].fx.gatk || 0), 0)}${sd.gdfn ? ` · ${sd.gdfn} in difesa` : ''}${su.vet ? ' ' + '★'.repeat(su.vet) : ''}`) : ''}
        ${stat('eye', 'Posizione', esc(placeName(su.q, su.r)))}
      </div>
      ${(su.mods || []).length ? `<h4>Moduli installati ${su.mods.length}/${D.shipSlots(su.type)}</h4><div class="tags">${su.mods.map(m => `<span class="tag ilink" data-info="sp:${m}" style="border-color:${D.RARITY[D.SPECIALS[m].rar].col}">${esc(D.SPECIALS[m].n)}</span>`).join('')}</div>` : `<p class="hint">Slot moduli liberi: ${D.shipSlots(su.type)}. Equipaggiali da «Speciali».</p>`}
      ${(su.up || []).length ? `<h4>Potenziamenti</h4><div class="tags">${su.up.map(m => `<span class="tag up ilink" data-info="up:${m}">${esc(D.UPGRADES[m].n)}</span>`).join('')}</div>` : ''}`;
    html += `<div class="actions">${acts.join('')}<button class="pbtn ghost" data-a="deselect">${IC('x')}<span>Deseleziona</span></button></div>`;
    if (su.dest) {
      const dk = key(su.dest.q, su.dest.r), tt = turnsTo(su, dk);
      html += `<div class="note">${IC('route')}<span>In viaggio verso <b>${esc(placeName(su.dest.q, su.dest.r))}</b>${tt !== null ? `, arrivo ${tt <= 1 ? 'in questo turno' : 'tra ' + tt + ' turni'}` : ''}. Prosegue da sola a ogni turno.</span>${myTurn() ? '<button class="small" data-a="unroute">Annulla</button>' : ''}</div>`;
    }
    const tgtK = ui.sel;
    if (myTurn() && (su.mods || []).includes('jump') && !su.jumped && tgtK && tgtK !== key(su.q, su.r) && V.hexes[tgtK].fog !== 2 && dist(su, V.hexes[tgtK]) <= 6)
      html += `<div class="actions">${btn('jump', 'Salto quantico nell\'esagono selezionato', 'next', 'big')}</div>`;
    if (myTurn() && tgtK && tgtK !== key(su.q, su.r) && !(ui.reach && ui.reach.has(tgtK)) && !(su.dest && tgtK === key(su.dest.q, su.dest.r))) {
      const tt = turnsTo(su, tgtK);
      html += tt === null ? `<div class="note warn">${IC('info')}<span>Nessun percorso verso l'esagono selezionato.</span></div>`
        : `<div class="actions">${btn('route', `Invia qui ${grp.length > 1 ? 'la squadra' : 'la nave'} · ${tt} turn${tt === 1 ? 'o' : 'i'}`, 'route', 'primary big')}</div>`;
    } else if (myTurn() && su.mp > 0 && !su.dest) {
      html += `<p class="hint">${grp.length > 1 ? 'Clic destro (o tocco lungo) su un esagono colorato per muovere subito tutta la squadra (alla velocità della nave più lenta), su un nemico vicino per attaccare, su un esagono lontano per una rotta comune. Clic su uno spazio vuoto o Esc per deselezionare.' : 'Clic destro (o tocco lungo) su un esagono colorato per muoverla subito, su un nemico vicino per attaccare, su un esagono lontano per impostare una rotta. Clic su uno spazio vuoto o Esc per deselezionare.'}</p>`;
    }
    html = `<section class="pc sel">${html}</section>`;
    html += invadeCard(su, here) + abilityCard(su) + nebulaCard(su, here) + miningCard(su, here) + squadCard(su, here) + shipyardCard(su, here);
    if (sd.colonizer) html += colonyHelp(su);
    return html;
  }

  function miningCard(su, here) {
    const o = here.obj;
    if (!o || o.kind !== 'asteroids') return '';
    const y = D.mineYield(su, o), res = o.res || { met: 0, rare: 0 }, mx = o.resMax || res;
    const turnsLeft = y.met > 0 ? Math.ceil(res.met / y.met) : 0;
    const resBar = `<div class="mres"><span>Riserva del campo</span><span class="bar"><i style="width:${Math.max(0, res.met / mx.met * 100)}%;background:#c9a46a"></i></span><b>${res.met} metalli · ${res.rare} terre rare</b></div>`;
    const yieldTxt = `+${y.met} metalli${y.rare ? ` e +${y.rare} terre rare` : ''} a turno`;
    if (su.mining) {
      return card('Estrazione in corso', 'mine', `<div class="mining-live"><div class="mprog"><i></i></div><p><b>${esc(D.SHIPS[su.type].n)}</b> sta estraendo da <b>${esc(o.name)}</b>: ${yieldTxt}. Il carico arriva all'inizio di ogni tuo turno.</p></div>
        ${resBar}<p class="hint">Continua da sola finché il campo non si esaurisce (circa ${turnsLeft} turn${turnsLeft === 1 ? 'o' : 'i'})${su.mined ? `; finora ha estratto ${su.mined} metalli` : ''}. Se la muovi o le dai una rotta, l'estrazione si ferma.</p>
        ${myTurn() ? `<div class="actions">${btn('minestop', 'Interrompi l\'estrazione', 'x')}</div>` : ''}`, 'mining');
    }
    return card('Campo di asteroidi', 'mine', `<p class="desc">Questa nave può estrarre ${yieldTxt}${D.SHIPS[su.type].mine ? '' : ' (un cargo minerario rende molto di più e trova anche terre rare)'}.</p>${resBar}
      <p class="hint">In modalità estrazione la nave resta impegnata per tutto il turno e poi continua da sola nei turni successivi, finché non le dai un altro ordine o il campo si esaurisce (circa ${turnsLeft} turni).</p>
      ${myTurn() ? `<div class="actions">${btn('mine', 'Avvia l\'estrazione', 'mine', 'primary big', su.acted ? 'disabled title="La nave ha già agito in questo turno"' : '')}</div>` : ''}`, 'mining');
  }
  function squadCard(su, here) {
    const mates = V.units.filter(x => x.s === V.you && x.q === su.q && x.r === su.r && x.id !== su.id);
    if (su.sq) {
      const mem = V.units.filter(x => x.s === V.you && x.sq === su.sq);
      const rows = mem.map(x => `<button class="row ${x.id === su.id ? 'cur' : ''}" data-a="focus" data-id="${x.id}"><img src="${G.shipURL(x, facColor(x.s))}" alt=""><span><b>${esc(D.SHIPS[x.type].n)}</b><small>${esc(placeName(x.q, x.r))} · scafo ${x.hp}/${x.max} · attacco ${x.atk} · mov. ${x.mp}</small></span></button>`).join('');
      const armed = mem.filter(x => x.atk > 0).length;
      return card(`Squadra ${su.sq} · ${mem.length} navi`, 'fleet', `<div class="rows">${rows}</div>
        <p class="hint">Sulla mappa la squadra è un unico segnalino esagonale con il numero di navi. Si muove tutta insieme, alla velocità della più lenta, e segue la stessa rotta. In attacco spara ogni nave armata (${armed}), ognuna con il proprio dado; il contrattacco colpisce la nave più robusta.</p>
        ${myTurn() ? `<div class="actions two">${btn('sqleave', 'Lascia la squadra', 'x')}${btn('sqdisband', 'Sciogli la squadra', 'x')}</div>` : ''}`, 'squad');
    }
    if (!mates.length || !myTurn()) return '';
    return card('Squadra d\'attacco', 'fleet', `<p class="hint">In questo settore ci sono altre ${mates.length} tue navi. Riuniscile in una squadra: diventano un solo segnalino, si muovono insieme e in attacco sparano tutte, ognuna con il proprio dado.</p>
      <div class="actions">${btn('sqform', `Forma una squadra con ${mates.length + 1} navi`, 'fleet', 'primary')}</div>`, 'squad');
  }
  function shipyardCard(su, here) {
    const o = here.obj;
    if (!o || o.owner !== V.you || !o.col || !o.tiles || !R.colonyStats(o, myFac()).port) return '';
    const p = me(), techs = p.techs || [];
    let body = '';
    if (su.hp < su.max) {
      const cost = D.repairCost(su), ok = R.canAfford(p.res, cost);
      body += `<div class="yrow"><span>${IC('hull')}</span><span><b>Riparazione completa</b><small>scafo ${su.hp} → ${su.max} · ${esc(R.costText(cost))}</small></span><button class="small primary" data-a="repair" ${ok && myTurn() ? '' : 'disabled'}>Ripara</button></div>`;
    } else body += `<p class="hint">Scafo integro: niente da riparare.</p>`;
    body += '<h4>Potenziamenti</h4>';
    for (const [id, up] of Object.entries(D.UPGRADES)) {
      if (up.ground && !D.canUpgrade(su, id)) continue;
      const have = (su.up || []).includes(id), unlocked = techs.includes(up.tech), armedOk = !up.armed || su.atk > 0;
      const ok = unlocked && armedOk && !have && R.canAfford(p.res, up.cost);
      const status = have ? '<span class="tag up">installato</span>' : !unlocked ? `<span class="lock">richiede «${esc(D.TECHS[up.tech].n)}»</span>` : !armedOk ? '<span class="lock">solo navi armate</span>' : `<button class="small" data-a="upgrade" data-up="${id}" ${ok && myTurn() ? '' : 'disabled'}>Installa</button>`;
      body += `<div class="yrow ${have ? 'have' : !unlocked ? 'locked' : ''}"><span>${IC(up.fx.atk || up.fx.gatk ? 'atk' : up.fx.def || up.fx.hull ? 'def' : up.fx.move ? 'move' : 'eye')}</span><span><b class="ilink" data-info="up:${id}">${esc(up.n)}</b><small>${esc(up.d)} · ${esc(R.costText(up.cost))}</small></span><span class="ibtn" data-info="up:${id}" title="Dettagli">i</span>${status}</div>`;
    }
    return card(`Spazioporto di ${esc(o.name)}`, 'build', body, 'yard');
  }

  // spazioporto: navi divise per classe, con i requisiti di livello
  function portCard(o, st) {
    const p = me(), col = myFac().color;
    const groups = { war: [], civ: [], ind: [], ground: [], super: [] };
    for (const sid of Object.keys(D.SHIPS)) if (!D.SHIPS[sid].fac || D.SHIPS[sid].fac === myFac().id) groups[D.shipCls(sid)].push(sid);
    const row = sid => {
      const sd = D.SHIPS[sid], cost = R.shipCost(sid, p, p.totals.factories);
      const queued = Object.values(V.hexes).some(h => h.obj && h.obj.owner === V.you && h.obj.col && (h.obj.col.yard || []).some(x => x.ship === sid));
      const reqs = R.shipReqs(sid, st, p, V.units.some(u => u.s === V.you && u.type === sid) || queued);
      const qfull = (o.col.yard || []).length >= D.SHIP_QUEUE;
      const reqOk = reqs.every(x => x.ok), afford = R.canAfford(p.res, cost), ok = myTurn() && reqOk && afford && !qfull;
      const bt = D.shipTime(sid, R.faction(p));
      const lvl = sd.port || 1;
      const stats = `<span class="shst">${IC('hull')}${sd.hp}</span><span class="shst">${IC('atk')}${sd.atk}</span><span class="shst">${IC('def')}${sd.def}</span><span class="shst">${IC('move')}${sd.mp}</span>${sd.gatk ? `<span class="shst gk" title="Forza d'invasione">${IC('colony')}${sd.gatk}${sd.sup ? ' +' + sd.sup : ''}</span>` : ''}<span class="shst bt" title="Turni di costruzione">${IC('hourglass')}${bt}</span>`;
      const miss = reqs.filter(x => !x.ok);
      return `<div class="shrow ${reqOk ? '' : 'locked'} ${sd.super || sd.secret ? 'super' : ''}"><img class="ilink" data-info="ship:${sid}" src="${G.shipURL({ type: sid }, col)}" alt=""><div class="shb"><div class="shh"><b class="ilink" data-info="ship:${sid}">${esc(sd.n)}</b><span class="ibtn" data-info="ship:${sid}" title="Dettagli">i</span><span class="lvb l${lvl}">porto ${ROMAN[lvl]}</span>${sd.secret ? '<span class="lvb uq">arma segreta</span>' : sd.unique ? '<span class="lvb uq">unica</span>' : ''}</div><div class="shs">${stats}</div><small>${esc(sd.d)}</small>
        ${sd.super || sd.secret ? `<ul class="reqs">${reqs.map(x => `<li class="${x.ok ? 'ok' : 'no'}">${IC(x.ok ? 'check' : 'x')}${esc(x.t)}</li>`).join('')}</ul>` : miss.length ? `<small class="noc">Serve: ${esc(miss.map(x => x.t).join(', '))}</small>` : ''}
        <small class="cost ${afford ? '' : 'noc'}">${esc(R.costText(cost))}</small></div><button class="small ${ok ? 'primary' : ''}" data-a="ship" data-ship="${sid}" ${ok ? '' : 'disabled'}>Ordina<small>${bt} turn${bt === 1 ? 'o' : 'i'}</small></button></div>`;
    };
    const docks = D.DOCKS[Math.min(3, st.port)];
    const yq = o.col.yard || [];
    const hk = Object.keys(V.hexes).find(k => V.hexes[k].obj === o);
    const qHTML = `<div class="yq"><div class="yqh">${IC('build')}<b>Cantiere navale</b><span>${docks} scal${docks === 1 ? 'o' : 'i'} di varo · ${yq.length}/${D.SHIP_QUEUE} ordini</span></div>${yq.length ? yq.map((x, i) => { const on = i < docks, pct = Math.round((x.tot - x.left) / x.tot * 100); return `<div class="yqr ${on ? '' : 'wait'}"><img src="${G.shipURL({ type: x.ship }, col)}" alt=""><div><b>${esc(D.SHIPS[x.ship].n)}</b><span class="bar"><i style="width:${Math.max(6, pct)}%"></i></span><small>${on ? (x.left === 1 ? 'Varo al tuo prossimo turno' : `Mancano ${x.left} turni su ${x.tot}`) : 'In attesa di uno scalo libero'}</small></div>${myTurn() ? `<button class="small ghost" data-a="cancelship" data-i="${i}" data-k="${hk}" title="Annulla e rimborsa">${IC('x')}</button>` : ''}</div>`; }).join('') : '<p class="hint">Nessuna nave in costruzione. Ogni nave richiede da 1 a 8 turni; lo spazioporto di livello II e III ha più scali che lavorano in parallelo.</p>'}</div>`;
    const lvTxt = st.port >= 3 ? 'Livello III: tutte le navi disponibili.' : `Livello ${ROMAN[st.port]}: potenzia lo spazioporto dalla superficie per sbloccare nuove navi.`;
    return card(`Spazioporto · livello ${ROMAN[st.port]}`, 'fleet', `<p class="hint">${lvTxt}</p>` + qHTML + ['war', 'civ', 'ind', 'ground', 'super'].map(k => `<h4 class="shcat">${esc(D.SHIP_CLS[k])}</h4><div class="shlist">${groups[k].map(row).join('')}</div>`).join(''), 'port');
  }
  // capacità speciali della super nave
  function abilityCard(su) {
    const sd = D.SHIPS[su.type];
    if (!(sd.abil || []).length) return '';
    const ready = ab => !su.cd || !su.cd[ab] || V.turn >= su.cd[ab];
    const inRange = (h, r) => dist(su, h) <= r && h.fog !== 2;
    let body = '';
    for (const ab of sd.abil) {
      const A = D.ABIL[ab], rd = ready(ab);
      let tg = [];
      if (ab === 'annihilate') tg = Object.values(V.hexes).filter(h => h.obj && h.obj.kind === 'moon' && h.obj.owner !== V.you && inRange(h, A.range) && !(h.obj.owner !== null && h.obj.owner !== undefined && V.players[h.obj.owner] && V.players[h.obj.owner].capital === key(h.q, h.r)));
      if (ab === 'nuke') tg = Object.values(V.hexes).filter(h => h.obj && inRange(h, A.range) && (h.obj.kind === 'nest' || ((h.obj.kind === 'planet' || h.obj.kind === 'moon') && (h.obj.natives || (h.obj.col && foeC(h.obj.owner))))));
      const foeAt = h => V.units.some(x => x.q === h.q && x.r === h.r && foeC(x.s));
      const foeCol = h => h.obj && (h.obj.kind === 'planet' || h.obj.kind === 'moon') && h.obj.col && foeC(h.obj.owner);
      if (ab === 'rain' || ab === 'tsar' || ab === 'lance') tg = Object.values(V.hexes).filter(h => inRange(h, A.range) && (foeAt(h) || foeCol(h) || (h.obj && (h.obj.kind === 'nest' || h.obj.natives))));
      let acts = '';
      if (A.self) {
        acts = `<button class="small primary" data-a="abil" data-ab="${ab}" data-k="${key(su.q, su.r)}" ${rd && myTurn() ? '' : 'disabled'}>Attiva qui</button>`;
      } else if (ab === 'hyper') {
        const k = ui.sel, h = k && V.hexes[k];
        const okh = h && k !== key(su.q, su.r) && h.fog !== 2 && !(h.obj && (h.obj.kind === 'star' || h.obj.kind === 'nest')) && !V.units.some(x => x.q === h.q && x.r === h.r && x.s !== V.you);
        acts = okh ? `<button class="small primary" data-a="abil" data-ab="hyper" data-k="${k}" ${rd && myTurn() ? '' : 'disabled'}>Salta in ${esc(placeName(h.q, h.r))}</button>` : '<small class="hint">Seleziona sulla mappa un settore esplorato e libero.</small>';
      } else {
        acts = tg.length ? tg.slice(0, 8).map(h => `<button class="small danger" data-a="abil" data-ab="${ab}" data-k="${key(h.q, h.r)}" ${rd && !su.attacked && myTurn() ? '' : 'disabled'}>${esc(placeName(h.q, h.r))} · ${dist(su, h)} es.</button>`).join('') : `<small class="hint">Nessun bersaglio entro ${A.range} esagoni.</small>`;
      }
      body += `<div class="abil ${rd ? '' : 'cd'}"><div class="abh">${IC(ab === 'hyper' ? 'warp' : ab === 'annihilate' ? 'moon' : ab)}<b>${esc(A.n)}</b><span class="lvb ${rd ? 'ok' : ''}">${rd ? 'pronto' : 'pronto al turno ' + su.cd[ab]}</span></div><small>${esc(A.d)} Ricarica: ${A.cd} turni.</small><div class="abacts">${acts}</div></div>`;
    }
    return card(sd.secret ? 'Arma segreta' : 'Armi e motori della super nave', sd.secret ? sd.abil[0] : 'nuke', body, 'super');
  }
  // ---------- guerra di terra ----------
  const isTroop = x => !!D.SHIPS[x.type] && !!D.SHIPS[x.type].gatk;
  const troopRow = (x, ptype, def, extra) => `<div class="trow2"><img src="${G.shipURL(x, myFac().color)}" alt=""><span>${esc(D.SHIPS[x.type].n)}${x.vet ? ` <em class="vet" title="Veterani: +${x.vet} forza">${'★'.repeat(x.vet)}</em>` : ''}<small>${esc(D.GCLS[D.SHIPS[x.type].gcls])} · ${x.hp}/${x.max}</small></span><b title="Forza su questo pianeta">${R.troopForce(x, ptype, def)}</b>${extra || ''}</div>`;
  const ctlBar = (ctl, mine) => `<div class="ctl ${mine ? 'mine' : 'foe'}"><i style="width:${ctl}%"></i><b>${ctl}% del pianeta ${mine ? 'sotto il tuo controllo' : 'in mano nemica'}</b></div>`;
  const terrNote = ptype => {
    const t = Object.entries(D.GTERR[ptype] || {}).map(([k, v]) => `${D.GCLS[k]} ${v > 1 ? '+' : '−'}${Math.round(Math.abs(v - 1) * 100)}%`);
    return t.length ? `<p class="hint">Terreno ${esc(D.PTYPES[ptype].n.toLowerCase())}: ${t.join(', ')}.</p>` : '';
  };
  const orbitMine = k => V.units.filter(x => x.s === V.you && key(x.q, x.r) === k && x.atk > 0 && !isTroop(x));
  // passi per conquistare una colonia nemica, con lo stato di ognuno
  function conquestCard(h, o) {
    const k = key(h.q, h.r), I = o.intel, orb = orbitMine(k).filter(x => D.SHIPS[x.type].conquer);
    const foes = V.units.filter(x => key(x.q, x.r) === k && foeC(x.s)).length;
    const max = I ? I.maxhp : null, lim = I ? Math.floor(max * D.LAND_HP) : null;
    const troops = V.units.filter(x => x.s === V.you && key(x.q, x.r) === k && isTroop(x)).length;
    const li = (ok, t) => `<li class="${ok ? 'ok' : 'no'}">${IC(ok ? 'check' : 'x')}${t}</li>`;
    const steps = foeC(o.owner) ? `<h4>Per conquistarla</h4><ul class="reqs">
      ${li(!foes && orb.length, foes ? `Dominio dell'orbita: elimina ${foes === 1 ? 'la nave nemica' : `le ${foes} navi nemiche`} sopra il pianeta` : 'Dominio dell\'orbita: una tua nave da guerra sopra il pianeta')}
      ${li(I && o.col.hp <= lim, `Difese abbattute: integrità ${I ? `a ${lim} o meno (ora ${o.col.hp})` : 'dimezzata'}`)}
      ${li(troops, 'Truppe da sbarco nell\'orbita del pianeta')}
      ${li(false, 'Controllo del pianeta al 100% nella battaglia di terra')}</ul>
      <p class="hint">Le navi da sole non conquistano: abbattono la flotta e le difese, poi servono le truppe.</p>` : '';
    return card('Colonia straniera', 'def', `<div class="stats">${stat('build', 'Edifici', o.nBuild || 0)}${stat('def', 'Integrità', `${o.col ? o.col.hp : '?'}${max ? '/' + max : ''}`)}${I ? stat('colony', 'Guarnigione stimata', I.gar) + stat('fleet', 'Truppe di presidio', I.troops) : ''}</div>${terrNote(o.ptype)}${steps}`);
  }
  // battaglia in corso su un pianeta (vista dall'invasore o dal difensore)
  function battleCard(h, o) {
    const inv = o.col && o.col.inv;
    if (!inv) return '';
    const k = key(h.q, h.r), att = inv.s === V.you, name = esc(V.seats[inv.s].name);
    if (!att && o.owner !== V.you) return card('Battaglia di terra', 'atk', `<p class="desc">Le truppe di ${name} controllano il ${inv.ctl}% del pianeta.</p>`, 'bad');
    const orbit = V.units.some(x => key(x.q, x.r) === k && x.s === inv.s && x.atk > 0 && D.SHIPS[x.type].conquer);
    if (!att) return card('Il pianeta è sotto invasione', 'atk', `${ctlBar(inv.ctl, false)}<p class="desc">Le truppe di ${name} combattono in superficie: a ogni loro turno si tira un nuovo round. Al 100% perdi la colonia; intanto le zone occupate non producono e l'integrità non si ripara.</p>
      <p class="hint">Come reagire: ${orbit ? 'distruggi le navi nemiche in orbita, così gli invasori perdono il 30% della forza, si logorano e non possono completare la conquista' : 'gli invasori hanno perso l\'orbita, resisti'}. Con una caserma puoi arruolare fanteria a ogni turno.</p>`, 'bad');
    const troops = inv.troops || [], I = o.intel;
    const parts = R.troopParts(troops, o.ptype), sup = R.orbitSupport(orbitMine(k));
    const force = Math.round((R.sumParts(parts) + sup) * (orbit ? 1 : D.SUPPLY_CUT));
    const f = I && orbit ? R.groundForecast(troops, o.ptype, sup, I, { ctl: inv.ctl, stance: inv.stance, chrono: (o.col.mods || []).includes('chrono') }) : null;
    return card('Battaglia di terra', 'atk', `${ctlBar(inv.ctl, true)}
      <div class="invsum"><div><label>La tua forza</label><b>${force}</b><small>${troops.length} unità${sup ? ` + ${sup} dall'orbita` : ''}</small></div><div class="invvs">contro</div><div><label>Guarnigione</label><b>${I ? I.gar : '?'}</b><small>${I ? 'stima dei ricognitori' : 'fuori dal raggio visivo'}</small></div></div>
      ${orbit ? '' : `<p class="note warn">${IC('atk')}<span>Hai perso il dominio dell'orbita: truppe al 70% della forza, logoramento, niente conquista.</span></p>`}
      ${f && inv.stance !== 'dig' ? `<p class="note">${IC('info')}<span>${f.win ? `Con questo ordine la conquista è prevista in circa ${f.turns} turn${f.turns === 1 ? 'o' : 'i'}.` : 'Con questo ordine le truppe rischiano di non farcela: manda rinforzi o trincerati.'}</span></p>` : ''}
      ${troops.map(x => troopRow(x, o.ptype)).join('')}${terrNote(o.ptype)}
      <h4>Ordine alle truppe</h4><div class="stances">${Object.entries(D.STANCES).map(([id, S]) => `<button class="small ${inv.stance === id ? 'primary' : ''}" data-a="stance" data-k="${k}" data-st="${id}" title="${esc(S.d)}" ${myTurn() ? '' : 'disabled'}>${esc(S.n)}</button>`).join('')}</div><p class="hint">${esc(D.STANCES[inv.stance].d)} Il prossimo round si combatte all'inizio del tuo turno.</p>
      ${myTurn() ? `<div class="actions">${btn('withdraw', 'Ritira le truppe in orbita', 'x', 'ghost', `data-k="${k}" ${orbit ? '' : 'disabled title="Serve il dominio dell\'orbita"'}`)}</div>` : ''}`, 'inv');
  }
  // truppe di presidio di una propria colonia
  function garrisonCard(h, o, st) {
    const k = key(h.q, h.r), list = o.col.troops || [], cap = D.GARRISON_SLOTS + (st.blv.barracks || 0), bar = !!st.blv.barracks;
    const p = me(), ok = myTurn() && bar && o.col.levy !== V.turn && list.length < cap && R.canAfford(p.res, D.LEVY_COST);
    const why = !bar ? 'Serve una caserma attiva' : o.col.levy === V.turn ? 'Leva già fatta in questo turno' : list.length >= cap ? 'Presidio al completo' : R.costText(D.LEVY_COST);
    const waiting = V.units.filter(x => x.s === V.you && key(x.q, x.r) === k && isTroop(x) && !x.acted);
    return card(`Presidio di terra ${list.length}/${cap}`, 'colony', `
      ${list.map((x, i) => troopRow(x, o.ptype, true, myTurn() && !o.col.inv ? `<button class="small ghost" data-a="embark" data-k="${k}" data-i="${i}">Imbarca</button>` : '')).join('') || '<p class="hint">Nessuna truppa: in caso di sbarco combatte solo la milizia dei coloni.</p>'}
      ${myTurn() ? `<div class="actions">${waiting.length && list.length < cap ? btn('garrison', `Schiera ${esc(D.SHIPS[waiting[0].type].n)}`, 'colony', 'primary', `data-id="${waiting[0].id}"`) : ''}${btn('levy', 'Leva di fanteria', 'fleet', '', `data-k="${k}" ${ok ? '' : 'disabled'}`)}</div>` : ''}
      <p class="hint">Leva di fanteria: ${esc(why.replace(/^./, c => c.toLowerCase()))}. Il presidio difende dagli sbarchi e recupera 2 punti a turno.</p>`, 'garr');
  }
  // sbarco: le truppe in orbita scendono sul pianeta
  function invadeCard(su, here) {
    const o = here.obj;
    if (!isTroop(su) || !o || !(o.kind === 'planet' || o.kind === 'moon')) return '';
    const enemyCol = o.col && foeC(o.owner);
    if (!enemyCol && !o.natives) return '';
    const k = key(su.q, su.r);
    const troops = V.units.filter(x => x.s === V.you && key(x.q, x.r) === k && isTroop(x) && !x.acted);
    const inv = enemyCol && o.col.inv && o.col.inv.s === V.you ? o.col.inv : null;
    const all = (inv ? inv.troops : []).concat(troops);
    const sup = R.orbitSupport(orbitMine(k)), force = R.sumParts(R.troopParts(all, o.ptype)) + sup;
    const breach = enemyCol ? all.reduce((t, x) => t + (D.SHIPS[x.type].breach || 0), 0) : 0;
    const I = o.intel, gar = o.natives ? Math.round(o.natives.hp / 2) + 2 : I ? I.gar : '?';
    const why = enemyCol && I ? I.why : null;
    const f = enemyCol && I && troops.length ? R.groundForecast(all, o.ptype, sup, I, { ctl: inv ? inv.ctl : 0, stance: inv ? inv.stance : 'advance', chrono: (o.col.mods || []).includes('chrono') }) : null;
    const txt = o.natives ? `Uno scontro solo contro i ${esc(o.natives.n)}: forza più un dado contro resistenza più un dado.` : inv ? 'Rinforzi: si uniscono alle truppe già a terra dal prossimo round.' : `Le truppe scendono su ${esc(o.name)} e combattono un round per turno, finché controlli tutto il pianeta.`;
    return card(inv ? 'Rinforzi' : 'Sbarco', 'colony', `<p class="desc">${txt}</p>
      <div class="invsum"><div><label>Forza di sbarco</label><b>${force}</b><small>${all.length} unità${sup ? `, ${sup} dall'orbita` : ''}</small></div><div class="invvs">contro</div><div><label>${o.natives ? 'Resistenza' : 'Guarnigione'}</label><b>${gar}</b><small>stima dei ricognitori</small></div></div>
      ${troops.map(x => troopRow(x, o.ptype)).join('')}${terrNote(o.ptype)}
      ${breach ? `<p class="hint">I genieri annullano fino a ${breach} punti di bunker e caserme.</p>` : ''}
      ${why ? `<p class="note warn">${IC('atk')}<span>${esc(why)}</span></p>` : f ? `<p class="note">${IC('info')}<span>${f.win ? `Previsione: conquista in circa ${f.turns} turn${f.turns === 1 ? 'o' : 'i'}.` : 'Previsione: le truppe non bastano. Porta altre unità, mech o navi in orbita.'}</span></p>` : ''}
      ${myTurn() ? `<div class="actions">${btn('invade', `Sbarca con ${troops.length} unità`, 'colony', 'danger big', troops.length && !why ? '' : 'disabled')}</div>` : ''}`, 'inv');
  }
  // collettore di nebulosa
  function nebulaCard(su, here) {
    if (!D.SHIPS[su.type].nebula || !here.neb || here.obj) return '';
    const y = D.NEBULA_YIELD;
    if (su.mining) return card('Raccolta nella nebulosa', 'mine', `<div class="mining-live"><div class="mprog"><i></i></div><p>Il collettore raccoglie <b>+${y.en} energia</b> e <b>+${y.sci} scienza</b> a ogni turno. La nebulosa non si esaurisce.</p></div>${myTurn() ? `<div class="actions">${btn('minestop', 'Interrompi la raccolta', 'x')}</div>` : ''}`, 'mining');
    return card('Nebulosa', 'mine', `<p class="desc">Qui il collettore può raccogliere +${y.en} energia e +${y.sci} scienza a turno, senza limiti.</p>${myTurn() ? `<div class="actions">${btn('mine', 'Avvia la raccolta', 'mine', 'primary big', su.acted ? 'disabled' : '')}</div>` : ''}`, 'mining');
  }

  function overviewHTML() {
    const ships = V.units.filter(u => u.s === V.you);
    const cols = Object.values(V.hexes).filter(h => h.obj && h.obj.owner === V.you && h.obj.tiles);
    const fleet = ships.map(u => {
      const status = u.mining ? 'In estrazione' : u.dest ? `In rotta verso ${esc(placeName(u.dest.q, u.dest.r))}` : myTurn() && u.mp > 0 ? `${u.mp} movimento disponibile` : 'Ha già mosso';
      return `<button class="row" data-a="focus" data-id="${u.id}"><img src="${G.shipURL(u, facColor(u.s))}" alt=""><span><b>${esc(D.SHIPS[u.type].n)}</b><small>${esc(placeName(u.q, u.r))} · ${status}</small></span><span class="mini">${u.hp}/${u.max}</span></button>`;
    }).join('') || '<p class="hint">Nessuna nave. Varane una dallo spazioporto di una colonia.</p>';
    const colonies = cols.map(h => {
      const st = R.colonyStats(h.obj, myFac());
      return `<button class="row" data-a="gocol" data-k="${key(h.q, h.r)}"><img src="${G.bodyURL(h.obj)}" alt=""><span><b>${esc(h.obj.name)}</b><small>${st.buildings} edifici${st.off.length ? ` · <em class="noc">${st.off.length} spent${st.off.length === 1 ? 'o' : 'i'}</em>` : ''} · cantieri ${Math.min(st.queue, st.slots)}/${st.slots}${st.queue ? '' : ' liberi'} · integrità ${h.obj.col.hp}/${st.maxhp}</small></span></button>`;
    }).join('');
    return card('La tua flotta', 'fleet', `<div class="rows">${fleet}</div>`) +
      card('Le tue colonie', 'colony', `<div class="rows">${colonies}</div>`) +
      `<p class="hint center">Clicca un esagono della mappa per vederne i dettagli.</p>`;
  }

  function hexDetails(h, su) {
    const o = h.obj;
    let html = '';
    const units = V.units.filter(u => u.q === h.q && u.r === h.r);
    const extraNotes = [];
    if (h.neb && o) extraNotes.push('Dentro una nebulosa: il movimento costa doppio.');
    if (h.fog === 1) extraNotes.push('Fuori dal raggio dei tuoi sensori: le navi presenti non sono visibili.');
    const notes = extraNotes.map(n => `<div class="note">${IC('info')}<span>${n}</span></div>`).join('');
    const hero = (img, eyebrow, title, kind, tag) => `<div class="hero">${img}<div><small class="eyebrow">${eyebrow}</small><h2>${title}</h2><p class="kind">${kind}</p>${tag || ''}</div></div>`;
    if (!o) {
      html += card(h.neb ? 'Nebulosa' : 'Spazio aperto', 'star', `<p class="desc">${h.neb ? 'Gas ionizzato e polveri: attraversarla costa il doppio del movimento.' : 'Vuoto interstellare: niente da raccogliere qui.'}</p><p class="hint">Settore ${h.q}, ${h.r}</p>${notes}`);
    } else if (o.kind === 'planet' || o.kind === 'moon') {
      const pt = D.PTYPES[o.ptype];
      let tag = '';
      if (o.owner !== null && o.owner !== undefined) { const f = D.FACTIONS[V.seats[o.owner].fid]; tag = `<span class="tag" style="border-color:${f.color};color:${f.color}">${o.owner === V.you ? 'Tua colonia' : 'Colonia di ' + esc(V.seats[o.owner].name)}</span>`; }
      else if (o.natives) tag = `<span class="tag bad">Nativi ostili</span>`;
      else tag = `<span class="tag good">Libero: colonizzabile</span>`;
      const parent = o.parent && V.hexes[o.parent] && V.hexes[o.parent].obj;
      html += `<section class="pc">${hero(`<img src="${G.bodyURL(o)}" alt="">`, o.kind === 'moon' ? 'Satellite' : 'Pianeta', esc(o.name), `${esc(pt.n)} · ${esc(D.SIZES[o.size].n.toLowerCase())}`, tag)}
        <div class="stats">${stat('grav', 'Gravità', o.grav + ' g')}${stat('temp', 'Temperatura', o.temp + ' °C')}${stat('atmo', 'Atmosfera', esc(o.atmo))}${stat('zones', 'Zone', o.tiles ? o.tiles.length : o.nTiles)}${parent ? stat('orbit', 'Orbita', esc(parent.name)) : ''}</div>${notes}</section>`;
      if (o.owner === V.you && o.tiles) {
        const st = colSt(o);
        const q = o.tiles.filter(t => t.c).sort((a, b) => a.c.o - b.c.o);
        html += battleCard(h, o);
        html += card('La tua colonia', 'colony', `
          <div class="stats">${stat('def', 'Integrità', `${o.col.hp}/${st.maxhp}`, `<span class="bar"><i style="width:${Math.min(100, o.col.hp / st.maxhp * 100)}%"></i></span>`)}${stat('hull', 'Difesa', st.def)}${stat('build', 'Edifici', st.buildings)}${stat('store', 'Stoccaggio', '+' + st.store)}</div>
          <h4>Protocollo coloniale</h4>${(o.col.mods || []).length ? `<div class="tags">${o.col.mods.map(m => `<span class="tag ilink" data-info="sp:${m}" style="border-color:${D.RARITY[D.SPECIALS[m].rar].col}">${esc(D.SPECIALS[m].n)}: ${esc(D.SPECIALS[m].d)}</span>`).join('')}</div>` : '<p class="hint">Slot libero: equipaggia un protocollo da «Speciali».</p>'}
          <h4>Bilancio del pianeta</h4>${balHTML(st, true)}
          <h4>Produzione per turno</h4>
          <div class="prod">${D.RES.map(r => `<span class="${st.net[r.k] < 0 ? 'neg' : st.net[r.k] > 0 ? 'pos' : ''}" title="${esc(r.n)}">${resIcon(r.k)}${st.net[r.k] >= 0 ? '+' : ''}${st.net[r.k]}</span>`).join('')}</div>
          <h4>Cantiere ${Math.min(q.length, st.slots)}/${st.slots}</h4>
          ${q.length ? `<div class="rows">${q.map((t, i) => `<div class="row static"><img src="${G.buildingURL(t.c.b, myFac().color)}" alt=""><span><b>${esc(D.BUILD[t.c.b].n)}${t.c.lv ? ' → liv. ' + ROMAN[t.c.lv] : ''}</b><small>${i < st.slots ? (t.c.left === 1 ? 'Pronto al prossimo turno' : 'Mancano ' + t.c.left + ' turni') : 'In coda'}</small></span></div>`).join('')}</div>` : '<p class="hint">Nessuna costruzione in corso: apri la superficie per costruire.</p>'}
          <div class="actions">${btn('surface', 'Apri la superficie', 'build', 'primary big')}</div>`);
        html += garrisonCard(h, o, st);
        if (st.port) html += portCard(o, st);
      } else if (o.owner !== null && o.owner !== undefined) {
        html += battleCard(h, o) || conquestCard(h, o);
      } else if (!o.natives) {
        const cs = V.units.filter(u => u.s === V.you && D.SHIPS[u.type].colonizer);
        html += card('Mondo libero', 'colony', `<p class="desc">Puoi fondare una colonia qui: porta sopra questo esagono una <b>Nave colonia</b> e premi «Fonda colonia».${cs.length ? '' : ' Non ne hai: varane una dallo spazioporto della capitale.'}</p>${cs.length ? `<div class="actions">${cs.map(u => btn('selcol', `Usa la nave colonia · ${dist(u, h)} esagoni`, 'route', 'primary', `data-id="${u.id}"`)).join('')}</div>` : ''}`, 'good');
      }
      if (o.natives) html += card(esc(o.natives.n) + ' · ostili', 'alien', `<p class="desc">${esc(o.natives.d)}</p><div class="stats">${stat('hull', 'Forza', `${o.natives.hp}/${o.natives.max}`, `<span class="bar"><i style="width:${o.natives.hp / o.natives.max * 100}%;background:#ff9a3c"></i></span>`)}</div><p class="hint">Impediscono la colonizzazione: attaccali con navi armate, sbarca con le truppe o usa la carta «Contatto xenologico».</p>`, 'bad');
      html += card('Ricchezza del sottosuolo', 'mine', `<div class="richg">${['met', 'water', 'food', 'rare'].map(k => `<div>${resIcon(k)}<span>${esc(D.RES_NAME[k])}</span>${pips(o.rich[k])}<small>${['Scarsa', 'Normale', 'Ricca', 'Abbondante'][o.rich[k]]}</small></div>`).join('')}</div>`);
      const cats = new Set();
      for (const b in D.BUILD) if (Object.keys(pt.terr).some(t => D.canBuildOn(b, t, o.ptype))) cats.add(D.BUILD[b].cat);
      html += card('Terreni e costruzioni', 'zones', `<div class="tags">${Object.keys(pt.terr).map(t => `<span class="tag"><i class="sw2" style="background:${D.TERR[t].c}"></i>${esc(D.TERR[t].n)}</span>`).join('')}</div><h4>Categorie di edifici possibili</h4><div class="tags">${D.BUILD_CATS.filter(c => cats.has(c)).map(c => `<span class="tag">${esc(c)}</span>`).join('')}</div>${pt.gas ? '<p class="hint">Gigante gassoso: niente suolo, solo strutture fluttuanti.</p>' : ''}`);
    } else if (o.kind === 'star') {
      html += `<section class="pc">${hero(`<span class="heroic" style="color:#ffe08a">${IC('star')}</span>`, 'Stella', esc(o.name), esc(o.cls))}<p class="desc">Calore e radiazioni rendono il settore invalicabile per qualsiasi nave.</p>${notes}</section>`;
    } else if (o.kind === 'wreck') {
      html += `<section class="pc">${hero(`<span class="heroic">${IC('wreck')}</span>`, 'Relitto spaziale' + (o.alien ? ' alieno' : ''), esc(o.name), o.age ? `Alla deriva da circa ${o.age} anni` : 'Appena abbandonato')}<p class="desc">Una nave che si ferma qui può recuperare crediti, metalli, terre rare, scienza e a volte una tecnologia perduta.</p><div class="note warn">${IC('alien')}<span>I Predoni Umbrali a volte tendono imboscate tra i relitti.</span></div>${notes}</section>`;
    } else if (o.kind === 'asteroids') {
      html += `<section class="pc">${hero(`<span class="heroic">${IC('mine')}</span>`, 'Campo di asteroidi', esc(o.name), 'Densità ' + ['', 'bassa', 'media', 'alta'][o.dens])}${(() => { const r = D.fieldInit(Object.assign({}, o)), mx = o.resMax || r, rr = o.res || r; return `<div class="stats">${stat('mine', 'Riserva', `${rr.met} metalli`, `<span class="bar"><i style="width:${rr.met / mx.met * 100}%;background:#c9a46a"></i></span>`)}${stat('rare', 'Terre rare', `${rr.rare}`)}${stat('fleet', 'Cargo minerario', `+${4 + 2 * o.dens} metalli, +1 terre rare`)}${stat('mine', 'Altre navi', `+${2 + o.dens} metalli`)}</div>`; })()}<p class="hint">Porta una nave qui e premi «Avvia l'estrazione»: estrae da sola a ogni turno finché il campo non si esaurisce o non le dai un altro ordine.</p>${notes}</section>`;
    } else if (o.kind === 'nest') {
      const a = D.ALIENS[o.race];
      html += `<section class="pc bad">${hero(`<span class="heroic" style="color:${a.col}">${IC('alien')}</span>`, 'Nido alieno', esc(o.name), esc(a.n))}<p class="desc">${esc(a.d)} Genera nuove navi ogni pochi turni.</p><div class="stats">${stat('hull', 'Integrità', `${o.hp}/${o.max}`, `<span class="bar"><i style="width:${o.hp / o.max * 100}%;background:${a.col}"></i></span>`)}${stat('sci', 'Ricompensa', '15 scienza')}</div>${notes}</section>`;
    }
    const hostile = hostilesIn(h);
    if (su && myTurn() && hostile.length && su.atk > 0 && dist(su, h) <= 1) {
      const grp = squadHere(su), shooters = grp.filter(u => u.atk > 0 && !u.attacked);
      if (grp.length > 1) html += `<div class="actions">${btn('attack', `Attacco di squadra su ${esc(hostile[0])} · ${shooters.length} navi`, 'atk', 'danger big', shooters.length ? '' : 'disabled')}${!su.attacked && shooters.length > 1 ? btn('attacksolo', 'Attacca solo con la nave selezionata', 'atk', 'ghost') : ''}</div><p class="hint">Ogni nave armata della squadra spara con il proprio dado; il bersaglio risponde al fuoco una volta, contro la nave più robusta.</p>`;
      else html += `<div class="actions">${btn('attack', `Attacca ${esc(hostile[0])}`, 'atk', 'danger big', su.attacked ? 'disabled' : '')}</div>`;
    } else if (su && hostile.length && su.atk > 0 && myTurn()) {
      html += `<div class="note warn">${IC('atk')}<span>Porta la nave selezionata accanto a questo esagono per attaccare.</span></div>`;
    }
    if (units.length) {
      html += card('Navi nel settore', 'fleet', `<div class="rows">${units.map(u => `<button class="row ${u.id === ui.selUnit ? 'on' : ''}" data-a="pick" data-id="${u.id}"><img src="${G.shipURL(u, unitCol(u))}" alt=""><span><b>${esc(unitName(u))}</b><small>${u.s < 0 ? 'Alieni ostili' : esc(V.seats[u.s].name)}${u.s === V.you ? ` · ${u.mp} movimento` : ''}</small></span><span class="mini">${u.hp}/${u.max}</span></button>`).join('')}</div>`);
    }
    return html;
  }

  function panelAction(a, ds) {
    const su = ui.selUnit;
    if (a === 'tuthide') { tut.hidden = 1; saveTut(); renderPanel(); return; }
    if (a === 'deselect') { ui.selUnit = null; computeReach(); renderPanel(); return; }
    if (a === 'pick') { const u = unitById(+ds.id); if (u && u.s === V.you) { ui.selUnit = u.id; computeReach(); renderPanel(); } return; }
    if (a === 'surface') { openSurface(ui.sel); return; }
    if (a === 'route') { const h = V.hexes[ui.sel]; act('route', { unit: su, q: h.q, r: h.r }); return; }
    if (a === 'jump') { const h = V.hexes[ui.sel]; act('jump', { unit: su, q: h.q, r: h.r }); return; }
    if (a === 'unroute') { act('route', { unit: su, cancel: true }); return; }
    if (a === 'focus') { const u = unitById(+ds.id); if (u) { ui.selUnit = u.id; ui.sel = key(u.q, u.r); centerOn(ui.sel); computeReach(); renderPanel(); } return; }
    if (a === 'gocol') { ui.sel = ds.k; centerOn(ds.k); renderPanel(); return; }
    if (a === 'goto') { ui.sel = ds.k; centerOn(ds.k); renderPanel(); return; }
    if (a === 'selcol') { const u = unitById(+ds.id); if (u) { const tk = ui.sel; ui.selUnit = u.id; computeReach(); ui.sel = tk; renderPanel(); } return; }
    if (a === 'ship') { act('buildShip', { hex: ui.sel, ship: ds.ship }); return; }
    if (a === 'attack') { const h = V.hexes[ui.sel]; act('attack', { unit: su, q: h.q, r: h.r }); return; }
    if (a === 'attacksolo') { const h = V.hexes[ui.sel]; act('attack', { unit: su, q: h.q, r: h.r, solo: true }); return; }
    if (a === 'sqform') { act('squad', { unit: su, op: 'form' }); return; }
    if (a === 'sqleave') { act('squad', { unit: su, op: 'leave' }); return; }
    if (a === 'dropslow') {
      const u0 = unitById(su), grp = V.units.filter(x => x.s === V.you && x.sq === u0.sq && x.q === u0.q && x.r === u0.r);
      const slow = grp.filter(x => x.mp <= 0), fast = grp.filter(x => x.mp > 0);
      ui.selUnit = fast[0].id;
      slow.reduce((p, x) => p.then(() => act('squad', { unit: x.id, op: 'leave' })), Promise.resolve());
      return;
    }
    if (a === 'sqdisband') { act('squad', { unit: su, op: 'disband' }); return; }
    if (a === 'repair') { act('repair', { unit: su }); return; }
    if (a === 'upgrade') { act('upgrade', { unit: su, up: ds.up }); return; }
    if (a === 'minestop') { act('mine', { unit: su, stop: true }); return; }
    if (a === 'cancelship') { act('cancelShip', { hex: ds.k, i: +ds.i }); return; }
    if (a === 'garrison') { act('garrison', { unit: +ds.id }); return; }
    if (a === 'embark') { act('embark', { hex: ds.k, i: +ds.i }); return; }
    if (a === 'levy' || a === 'withdraw') { act(a, { hex: ds.k }); return; }
    if (a === 'stance') { act('stance', { hex: ds.k, stance: ds.st }); return; }
    if (a === 'invade') { act('invade', { unit: su }); return; }
    if (a === 'abil') { const h = V.hexes[ds.k]; act('ability', { unit: su, ab: ds.ab, q: h.q, r: h.r }); return; }
    if (['salvage', 'mine', 'colonize'].includes(a)) act(a, { unit: su });
  }

  // ---------- portata di movimento (lato client) ----------
  // etichetta "in costruzione" sopra le proprie colonie
  // battaglia di terra in corso: quanto pianeta controlla l'invasore
  function drawBattleBadge(o, x, y, t) {
    const inv = o.col.inv, w = 78, hgt = 15, c = facColor(inv.s);
    ctx.fillStyle = 'rgba(30,6,10,.92)'; ctx.strokeStyle = `rgba(255,95,109,${0.65 + 0.35 * Math.sin(t / 220)})`; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - hgt / 2, w, hgt, 7); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 0.55; ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(x - w / 2 + 1, y - hgt / 2 + 1, Math.max(4, (w - 2) * inv.ctl / 100), hgt - 2, 6); ctx.fill(); ctx.globalAlpha = 1;
    ctx.font = '700 10px "Chakra Petch", sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`Invasione ${inv.ctl}%`, x, y + 0.5); ctx.textBaseline = 'alphabetic';
  }
  function drawBuildBadge(o, x, y, t) {
    const q = o.tiles.filter(tl => tl.c).sort((a, b) => a.c.o - b.c.o);
    if (!q.length) return;
    const slots = colSt(o).slots;
    const act = q.slice(0, slots), wait = q.length - act.length;
    const c0 = act[0].c;
    const label = `${D.BUILD[c0.b].n}${c0.lv ? ' → liv. ' + ROMAN[c0.lv] : ''} · ${c0.left} turn${c0.left === 1 ? 'o' : 'i'}` + (act.length > 1 ? ` (+${act.length - 1} in cantiere)` : '') + (wait ? ` · ${wait} in coda` : '');
    ctx.font = '600 10px "Chakra Petch", sans-serif';
    const w = ctx.measureText(label).width + 26, hgt = 16;
    ctx.fillStyle = 'rgba(8,12,22,.9)'; ctx.strokeStyle = '#ffc23d'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - hgt / 2, w, hgt, 8); ctx.fill(); ctx.stroke();
    const cx = x - w / 2 + 9, done = (c0.tot - c0.left + 0.35 + 0.15 * Math.sin(t / 300)) / c0.tot;
    ctx.strokeStyle = 'rgba(255,194,61,.25)'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(cx, y, 4.5, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#ffc23d'; ctx.beginPath(); ctx.arc(cx, y, 4.5, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, done)); ctx.stroke();
    ctx.fillStyle = '#ffd77a'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(label, cx + 8, y + 0.5); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
  }

  function computeReach() {
    ui.reach = null;
    const u0 = ui.selUnit && unitById(ui.selUnit);
    if (!u0 || !myTurn() || u0.mp <= 0) return;
    const grp = u0.sq ? V.units.filter(x => x.s === V.you && x.sq === u0.sq && x.q === u0.q && x.r === u0.r) : [u0];
    let out = null;
    for (const u of grp) {
      const m = reachOf(u);
      if (!out) out = m; else for (const k of [...out.keys()]) if (!m.has(k)) out.delete(k);
    }
    ui.reach = out;
  }
  function reachOf(u) {
    const res = new Map();
    const q = [[u.q, u.r, 0]];
    res.set(key(u.q, u.r), 0);
    while (q.length) {
      q.sort((a, b) => a[2] - b[2]);
      const [cq, cr, c] = q.shift();
      for (const [nq, nr] of neighbors(cq, cr)) {
        const k = key(nq, nr), h = V.hexes[k];
        if (!h) continue;
        if (h.obj && (h.obj.kind === 'star' || h.obj.kind === 'nest')) continue;
        if (V.units.some(x => x.q === nq && x.r === nr && !allyC(x.s))) continue;
        let nc = c + (h.neb && !(u.mods || []).includes('sail') ? 2 : 1);
        if (c === 0 && u.mp >= 1) nc = Math.min(nc, u.mp);
        if (nc > u.mp || (res.has(k) && res.get(k) <= nc)) continue;
        res.set(k, nc); q.push([nq, nr, nc]);
      }
    }
    res.delete(key(u.q, u.r));
    return res;
  }

  // ---------- rotte (anteprima lato client) ----------
  const mpMax = u => D.SHIPS[u.type].mp + D.mod(myFac(), 'move') + (u.type === 'scout' ? D.mod(myFac(), 'scoutMove') + (D.doctrineFx(me()).scoutMove || 0) : 0) + (u.mods || []).reduce((t, m) => t + (D.SPECIALS[m].fx.move || 0), 0) + (u.up || []).reduce((t, m) => t + (D.UPGRADES[m].fx.move || 0), 0);
  function clientPath(u, goalK) {
    const start = key(u.q, u.r);
    if (start === goalK) return [];
    const ok = h => h && !(h.obj && (h.obj.kind === 'star' || h.obj.kind === 'nest')) && !V.units.some(x => x.q === h.q && x.r === h.r && !allyC(x.s));
    if (!ok(V.hexes[goalK])) return null;
    const costs = new Map([[start, 0]]), prev = new Map(), q = [[u.q, u.r, 0]];
    while (q.length) {
      q.sort((a, b) => a[2] - b[2]);
      const [cq, cr, c] = q.shift(), k = key(cq, cr);
      if (k === goalK) break;
      if (c > costs.get(k)) continue;
      for (const [nq, nr] of neighbors(cq, cr)) {
        const nk = key(nq, nr), h = V.hexes[nk];
        if (!ok(h)) continue;
        const nc = c + (h.neb && !(u.mods || []).includes('sail') ? 2 : 1);
        if (costs.has(nk) && costs.get(nk) <= nc) continue;
        costs.set(nk, nc); prev.set(nk, k); q.push([nq, nr, nc]);
      }
    }
    if (!costs.has(goalK)) return null;
    const path = [];
    for (let k = goalK; k !== start; k = prev.get(k)) path.unshift({ k, c: costs.get(k) });
    return path;
  }
  // divide il percorso in turni: ritorna [{k, turn}] dove turn = turno di arrivo in quell'esagono (1 = questo turno)
  function pathTurns(u, path) {
    let turn = 1, budget = myTurn() ? u.mp : mpMax(u), spent = 0;
    const out = [];
    for (const st of path) {
      const step = st.c - spent;
      while (step > budget) { turn++; budget = mpMax(u); if (turn > 60) return out; }
      budget -= step; spent = st.c;
      out.push({ k: st.k, turn });
    }
    return out;
  }
  const turnsTo = (u, k) => { const p = clientPath(u, k); if (!p) return null; const t = pathTurns(u, p); return t.length ? t[t.length - 1].turn : 0; };

  // ---------- mappa ----------
  const cv = $('#map'), ctx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  const stars = Array.from({ length: 420 }, () => [Math.random(), Math.random(), Math.random() * 1.3 + 0.2, Math.random()]);
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    const r = cv.getBoundingClientRect();
    W = r.width; H = r.height;
    cv.width = Math.max(1, W * DPR); cv.height = Math.max(1, H * DPR);
  }
  const ro = new ResizeObserver(resize); ro.observe(cv);
  function centerOn(k, z) {
    const h = V && V.hexes[k];
    if (!h) return;
    const [x, y] = hexPos(h.q, h.r);
    ui.cam = { x, y, z: z || ui.cam.z };
  }
  function fitAll() {
    const ext = HS * SQ3 * ((V.radius || 9) + 1);
    ui.cam = { x: 0, y: 0, z: Math.min(W / (ext * 2), H / (HS * 1.5 * ((V.radius || 9) * 2 + 2))) * 0.98 };
  }
  const toWorld = (sx, sy) => [(sx - W / 2) / ui.cam.z + ui.cam.x, (sy - H / 2) / ui.cam.z + ui.cam.y];
  function pixToHex(x, y) {
    const q = (SQ3 / 3 * x - y / 3) / HS, r = (2 / 3 * y) / HS;
    let rx = Math.round(q), rz = Math.round(r), ry = Math.round(-q - r);
    const dx = Math.abs(rx - q), dz = Math.abs(rz - r), dy = Math.abs(ry + q + r);
    if (dx > dy && dx > dz) rx = -ry - rz; else if (dz > dy) rz = -rx - ry;
    return key(rx, rz);
  }

  // posizioni delle navi in un esagono: ai lati del corpo celeste, senza coprire il nome
  const BODY_SLOTS = [[-27, 4], [27, 4], [-20, -20], [20, -20], [-31, 22], [31, 22], [0, -30]];
  // grandezza delle navi sulla mappa: le ammiraglie occupano quasi un esagono
  const SHIP_SZ = { destroyer: 29, battleship: 27, sphere: 36, star: 31, ares: 26, prometeo: 25, tsar: 28, dragon: 26, monitor: 17, titan: 17, ark: 16, yard: 16, frigate: 15, bomber: 14, hauler: 14, collector: 14, hospital: 14, liner: 14, cruiser: 14, colony: 14, mech: 14 };
  const shipSz = u => (u.type === 'alien' ? 13 : SHIP_SZ[u.type] || 13);
  function unitOffsets(n, hasBody) {
    if (hasBody) return Array.from({ length: n }, (_, i) => BODY_SLOTS[i % BODY_SLOTS.length]);
    if (n === 1) return [[0, 0]];
    return Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + i * TAU / n; return [Math.cos(a) * 17, Math.sin(a) * 17]; });
  }

  // le navi della stessa squadra nello stesso settore diventano un solo segnalino
  function unitTokens(us) {
    const out = [], bySq = new Map();
    for (const u of us) {
      if (u.sq && u.s >= 0) {
        const k = u.s + ':' + u.sq;
        if (!bySq.has(k)) { const tk = []; bySq.set(k, tk); out.push(tk); }
        bySq.get(k).push(u);
      } else out.push([u]);
    }
    return out;
  }
  function drawSquadToken(x, y, tk, t) {
    const col = facColor(tk[0].s), mineSq = tk[0].s === V.you;
    const mpMin = Math.min(...tk.map(u => u.mp));
    const tired = mineSq && mpMin <= 0 && myTurn();
    const sel = tk.some(u => u.id === ui.selUnit);
    ctx.globalAlpha = tired ? 0.6 : 1;
    // alone pulsante e scudo esagonale
    const pulse = 0.5 + 0.5 * Math.sin(t / 500);
    ctx.fillStyle = G.alpha(col, 0.12 + 0.1 * pulse); G.hexPath(ctx, x, y, 24); ctx.fill();
    ctx.fillStyle = 'rgba(6,10,20,.92)'; G.hexPath(ctx, x, y, 19); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 2; G.hexPath(ctx, x, y, 19); ctx.stroke();
    ctx.strokeStyle = G.alpha(col, 0.4); ctx.lineWidth = 1; G.hexPath(ctx, x, y, 15.5); ctx.stroke();
    if (sel) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; G.hexPath(ctx, x, y, 23); ctx.stroke(); }
    // formazione a V con le navi più forti davanti
    const lineup = [...tk].sort((a, b) => b.atk - a.atk || b.max - a.max).slice(0, 3);
    const pos = [[0, -5, 8], [-7.5, 5, 6.5], [7.5, 5, 6.5]];
    lineup.forEach((u, i) => G.drawShip(ctx, x + pos[i][0], y + pos[i][1], pos[i][2], u, col, t));
    // numero di navi
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + 16, y - 14, 7.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#04101a'; ctx.font = '700 10px "Chakra Petch", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(tk.length), x + 16, y - 13.5);
    // etichetta e scafo totale
    const hp = tk.reduce((a, u) => a + u.hp, 0), mx = tk.reduce((a, u) => a + u.max, 0);
    ctx.font = '700 8px "Chakra Petch", sans-serif'; ctx.fillStyle = col;
    ctx.fillText('SQUADRA ' + tk[0].sq, x, y - 27); ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(x - 14, y + 21, 28, 3.5);
    ctx.fillStyle = hp / mx > 0.5 ? '#8fe07a' : hp / mx > 0.25 ? '#ffc23d' : '#ff5f6d';
    ctx.fillRect(x - 14, y + 21, 28 * Math.min(1, hp / mx), 3.5);
    if (mineSq) {
      const m = Math.max(...tk.map(mpMax)), n = Math.max(0, Math.min(m, mpMin)), w = m * 6 - 1;
      for (let k = 0; k < m; k++) {
        ctx.fillStyle = k < n ? (myTurn() ? '#7fe3ff' : 'rgba(127,227,255,.45)') : 'rgba(255,255,255,.18)';
        ctx.beginPath(); ctx.arc(x - w / 2 + k * 6 + 2.5, y + 29, 2.4, 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function frame(t) {
    requestAnimationFrame(frame);
    if (!V || V.phase === 'lobby' || $('#game').classList.contains('hidden') || W === 0) return;
    const z = ui.cam.z;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#060914'); bg.addColorStop(1, '#0a0f22');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    for (const [sx, sy, sz, tw] of stars) {
      const x = ((sx * W * 1.4 - ui.cam.x * 0.15 * z) % W + W) % W, y = ((sy * H * 1.4 - ui.cam.y * 0.15 * z) % H + H) % H;
      ctx.fillStyle = `rgba(220,230,255,${0.35 + 0.35 * Math.sin(t / 900 + tw * 20)})`;
      ctx.fillRect(x, y, sz, sz);
    }
    ctx.setTransform(DPR * z, 0, 0, DPR * z, DPR * (W / 2 - ui.cam.x * z), DPR * (H / 2 - ui.cam.y * z));
    const [vx0, vy0] = toWorld(-HS * z, -HS * z), [vx1, vy1] = toWorld(W + HS * z, H + HS * z);
    const hexes = Object.values(V.hexes);
    const vis = h => { const [x, y] = hexPos(h.q, h.r); return x > vx0 && x < vx1 && y > vy0 && y < vy1; };
    // sfondi degli esagoni
    for (const h of hexes) {
      if (!vis(h)) continue;
      const [x, y] = hexPos(h.q, h.r);
      if (h.fog === 2) {
        G.hexPath(ctx, x, y, HS - 1);
        ctx.fillStyle = 'rgba(4,6,12,.75)'; ctx.fill();
        ctx.strokeStyle = 'rgba(160,190,255,.035)'; ctx.lineWidth = 1 / z; ctx.stroke();
        continue;
      }
      if (h.neb) G.drawNebula(ctx, x, y, HS, h.q * 31 + h.r * 17 + 999);
      const o = h.obj;
      G.hexPath(ctx, x, y, HS - 1);
      if (o && o.owner !== null && o.owner !== undefined && o.col) {
        const c = facColor(o.owner);
        ctx.fillStyle = G.alpha(c, 0.1); ctx.fill();
        ctx.strokeStyle = G.alpha(c, 0.55); ctx.lineWidth = 1.5 / z; ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(160,190,255,.09)'; ctx.lineWidth = 1 / z; ctx.stroke();
      }
    }
    // portata
    if (ui.reach) {
      ctx.fillStyle = G.alpha(myFac().color, 0.13);
      for (const k of ui.reach.keys()) {
        const h = V.hexes[k]; const [x, y] = hexPos(h.q, h.r);
        G.hexPath(ctx, x, y, HS - 3); ctx.fill();
        ctx.beginPath(); ctx.arc(x, y - HS * 0.62, 2.5, 0, TAU); ctx.fillStyle = G.alpha(myFac().color, 0.7); ctx.fill(); ctx.fillStyle = G.alpha(myFac().color, 0.13);
      }
    }
    // oggetti
    for (const h of hexes) {
      if (h.fog === 2 || !h.obj || !vis(h)) continue;
      const [x, y] = hexPos(h.q, h.r);
      const o = h.obj;
      if (o.kind === 'star') G.drawStar(ctx, x, y, HS * 0.75, o, t);
      else if (o.kind === 'planet' || o.kind === 'moon') {
        const rad = G.bodyRadius(o), sc = rad / 50, sp = G.bodySprite(o);
        ctx.drawImage(sp, x - 80 * sc, y - 80 * sc - 4, 160 * sc, 160 * sc);
        if (o.natives) {
          ctx.strokeStyle = 'rgba(255,154,60,.8)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(x, y - 4, rad + 5, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        }
        if (o.owner !== null && o.owner !== undefined && o.col) {
          const c = facColor(o.owner);
          ctx.strokeStyle = c; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(x + rad * 0.6, y - rad - 2); ctx.lineTo(x + rad * 0.6, y - rad - 16); ctx.stroke();
          ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x + rad * 0.6, y - rad - 16); ctx.lineTo(x + rad * 0.6 + 10, y - rad - 12.5); ctx.lineTo(x + rad * 0.6, y - rad - 9); ctx.fill();
        }
        if (z > 0.55) {
          ctx.font = '600 10px "Chakra Petch", sans-serif'; ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(230,236,247,.85)';
          ctx.fillText(o.name, x, y + HS * 0.72);
        }
        if (o.owner === V.you && o.tiles && o.col) drawBuildBadge(o, x, y - rad - 22, t);
        if (o.col && o.col.inv) drawBattleBadge(o, x, y - rad - (o.owner === V.you && o.tiles && o.tiles.some(z => z.c) ? 42 : 24), t);
      } else if (o.kind === 'wreck') G.drawWreck(ctx, x, y, HS, h.q * 7 + h.r * 13 + 5);
      else if (o.kind === 'asteroids') {
        G.drawAsteroids(ctx, x, y, HS, o.dens, h.q * 11 + h.r * 3 + 1);
        if (o.res && o.resMax && o.res.met < o.resMax.met && z > 0.45) {
          const w = HS * 0.9, f = Math.max(0, o.res.met / o.resMax.met);
          ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x - w / 2, y + HS * 0.62, w, 4);
          ctx.fillStyle = '#c9a46a'; ctx.fillRect(x - w / 2, y + HS * 0.62, w * f, 4);
        }
      }
      else if (o.kind === 'nest') {
        G.drawNest(ctx, x, y, HS, o.race, t);
        if (z > 0.55) { ctx.font = '600 10px "Chakra Petch", sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = D.ALIENS[o.race].col; ctx.fillText(o.name, x, y + HS * 0.72); }
      }
    }
    // mondi colonizzabili quando è selezionata una nave colonia
    const selU = ui.selUnit && unitById(ui.selUnit);
    if (selU && D.SHIPS[selU.type] && D.SHIPS[selU.type].colonizer) {
      for (const h of hexes) {
        if (!isFreeWorld(h) || !vis(h)) continue;
        const [x, y] = hexPos(h.q, h.r), rad = G.bodyRadius(h.obj);
        ctx.strokeStyle = `rgba(143,224,122,${0.6 + 0.3 * Math.sin(t / 300)})`; ctx.lineWidth = 2.5; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.arc(x, y - 4, rad + 7, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    // nebbia parziale
    for (const h of hexes) {
      if (h.fog !== 1 || !vis(h)) continue;
      const [x, y] = hexPos(h.q, h.r);
      G.hexPath(ctx, x, y, HS - 1); ctx.fillStyle = 'rgba(5,7,14,.45)'; ctx.fill();
    }
    // eventi galattici sulla mappa
    for (const e of V.gev || []) {
      if (e.id !== 'ion') continue;
      const pulse = 0.5 + 0.5 * Math.sin(t / 500);
      for (const h of hexes) {
        if (dist(h, e) > e.rad || !vis(h)) continue;
        const [x, y] = hexPos(h.q, h.r);
        G.hexPath(ctx, x, y, HS - 1); ctx.fillStyle = `rgba(120,140,255,${0.1 + 0.07 * pulse})`; ctx.fill();
        for (let i = 0; i < 2; i++) {
          const a = (t / 700 + h.q * 1.7 + h.r * 2.3 + i * 3) % TAU;
          if (Math.sin(t / 130 + h.q * 5 + h.r * 3 + i) > 0.93) { ctx.strokeStyle = 'rgba(190,210,255,.85)'; ctx.lineWidth = 1.5 / z; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 14, y + Math.sin(a) * 10); ctx.lineTo(x + Math.cos(a) * 4 + 5, y + Math.sin(a) * 4 + 6); ctx.lineTo(x + Math.cos(a) * 10 - 4, y + Math.sin(a) * 12 + 14); ctx.stroke(); }
        }
      }
      const [cx, cy] = hexPos(e.q, e.r);
      if (z > 0.35) { ctx.font = '700 12px "Chakra Petch", sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(200,215,255,.95)'; ctx.fillText('TEMPESTA IONICA', cx, cy - HS * 0.95); }
    }
    for (const h of hexes) {
      if (h.fog === 2 || !h.obj || !h.obj.relic || !vis(h)) continue;
      const [x, y] = hexPos(h.q, h.r);
      ctx.strokeStyle = `rgba(255,214,110,${0.55 + 0.4 * Math.sin(t / 250)})`; ctx.lineWidth = 2.5 / z;
      ctx.beginPath(); ctx.arc(x, y, HS * 0.62 + 3 * Math.sin(t / 400), 0, TAU); ctx.stroke();
      if (z > 0.45) { ctx.font = '700 10px "Chakra Petch", sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd66e'; ctx.fillText('RELIQUIA', x, y + HS * 0.8); }
    }
    // bersagli attaccabili
    const su = ui.selUnit && unitById(ui.selUnit);
    if (su && myTurn() && su.atk > 0 && !su.attacked) {
      for (const h of hexes) {
        if (h.fog === 2 || dist(h, su) > 1 || !hostilesIn(h).length) continue;
        const [x, y] = hexPos(h.q, h.r);
        G.hexPath(ctx, x, y, HS - 4); ctx.strokeStyle = 'rgba(255,95,109,.9)'; ctx.lineWidth = 2.5 / z; ctx.setLineDash([6 / z, 4 / z]); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    // selezione
    if (ui.sel && V.hexes[ui.sel]) {
      const h = V.hexes[ui.sel]; const [x, y] = hexPos(h.q, h.r);
      G.hexPath(ctx, x, y, HS - 2); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2.2 / z; ctx.stroke();
    }
    // rotte
    const drawRoute = (u, goalK, strong) => {
      const path = clientPath(u, goalK);
      if (!path || !path.length) return;
      const steps = pathTurns(u, path);
      const pts = [hexPos(u.q, u.r), ...steps.map(st => { const h = V.hexes[st.k]; return hexPos(h.q, h.r); })];
      ctx.strokeStyle = G.alpha(myFac().color, strong ? 0.9 : 0.35); ctx.lineWidth = (strong ? 2.5 : 1.5) / z;
      ctx.setLineDash([8 / z, 6 / z]); ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.setLineDash([]);
      if (!strong) return;
      steps.forEach((st, i) => {
        const last = i === steps.length - 1, endOfTurn = last || steps[i + 1].turn !== st.turn;
        if (!endOfTurn) return;
        const [x, y] = pts[i + 1];
        ctx.fillStyle = '#05080f'; ctx.strokeStyle = myFac().color; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y - HS * 0.45, 9, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = myFac().color; ctx.font = '700 10px "Chakra Petch", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(st.turn), x, y - HS * 0.45 + 0.5); ctx.textBaseline = 'alphabetic';
      });
    };
    for (const u of V.units) if (u.s === V.you && u.dest && u.id !== ui.selUnit) drawRoute(u, key(u.dest.q, u.dest.r), false);
    if (su) {
      if (su.dest) drawRoute(su, key(su.dest.q, su.dest.r), true);
      else if (ui.sel && ui.sel !== key(su.q, su.r) && !(ui.reach && ui.reach.has(ui.sel)) && V.hexes[ui.sel].fog !== undefined) drawRoute(su, ui.sel, true);
    }
    // navi
    const groups = new Map();
    for (const u of V.units) { const k = key(u.q, u.r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(u); }
    const now = performance.now();
    for (const [k, us] of groups) {
      const h = V.hexes[k];
      if (!h || !vis(h)) continue;
      const [hx, hy] = hexPos(h.q, h.r);
      const hasBody = !!(h.obj && h.obj.kind !== 'wreck');
      const toks = unitTokens(us);
      // le navi più grandi si disegnano per prime, così le piccole restano visibili sopra
      toks.sort((a, b) => (a.length > 1 ? 0 : shipSz(b[0]) - shipSz(a[0])) || 0);
      const offs = unitOffsets(toks.length, hasBody);
      toks.forEach((tk, i) => {
        const u = tk[0];
        let sz = shipSz(u);
        const big = sz >= 24;
        if (big && hasBody) sz *= 0.72;
        let x = hx + (big && !hasBody ? 0 : offs[i][0]), y = hy + (big && !hasBody ? 0 : offs[i][1]);
        const an = ui.anim.get(u.id);
        if (an) {
          const p = Math.min(1, (now - an.t) / 380);
          const e = 1 - (1 - p) ** 3;
          x = an.from[0] + (x - an.from[0]) * e; y = an.from[1] + (y - an.from[1]) * e;
          if (p >= 1) ui.anim.delete(u.id);
        }
        if (tk.length > 1) { drawSquadToken(x, y, tk, t); return; }
        const tired = u.s === V.you && u.mp <= 0 && myTurn();
        ctx.globalAlpha = tired ? 0.55 : 1;
        const rr = big ? sz * 1.35 : sz * 1.15, bw = big ? Math.max(28, sz * 1.4) : 18, by = y + (big ? sz * 1.25 : sz);
        if (big) { const gl = ctx.createRadialGradient(x, y, 0, x, y, rr * 1.1); gl.addColorStop(0, G.alpha(facColor(u.s), 0.16)); gl.addColorStop(1, G.alpha(facColor(u.s), 0)); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x, y, rr * 1.1, 0, TAU); ctx.fill(); }
        if (u.id === ui.selUnit) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.stroke(); }
        G.drawShip(ctx, x, y, sz, u, facColor(u.s), t);
        ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x - bw / 2, by, bw, big ? 4 : 3);
        ctx.fillStyle = u.hp / u.max > 0.5 ? '#8fe07a' : u.hp / u.max > 0.25 ? '#ffc23d' : '#ff5f6d';
        ctx.fillRect(x - bw / 2, by, bw * Math.min(1, u.hp / u.max), big ? 4 : 3);
        if (u.mining) {
          const w = 40, ph = ((t / 1600) % 1);
          ctx.fillStyle = 'rgba(5,8,15,.9)'; ctx.strokeStyle = '#ffb04a'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.roundRect(x - w / 2, y - 28, w, 9, 4); ctx.fill(); ctx.stroke();
          const g2 = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0); g2.addColorStop(0, '#ffb04a'); g2.addColorStop(1, '#ffe08a');
          ctx.fillStyle = g2; ctx.fillRect(x - w / 2 + 1.5, y - 26.5, (w - 3) * ph, 6);
          ctx.fillStyle = '#ffd77a'; ctx.font = '700 8px "Chakra Petch", sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('ESTRAZIONE', x, y - 32);
        }
        if (u.s === V.you) {
          const mx = mpMax(u), n = Math.max(0, Math.min(mx, u.mp));
          const w = mx * 6 - 1;
          for (let k = 0; k < mx; k++) {
            ctx.fillStyle = k < n ? (myTurn() ? '#7fe3ff' : 'rgba(127,227,255,.45)') : 'rgba(255,255,255,.18)';
            ctx.beginPath(); ctx.arc(x - w / 2 + k * 6 + 2.5, by + 8, 2.4, 0, TAU); ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      });
    }
  }
  requestAnimationFrame(frame);

  // input mappa
  const pointers = new Map();
  let drag = null, pinch = null;
  // sinistro = seleziona, destro = muovi/attacca/rotta, doppio clic = seleziona l'oggetto del settore.
  // Sul touch: tocco = seleziona, tocco lungo = ordine.
  let lastClick = { t: 0, k: null }, pressTimer = null;
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (pointers.size === 1) drag = { x: e.offsetX, y: e.offsetY, cx: ui.cam.x, cy: ui.cam.y, moved: false, btn: e.button, done: false };
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: ui.cam.z }; drag = null; }
    clearTimeout(pressTimer);
    if (e.pointerType === 'touch' && drag) {
      const d0 = drag;
      pressTimer = setTimeout(() => { if (drag === d0 && !d0.moved) { d0.done = true; onMapOrder(...toWorld(d0.x, d0.y)); } }, 550);
    }
  });
  cv.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (pinch && pointers.size === 2) { const [a, b] = [...pointers.values()]; ui.cam.z = clampZ(pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d); return; }
    if (!drag) return;
    const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) { drag.moved = true; cv.classList.add('drag'); clearTimeout(pressTimer); }
    if (drag.moved) { ui.cam.x = drag.cx - dx / ui.cam.z; ui.cam.y = drag.cy - dy / ui.cam.z; }
  });
  const up = e => {
    pointers.delete(e.pointerId);
    clearTimeout(pressTimer);
    cv.classList.remove('drag');
    if (drag && !drag.moved && !drag.done && e.type === 'pointerup') {
      const [wx, wy] = toWorld(e.offsetX, e.offsetY);
      if (drag.btn === 2) onMapOrder(wx, wy);
      else if (drag.btn === 0) {
        const k = pixToHex(wx, wy), now = performance.now();
        if (now - lastClick.t < 350 && lastClick.k === k) { lastClick = { t: 0, k: null }; onMapDouble(k); }
        else { lastClick = { t: now, k }; onMapClick(wx, wy); }
      }
    }
    drag = null;
    if (pointers.size < 2) pinch = null;
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  const clampZ = z => Math.max(0.15, Math.min(2.6, z));
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const [wx, wy] = toWorld(e.offsetX, e.offsetY);
    ui.cam.z = clampZ(ui.cam.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
    const [nx, ny] = toWorld(e.offsetX, e.offsetY);
    ui.cam.x += wx - nx; ui.cam.y += wy - ny;
  }, { passive: false });
  $('#zIn').onclick = () => (ui.cam.z = clampZ(ui.cam.z * 1.25));
  $('#zOut').onclick = () => (ui.cam.z = clampZ(ui.cam.z / 1.25));
  $('#btnFit').onclick = fitAll;

  // clic sinistro: seleziona e basta, non muove mai
  function onMapClick(wx, wy) {
    const k = pixToHex(wx, wy);
    const h = V.hexes[k];
    if (!h) return;
    const mine = unitTokens(V.units.filter(u => u.q === h.q && u.r === h.r && u.s === V.you));
    if (mine.length) {
      const idx = mine.findIndex(tk => tk.some(u => u.id === ui.selUnit));
      ui.selUnit = ui.sel === k && idx >= 0 ? mine[(idx + 1) % mine.length][0].id : mine[0][0].id;
      mark('select');
    } else if (!h.obj && !V.units.some(u => u.q === h.q && u.r === h.r)) {
      // spazio vuoto: la nave selezionata viene lasciata
      ui.selUnit = null;
    }
    ui.sel = k;
    computeReach();
    renderPanel();
  }
  // clic destro (o tocco lungo): ordine alla nave o squadra selezionata
  function onMapOrder(wx, wy) {
    const k = pixToHex(wx, wy);
    const h = V.hexes[k];
    if (!h) return;
    const su = ui.selUnit && unitById(ui.selUnit);
    if (!su || su.s !== V.you) { onMapClick(wx, wy); return; }
    if (!myTurn()) { toast('Non è il tuo turno.'); return; }
    if (k === key(su.q, su.r)) {
      // clic destro sulla nave stessa: annulla il viaggio in corso
      const grp = su.sq ? V.units.filter(x => x.s === V.you && x.sq === su.sq && x.q === su.q && x.r === su.r) : [su];
      if (grp.some(x => x.dest)) { act('route', { unit: su.id, cancel: true }); toast(grp.length > 1 ? 'Viaggio della squadra annullato.' : 'Viaggio annullato.'); }
      ui.sel = k; renderPanel(); return;
    }
    if (hostilesIn(h).length && dist(su, h) <= 1 && su.atk > 0) {
      ui.sel = k;
      act('attack', { unit: su.id, q: h.q, r: h.r });
      return;
    }
    if (ui.reach && ui.reach.has(k)) {
      act('move', { unit: su.id, q: h.q, r: h.r });
      ui.sel = k;
      renderPanel();
      return;
    }
    act('route', { unit: su.id, q: h.q, r: h.r });
    ui.sel = k;
    renderPanel();
  }
  // doppio clic: seleziona l'oggetto del settore (pianeta, nido, campo...) lasciando la nave; sulla tua colonia apre la superficie
  function onMapDouble(k) {
    const h = V.hexes[k];
    if (!h) return;
    ui.selUnit = null;
    ui.sel = k;
    computeReach();
    renderPanel();
    if (h.obj && h.obj.owner === V.you && h.obj.col) openSurface(k);
  }

  // ---------- pulsanti ----------
  $('#btnEnd').onclick = () => { ui.selUnit = null; act('endTurn'); };
  // navi ferme: una squadra conta come una sola
  const idleShips = () => {
    const seen = new Set();
    return V.units.filter(u => {
      if (u.s !== V.you || u.mp <= 0 || u.dest || u.mining) return false;
      if (!u.sq) return true;
      const k = u.sq + '@' + u.q + ',' + u.r;
      if (seen.has(k)) return false;
      seen.add(k); return true;
    });
  };
  function nextShip() {
    const list = idleShips();
    if (!list.length) { toast('Tutte le navi hanno già mosso o sono in rotta.'); return; }
    const cur = ui.selUnit && unitById(ui.selUnit);
    const i = list.findIndex(u => u.id === ui.selUnit || (cur && cur.sq && u.sq === cur.sq && u.q === cur.q && u.r === cur.r));
    const u = list[(i + 1) % list.length];
    ui.selUnit = u.id; ui.sel = key(u.q, u.r); centerOn(ui.sel); computeReach(); renderPanel();
  }
  document.addEventListener('keydown', e => { if ((e.key === 'n' || e.key === 'N') && !e.target.closest('input') && V && V.players && myTurn()) nextShip(); });
  $('#reportOk').onclick = () => $('#report').classList.add('hidden');
  cv.addEventListener('contextmenu', e => e.preventDefault());
  $('#btnMarket').onclick = () => { $('#market').classList.remove('hidden'); renderMarket(); };
  $('#btnRules').onclick = () => $('#rules').classList.remove('hidden');
  $('#btnTut').onclick = () => { delete tut.hidden; saveTut(); $('#rules').classList.add('hidden'); if (V && V.players) renderPanel(); };
  $('#btnRefresh').onclick = () => act('refreshMarket');
  $('#btnNew').onclick = () => { if (es) es.close(); sess = null; saveSess(); history.replaceState(null, '', '#'); location.reload(); };
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => $('#' + b.dataset.close).classList.add('hidden'));
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    for (const id of ['market', 'research', 'special', 'rules', 'over']) $('#' + id).classList.add('hidden');
    if (ui.surf) closeSurface(); else { ui.selUnit = null; ui.sel = null; computeReach(); if (V && V.players) renderPanel(); }
  });

  // ---------- carte speciali ----------
  const SP_ICON = { warp: 'move', railgun: 'atk', graphene: 'hull', holo: 'eye', drone: 'salvage', swarm: 'eye', plasma: 'atk', nanorep: 'def', sonic: 'mine', sail: 'route', vorrheart: 'alien', jump: 'next', elevator: 'build', biocore: 'food', dome: 'def', databank: 'sci', foundry: 'met', exchange: 'cr', zeropoint: 'en', chrono: 'hourglass', scoutdoc: 'fleet', hive: 'star', archive: 'store', xenopact: 'alien', wareco: 'cr', chronometry: 'hourglass' };
  function spCard(id, foot) {
    const sp = D.SPECIALS[id], rr = D.RARITY[sp.rar];
    return `<div class="scard r-${sp.rar}" style="--rc:${rr.col}"><div class="sc-top"><span class="sc-ic">${G.icon(SP_ICON[id] || 'star')}</span><span><small>${esc(D.SLOT_NAME[sp.slot])} · ${esc(rr.n)}</small><b>${esc(sp.n)}</b></span><i class="ibtn" data-info="sp:${id}" title="Dettagli">i</i></div><p>${esc(sp.d)}</p>${foot || ''}</div>`;
  }
  function spTargets(id) {
    const sp = D.SPECIALS[id];
    if (sp.slot === 'ship') return V.units.filter(u => u.s === V.you && (u.mods || []).length < D.shipSlots(u.type) && (!sp.armed || D.SHIPS[u.type].atk > 0)).map(u => ({ v: 'u' + u.id, n: `${D.SHIPS[u.type].n} · ${placeName(u.q, u.r)}`, sel: u.id === ui.selUnit }));
    if (sp.slot === 'colony') return Object.values(V.hexes).filter(h => h.obj && h.obj.owner === V.you && h.obj.col && !(h.obj.col.mods || []).length).map(h => ({ v: 'h' + key(h.q, h.r), n: h.obj.name, sel: key(h.q, h.r) === ui.sel }));
    return (me().doctrines || []).length < D.DOCTRINE_SLOTS ? [{ v: 'd', n: 'Tutto l\'impero' }] : [];
  }
  function renderSpecial() {
    const p = me(), inv = p.specials || [], docs = p.doctrines || [];
    const can = myTurn() && R.canAfford(p.res, D.PROTO_COST);
    $('#protoBox').innerHTML = `<span>${G.icon('research')}</span><div><b>Laboratorio prototipi</b><small>Una carta speciale a caso per ${D.PROTO_COST.rare} terre rare e ${D.PROTO_COST.sci} scienza. Probabilità: comune 70%, rara 25%, leggendaria 5%.</small></div><button class="${can ? 'primary' : ''}" id="btnProto" ${can ? '' : 'disabled'}>Crea un prototipo</button>`;
    $('#btnProto').onclick = () => act('proto');
    $('#spInv').innerHTML = inv.map((id, i) => {
      const tg = spTargets(id);
      const foot = tg.length ? `<div class="sc-eq"><select data-sel="${i}" aria-label="Dove equipaggiare">${tg.map(t => `<option value="${t.v}" ${t.sel ? 'selected' : ''}>${esc(t.n)}</option>`).join('')}</select><button class="small primary" data-eq="${i}" ${myTurn() ? '' : 'disabled'}>Equipaggia</button></div>`
        : `<p class="hint">${D.SPECIALS[id].slot === 'doctrine' ? 'Slot delle dottrine pieni: rimuovine una.' : 'Nessuna nave o colonia con uno slot libero adatto.'}</p>`;
      return spCard(id, foot);
    }).join('') || '<p class="hint">Nessuna carta speciale da equipaggiare. Recupera relitti, esplora rovine aliene, distruggi nidi o crea un prototipo.</p>';
    $('#spDoc').innerHTML = Array.from({ length: D.DOCTRINE_SLOTS }, (_, j) => docs[j] ? spCard(docs[j], `<button class="small" data-uneq="doctrine" data-j="${j}" ${myTurn() ? '' : 'disabled'}>Rimuovi</button>`) : '<div class="scard empty"><p>Slot dottrina libero</p></div>').join('');
    const rows = [];
    for (const u of V.units) if (u.s === V.you && (u.mods || []).length) rows.push(`<div class="row static"><img src="${G.shipURL(u, myFac().color)}" alt=""><span><b>${esc(D.SHIPS[u.type].n)}</b><small>${u.mods.map(m => esc(D.SPECIALS[m].n)).join(', ')} · ${u.mods.length}/${D.shipSlots(u.type)} slot</small></span></div>`);
    for (const h of Object.values(V.hexes)) if (h.obj && h.obj.owner === V.you && h.obj.col && (h.obj.col.mods || []).length) rows.push(`<div class="row static"><img src="${G.bodyURL(h.obj)}" alt=""><span><b>${esc(h.obj.name)}</b><small>${h.obj.col.mods.map(m => esc(D.SPECIALS[m].n)).join(', ')}</small></span><button class="small" data-uneq="colony" data-hex="${key(h.q, h.r)}" data-j="0" ${myTurn() ? '' : 'disabled'}>Rimuovi</button></div>`);
    $('#spEq').innerHTML = rows.join('') || '<p class="hint">Ancora niente di equipaggiato su navi o colonie.</p>';
    document.querySelectorAll('[data-eq]').forEach(b => b.onclick = () => {
      const i = +b.dataset.eq, v = document.querySelector(`[data-sel="${i}"]`).value;
      act('equip', { i, unit: v[0] === 'u' ? +v.slice(1) : undefined, hex: v[0] === 'h' ? v.slice(1) : undefined });
    });
    document.querySelectorAll('[data-uneq]').forEach(b => b.onclick = () => act('unequip', { kind: b.dataset.uneq, j: +b.dataset.j, hex: b.dataset.hex }));
  }
  // ---------- diplomazia ----------
  const REL_N = { neutral: 'Nessun accordo', truce: 'Tregua', alliance: 'Alleanza' };
  const relRec = (a, b) => (V.dip || []).find(d => (d.a === a && d.b === b) || (d.a === b && d.b === a));
  function relChip(a, b) {
    const r = relRec(a, b), st = r ? r.st : 'neutral';
    return `<em class="relb ${st}" title="${esc(D.DIP[st].d)}">${st === 'alliance' ? IC('shake') : st === 'truce' ? IC('def') : IC('atk')}${REL_N[st]}${r && r.until ? ` fino al turno ${r.until}` : ''}</em>`;
  }
  const offerTxt = o => {
    const rt = r => Object.entries(r || {}).map(([k, v]) => `${v} ${D.RES_NAME[k].toLowerCase()}`).join(', ');
    if (o.kind === 'truce') return `Tregua di ${D.TRUCE_TURNS} turni`;
    if (o.kind === 'alliance') return 'Alleanza';
    const gv = rt(o.give), gt = rt(o.get);
    return gv && gt ? `Scambio: ${gv} in cambio di ${gt}` : gv ? `Tributo: ${gv}` : `Richiesta: ${gt}`;
  };
  ui.trade = null;
  function openDiplo() { $('#diplo').classList.remove('hidden'); renderDiplo(); }
  function renderDiplo() {
    if (!V || !V.players) return;
    const inc = (V.offers || []).filter(o => o.to === V.you), out = (V.offers || []).filter(o => o.from === V.you);
    const others = V.seats.map((x, i) => i).filter(i => i !== V.you);
    const offerRow = (o, mine) => { const who = mine ? o.to : o.from, f = D.FACTIONS[V.seats[who].fid]; return `<div class="dofr" style="--c:${f.color}">${G.emblem(V.seats[who].fid, 28)}<div><b>${mine ? 'A ' : 'Da '}${esc(V.seats[who].name)}</b><span>${esc(offerTxt(o))}</span><small>Scade al turno ${o.exp}</small></div>${mine ? `<button class="small ghost" data-dipcancel="${o.id}">Annulla</button>` : `<button class="small primary" data-dipyes="${o.id}">Accetta</button><button class="small" data-dipno="${o.id}">Rifiuta</button>`}</div>`; };
    const facRow = i => {
      const x = V.seats[i], f = D.FACTIONS[x.fid], p = V.players[i], rel = relC(i), alive = p.alive;
      const ai = x.ai ? `<span class="dai">IA ${esc((D.AIDIFF[x.diff] || D.AIDIFF.normal).n.toLowerCase())} · ${x.style === 'rnd' ? 'strategia sconosciuta' : 'strategia ' + esc((D.AISTYLE[x.style] || D.AISTYLE.balanced).n.toLowerCase())}</span>` : `<span class="dai">${x.online ? 'Giocatore collegato' : 'Giocatore non collegato'}</span>`;
      const pend = k => out.some(o => o.to === i && o.kind === k);
      const btns = !alive ? '<span class="hint">Eliminata</span>' : [
        rel === 'neutral' ? `<button class="small" data-dipprop="truce" data-to="${i}" ${pend('truce') ? 'disabled' : ''}>${IC('def')} Proponi tregua</button>` : '',
        rel !== 'alliance' ? `<button class="small" data-dipprop="alliance" data-to="${i}" ${pend('alliance') ? 'disabled' : ''}>${IC('shake')} Proponi alleanza</button>` : `<button class="small danger" data-dipbreak="${i}">Rompi l'alleanza</button>`,
        `<button class="small ${ui.trade && ui.trade.to === i ? 'primary' : ''}" data-diptrade="${i}">${IC('cr')} Scambio o tributo</button>`,
      ].join('');
      let trade = '';
      if (ui.trade && ui.trade.to === i) {
        const T = ui.trade, inp = (side, k) => `<label class="trin"><span class="ri" style="color:${D.RES.find(r => r.k === k).c}">${G.icon(k)}</span><span>${esc(D.RES_NAME[k])}</span><input type="number" min="0" step="1" inputmode="numeric" data-tside="${side}" data-tk="${k}" value="${T[side][k] || ''}" placeholder="0"${side === 'give' ? ` max="${Math.floor(me().res[k])}"` : ''}>${side === 'give' ? `<small>hai ${Math.floor(me().res[k])}</small>` : ''}</label>`;
        trade = `<div class="dtrade"><div><h5>Offri</h5>${D.TRADE_RES.map(k => inp('give', k)).join('')}</div><div><h5>Chiedi in cambio</h5>${D.TRADE_RES.map(k => inp('get', k)).join('')}</div>
          <p class="hint">Lascia vuota una colonna per un <b>tributo</b> (solo «Offri») o una <b>richiesta</b> (solo «Chiedi»). Le risorse passano di mano solo se l'altra fazione accetta.${x.ai ? ' L\'IA risponde subito: accetta se lo scambio le conviene.' : ''}</p>
          <div class="actions"><button class="primary" data-dipsend="${i}">Invia la proposta</button><button class="ghost" data-diptrade="${i}">Chiudi</button></div></div>`;
      }
      return `<div class="dfac ${alive ? '' : 'dead'}" style="--c:${f.color}"><div class="dfh">${G.emblem(x.fid, 40)}<div class="dfn"><b>${esc(x.name)}</b><span>${esc(f.name)} · ${p.score} punti · ${p.colonies} colonie · ${p.ships} navi</span>${ai}</div>${relChip(V.you, i)}</div><div class="dbtns">${btns}</div>${trade}</div>`;
    };
    const pairs = [];
    for (const d of V.dip || []) if (d.a !== V.you && d.b !== V.you) pairs.push(`<li>${esc(V.seats[d.a].name)} e ${esc(V.seats[d.b].name)}: ${relChip(d.a, d.b)}</li>`);
    $('#dipBox').innerHTML = `<div class="svhead">${IC('shake')}<div><small class="eyebrow">Turno ${V.turn}</small><h2>Diplomazia</h2></div><button class="ghost small au-x" data-dipclose aria-label="Chiudi">${IC('x')}</button></div>
      <p class="hint">Una <b>tregua</b> dura ${D.TRUCE_TURNS} turni: nessuno dei due può attaccare l'altro. Con un'<b>alleanza</b> condividete la visuale e le navi passano nei settori dell'alleato; chi la rompe resta in tregua per altri ${D.BREAK_TRUCE} turni. Puoi trattare anche quando non è il tuo turno. Le proposte scadono dopo ${D.OFFER_TURNS} turni.</p>
      ${inc.length ? `<h3 class="dsec">Proposte ricevute</h3>${inc.map(o => offerRow(o, false)).join('')}` : ''}
      ${out.length ? `<h3 class="dsec">Le tue proposte in attesa</h3>${out.map(o => offerRow(o, true)).join('')}` : ''}
      <h3 class="dsec">Fazioni</h3>${others.map(facRow).join('')}
      ${pairs.length ? `<h3 class="dsec">Accordi tra le altre fazioni</h3><ul class="dpairs">${pairs.join('')}</ul>` : ''}`;
  }
  async function dipCall(type, extra, okMsg) {
    try { await post('/api/act', { code: sess.code, token: sess.token, type, ...extra }); if (okMsg) toast(okMsg); return true; } catch (e) { toast(e.message, true); return false; }
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-dipyes],[data-dipno],[data-dipcancel],[data-dipprop],[data-dipbreak],[data-diptrade],[data-dipsend],[data-dipclose],[data-dipopen],[data-evgo]');
    if (!b || !V) return;
    const d = b.dataset;
    if (d.dipclose !== undefined) { $('#diplo').classList.add('hidden'); ui.trade = null; return; }
    if (d.dipopen !== undefined) { $('#evt').classList.add('hidden'); sessionStorage.setItem(evKey(), String(Math.max(...(me().events || []).map(x => x.id), 0))); openDiplo(); return; }
    if (d.evgo) { const [q, r] = d.evgo.split(',').map(Number); $('#evtNext') ? $('#evtNext').click() : $('#evt').classList.add('hidden'); ui.sel = key(q, r); centerOn(key(q, r), 1); renderPanel(); return; }
    if (d.dipyes) { if (await dipCall('dipAnswer', { id: +d.dipyes, yes: true }, 'Proposta accettata.') && b.closest('#evtBox')) { const n = $('#evtNext'); if (n) n.click(); } return; }
    if (d.dipno) { if (await dipCall('dipAnswer', { id: +d.dipno, yes: false }, 'Proposta rifiutata.') && b.closest('#evtBox')) { const n = $('#evtNext'); if (n) n.click(); } return; }
    if (d.dipcancel) { dipCall('dipCancel', { id: +d.dipcancel }, 'Proposta ritirata.'); return; }
    if (d.dipprop) { dipCall('dipPropose', { to: +d.to, kind: d.dipprop }, 'Proposta inviata.'); return; }
    if (d.dipbreak) { if (b.dataset.sure) dipCall('dipBreak', { to: +d.dipbreak }); else { b.dataset.sure = 1; b.textContent = 'Confermi? Clicca ancora'; } return; }
    if (d.diptrade) { const t = +d.diptrade; ui.trade = ui.trade && ui.trade.to === t ? null : { to: t, give: {}, get: {} }; renderDiplo(); return; }
    if (d.dipsend) {
      const T = ui.trade;
      if (await dipCall('dipPropose', { to: T.to, kind: 'trade', give: T.give, get: T.get }, 'Proposta di scambio inviata.')) { ui.trade = null; renderDiplo(); }
    }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (!t.dataset || !t.dataset.tside || !ui.trade) return;
    const v = Math.max(0, Math.floor(+t.value || 0));
    if (v) ui.trade[t.dataset.tside][t.dataset.tk] = v; else delete ui.trade[t.dataset.tside][t.dataset.tk];
  });
  $('#diplo').addEventListener('click', e => { if (e.target.id === 'diplo') { $('#diplo').classList.add('hidden'); ui.trade = null; } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#diplo').classList.contains('hidden')) { e.stopImmediatePropagation(); $('#diplo').classList.add('hidden'); ui.trade = null; } }, true);
  $('#btnDip').onclick = openDiplo;
  // eventi galattici attivi, come gettoni accanto al turno
  const GEV_IC = { ion: 'storm', raid: 'alien', relic: 'star', crisis: 'cr', boom: 'cr', meteor: 'comet', flare: 'en' };
  function gevChips() {
    return (V.gev || []).map(e => `<button class="gevchip gev-${e.id}" data-gevinfo="${e.id}" title="${esc(D.GEVENTS[e.id].d)}">${IC(GEV_IC[e.id])}<span>${esc(D.GEVENTS[e.id].n)}</span><small>fino al turno ${e.end}</small></button>`).join('');
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-gevinfo]');
    if (!b || !V) return;
    const ev = (V.gev || []).find(x => x.id === b.dataset.gevinfo), E0 = D.GEVENTS[b.dataset.gevinfo];
    $('#infoBox').innerHTML = `<div class="ihead"><span class="ev-ic">${IC(GEV_IC[ev.id])}</span><div><small class="eyebrow">Evento galattico in corso</small><h2>${esc(E0.n)}</h2></div><button class="ghost small" data-iclose aria-label="Chiudi">${IC('x')}</button></div>
      <div class="galfx gal-${ev.id}"><span></span><span></span><span></span></div><p>${esc(E0.d)}</p><p class="hint">Dal turno ${ev.start} al turno ${ev.end}.</p>${ev.q !== undefined ? `<div class="actions"><button data-evgo="${ev.q},${ev.r}" data-iclose>Mostra sulla mappa</button></div>` : ''}`;
    $('#info').classList.remove('hidden');
  });
  // ---------- tutorial guidato (partite create con «Tutorial guidato») ----------
  const did = new Set();
  const COACH = [
    { t: 'Benvenuto, comandante', h: 'Questa è una partita di prova contro un\'IA <b>facile</b> in una galassia piccola. Ti guido passo per passo: quasi tutti i passi si completano da soli quando fai l\'azione richiesta. Puoi saltare un passo o chiudere il tutorial in qualsiasi momento.' },
    { t: 'La galassia', el: '#btnFit', h: 'La mappa è fatta di <b>settori esagonali</b>. Trascina per spostarti e usa la rotella (o due dita sul telefono) per lo zoom. Il pulsante <b>Galassia</b> mostra tutta la mappa; le zone scure non le hai ancora esplorate.' },
    { t: 'Le risorse', el: '.hud-res', h: 'Qui vedi le tue risorse: crediti, metalli, energia, cibo, acqua, terre rare e scienza. Il numero piccolo verde o rosso è quanto <b>guadagni o perdi a ogni turno</b>. Energia, cibo e acqua invece si contano <b>pianeta per pianeta</b>: se su una colonia non bastano, lì alcuni edifici si spengono.' },
    { t: 'Seleziona una nave', h: '<b>Clic sinistro</b> sulla tua capitale (il pianeta con la bandierina del tuo colore) per selezionare una nave. Cliccando ancora lo stesso settore passi alla nave successiva. Il clic sinistro non muove mai niente.', check: () => !!ui.selUnit },
    { t: 'Muovi la nave', h: 'Gli esagoni colorati con il puntino sono quelli che la nave raggiunge in questo turno. <b>Clic destro</b> su uno di essi per muoverla (sul telefono: tocco lungo). Un clic destro su un settore lontano imposta una <b>rotta</b> che la nave segue da sola nei turni successivi.', check: () => did.has('move') || did.has('route') },
    { t: 'Apri la superficie', h: '<b>Doppio clic</b> sulla tua capitale: si apre la superficie del pianeta, divisa in zone. Qui costruisci gli edifici.', check: () => !!ui.surf },
    { t: 'Costruisci un edificio', h: 'Clicca una zona libera già esplorata e scegli un edificio: per iniziare vanno bene energia (solare) e metalli (miniera). Ogni edificio richiede qualche turno; ogni colonia ha un <b>cantiere</b> che accetta un nuovo ordine a turno. Le zone con il punto interrogativo si esplorano con una spedizione.', check: () => did.has('build') },
    { t: 'Gioca una carta', el: '.hud-hand', h: 'In basso ci sono le tue <b>carte</b>. Il numero nel cerchio è il costo in Punti Comando, che si ricaricano a ogni turno. Il pulsante <b>i</b> apre la scheda con tutti i dettagli. Gioca una carta.', check: () => did.has('play') },
    { t: 'La ricerca', el: '#btnResearch', h: 'Apri <b>Ricerca</b>: l\'albero delle tecnologie sblocca nuovi edifici, navi, potenziamenti e i <b>livelli II e III</b> degli edifici. La scienza arriva dai laboratori e dai relitti.', check: () => !$('#research').classList.contains('hidden') || did.has('research') },
    { t: 'Chiudi il turno', el: '#btnEnd', h: 'Quando hai finito clicca <b>Fine turno</b>. Gioca l\'IA, poi gli alieni; all\'inizio del tuo turno incassi le risorse e le costruzioni vanno avanti. Il riquadro «Cosa puoi fare» ti ricorda le azioni rimaste.', check: () => V.turn >= 2 },
    { t: 'Recupera un relitto', h: 'Seleziona l\'<b>esploratore</b> e portalo su un relitto (un rottame grigio). Poi premi <b>Recupera il relitto</b> nel pannello: risorse, carte e a volte carte speciali. Se non ne vedi, esplora un po\' o salta questo passo.', check: () => me().stats.salvage > 0, skip: true },
    { t: 'Fonda una colonia', h: 'Seleziona la <b>nave colonia</b>: i mondi liberi si illuminano con un cerchio verde e il pannello elenca i più vicini. Portala sopra uno di essi (può servire più di un turno) e premi <b>Fonda colonia</b>.', check: () => me().colonies >= 2, skip: true },
    { t: 'Il cantiere navale', h: 'Seleziona la tua capitale: nel pannello trovi lo <b>Spazioporto</b> con le navi che puoi varare, il loro costo e i turni di varo. Con lo spazioporto di livello più alto sblocchi navi più grandi. Prova a varare una nave.', check: () => did.has('buildShip'), skip: true },
    { t: 'Le squadre', h: 'Più navi nello stesso settore possono formare una <b>squadra</b> dal pannello della nave: si muove alla velocità della più lenta e in attacco sparano tutte insieme, ognuna con il proprio dado.', check: () => did.has('squad'), skip: true },
    { t: 'Combattimento, assedi e truppe', h: 'Con una nave armata selezionata, <b>clic destro</b> su un nemico accanto per attaccare: ogni colpo è un tiro di dado contro la difesa del bersaglio. Le navi da sole <b>non conquistano</b> i pianeti: servono il <b>dominio dell\'orbita</b>, le difese dimezzate e le <b>truppe da sbarco</b> (fanteria, carri, mech), che combattono turno dopo turno fino a controllare il 100% del pianeta. Torrette, bunker e truppe di presidio difendono le tue colonie, e le difese del pianeta sparano anche nelle battaglie in orbita.' },
    { t: 'Livelli e armi segrete', h: 'Gli edifici salgono ai <b>livelli II e III</b> con la ricerca. Più avanti arrivano le super navi, e ogni fazione ha un\'<b>arma segreta</b> finale: si vara solo dopo aver completato tutte le ricerche, con spazioporto, fabbrica e linea di assemblaggio al livello III.' },
    { t: 'La diplomazia', el: '#btnDip', h: 'Apri <b>Diplomazia</b>: puoi proporre <b>tregue</b> e <b>alleanze</b>, scambiare risorse, pagare o chiedere tributi. L\'IA risponde subito, secondo la sua strategia e la sua forza. Prova a proporre una tregua.', check: () => !$('#diplo').classList.contains('hidden') || did.has('dipPropose') },
    { t: 'Gli eventi galattici', h: 'Ogni tanto la galassia cambia: <b>tempeste ioniche</b> che rallentano le navi, <b>incursioni di predoni</b>, <b>reliquie aliene</b> da recuperare, crisi e boom economici, pioggie di meteore e brillamenti stellari. Gli eventi in corso compaiono accanto al numero del turno: cliccali per i dettagli.' },
    { t: 'Salva ed esci', el: '#btnSave', h: '<b>Salva ed esci</b> salva la partita sul tuo account: la ritrovi in «Le tue partite» da qualsiasi computer o telefono.' },
    { t: 'Tutorial completato', h: 'Ottimo lavoro, comandante! Puoi continuare questa partita oppure crearne una nuova dalla schermata iniziale, con più fazioni, IA più agguerrite e regole diverse. Le regole complete sono sempre in <b>Regole</b>.' },
  ];
  const coachKey = () => 'dp-coach-' + (sess && sess.code);
  let coach = null, coachHl = null;
  function loadCoach() { try { coach = JSON.parse(localStorage.getItem(coachKey()) || 'null'); } catch (e) { coach = null; } if (!coach) coach = { i: 0, done: false }; }
  function saveCoach() { try { localStorage.setItem(coachKey(), JSON.stringify(coach)); } catch (e) { /* ignora */ } }
  const coachOn = () => V && V.tutorial && V.phase === 'play' && coach && !coach.done;
  function coachGo(i) { coach.i = Math.max(0, Math.min(COACH.length - 1, i)); saveCoach(); renderCoach(); }
  function renderCoach() {
    let box = $('#coach');
    if (coachHl) { coachHl.classList.remove('coach-hl'); coachHl = null; }
    if (!coachOn() || $('#game').classList.contains('hidden')) { if (box) box.classList.add('hidden'); return; }
    if (!box) { box = document.createElement('aside'); box.id = 'coach'; box.className = 'coach'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Tutorial guidato'); $('#game').appendChild(box); }
    box.classList.remove('hidden');
    const st = COACH[coach.i], last = coach.i === COACH.length - 1;
    const auto = !!st.check;
    box.innerHTML = `<div class="coach-top"><span class="coach-n">Tutorial · ${coach.i + 1} di ${COACH.length}</span><button class="ghost small" id="coachX" title="Chiudi il tutorial" aria-label="Chiudi il tutorial">${IC('x')}</button></div>
      <span class="bar"><i style="width:${(coach.i + 1) / COACH.length * 100}%"></i></span>
      <h3>${esc(st.t)}</h3><p>${st.h}</p>
      ${auto ? `<p class="coach-wait">${IC('hourglass')} Il passo si completa da solo quando lo fai.</p>` : ''}
      <div class="coach-btns"><button class="small ghost" id="coachBack" ${coach.i ? '' : 'disabled'}>Indietro</button>${last ? '<button class="small primary" id="coachEnd">Fine</button>' : `<button class="small ${auto ? '' : 'primary'}" id="coachNext">${auto ? 'Salta' : 'Avanti'}</button>`}</div>`;
    $('#coachBack').onclick = () => coachGo(coach.i - 1);
    const nx = $('#coachNext'); if (nx) nx.onclick = () => coachGo(coach.i + 1);
    const en = $('#coachEnd'); if (en) en.onclick = () => { coach.done = true; saveCoach(); renderCoach(); toast('Tutorial completato. Buona conquista!'); };
    $('#coachX').onclick = () => { if ($('#coachX').dataset.sure) { coach.done = true; saveCoach(); renderCoach(); } else { $('#coachX').dataset.sure = 1; toast('Clicca di nuovo la × per chiudere il tutorial.'); } };
    if (st.el) { coachHl = $(st.el); if (coachHl) coachHl.classList.add('coach-hl'); }
  }
  setInterval(() => {
    if (!coachOn()) { if ($('#coach') && !$('#coach').classList.contains('hidden')) renderCoach(); return; }
    const st = COACH[coach.i];
    if (st.check) { let ok = false; try { ok = st.check(); } catch (e) { ok = false; } if (ok) { sfx('coins'); coachGo(coach.i + 1); } }
  }, 500);
  $('#btnTutorial').onclick = async () => {
    try {
      const r = await post('/api/create', { name: myName(), tutorial: true, fid: Math.floor(Math.random() * 4) });
      sess = { code: r.code, token: r.token }; saveSess(); ui.placed = false; connect();
    } catch (e) { toast(e.message, true); }
  };
  $('#btnSpecial').onclick = () => { $('#special').classList.remove('hidden'); renderSpecial(); };

  function openResearch() { $('#research').classList.remove('hidden'); renderResearch(); }
  $('#btnResearch').onclick = openResearch;
  // ---------- albero tecnologico (zoom e trascinamento) ----------
  const TT = { x: 0, y: 0, k: 1, sel: null, init: false, fitted: false, drag: null, moved: false };
  const TT_W = 250, TT_H = 128, TT_CX = 330, TT_RY = 158;
  const TT_COL = ['Edifici di base', 'Livello 1 · fondamenta', 'Livello 2 · specializzazione', 'Livello 3 · tecnologie avanzate', 'Livello 4 · fisica di frontiera', 'Livello 5 · super nave'];
  function ttLayout() {
    const ids = Object.keys(D.TECHS), pos = { base: { c: 0, i: 0 } }, cols = [['base']];
    const maxL = Math.max(...ids.map(D.techLevel));
    for (let lv = 1; lv <= maxL; lv++) {
      const list = ids.filter(id => D.techLevel(id) === lv);
      const bary = id => { const r = D.TECHS[id].req; return r.length ? r.reduce((t, x) => t + pos[x].i, 0) / r.length : ids.indexOf(id) * 0.01; };
      list.sort((a, b) => bary(a) - bary(b));
      list.forEach((id, i) => { pos[id] = { c: lv, i }; });
      cols.push(list);
    }
    const maxN = Math.max(...cols.map(c => c.length));
    const out = {};
    cols.forEach((list, c) => list.forEach((id, i) => { out[id] = { x: 40 + c * TT_CX, y: 70 + (i + (maxN - list.length) / 2) * TT_RY }; }));
    return { pos: out, w: 40 + (cols.length - 1) * TT_CX + TT_W + 40, h: 70 + maxN * TT_RY, cols: cols.length };
  }
  function ttState(id) {
    const techs = me().techs || [], sci = me().res.sci;
    if (id === 'base') return 'done';
    if (techs.includes(id)) return 'done';
    if (!D.canResearch(id, techs)) return 'lock';
    return sci >= D.TECHS[id].cost ? 'avail' : 'wait';
  }
  function ttUnlocks(id) {
    if (id === 'base') return { b: D.BASE_BUILDINGS, x: [] };
    const tc = D.TECHS[id], x = (tc.extra || []).slice();
    for (const [sid, sd] of Object.entries(D.SHIPS)) if (sd.tech === id && !x.some(e => e.includes(sd.n))) x.push(sd.n);
    for (const [uid, up] of Object.entries(D.UPGRADES)) if (up.tech === id) x.push('Potenziamento nave: ' + up.n);
    return { b: tc.unlocks, x };
  }
  function ttApply() { $('#ttWorld').style.transform = `translate(${TT.x}px,${TT.y}px) scale(${TT.k})`; }
  function ttFit() {
    const v = $('#ttView').getBoundingClientRect(), L = ttLayout();
    if (!v.width) return;
    TT.k = Math.max(0.35, Math.min(1.1, Math.min(v.width / L.w, (v.height - 30) / L.h)));
    TT.x = (v.width - L.w * TT.k) / 2; TT.y = Math.max(0, (v.height - L.h * TT.k) / 2);
    ttApply();
  }
  function ttZoom(f, cx, cy) {
    const v = $('#ttView').getBoundingClientRect();
    if (cx === undefined) { cx = v.width / 2; cy = v.height / 2; }
    const nk = Math.max(0.3, Math.min(2.2, TT.k * f));
    TT.x = cx - (cx - TT.x) * nk / TT.k; TT.y = cy - (cy - TT.y) * nk / TT.k; TT.k = nk;
    ttApply();
  }
  function ttInit() {
    if (TT.init) return; TT.init = true;
    const v = $('#ttView');
    v.addEventListener('wheel', e => { e.preventDefault(); const r = v.getBoundingClientRect(); ttZoom(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    v.addEventListener('pointerdown', e => { TT.moved = false; if (e.target.closest('button:not(.ttn)')) return; TT.drag = { x: e.clientX, y: e.clientY, ox: TT.x, oy: TT.y }; TT.moved = false; v.classList.add('grab'); });
    addEventListener('pointermove', e => { if (!TT.drag) return; const dx = e.clientX - TT.drag.x, dy = e.clientY - TT.drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) TT.moved = true; TT.x = TT.drag.ox + dx; TT.y = TT.drag.oy + dy; ttApply(); });
    addEventListener('pointerup', () => { TT.drag = null; v.classList.remove('grab'); });
    $('#ttIn').onclick = () => ttZoom(1.2); $('#ttOut').onclick = () => ttZoom(1 / 1.2); $('#ttFit').onclick = ttFit;
    $('#ttWorld').addEventListener('click', e => { if (TT.moved) return; const n = e.target.closest('[data-tt]'); if (n) { TT.sel = n.dataset.tt; renderResearch(); } });
  }
  function renderResearch() {
    ttInit();
    const techs = me().techs || [], sci = Math.floor(me().res.sci), col = myFac().color;
    $('#ttSci').innerHTML = `${resIcon('sci')}<b>${sci}</b> scienza disponibile · ${techs.length}/${Object.keys(D.TECHS).length} ricerche`;
    const L = ttLayout(), P = L.pos;
    const edges = [];
    const edge = (a, b, cls) => { const x1 = P[a].x + TT_W, y1 = P[a].y + TT_H / 2, x2 = P[b].x, y2 = P[b].y + TT_H / 2, m = (x1 + x2) / 2; edges.push(`<path class="${cls}" d="M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}"/>`); };
    for (const [id, tc] of Object.entries(D.TECHS)) {
      const st = ttState(id);
      const reqs = tc.req.length ? tc.req : ['base'];
      for (const r of reqs) { const rd = r === 'base' || techs.includes(r); edge(r, id, st === 'done' ? 'done' : rd ? (st === 'lock' ? 'part' : 'avail') : 'lock'); }
    }
    const heads = TT_COL.slice(0, L.cols).map((t, c) => `<div class="tthd" style="left:${40 + c * TT_CX}px;width:${TT_W}px">${esc(t)}</div>`).join('');
    const node = id => {
      const st = ttState(id), u = ttUnlocks(id), tc = D.TECHS[id];
      const name = id === 'base' ? 'Edifici di base' : tc.n;
      const icon = u.b.length ? `<img src="${G.buildingURL(u.b[0], col)}" alt="">` : `<span class="tti">${IC(id === 'iperspazio' ? 'warp' : 'up')}</span>`;
      const chip = id === 'base' ? '<span class="ttc d">sempre</span>' : st === 'done' ? `<span class="ttc d">${IC('check')}fatta</span>` : `<span class="ttc ${st === 'avail' ? 'a' : st === 'wait' ? 'w' : 'l'}">${resIcon('sci')}${tc.cost}</span>`;
      const thumbs = u.b.slice(0, 6).map(b => `<img title="${esc(D.BUILD[b].n)}" src="${G.buildingURL(b, col)}" alt="">`).join('') + u.x.slice(0, 2).map(x => `<span class="ttx">${esc(x.length > 28 ? x.slice(0, 26) + '…' : x)}</span>`).join('');
      const foot = id === 'base' ? `${u.b.length} edifici` : st === 'done' ? 'Completata' : st === 'avail' ? 'Pronta da ricercare' : st === 'wait' ? `Mancano ${tc.cost - sci} scienza` : 'Richiede: ' + tc.req.filter(r => !techs.includes(r)).map(r => D.TECHS[r].n).join(', ');
      return `<button class="ttn ${st} ${TT.sel === id ? 'sel' : ''} ${id === 'iperspazio' ? 'ult' : ''}" data-tt="${id}" style="left:${P[id].x}px;top:${P[id].y}px;width:${TT_W}px;height:${TT_H}px">
        <div class="ttnh">${icon}<b>${esc(name)}</b>${chip}</div><div class="ttnu">${thumbs}</div><small>${esc(foot)}</small></button>`;
    };
    $('#ttWorld').style.width = L.w + 'px'; $('#ttWorld').style.height = L.h + 'px';
    $('#ttWorld').innerHTML = `<svg class="tte" width="${L.w}" height="${L.h}">${edges.join('')}</svg>${heads}${['base', ...Object.keys(D.TECHS)].map(node).join('')}`;
    if (!TT.fitted) { requestAnimationFrame(() => { ttFit(); }); TT.fitted = true; } else ttApply();
    // pannello laterale
    const id = TT.sel || Object.keys(D.TECHS).find(t => ttState(t) === 'avail') || 'base';
    const st = ttState(id), u = ttUnlocks(id);
    let side;
    if (id === 'base') side = `<p class="tk">Sempre disponibili</p><h3>Edifici di base</h3><p class="bd">Si possono costruire fin dal primo turno, senza ricerche.</p>`;
    else {
      const tc = D.TECHS[id];
      const leads = Object.keys(D.TECHS).filter(t => D.TECHS[t].req.includes(id));
      side = `<p class="tk">Ricerca di livello ${D.techLevel(id)}</p><h3>${esc(tc.n)}</h3><span class="ttc big ${st === 'done' ? 'd' : st === 'avail' ? 'a' : st === 'wait' ? 'w' : 'l'}">${st === 'done' ? 'Completata' : st === 'avail' ? 'Disponibile' : st === 'wait' ? 'Serve più scienza' : 'Bloccata'}</span>
        <p class="bd">${esc(tc.d)}</p>
        <div class="tts-row"><label>Costo</label><span>${resIcon('sci')} <b>${tc.cost}</b> scienza · ne hai ${sci}</span></div>
        <div class="tts-row"><label>Richiede</label><span>${tc.req.length ? tc.req.map(r => `<a href="#" data-ttgo="${r}" class="${techs.includes(r) ? 'okc' : 'noc'}">${techs.includes(r) ? '✓ ' : ''}${esc(D.TECHS[r].n)}</a>`).join(', ') : 'Nessun requisito'}</span></div>
        ${leads.length ? `<div class="tts-row"><label>Apre la strada a</label><span>${leads.map(r => `<a href="#" data-ttgo="${r}">${esc(D.TECHS[r].n)}</a>`).join(', ')}</span></div>` : ''}`;
      if (st !== 'done') side += `<div class="tts-act"><button class="${st === 'avail' ? 'primary' : ''}" data-tech="${id}" ${st === 'avail' && myTurn() ? '' : 'disabled'}>${IC('research')}<span>${st === 'avail' ? 'Avvia la ricerca' : st === 'wait' ? `Mancano ${tc.cost - sci} scienza` : 'Completa prima i requisiti'}</span></button>${st === 'avail' && !myTurn() ? '<small class="noc">Non è il tuo turno.</small>' : ''}</div>`;
    }
    side += `<h4>Sblocca</h4>${u.b.map(b => `<div class="ttsb"><img src="${G.buildingURL(b, col)}" alt=""><div><b>${esc(D.BUILD[b].n)}</b><small>${esc(D.BUILD[b].d || '')}</small></div></div>`).join('')}${u.x.map(x => `<div class="ttsb x"><span class="tti">${IC('up')}</span><div><b>${esc(x)}</b></div></div>`).join('')}`;
    $('#ttSide').innerHTML = side;
    $('#ttSide').querySelectorAll('[data-ttgo]').forEach(a => a.onclick = e => { e.preventDefault(); TT.sel = a.dataset.ttgo; renderResearch(); });
    $('#ttSide').querySelectorAll('[data-tech]').forEach(b => b.onclick = () => act('research', { tech: b.dataset.tech }));
  }

  function renderMarket() {
    const p = me();
    $('#marketCards').innerHTML = p.market.map((id, i) => cardHTML(id, { i, price: D.CARDS[id].price, disabled: !myTurn() || p.res.sci < D.CARDS[id].price })).join('');
    document.querySelectorAll('#marketCards .card').forEach(el => el.onclick = () => act('buy', { i: +el.dataset.i }));
    $('#btnRefresh').disabled = !myTurn() || p.res.sci < 3;
  }

  // ---------- pannelli di combattimento e bottino ----------
  const evKey = () => 'dp-ev-' + V.code + '-' + V.you;
  function checkEvents() {
    const evs = me().events || [];
    const raw = sessionStorage.getItem(evKey());
    const maxId = evs.reduce((m, e) => Math.max(m, e.id), 0);
    if (raw === null) { sessionStorage.setItem(evKey(), String(maxId)); return; }
    if (!$('#evt').classList.contains('hidden')) { if (ui.evMode === 'new') updateEvtCount(); return; }
    const seen = +raw;
    const next = evs.find(e => e.id > seen);
    if (next) showEvent(next, 'new');
  }
  function pendingEvents() { const seen = +(sessionStorage.getItem(evKey()) || 0); return (me().events || []).filter(e => e.id > seen); }
  function updateEvtCount() { const n = pendingEvents().length - 1; const b = $('#evtNext'); if (b) b.textContent = n > 0 ? `Continua (${n} altri)` : 'Continua'; }
  const RES_ICON = k => `<span class="ri" style="color:${D.RES.find(r => r.k === k).c}">${G.icon(k)}</span>`;
  function lootHTML(ev) {
    const res = Object.entries(ev.loot.res || {}).filter(([, v]) => v);
    const cards = ev.loot.cards || [], sps = ev.loot.specials || [], pts = ev.loot.pts || 0;
    if (!res.length && !cards.length && !sps.length && !pts) return '';
    return `<div class="ev-loot"><h3>${G.icon('salvage')} Ricompense</h3>
      <div class="lres">${pts ? `<div class="lr pts"><span class="ri">${G.icon('star')}</span><b class="num">+${pts}</b><span>Punti dominio</span></div>` : ''}${res.map(([k, v]) => `<div class="lr">${RES_ICON(k)}<b class="num">+${v}</b><span>${esc(D.RES_NAME[k])}</span></div>`).join('')}</div>
      ${cards.length ? `<h4>Carte aggiunte alla mano</h4><div class="lcards">${cards.map(id => cardHTML(id, {})).join('')}</div>` : ''}
      ${sps.length ? `<h4>Carte speciali ottenute</h4><div class="lcards">${sps.map(id => spCard(id)).join('')}</div><p class="hint">Equipaggiale dalla sezione «Speciali» in alto.</p>` : ''}
    </div>`;
  }
  function portrait(x) {
    const col = x.seat >= 0 ? D.FACTIONS[V.seats[x.seat].fid].color : (x.race ? D.ALIENS[x.race].col : '#ff4f6a');
    if (x.type) return `<img src="${G.shipURL({ type: x.type, race: x.race }, col)}" alt="">`;
    if (x.kind === 'nest') return `<img src="${G.shipURL({ type: 'alien', race: x.race }, col)}" alt="">`;
    return `<span class="pic" style="color:${col}">${G.icon(x.kind === 'colony' ? 'planet' : 'alien')}</span>`;
  }
  function fighter(x, side) {
    const col = x.seat >= 0 ? D.FACTIONS[V.seats[x.seat].fid].color : '#ff6b7d';
    return `<div class="fside side-${side}" id="f${side}" style="--c:${col}">
      <div class="fpic">${portrait(x)}<span class="stamp"></span><span class="dmgfly"></span></div>
      <div class="fn">${esc(x.name)}</div><div class="fo">${esc(x.owner)}${x.seat === V.you ? ' (tu)' : ''}</div>
      <div class="hpbar"><i style="width:${(x.hp / x.max) * 100}%"></i><s style="left:${(x.hp / x.max) * 100}%;width:0"></s></div>
      <div class="hpt">${G.icon('hull')} Scafo <b class="num hpv">${x.hp}</b> / ${x.max}<span class="neg hpl"></span></div>
      ${x.mods && x.mods.length ? `<div class="tags">${x.mods.map(m => `<span class="tag mod">${esc(m)}</span>`).join('')}</div>` : ''}
    </div>`;
  }
  const chip = (n, v, cls) => `<span class="cchip ${cls || ''}"><em>${esc(n)}</em><b class="num">${v > 0 && cls !== 'base' ? '+' : ''}${v}</b></span>`;
  function combatResult(ev) {
    if (ev.role === 'att') {
      if (ev.defAfter.dead) return [ev.defAfter.conquered ? 'Colonia conquistata!' : ev.def.kind === 'natives' ? 'Nativi sottomessi!' : 'Vittoria!', 'win'];
      if (ev.attAfter.dead) return [isSquadEv(ev) ? 'Squadra distrutta' : 'Nave perduta', 'lose'];
      return ['Scontro senza vincitori', 'mid'];
    }
    if (ev.defAfter.dead) return [ev.def.kind === 'colony' ? (ev.defAfter.conquered ? 'Colonia conquistata dal nemico' : 'Colonia distrutta') : 'Nave perduta', 'lose'];
    if (ev.attAfter.dead) return ['Attacco respinto!', 'win'];
    return [ev.role === 'def' ? 'Hai resistito all\'attacco' : 'Scontro', 'mid'];
  }
  // ---- combattimento di squadra: un tiro per ogni nave ----
  const isSquadEv = ev => !!(ev.shots && ev.shots.length && ev.att && ev.att.members);
  function squadFighter(ev) {
    const col = ev.att.seat >= 0 ? D.FACTIONS[V.seats[ev.att.seat].fid].color : '#ff6b7d';
    const mem = ev.att.members;
    return `<div class="fside side-l squadf" id="fl" style="--c:${col}">
      <div class="sqhead"><div class="fpic sm"><img src="${squadURL(mem, col)}" alt=""><span class="dmgfly"></span></div><div><div class="fn">${esc(ev.att.name)}</div><div class="fo">${esc(ev.att.owner)}${ev.att.seat === V.you ? ' (tu)' : ''} · ${mem.length} navi</div></div></div>
      <div class="sqmembers">${mem.map(m => `<div class="sqm" id="sm${m.id}"><span class="stamp"></span><img src="${G.shipURL({ type: m.type }, col)}" alt=""><b>${esc(m.name)}</b><div class="hpbar"><i style="width:${m.hp / m.max * 100}%"></i><s style="left:${m.hp / m.max * 100}%;width:0"></s></div><small><span class="hpv">${m.hp}</span>/${m.max}</small></div>`).join('')}</div>
    </div>`;
  }
  function squadCombatHTML(ev) {
    const attCol = ev.att.seat >= 0 ? D.FACTIONS[V.seats[ev.att.seat].fid].color : '#ff6b7d';
    const defCol = ev.def.seat >= 0 ? D.FACTIONS[V.seats[ev.def.seat].fid].color : '#ff6b7d';
    const r0 = ev.shots[0].roll;
    return `<header class="ev-head pending" id="cbHead"><span class="ev-ic">${G.icon('fleet')}</span><div><small>Attacco di squadra · turno ${ev.turn} · ${esc(ev.where)}</small><h2 id="cbTitle">${ev.role === 'def' ? 'Una squadra nemica ti attacca!' : 'La squadra apre il fuoco…'}</h2></div></header>
      <div class="arena">
        ${squadFighter(ev)}
        <div class="amid"><div class="vs">VS</div><div class="beam" id="cbBeam"></div><div class="beam back" id="cbBeam2"></div></div>
        ${fighter(ev.def, 'r')}
      </div>
      <div class="cb-steps">
        <div class="cstep" data-st="def" style="--c:${defCol}"><span class="sl">${G.icon('def')} Difesa</span><div class="chips">${chip('base', r0.dBase, 'base')}${r0.dBon.map(b => chip(b.n, b.v, 'bonus')).join('')}${r0.dBon.length ? '' : '<span class="nob">nessun bonus speciale</span>'}</div><span class="formula">+ un dado per ogni colpo</span></div>
        ${ev.shots.map((sh, i) => { const r = sh.roll, atk = r.aTot - r.aRoll; return `<div class="cstep shot" data-st="s${i}" style="--c:${attCol}">
          <img class="shimg" src="${G.shipURL({ type: sh.type }, attCol)}" alt=""><span class="shn"><b>${esc(sh.name)}</b><small>attacco ${atk}${r.bon.length ? ` (${r.bon.map(b => esc(b.n) + ' ' + (b.v > 0 ? '+' : '') + b.v).join(', ')})` : ''}</small></span>
          <div class="die sm" id="sA${i}" style="--c:${attCol}">?</div><span class="dvs">contro</span><div class="die sm" id="sD${i}" style="--c:${defCol}">?</div>
          <span class="shcalc" id="sC${i}"></span>${r.mods.map(m => `<span class="cmod ${m.n === 'Colpo critico' ? 'crit' : 'eva'}">${esc(m.n)}</span>`).join('')}
          <span class="bigdmg xs" id="sX${i}">${sh.dmg}</span></div>`; }).join('')}
        <div class="cstep calc" data-st="calc"><span class="formula">Danni totali della squadra: ${ev.shots.map(sh => sh.dmg).join(' + ')}</span><span class="bigdmg">${ev.dmg}</span><small>danni</small></div>
        <div class="cstep ret" data-st="ret">${ev.ret ? `<span class="sl">${G.icon('def')} Contrattacco</span><span class="formula">${esc(ev.def.name)} risponde al fuoco su <b>${esc(ev.retTo ? ev.retTo.name : 'la squadra')}</b></span><span class="bigdmg sm">${ev.ret}</span><small>danni</small>` : ev.retBlocked ? `<span class="sl">${G.icon('def')} Contrattacco</span><span class="formula">bloccato (sarebbe stato ${ev.retBlocked})</span>` : `<span class="sl">${G.icon('def')} Contrattacco</span><span class="formula">nessuno${ev.defAfter.dead ? ': il bersaglio è stato abbattuto' : ''}</span>`}</div>
      </div>
      <div class="cb-end" id="cbEnd">
        ${ev.notes.length ? `<ul class="ev-notes">${ev.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        ${ev.role === 'att' ? lootHTML(ev) : ''}
      </div>`;
  }
  async function playSquad(ev, instant, run) {
    const box = $('#evtBox');
    const fast = () => instant || run.skip;
    const wait = ms => (fast() ? Promise.resolve() : new Promise(r => setTimeout(r, ms)));
    const alive = () => ui.cbRun === run;
    const show = st => { const el = box.querySelector(`[data-st="${st}"]`); if (el) el.classList.add('on'); };
    const live = !instant;
    if (live && window.Music) Music.battle(true);
    const endBattle = () => { if (live && window.Music) setTimeout(() => { if (!ui.cbRun || ui.cbRun === run) Music.battle(false); }, 1800); };
    const setBar = (el, hp0, hp, max) => {
      if (!el) return;
      el.querySelector('.hpbar i').style.width = (hp / max) * 100 + '%';
      const sEl = el.querySelector('.hpbar s'); sEl.style.left = (hp / max) * 100 + '%'; sEl.style.width = (Math.max(0, hp0 - hp) / max) * 100 + '%';
      const v = el.querySelector('.hpv'); if (v) v.textContent = hp;
    };
    const fly = (el, n) => { if (!el || fast()) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); const f = el.querySelector('.dmgfly'); if (f) { f.textContent = '−' + n; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); } };
    const rollDie = async (id, val) => {
      const d = $('#' + id); if (!d) return;
      if (!fast()) { d.classList.add('rolling'); for (let i = 0; i < 9 && !run.skip && alive(); i++) { d.textContent = 1 + Math.floor(Math.random() * 6); sfx('tick'); await new Promise(rs => setTimeout(rs, 45 + i * 6)); } d.classList.remove('rolling'); }
      d.textContent = val; d.classList.add('landed'); if (val === 6) d.classList.add('six');
      if (!fast()) sfx('land');
    };
    if (live) sfx('charge');
    await wait(450); if (!alive()) return endBattle();
    show('def'); await wait(600); if (!alive()) return endBattle();
    const fr = $('#fr');
    let tHp = ev.def.hp;
    for (let i = 0; i < ev.shots.length; i++) {
      const sh = ev.shots[i], r = sh.roll;
      show('s' + i); const mEl = $('#sm' + sh.id); if (mEl) mEl.classList.add('firing');
      await wait(200);
      await rollDie('sA' + i, r.aRoll); if (!alive()) return endBattle();
      await rollDie('sD' + i, r.dRoll); if (!alive()) return endBattle();
      $('#sC' + i).innerHTML = `${r.aTot} vs ${r.dTot}`;
      if (r.crit && !fast()) sfx('crit'); else if (r.evade && !fast()) sfx('evade');
      const beam = $('#cbBeam'); if (beam && !fast()) { beam.classList.remove('fire'); void beam.offsetWidth; beam.classList.add('fire'); sfx('shot'); }
      await wait(300); if (!alive()) return endBattle();
      box.querySelector(`[data-st="s${i}"]`).classList.add('hit');
      if (!fast()) sfx(sh.tHp <= 0 ? 'boom' : 'hit');
      if (fr) { fr.querySelector('.hpbar i').style.width = (sh.tHp / ev.def.max) * 100 + '%'; const sEl = fr.querySelector('.hpbar s'); sEl.style.left = (sh.tHp / ev.def.max) * 100 + '%'; sEl.style.width = (Math.max(0, ev.def.hp - sh.tHp) / ev.def.max) * 100 + '%'; fr.querySelector('.hpv').textContent = sh.tHp; fr.querySelector('.hpl').textContent = ` (−${ev.def.hp - sh.tHp})`; }
      fly(fr, sh.dmg); tHp = sh.tHp;
      if (mEl) mEl.classList.remove('firing');
      await wait(450); if (!alive()) return endBattle();
    }
    if (ev.defAfter.dead && fr) { fr.classList.add('dead'); fr.querySelector('.stamp').textContent = ev.defAfter.conquered ? 'Conquistata' : ev.defAfter.razed ? 'Rasa al suolo' : ev.def.kind === 'natives' ? 'Sottomessi' : 'Distrutto'; }
    show('calc'); await wait(700); if (!alive()) return endBattle();
    show('ret');
    if (ev.ret && ev.retTo) {
      const b2 = $('#cbBeam2'); if (b2 && !fast()) { b2.classList.add('fire'); sfx('shot'); }
      await wait(400); if (!alive()) return endBattle();
      const m0 = ev.att.members.find(m => m.id === ev.retTo.id), m1 = ev.attAfter.members.find(m => m.id === ev.retTo.id);
      const el = $('#sm' + ev.retTo.id);
      if (m0 && m1) { setBar(el, m0.hp, m1.hp, m0.max); if (el && !fast()) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } if (!fast()) sfx(m1.dead ? 'boom' : 'hit'); }
    }
    for (const m of ev.attAfter.members) if (m.dead) { const el = $('#sm' + m.id); if (el) { el.classList.add('dead'); el.querySelector('.stamp').textContent = 'Perduta'; } }
    await wait(600); if (!alive()) return endBattle();
    const [res, cls] = combatResult(ev);
    const head = $('#cbHead'); head.classList.remove('pending'); head.classList.add(cls, 'reveal');
    $('#cbTitle').textContent = res;
    if (live) sfx(cls === 'lose' ? 'lose' : 'win');
    if (live && ev.role === 'att') setTimeout(() => { if (alive()) lootSfx(ev); }, run.skip ? 300 : 1100);
    endBattle();
    $('#cbEnd').classList.add('on');
    const sk = $('#evtSkip'); if (sk) sk.classList.add('hidden');
    const nx = $('#evtNext') || $('#evtClose'); if (nx) { nx.disabled = false; nx.focus(); }
  }
  function combatHTML(ev) {
    if (isSquadEv(ev)) return squadCombatHTML(ev);
    const r = ev.roll && typeof ev.roll === 'object' ? ev.roll : null;
    const attCol = ev.att.seat >= 0 ? D.FACTIONS[V.seats[ev.att.seat].fid].color : '#ff6b7d';
    const defCol = ev.def.seat >= 0 ? D.FACTIONS[V.seats[ev.def.seat].fid].color : '#ff6b7d';
    return `<header class="ev-head pending" id="cbHead"><span class="ev-ic">${G.icon('atk')}</span><div><small>Combattimento · turno ${ev.turn} · ${esc(ev.where)}</small><h2 id="cbTitle">${ev.role === 'def' ? 'Sei sotto attacco!' : 'Combattimento in corso…'}</h2></div></header>
      <div class="arena">
        ${fighter(ev.att, 'l')}
        <div class="amid"><div class="vs">VS</div><div class="beam" id="cbBeam"></div><div class="beam back" id="cbBeam2"></div></div>
        ${fighter(ev.def, 'r')}
      </div>
      <div class="cb-steps">
        ${r ? `
        <div class="cstep" data-st="atk" style="--c:${attCol}"><span class="sl">${G.icon('atk')} Attacco</span><div class="chips">${chip('base', r.base, 'base')}${r.bon.map(b => chip(b.n, b.v, 'bonus')).join('')}${r.bon.length ? '' : '<span class="nob">nessun bonus speciale</span>'}</div></div>
        <div class="cstep" data-st="def" style="--c:${defCol}"><span class="sl">${G.icon('def')} Difesa</span><div class="chips">${chip('base', r.dBase, 'base')}${r.dBon.map(b => chip(b.n, b.v, 'bonus')).join('')}${r.dBon.length ? '' : '<span class="nob">nessun bonus speciale</span>'}</div></div>
        <div class="cstep dice-row" data-st="dice">
          <div class="dbox" style="--c:${attCol}"><div class="die" id="dieA">?</div><small>dado attacco</small><b class="dtot" id="totA"></b></div>
          <div class="dvs">contro</div>
          <div class="dbox" style="--c:${defCol}"><div class="die" id="dieD">?</div><small>dado difesa</small><b class="dtot" id="totD"></b></div>
        </div>
        <div class="cstep calc" data-st="calc"><span class="formula">Danni = attacco <b>${r.aTot}</b> − difesa <b>${r.dTot}</b> + 3</span>${r.mods.map(m => `<span class="cmod ${m.n === 'Colpo critico' ? 'crit' : 'eva'}">${esc(m.n)}: ${esc(m.t)}</span>`).join('')}<span class="bigdmg" id="cbDmg">${ev.dmg}</span><small>danni</small></div>
        ` : `<div class="cstep calc" data-st="calc"><span class="formula">${ev.fixed ? 'Attacco speciale da carta: danni fissi' : 'Danni inflitti'}</span><span class="bigdmg">${ev.dmg}</span><small>danni</small></div>`}
        <div class="cstep ret" data-st="ret">${ev.ret ? `<span class="sl">${G.icon('def')} Contrattacco</span><span class="formula">${esc(ev.def.name)} risponde al fuoco</span><span class="bigdmg sm">${ev.ret}</span><small>danni</small>` : ev.retBlocked ? `<span class="sl">${G.icon('def')} Contrattacco</span><span class="formula">bloccato (sarebbe stato ${ev.retBlocked})</span>` : `<span class="sl">${G.icon('def')} Contrattacco</span><span class="formula">nessuno</span>`}</div>
      </div>
      <div class="cb-end" id="cbEnd">
        ${ev.notes.length ? `<ul class="ev-notes">${ev.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        ${ev.role === 'att' ? lootHTML(ev) : ''}
      </div>`;
  }
  // ---- effetti sonori (public/sfx.js, volume separato dalla musica) ----
  const sfx = k => { if (window.Sfx) window.Sfx.play(k); };
  // suono del bottino in base a cosa contiene, uno dopo l'altro
  function lootSfx(ev) {
    const l = ev && ev.loot; if (!l) return;
    const seq = [];
    if (Object.values(l.res || {}).some(v => v)) seq.push('coins');
    if ((l.cards || []).length) seq.push('card');
    if ((l.specials || []).length) seq.push('special');
    if (l.pts) seq.push('pts');
    seq.forEach((k, i) => setTimeout(() => sfx(k), i * 450));
  }
  // ---- sequenza animata del combattimento ----
  async function playCombat(ev, instant) {
    const run = ui.cbRun = {};
    if (isSquadEv(ev)) return playSquad(ev, instant, run);
    const box = $('#evtBox');
    const wait = ms => (instant || run.skip ? Promise.resolve() : new Promise(r => setTimeout(r, ms)));
    const alive = () => ui.cbRun === run;
    const show = st => { const el = box.querySelector(`[data-st="${st}"]`); if (el) el.classList.add('on'); };
    const r = ev.roll && typeof ev.roll === 'object' ? ev.roll : null;
    const hp = (side, x, after) => {
      const f = $('#f' + side); if (!f) return;
      const lost = Math.max(0, x.hp - after.hp);
      f.querySelector('.hpbar i').style.width = (after.hp / x.max) * 100 + '%';
      const sEl = f.querySelector('.hpbar s'); sEl.style.left = (after.hp / x.max) * 100 + '%'; sEl.style.width = (lost / x.max) * 100 + '%';
      f.querySelector('.hpv').textContent = after.hp;
      f.querySelector('.hpl').textContent = lost ? ` (−${lost})` : '';
      if (lost && !instant && !run.skip) { f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); const fl = f.querySelector('.dmgfly'); fl.textContent = '−' + lost; fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go'); }
    };
    const kill = (side, x, after) => {
      const f = $('#f' + side); if (!f || !after.dead) return;
      f.classList.add('dead');
      f.querySelector('.stamp').textContent = after.conquered ? 'Conquistata' : after.razed ? 'Rasa al suolo' : x.kind === 'natives' ? 'Sottomessi' : 'Distrutto';
    };
    const rollDie = async (id, val) => {
      const d = $('#' + id); if (!d) return;
      if (!instant && !run.skip) {
        d.classList.add('rolling');
        for (let i = 0; i < 14 && !run.skip && alive(); i++) { d.textContent = 1 + Math.floor(Math.random() * 6); sfx('tick'); await new Promise(rs => setTimeout(rs, 55 + i * 6)); }
        d.classList.remove('rolling');
      }
      d.textContent = val; d.classList.add('landed');
      if (!instant && !run.skip) sfx('land');
      if (val === 6) d.classList.add('six');
    };
    const live = !instant;
    if (live && window.Music) Music.battle(true);
    const endBattle = () => { if (live && window.Music) setTimeout(() => { if (!ui.cbRun || ui.cbRun === run) Music.battle(false); }, 1800); };
    if (live) sfx('charge');
    await wait(450); if (!alive()) return endBattle();
    show('atk'); await wait(700); if (!alive()) return endBattle();
    show('def'); await wait(700); if (!alive()) return endBattle();
    if (r) {
      show('dice'); await wait(250);
      await rollDie('dieA', r.aRoll); if (!alive()) return endBattle();
      $('#totA').innerHTML = `${r.aTot - r.aRoll} + ${r.aRoll} = <span>${r.aTot}</span>`;
      if (r.crit && !instant && !run.skip) sfx('crit');
      await wait(350);
      await rollDie('dieD', r.dRoll); if (!alive()) return endBattle();
      $('#totD').innerHTML = `${r.dTot - r.dRoll} + ${r.dRoll} = <span>${r.dTot}</span>`;
      if (r.evade && !instant && !run.skip) sfx('evade');
      await wait(600); if (!alive()) return endBattle();
    }
    show('calc');
    const beam = $('#cbBeam'); if (beam && !instant && !run.skip) { beam.classList.add('fire'); sfx('shot'); }
    await wait(450); if (!alive()) return endBattle();
    if (!instant && !run.skip) sfx(ev.defAfter.dead ? 'boom' : 'hit');
    hp('r', ev.def, ev.defAfter);
    await wait(500); kill('r', ev.def, ev.defAfter);
    await wait(ev.defAfter.dead ? 900 : 500); if (!alive()) return endBattle();
    show('ret');
    if (ev.ret) {
      const b2 = $('#cbBeam2'); if (b2 && !instant && !run.skip) { b2.classList.add('fire'); sfx('shot'); }
      await wait(450); if (!alive()) return endBattle();
      if (!instant && !run.skip) sfx(ev.attAfter.dead ? 'boom' : 'hit');
    }
    hp('l', ev.att, ev.attAfter);
    await wait(400); kill('l', ev.att, ev.attAfter);
    await wait(500); if (!alive()) return endBattle();
    const [res, cls] = combatResult(ev);
    const head = $('#cbHead'); head.classList.remove('pending'); head.classList.add(cls, 'reveal');
    $('#cbTitle').textContent = res;
    if (live) sfx(cls === 'lose' ? 'lose' : 'win');
    if (live && ev.role === 'att') setTimeout(() => { if (alive()) lootSfx(ev); }, run.skip ? 300 : 1100);
    endBattle();
    $('#cbEnd').classList.add('on');
    const sk = $('#evtSkip'); if (sk) sk.classList.add('hidden');
    const nx = $('#evtNext') || $('#evtClose'); if (nx) { nx.disabled = false; nx.focus(); }
  }
  function eventHTML(ev) {
    if (ev.type === 'combat') return combatHTML(ev);
    if (ev.type === 'gal') return `<header class="ev-head gal reveal"><span class="ev-ic">${G.icon(GEV_IC[ev.key] || 'warp')}</span><div><small>Turno ${ev.turn} · Evento galattico</small><h2>${esc(ev.title)}</h2></div></header>
      <div class="galfx gal-${ev.key}"><span></span><span></span><span></span></div>
      <p class="ev-text">${esc(ev.text)}</p>${ev.where ? `<p class="ev-where">${esc(ev.where)}</p>` : ''}${ev.dur ? `<p class="hint">Durata: ${ev.dur} turni.</p>` : ''}${ev.q !== undefined ? `<div class="actions"><button data-evgo="${ev.q},${ev.r}">Mostra sulla mappa</button></div>` : ''}`;
    if (ev.type === 'dip') {
      const o = ev.offer && (V.offers || []).find(x => x.id === ev.offer);
      const f = ev.from !== undefined ? D.FACTIONS[V.seats[ev.from].fid] : null;
      return `<header class="ev-head dip reveal"><span class="ev-ic">${G.icon('shake')}</span><div><small>Turno ${ev.turn} · Diplomazia</small><h2>${esc(ev.title)}</h2></div></header>
        ${f ? `<div class="dipfrom" style="--c:${f.color}">${G.emblem(V.seats[ev.from].fid, 54)}<b>${esc(V.seats[ev.from].name)}</b></div>` : ''}
        <p class="ev-text">${esc(ev.text)}</p>
        ${o ? `<div class="actions"><button class="primary" data-dipyes="${o.id}">Accetta</button><button data-dipno="${o.id}">Rifiuta</button><button class="ghost" data-dipopen>Apri la diplomazia</button></div>` : ev.offer ? '<p class="hint">Hai già risposto a questa proposta, oppure è scaduta.</p>' : '<div class="actions"><button class="ghost" data-dipopen>Apri la diplomazia</button></div>'}`;
    }
    if (ev.inv) {
      const I = ev.inv, side = (t, parts, roll, tot, cls) => `<div class="invside ${cls}"><h4>${t}</h4>${parts.map(x => `<div><span>${esc(x.n)}</span><b>${x.v >= 0 ? '+' : ''}${x.v}</b></div>`).join('')}<div class="dice"><span>Dado</span><b>${roll}</b></div><div class="tot"><span>Totale</span><b>${tot}</b></div></div>`;
      if (I.ctl !== undefined) {
        const mine = I.role === 'att', head = I.end === 'win' ? (mine ? 'pianeta conquistato!' : 'colonia perduta') : I.end === 'lost' ? (mine ? 'invasione fallita' : 'invasione respinta!') : `controllo ${mine ? 'tuo' : 'nemico'} al ${I.ctl}%`;
        const pics = (l, seat) => l.map(t => `<img src="${G.shipURL({ type: t.type }, facColor(seat))}" alt="" title="${esc(t.name)}">`).join('');
        return `<header class="ev-head ${I.win ? 'win' : 'lose'} reveal"><span class="ev-ic">${G.icon('atk')}</span><div><small>Turno ${ev.turn} · ${esc(ev.src || '')}</small><h2>${esc(ev.title)}: ${head}</h2></div></header>
        <div class="invfx battle"><div class="invtroops lt">${pics(I.troops, I.s)}</div><div class="invtroops rt">${pics(I.garTroops, I.owner)}</div></div>
        <div class="ctl big ${mine ? 'mine' : 'foe'}" style="--from:${I.ctl0}%"><i style="width:${I.ctl}%"></i><b>${I.ctl0}% → ${I.ctl}% sotto controllo degli invasori</b></div>
        <div class="invgrid">${side(`Invasori · ${esc(D.STANCES[I.stance].n)}`, I.parts, I.aRoll, I.aTot, 'att')}${side('Guarnigione', I.gar, I.dRoll, I.dTot, 'def')}</div>
        <ul class="ev-notes">${ev.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>${lootHTML(ev)}`;
      }
      return `<header class="ev-head ${I.win ? 'win' : 'lose'} reveal"><span class="ev-ic">${G.icon('colony')}</span><div><small>Turno ${ev.turn} · ${esc(ev.src || '')}</small><h2>${esc(ev.title)}: ${I.win ? 'vittoria' : 'respinta'}</h2></div></header>
        <div class="invfx"><div class="invtroops">${I.troops.map(t => `<img src="${G.shipURL({ type: t.type }, myFac().color)}" alt="" title="${esc(t.name)}">`).join('')}</div></div>
        <div class="invgrid">${side('Truppe sbarcate', I.parts, I.aRoll, I.aTot, 'att')}${side('Guarnigione', I.gar, I.dRoll, I.dTot, 'def')}</div>
        ${ev.notes.length ? `<ul class="ev-notes">${ev.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}${lootHTML(ev)}`;
    }
    if (ev.sup) return `<header class="ev-head win reveal supev"><span class="ev-ic">${G.icon(ev.sup === 'annihilate' ? 'moon' : ev.sup)}</span><div><small>Turno ${ev.turn} · ${esc(ev.src || '')}</small><h2>${esc(ev.title)}</h2></div></header>
      <div class="supfx ${ev.sup}"><img src="${G.shipURL({ type: ev.ship || 'star' }, myFac().color)}" alt=""><div class="supbeam"></div><div class="supboom"></div></div>
      ${ev.notes.length ? `<ul class="ev-notes">${ev.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}${lootHTML(ev)}`;
    return `<header class="ev-head win reveal"><span class="ev-ic">${G.icon(ev.loot.specials.length && !Object.keys(ev.loot.res).length ? 'star' : 'salvage')}</span><div><small>Turno ${ev.turn}${ev.src ? ' · ' + esc(ev.src) : ''}</small><h2>${esc(ev.title)}</h2></div></header>
      ${ev.notes.length ? `<ul class="ev-notes">${ev.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      ${lootHTML(ev) || '<p class="hint">Niente di utile questa volta.</p>'}`;
  }
  function showEvent(ev, mode) {
    ui.evMode = mode; ui.evCur = ev; ui.cbRun = null;
    const evs = me().events || [];
    const idx = evs.findIndex(e => e.id === ev.id);
    const isCombat = ev.type === 'combat';
    const skip = isCombat ? `<button id="evtSkip">Salta animazione</button>` : '';
    const foot = mode === 'new'
      ? `${skip}<span class="hint"></span><button id="evtNext" class="primary" ${isCombat ? 'disabled' : ''}>Continua</button>`
      : `<button id="evtPrev" ${idx > 0 ? '' : 'disabled'}>← Precedente</button><span class="hint">${idx + 1} di ${evs.length}</span>${isCombat ? '<button id="evtReplay">Rivedi lo scontro</button>' : ''}<button id="evtOlder" ${idx < evs.length - 1 ? '' : 'disabled'}>Successivo →</button><button id="evtClose" class="primary">Chiudi</button>`;
    $('#evtBox').innerHTML = eventHTML(ev) + `<footer class="modal-foot ev-foot">${foot}</footer>`;
    $('#evtBox').classList.toggle('combat', isCombat);
    $('#evt').classList.remove('hidden');
    if (isCombat) playCombat(ev, mode === 'log');
    else if (mode === 'new') lootSfx(ev);
    const sk = $('#evtSkip'); if (sk) sk.onclick = () => { if (ui.cbRun) ui.cbRun.skip = true; };
    if (mode === 'new') {
      updateEvtCount();
      $('#evtNext').onclick = () => {
        sessionStorage.setItem(evKey(), String(Math.max(ev.id, +(sessionStorage.getItem(evKey()) || 0))));
        ui.cbRun = null;
        $('#evt').classList.add('hidden');
        const n = pendingEvents()[0];
        if (n) showEvent(n, 'new');
      };
      if (!isCombat) $('#evtNext').focus();
    } else {
      $('#evtClose').onclick = () => { ui.cbRun = null; $('#evt').classList.add('hidden'); };
      $('#evtPrev').onclick = () => showEvent(evs[idx - 1], 'log');
      $('#evtOlder').onclick = () => showEvent(evs[idx + 1], 'log');
      const rp = $('#evtReplay'); if (rp) rp.onclick = () => showEvent(ev, 'replay');
    }
  }
  $('#btnEvents').onclick = () => {
    const evs = me().events || [];
    if (!evs.length) { toast('Nessun combattimento o bottino da mostrare per ora.'); return; }
    showEvent(evs[evs.length - 1], 'log');
  };
  document.addEventListener('keydown', e => { if ((e.key === 'Escape' || e.key === ' ') && !$('#evt').classList.contains('hidden')) { e.preventDefault(); const sk = $('#evtSkip'); if (sk && !sk.classList.contains('hidden') && ui.cbRun && !ui.cbRun.skip) { sk.click(); return; } const b = $('#evtNext') || $('#evtClose'); if (b && !b.disabled) b.click(); } });

  function renderOver() {
    $('#over').classList.remove('hidden');
    const w = V.winner;
    $('#overTitle').textContent = w === V.you ? 'Hai conquistato lo spazio profondo!' : w >= 0 ? `Vince ${V.seats[w].name}` : 'Gli alieni hanno vinto';
    const rows = V.players.map((p, i) => [i, p.score]).sort((a, b) => b[1] - a[1]);
    $('#overBody').innerHTML = `<table class="scoretable">${rows.map(([i, s]) => `<tr><td>${G.emblem(V.players[i].fid, 18)} ${esc(V.seats[i].name)}</td><td>${esc(D.FACTIONS[V.players[i].fid].name)}</td><td class="n">${s} punti</td></tr>`).join('')}</table>`;
  }

  // ---------- superficie ----------
  const sc = $('#surfCanvas'), sctx = sc.getContext('2d');
  let SW = 0, SH = 0, sLayout = null;
  const sro = new ResizeObserver(() => { if (ui.surf) drawSurface(); }); sro.observe(sc);
  function openSurface(k) { ui.surf = k; ui.surfTile = null; ui.sv = { z: 1, x: 0, y: 0 }; $('#surface').classList.remove('hidden'); renderSurface(); }
  function closeSurface() { ui.surf = null; $('#surface').classList.add('hidden'); }
  $('#surfClose').onclick = closeSurface;

  // numeri brevi con la virgola italiana
  const fmtN = v => { const r = Math.round(v * 10) / 10; return String(r).replace('.', ','); };
  const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtN(Math.abs(v));
  const RICH_N = ['Scarsa', 'Normale', 'Ricca', 'Abbondante'];
  const TERR_D = {
    piana: 'Terreno solido e pianeggiante: accoglie quasi tutti gli edifici standard, senza bonus particolari.',
    montagna: 'Rilievi pieni di minerali: qui le miniere producono il doppio dei metalli.',
    cratere: 'Conca da impatto, stabile e riparata: si costruisce come in pianura.',
    ghiaccio: 'Acqua congelata a portata di trivella: gli estrattori di ghiaccio rendono il doppio.',
    fertile: 'Suolo vivo e umido: i biodomi agricoli producono il doppio del cibo.',
    cristalli: 'Vene di cristalli di terre rare: le raffinerie rendono il doppio.',
    termico: 'Calore che risale dal sottosuolo: le centrali geotermiche rendono il doppio (e si possono costruire solo qui o sulla lava).',
    rovine: 'Resti di una civiltà scomparsa: un laboratorio costruito qui studia i reperti e produce il doppio della scienza.',
    acqua: 'Mare aperto, niente fondamenta: gli edifici normali affondano. Qui vanno solo le piattaforme di dissalazione.',
    lava: 'Roccia fusa: nessuna fondamenta regge, tranne quelle delle centrali geotermiche.',
    nube: 'Strato di nubi di un gigante gassoso: solo strutture fluttuanti (energia, magazzini, laboratori, difese) e collettori di gas.',
    tempesta: 'Vortice di tempesta perenne: impossibile costruire qualsiasi cosa.',
  };
  const terrCache = new Map();
  function terrURL(tt, ptype) {
    const k = tt + ptype;
    if (!terrCache.has(k)) {
      const c = document.createElement('canvas'); c.width = c.height = 120;
      G.drawTerrain(c.getContext('2d'), 60, 60, 58, tt, 4242, ptype);
      terrCache.set(k, c.toDataURL());
    }
    return terrCache.get(k);
  }
  const rchipH = (k, v, label, why, cls) => `<span class="rchip ${cls || (v > 0 ? 'pos' : v < 0 ? 'neg' : '')}">${resIcon(k)}<b>${sgn(v)}</b><small>${esc(label || D.RES_NAME[k])}</small>${why && why.length ? `<em>${why.map(w => `<i class="${w.c}">${esc(w.t)}</i>`).join('')}</em>` : ''}</span>`;
  const fxChip = (icon, txt, sub) => `<span class="rchip fx">${IC(icon)}<b>${esc(txt)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>`;

  // effetti reali di un edificio su una certa zona di una certa colonia, con il perché dei numeri
  function bEffects(bid, terr, o, lv) {
    const b = D.BUILD[bid], fac = myFac(), out = { prod: [], use: [], fx: [], tips: [] };
    lv = lv || 1; const lm = D.LV_MULT[lv];
    for (const k in b.prod || {}) {
      let v = b.prod[k] * lm; const why = [];
      if (lv > 1) why.push({ t: `×${fmtN(lm)} livello ${ROMAN[lv]}`, c: 'good' });
      if (b.bonus && b.bonus === terr) { v *= 2; why.push({ t: '×2 ' + D.TERR[terr].n.toLowerCase(), c: 'good' }); }
      if (b.r && k === b.r) {
        const m = R.richMult(o.rich[b.r]);
        if (m !== 1) why.push({ t: `×${fmtN(m)} sottosuolo ${RICH_N[o.rich[b.r]].toLowerCase()}`, c: m > 1 ? 'good' : 'bad' });
        v *= m;
      }
      if (['cr', 'met', 'food', 'sci'].includes(k)) {
        const m = D.mod(fac, k);
        if (m !== 1) why.push({ t: `×${fmtN(m)} ${fac.name}`, c: m > 1 ? 'good' : 'bad' });
        v *= m;
      }
      out.prod.push({ k, v, why });
    }
    for (const k in b.use || {}) out.use.push({ k, v: -b.use[k] });
    if (b.up) out.use.push({ k: 'en', v: -Math.round(b.up * D.LV_UP[lv]), label: 'Energia (manutenzione)' });
    if (b.store) out.fx.push(['store', `+${Math.round(b.store * lm)} capacità`, 'per ogni risorsa immagazzinabile']);
    if (b.def) out.fx.push(['def', `+${Math.round(Math.round(b.def * lm) * D.mod(fac, 'def'))} difesa`, `e +${Math.round(Math.round(b.def * lm) * D.mod(fac, 'def'))} integrità massima`]);
    if (b.vis) out.fx.push(['eye', `+${Math.round(b.vis * (lv > 1 ? 1 + (lv - 1) / 3 : 1))} raggio visivo`, 'vedi più lontano nella galassia']);
    if (b.hand) out.fx.push(['info', `+${b.hand} carta in mano`, 'massimo +2 in totale']);
    if (b.cp) out.fx.push(['next', `+${b.cp} Punto Comando`, 'un\'azione in più ogni turno']);
    if (bid === 'factory' || bid === 'assembly') out.fx.push(['build', '+1 cantiere', 'un ordine e un lavoro in più per turno (max 4)']);
    if (bid === 'factory') out.fx.push(['fleet', '−10% costo navi', 'per fabbrica, fino a −30%']);
    if (bid === 'port') out.fx.push(['fleet', 'Costruisci navi qui', lv >= 3 ? 'livello III: tutte le navi, anche corazzate e super navi' : lv === 2 ? 'livello II: caccia, fregate, bombardieri e navi civili e industriali' : 'livello I: navi di base · ripara e potenzia le navi in orbita']);
    if (bid === 'qlab' || bid === 'alab') out.fx.push(['research', 'Super nave', 'serve, con laboratorio e spazioporto di livello III, per il Distruttore Iperstellare']);
    if (bid === 'xeno') out.fx.push(['alien', 'Danni alieni dimezzati', 'su questa colonia']);
    if (b.ret) out.fx.push(['atk', `+${Math.round(b.ret * lm)} contrattacco`, 'contro chi attacca la colonia']);
    if (b.gdef) out.fx.push(['colony', `+${Math.round(b.gdef * lm)} guarnigione`, 'contro gli sbarchi nemici']);
    if (b.def || b.ret) out.fx.push(['fleet', 'Fuoco verso l\'orbita', 'aiuta le tue navi quando si combatte sopra il pianeta']);
    if (bid === 'barracks') out.fx.push(['colony', `+${lv} posti di presidio`, 'e leva di fanteria, una volta per turno']);
    if (b.hpb) out.fx.push(['def', `+${Math.round(b.hpb * lm)} integrità massima`, '']);
    if (b.silo) out.fx.push(['atk', `${Math.round(b.silo * lm)} danni a 2 navi nemiche`, 'entro 1 esagono, a ogni tuo turno']);
    if (b.ion) out.fx.push(['move', 'Motori fritti', 'la nave colpita dal contrattacco resta ferma']);
    if (bid === 'barracks') out.fx.push(['fleet', 'Addestra truppe e mech', 'con uno spazioporto · livello II per i mech, III per il Titano']);
    if (bid === 'cryo') out.fx.push(['food', 'Conserva il cibo', '']);
    if (b.bonus && b.bonus !== terr) out.tips.push(`Su ${D.TERR[b.bonus].n.toLowerCase()} renderebbe il doppio.`);
    if (b.r) out.tips.push(`La resa dipende dalla ricchezza di ${D.RES_NAME[b.r].toLowerCase()} del pianeta: qui è ${RICH_N[o.rich[b.r]].toLowerCase()} (×${fmtN(R.richMult(o.rich[b.r]))}).`);
    return out;
  }

  // statistiche di una colonia, contando le navi cantiere in orbita
  // bilancio del pianeta: energia, cibo e acqua devono bastare qui, non arrivano da altre colonie
  function balHTML(st, compact) {
    const RN = k => D.RES_NAME[k].toLowerCase();
    const rows = R.BAL.map(k => { const b = st.bal[k], c = D.RES.find(r => r.k === k).c, short = st.off.some(o => o.k === k);
      return `<div class="balr ${short ? 'short' : b.net < 1 ? 'tight' : 'ok'}" style="--rc:${c}">${resIcon(k)}<span class="baln">${esc(D.RES_NAME[k])}</span><span class="balv">prod. <b>${fmtN(b.prod)}</b> · cons. <b>${fmtN(b.use)}</b></span><b class="balnet">${(b.net >= 0 ? '+' : '') + fmtN(b.net)}${short ? '<small>non basta</small>' : ''}</b></div>`; }).join('');
    const off = st.off.length ? `<div class="baloff">${IC('x')}<div><b>${st.off.length === 1 ? '1 edificio spento' : st.off.length + ' edifici spenti'}</b><span>${st.off.map(o => `${esc(D.BUILD[o.b].n)} (manca ${RN(o.k)})`).join(', ')}</span><small>Gli edifici spenti non producono e non danno effetti finché il pianeta non ha abbastanza risorse.</small></div></div>` : '';
    return `<div class="bal ${compact ? 'compact' : ''}">${rows}</div>${off}`;
  }
  function colSt(o) {
    const h = Object.values(V.hexes).find(x => x.obj === o);
    const n = h ? V.units.filter(u => u.s === o.owner && u.q === h.q && u.r === h.r && D.SHIPS[u.type] && D.SHIPS[u.type].yard).length : 0;
    return R.colonyStats(o, myFac(), { slots: Math.min(1, n) });
  }
  const ROMAN = ['', 'I', 'II', 'III'];
  function surfOrders(o, st) {
    const used = o.col.ord && o.col.ord.t === V.turn ? o.col.ord.n : 0;
    return Math.max(0, st.slots - used);
  }

  function renderSurface() {
    const h = V.hexes[ui.surf];
    if (!h || !h.obj || h.obj.owner !== V.you || !h.obj.tiles) { closeSurface(); return; }
    const o = h.obj, pt = D.PTYPES[o.ptype];
    const st = colSt(o), p = me();
    $('#surfTitle').textContent = o.name;
    $('#surfSub').innerHTML = [
      [o.kind === 'moon' ? 'orbit' : 'planet', `${o.kind === 'moon' ? 'Satellite' : 'Pianeta'} ${pt.n.toLowerCase()}`],
      ['zones', D.SIZES[o.size].n], ['grav', `${o.grav} g`], ['temp', `${o.temp} °C`], ['atmo', `Atmosfera ${o.atmo.toLowerCase()}`],
    ].map(([i, t]) => `<span class="trait">${IC(i)}${esc(t)}</span>`).join('') +
      `<span class="trait rich"><b>Sottosuolo</b>${['met', 'water', 'food', 'rare'].map(k => `<span title="${esc(D.RES_NAME[k])}: ${RICH_N[o.rich[k]]}">${resIcon(k)}${pips(o.rich[k])}</span>`).join('')}</span>`;
    const ordLeft = surfOrders(o, st), active = Math.min(st.queue, st.slots), rev = o.tiles.filter(x => x.rev).length;
    const tile = (icon, label, big, sub, extra, cls) => `<div class="sst ${cls || ''}">${IC(icon)}<label>${label}</label><b>${big}</b>${extra || ''}<small>${sub}</small></div>`;
    const hpPct = Math.min(100, o.col.hp / st.maxhp * 100);
    const tiles = tile('def', 'Integrità', `${o.col.hp}<span>/${st.maxhp}</span>`, hpPct < 100 ? 'Si ripara di 3 punti ogni turno' : 'Colonia intatta', `<span class="bar"><i style="width:${hpPct}%;background:${hpPct < 35 ? 'var(--bad)' : hpPct < 70 ? '#ffc23d' : 'var(--good)'}"></i></span>`) +
      tile('hull', 'Difesa', st.def, st.def ? 'Riduce i danni degli attacchi' : 'Nessuna difesa: costruisci torrette') +
      tile('build', 'Cantieri', `${active}<span>/${st.slots}</span>`, `${st.queue > st.slots ? `${st.queue - st.slots} in coda · ` : ''}ordini rimasti: <b class="${ordLeft ? 'okc' : 'noc'}">${ordLeft}</b>`, '', ordLeft ? '' : 'warn') +
      tile('zones', 'Spedizione', o.col.exp === V.turn ? 'Inviata' : 'Pronta', `Zone esplorate ${rev}/${o.tiles.length}`, '', o.col.exp === V.turn ? 'dim' : 'ok') +
      tile('store', 'Stoccaggio', `+${st.store}`, `Capacità dell'impero: ${p.totals.store}`);
    const res = D.RES.map(r => {
      const net = st.net[r.k], use = st.use[r.k] + (r.k === 'en' ? st.up : 0);
      const have = Math.floor(p.res[r.k] || 0), capped = D.CAPPED.includes(r.k);
      return `<div class="ssr ${net > 0 ? 'pos' : net < 0 ? 'neg' : 'zero'}" style="--rc:${r.c}"><div class="ssr-h">${resIcon(r.k)}<span>${esc(r.n)}</span></div><b>${net > 0 ? '+' : ''}${net}<small>/turno</small></b><small>prod. ${st.prod[r.k]} · cons. ${use}</small><small class="have">scorte ${have}${capped ? ` / ${p.totals.store}` : ''}</small></div>`;
    }).join('');
    $('#surfStats').innerHTML = `<div class="ss-tiles">${tiles}</div><div class="ss-res-title">Bilancio del pianeta: energia, cibo e acqua devono bastare qui</div>${balHTML(st)}<div class="ss-res-title">Produzione di questa colonia, al netto dei consumi</div><div class="ss-res">${res}</div>`;
    drawSurface();
    renderSurfPanel();
  }

  const buildQueueC = o => o.tiles.filter(t => t.c).sort((a, b) => a.c.o - b.c.o);
  function drawSurface() {
    const h = ui.surf && V.hexes[ui.surf];
    if (!h || !h.obj.tiles) return;
    const o = h.obj, pt = D.PTYPES[o.ptype];
    const r = sc.getBoundingClientRect();
    SW = r.width; SH = r.height;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    sc.width = SW * dpr; sc.height = SH * dpr;
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rad = D.SIZES[o.size].rad;
    const sv = ui.sv || (ui.sv = { z: 1, x: 0, y: 0 });
    const fit = Math.min(SW / (SQ3 * (2 * rad + 1) + 0.4), SH / (3 * rad + 2.4));
    const s = fit * sv.z;
    sLayout = { s, fit, cx: SW / 2 + sv.x, cy: SH / 2 + sv.y };
    const g = sctx.createRadialGradient(SW / 2, SH * 0.2, 10, SW / 2, SH / 2, Math.max(SW, SH));
    g.addColorStop(0, G.shade(pt.col[1], -0.3)); g.addColorStop(1, '#03050a');
    sctx.fillStyle = g; sctx.fillRect(0, 0, SW, SH);
    const pos = t => [sLayout.cx + s * SQ3 * (t.q + t.r / 2), sLayout.cy + s * 1.5 * t.r];
    const col = myFac().color, offL = colSt(o).off;
    o.tiles.forEach((t, i) => {
      const [x, y] = pos(t);
      if (t.rev) {
        G.drawTerrain(sctx, x, y, s - 1.5, t.t, o.seed + i * 97, o.ptype);
        if (t.b) G.drawBuilding(sctx, t.b, x, y + s * 0.08, s * 0.95, col);
        const offB = t.b && offL.find(z => z.i === i);
        if (offB) {
          G.hexPath(sctx, x, y, s - 2); sctx.fillStyle = 'rgba(5,8,15,.55)'; sctx.fill();
          sctx.strokeStyle = 'rgba(255,95,109,.9)'; sctx.lineWidth = 2; sctx.setLineDash([5, 4]); G.hexPath(sctx, x, y, s - 5); sctx.stroke(); sctx.setLineDash([]);
          const fs = Math.max(10, Math.round(s * 0.16));
          sctx.fillStyle = 'rgba(40,8,14,.9)'; sctx.beginPath(); sctx.roundRect(x - s * 0.44, y - s * 0.12, s * 0.88, fs * 1.6, 5); sctx.fill();
          sctx.fillStyle = '#ff8a96'; sctx.font = `700 ${fs}px "Chakra Petch", sans-serif`; sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
          sctx.fillText('SPENTO', x, y - s * 0.12 + fs * 0.8); sctx.textBaseline = 'alphabetic';
        }
        if (t.b && (t.lv || 1) > 1) {
          const lx = x + s * 0.42, ly = y - s * 0.5, lr = Math.max(8, s * 0.17);
          sctx.fillStyle = t.lv >= 3 ? '#ffc23d' : '#7ff0ff'; sctx.beginPath(); sctx.arc(lx, ly, lr, 0, TAU); sctx.fill();
          sctx.strokeStyle = '#05080f'; sctx.lineWidth = 2; sctx.stroke();
          sctx.fillStyle = '#05080f'; sctx.font = `700 ${Math.round(lr * 1.05)}px "Chakra Petch", sans-serif`; sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
          sctx.fillText(ROMAN[t.lv], lx, ly + 0.5); sctx.textBaseline = 'alphabetic';
        }
        if (t.c) {
          if (!t.c.lv) { sctx.globalAlpha = 0.45; G.drawBuilding(sctx, t.c.b, x, y + s * 0.08, s * 0.95, col); sctx.globalAlpha = 1; }
          sctx.strokeStyle = '#ffc23d'; sctx.lineWidth = 1.5; sctx.setLineDash([4, 3]);
          G.hexPath(sctx, x, y, s - 6); sctx.stroke(); sctx.setLineDash([]);
          const active = buildQueueC(o).slice(0, colSt(o).slots).includes(t);
          sctx.fillStyle = 'rgba(5,8,15,.8)'; sctx.beginPath(); sctx.roundRect(x - s * 0.42, y + s * 0.38, s * 0.84, s * 0.3, 5); sctx.fill();
          sctx.fillStyle = '#ffc23d'; sctx.font = `600 ${Math.max(10, Math.round(s * 0.17))}px "Chakra Petch", sans-serif`; sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
          sctx.fillText((t.c.lv ? `→${ROMAN[t.c.lv]} · ` : '') + (active ? `${t.c.left} turn${t.c.left === 1 ? 'o' : 'i'}` : 'in coda'), x, y + s * 0.53); sctx.textBaseline = 'alphabetic';
        }
      } else {
        const near = o.tiles.some(x2 => x2.rev && dist(x2, t) === 1);
        G.hexPath(sctx, x, y, s - 1.5);
        sctx.fillStyle = near ? 'rgba(30,40,60,.85)' : 'rgba(10,14,24,.92)'; sctx.fill();
        if (near) {
          sctx.setLineDash([5, 4]); sctx.strokeStyle = G.alpha(col, 0.55); sctx.lineWidth = 1.5; sctx.stroke(); sctx.setLineDash([]);
          sctx.fillStyle = G.alpha(col, 0.8); sctx.font = `600 ${Math.round(s * 0.4)}px "Chakra Petch", sans-serif`; sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
          sctx.fillText('?', x, y);
        }
      }
      if (ui.surfTile === i) { G.hexPath(sctx, x, y, s - 3); sctx.strokeStyle = '#fff'; sctx.lineWidth = 2.5; sctx.stroke(); }
    });
  }
  // zoom e trascinamento della vista del pianeta
  const sZoom = (f, mx, my) => {
    if (!sLayout) return;
    const sv = ui.sv, nz = Math.max(1, Math.min(4, sv.z * f));
    if (mx === undefined) { mx = SW / 2; my = SH / 2; }
    const ncx = mx - (mx - sLayout.cx) * nz / sv.z, ncy = my - (my - sLayout.cy) * nz / sv.z;
    sv.z = nz; sv.x = nz === 1 ? 0 : ncx - SW / 2; sv.y = nz === 1 ? 0 : ncy - SH / 2;
    drawSurface();
  };
  sc.addEventListener('wheel', e => { e.preventDefault(); sZoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY); }, { passive: false });
  let sDrag = null, sMoved = false;
  sc.addEventListener('pointerdown', e => { sDrag = { x: e.clientX, y: e.clientY, ox: ui.sv.x, oy: ui.sv.y }; sMoved = false; });
  addEventListener('pointermove', e => { if (!sDrag || !ui.surf) return; const dx = e.clientX - sDrag.x, dy = e.clientY - sDrag.y; if (Math.abs(dx) + Math.abs(dy) > 5) sMoved = true; if (sMoved && ui.sv.z > 1) { ui.sv.x = sDrag.ox + dx; ui.sv.y = sDrag.oy + dy; sc.classList.add('grab'); drawSurface(); } });
  addEventListener('pointerup', () => { sDrag = null; sc.classList.remove('grab'); });
  $('#szIn').onclick = () => sZoom(1.35); $('#szOut').onclick = () => sZoom(1 / 1.35); $('#szFit').onclick = () => { ui.sv = { z: 1, x: 0, y: 0 }; drawSurface(); };
  sc.addEventListener('click', e => {
    if (!sLayout || sMoved) return;
    const o = V.hexes[ui.surf].obj;
    const x = e.offsetX - sLayout.cx, y = e.offsetY - sLayout.cy, s = sLayout.s;
    const q = (SQ3 / 3 * x - y / 3) / s, r = (2 / 3 * y) / s;
    let rx = Math.round(q), rz = Math.round(r), ry = Math.round(-q - r);
    const dx = Math.abs(rx - q), dz = Math.abs(rz - r), dy = Math.abs(ry + q + r);
    if (dx > dy && dx > dz) rx = -ry - rz; else if (dz > dy) rz = -rx - ry;
    const i = o.tiles.findIndex(t => t.q === rx && t.r === rz);
    ui.surfTile = i >= 0 ? i : null;
    drawSurface(); renderSurfPanel();
  });

  // scheda completa di un edificio: cosa dà, cosa consuma, quanto costa, cosa serve
  function bCard(bid, t, o, mode, ctx) {
    const b = D.BUILD[bid], col = myFac().color, p = me();
    const lv = mode === 'built' || (mode === 'cons' && t.c && t.c.lv) ? (t.lv || 1) : 1;
    const ef = bEffects(bid, t.t, o, lv);
    const time = D.buildTime(bid);
    const ideal = (b.bonus && b.bonus === t.t) || (b.on && b.on.includes(t.t));
    const tech = D.techFor(bid), unlocked = D.isUnlocked(bid, p.techs || []);
    let badge = '';
    if (mode === 'opt' && !unlocked) badge = `<span class="bbadge lock">${IC('research')}Da ricercare</span>`;
    else if (b.bonus && b.bonus === t.t) badge = `<span class="bbadge good">${IC('check')}Resa doppia qui</span>`;
    else if (b.on && b.on.includes(t.t)) badge = `<span class="bbadge good">${IC('check')}Adatto a questa zona</span>`;
    let html = `<article class="bc ${mode} ${mode === 'opt' && !unlocked ? 'locked' : ''} ${ideal ? 'ideal' : ''}">
      <header><img src="${G.buildingURL(bid, col)}" alt=""><div><h4>${esc(b.n)}${lv > 1 || (mode === 'built' && b.lv) ? ` <span class="lvb l${lv}">liv. ${ROMAN[lv]}</span>` : ''}</h4><p class="bk">${esc(b.cat)}${mode === 'opt' ? ` · ${IC('hourglass')} ${time} turn${time === 1 ? 'o' : 'i'} di lavoro` : ''}</p></div>${badge}</header>
      <p class="bd">${esc(b.d || '')}</p>${(() => { if (mode !== 'built') return ''; const z = colSt(o).off.find(x => x.i === o.tiles.indexOf(t)); return z ? `<p class="bnote bad">${IC('x')} <b>Spento:</b> su questo pianeta manca ${esc(D.RES_NAME[z.k].toLowerCase())}. Non produce e non consuma finché il bilancio non torna in pari: costruisci qui ${z.k === 'en' ? 'un campo solare o un\'altra centrale' : z.k === 'food' ? 'una serra o un biodomo' : 'un estrattore di ghiaccio o una piattaforma di dissalazione'}.</p>` : ''; })()}<div class="bfx">`;
    if (ef.prod.length) html += `<div class="bfg"><label>${mode === 'built' ? 'Produce qui' : 'Produrrebbe qui'} ogni turno</label><div class="rchips">${ef.prod.map(x => rchipH(x.k, x.v, null, x.why)).join('')}</div></div>`;
    if (ef.use.length) html += `<div class="bfg"><label>Consuma ogni turno</label><div class="rchips">${ef.use.map(x => rchipH(x.k, x.v, x.label)).join('')}</div></div>`;
    else if (ef.prod.length) html += `<div class="bfg"><label>Consuma ogni turno</label><div class="rchips"><span class="rchip zero"><b>Niente</b><small>nessun consumo</small></span></div></div>`;
    if (ef.fx.length) html += `<div class="bfg"><label>Effetti</label><div class="rchips">${ef.fx.map(f => fxChip(...f)).join('')}</div></div>`;
    html += '</div>';
    if (ef.tips.length) html += `<ul class="btips">${ef.tips.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
    if (mode === 'opt') {
      const cost = R.buildCost(bid, p);
      const keys = Object.keys(cost);
      html += `<div class="breq"><div class="brow"><label>Costo</label><div class="rchips">${keys.length ? keys.map(k => { const have = Math.floor(p.res[k] || 0), miss = cost[k] - have; return `<span class="costchip ${miss > 0 ? 'miss' : ''}">${resIcon(k)}<b>${cost[k]}</b><small>${esc(D.RES_NAME[k])} · ${miss > 0 ? `mancano ${miss}` : `hai ${have}`}</small></span>`; }).join('') : '<span class="costchip"><b>Gratis</b><small>effetto di una carta</small></span>'}</div></div>`;
      if (p.halfBuild && keys.length) html += `<p class="bnote good">Prezzo già dimezzato da una carta.</p>`;
      const where = b.gasOnly ? 'Solo sui giganti gassosi' : b.on ? 'Solo su ' + b.on.map(x => D.TERR[x].n.toLowerCase()).join(' o ') : o.ptype === 'gas' ? 'Struttura fluttuante' : b.fl ? 'Qualsiasi terreno edificabile (anche fluttuante sui giganti gassosi)' : 'Qualsiasi terreno edificabile';
      html += `<div class="brow"><label>Terreno</label><span>${esc(where)}</span></div>`;
      if (!tech) html += `<div class="brow"><label>Ricerca</label><span class="okc">${IC('check')} Nessuna: edificio di base</span></div>`;
      else if (unlocked) html += `<div class="brow"><label>Ricerca</label><span class="okc">${IC('check')} «${esc(D.TECHS[tech].n)}» completata</span></div>`;
      else {
        const tc = D.TECHS[tech], miss = tc.req.filter(r => !(p.techs || []).includes(r));
        html += `<div class="brow"><label>Ricerca</label><span class="noc">Serve «${esc(tc.n)}»: ${tc.cost} scienza (hai ${Math.floor(p.res.sci || 0)})${miss.length ? `, che a sua volta richiede ${miss.map(r => '«' + esc(D.TECHS[r].n) + '»').join(' e ')}` : ''}</span></div>`;
      }
      html += '</div>';
      let label, reason = '', dis = true, action = 'build';
      const missing = keys.filter(k => (p.res[k] || 0) < cost[k]);
      if (!unlocked) { label = 'Vai alla ricerca'; action = 'research'; dis = false; reason = 'Sblocca prima la tecnologia.'; }
      else if (!myTurn()) { label = 'Costruisci'; reason = 'Non è il tuo turno.'; }
      else if (ctx.ordLeft <= 0) { label = 'Prossimo turno'; reason = 'Hai già usato tutti gli ordini di questa colonia per questo turno.'; }
      else if (ctx.st.queue >= D.MAX_QUEUE) { label = 'Coda piena'; reason = `La coda accetta al massimo ${D.MAX_QUEUE} edifici.`; }
      else if (missing.length) { label = 'Costruisci'; reason = 'Risorse insufficienti: ' + missing.map(k => `mancano ${cost[k] - Math.floor(p.res[k] || 0)} ${D.RES_NAME[k].toLowerCase()}`).join(', ') + '.'; }
      else if (R.sustainCheck(o, myFac(), o.tiles.indexOf(t), bid)) { label = 'Costruisci'; reason = R.sustainCheck(o, myFac(), o.tiles.indexOf(t), bid).msg; }
      else {
        dis = false;
        const queued = ctx.st.queue >= ctx.st.slots;
        label = queued ? 'Metti in coda' : 'Costruisci';
        reason = queued ? 'I cantieri sono occupati: partirà appena se ne libera uno.' : `Sarà pronto ${time === 1 ? 'al tuo prossimo turno' : `fra ${time} turni`}.`;
      }
      html += `<footer><button class="${action === 'build' && !dis ? 'primary' : ''}" data-s="${action}" data-b="${bid}" ${dis ? 'disabled' : ''}>${action === 'research' ? IC('research') : IC('build')}<span>${label}</span></button><small class="${dis ? 'noc' : ''}">${esc(reason)}</small></footer>`;
    }
    return html + '</article>';
  }

  // potenziamento di un edificio al livello successivo
  function levelCard(t, o, st, ordLeft) {
    const b = D.BUILD[t.b], p = me(), lv = t.lv || 1;
    if (!b.lv) return '';
    if (lv >= D.MAX_LV) return `<div class="lvcard max"><div class="lvh">${IC('check')}<b>Livello massimo raggiunto</b><span class="lvb l3">liv. III</span></div><p class="hint">Questo edificio rende ${fmtN(D.LV_MULT[3])} volte il livello I.</p></div>`;
    const nl = lv + 1, cost = R.upgradeCost(t.b, nl, p), keys = Object.keys(cost);
    const cur = bEffects(t.b, t.t, o, lv), nxt = bEffects(t.b, t.t, o, nl);
    const gains = nxt.prod.map(x => { const c = cur.prod.find(y => y.k === x.k); return { k: x.k, v: x.v - (c ? c.v : 0) }; }).filter(x => Math.round(x.v * 10));
    const upd = Math.round((b.up || 0) * D.LV_UP[nl]) - Math.round((b.up || 0) * D.LV_UP[lv]);
    const extra = [];
    if (b.store) extra.push(`+${Math.round(b.store * D.LV_MULT[nl]) - Math.round(b.store * D.LV_MULT[lv])} capacità`);
    if (b.def) extra.push(`+${Math.round(b.def * D.LV_MULT[nl]) - Math.round(b.def * D.LV_MULT[lv])} difesa`);
    if (t.b === 'port') extra.push(nl === 2 ? 'sblocca caccia, fregate, bombardieri, navi civili e industriali' : 'sblocca cacciatorpediniere, corazzate, Sfera Nera, Arca e Nave cantiere');
    if (t.b === 'lab' && nl === 3) extra.push('requisito del Distruttore Iperstellare');
    const techOk = D.canLevel(t.b, nl, p.techs || []);
    const time = D.upgradeTime(t.b, nl);
    const missing = keys.filter(k => (p.res[k] || 0) < cost[k]);
    let reason = '', dis = true;
    if (!techOk) reason = `Il livello III richiede la ricerca «${D.TECHS[D.LV3_TECH].n}».`;
    else if (t.c) reason = 'Già in lavorazione.';
    else if (!myTurn()) reason = 'Non è il tuo turno.';
    else if (ordLeft <= 0) reason = 'Hai già usato tutti gli ordini di questa colonia per questo turno.';
    else if (st.queue >= D.MAX_QUEUE) reason = `La coda accetta al massimo ${D.MAX_QUEUE} lavori.`;
    else if (missing.length) reason = 'Risorse insufficienti: ' + missing.map(k => `mancano ${cost[k] - Math.floor(p.res[k] || 0)} ${D.RES_NAME[k].toLowerCase()}`).join(', ') + '.';
    else if (R.sustainCheck(o, myFac(), o.tiles.indexOf(t), t.b, nl)) reason = R.sustainCheck(o, myFac(), o.tiles.indexOf(t), t.b, nl).msg;
    else { dis = false; reason = `L'edificio continua a produrre durante i lavori · ${time} turn${time === 1 ? 'o' : 'i'}.`; }
    return `<div class="lvcard"><div class="lvh">${IC('up')}<b>Potenzia al livello ${ROMAN[nl]}</b><span class="lvsteps">${[1, 2, 3].map(i => `<i class="${i <= lv ? 'on' : i === nl ? 'nx' : ''}">${ROMAN[i]}</i>`).join('')}</span></div>
      <div class="bfg"><label>Guadagno ogni turno</label><div class="rchips">${gains.map(x => rchipH(x.k, x.v)).join('')}${upd ? rchipH('en', -upd, 'Manutenzione') : ''}${extra.map(e => `<span class="rchip fx"><b>${esc(e)}</b></span>`).join('')}${!gains.length && !extra.length ? '<span class="rchip zero"><b>—</b></span>' : ''}</div></div>
      <div class="brow"><label>Costo</label><div class="rchips">${keys.map(k => { const have = Math.floor(p.res[k] || 0), miss = cost[k] - have; return `<span class="costchip ${miss > 0 ? 'miss' : ''}">${resIcon(k)}<b>${cost[k]}</b><small>${esc(D.RES_NAME[k])} · ${miss > 0 ? `mancano ${miss}` : `hai ${have}`}</small></span>`; }).join('')}</div></div>
      <div class="brow"><label>Tempo</label><span>${IC('hourglass')} ${time} turn${time === 1 ? 'o' : 'i'} · occupa un cantiere</span></div>
      ${nl === 3 ? `<div class="brow"><label>Ricerca</label><span class="${techOk ? 'okc' : 'noc'}">${techOk ? IC('check') + ' ' : ''}«${esc(D.TECHS[D.LV3_TECH].n)}»${techOk ? ' completata' : ` · ${D.TECHS[D.LV3_TECH].cost} scienza`}</span></div>` : ''}
      <footer><button class="${dis ? '' : 'primary'}" data-s="${!techOk ? 'research' : 'levelup'}" ${dis && techOk ? 'disabled' : ''}>${IC(techOk ? 'up' : 'research')}<span>${techOk ? `Potenzia a livello ${ROMAN[nl]}` : 'Vai alla ricerca'}</span></button><small class="${dis ? 'noc' : ''}">${esc(reason)}</small></footer></div>`;
  }

  function terrCard(t, o, opts) {
    const terr = D.TERR[t.t], p = me();
    const boosted = Object.keys(D.BUILD).filter(b => D.BUILD[b].bonus === t.t && D.canBuildOn(b, t.t, o.ptype));
    const only = Object.keys(D.BUILD).filter(b => D.BUILD[b].on && D.BUILD[b].on.includes(t.t));
    const unl = opts.filter(b => D.isUnlocked(b, p.techs || []));
    const can = opts.length > 0;
    let html = `<section class="tcard"><header><img src="${terrURL(t.t, o.ptype)}" alt=""><div><p class="tk">Zona selezionata</p><h2>${esc(terr.n)}</h2><span class="bbadge ${can ? 'good' : 'bad'}">${can ? IC('check') + (terr.build ? 'Edificabile' : 'Solo edifici speciali') : IC('x') + 'Non edificabile'}</span></div></header>
      <p class="bd">${esc(TERR_D[t.t] || '')}</p><div class="tfacts">`;
    if (boosted.length) html += `<div><label>Bonus</label><span>${boosted.map(b => `<b>${esc(D.BUILD[b].n)}</b>`).join(', ')}: produzione di ${esc(D.RES_NAME[terr.bonus].toLowerCase())} ×2</span></div>`;
    else html += `<div><label>Bonus</label><span>Nessuno</span></div>`;
    if (only.length) html += `<div><label>Solo qui</label><span>${only.map(b => `<b>${esc(D.BUILD[b].n)}</b>`).join(', ')}</span></div>`;
    html += `<div><label>Costruibili</label><span>${can ? `${opts.length} edific${opts.length === 1 ? 'io' : 'i'} possibil${opts.length === 1 ? 'e' : 'i'}, ${unl.length} già sbloccat${unl.length === 1 ? 'o' : 'i'}` : 'Niente: scegli un\'altra zona'}</span></div>`;
    return html + '</div></section>';
  }

  function renderSurfPanel() {
    const el = $('#surfPanel');
    const h = V.hexes[ui.surf], o = h.obj;
    const t = ui.surfTile !== null ? o.tiles[ui.surfTile] : null;
    const col = myFac().color, st = colSt(o), ordLeft = surfOrders(o, st);
    const queueHTML = () => {
      const q = buildQueueC(o);
      if (!q.length) return `<p class="hint big">Nessun edificio in costruzione. Clicca una zona libera per dare un ordine.</p>`;
      return q.map((x, i) => {
        const on = i < st.slots, pct = on ? Math.round((x.c.tot - x.c.left) / x.c.tot * 100) : 0;
        return `<div class="qrow ${on ? '' : 'wait'}"><img src="${G.buildingURL(x.c.b, col)}" alt=""><div><b>${esc(D.BUILD[x.c.b].n)}${x.c.lv ? ` <span class="lvb l${x.c.lv}">→ liv. ${ROMAN[x.c.lv]}</span>` : ''}</b><span class="bar"><i style="width:${Math.max(6, pct)}%"></i></span><small>${on ? (x.c.left === 1 ? 'Pronto al tuo prossimo turno' : `Mancano ${x.c.left} turni su ${x.c.tot}`) : 'In coda: aspetta un cantiere libero'}</small></div></div>`;
      }).join('');
    };
    let html = '';
    if (!t) {
      const groups = {};
      const offI = new Set(st.off.map(z => z.i));
      o.tiles.forEach((x, i) => { if (x.b) (groups[x.b] = groups[x.b] || []).push(x); });
      const rows = Object.keys(groups).map(bid => {
        const tot = {};
        const nOff = groups[bid].filter(x => offI.has(o.tiles.indexOf(x))).length;
        for (const x of groups[bid]) { if (offI.has(o.tiles.indexOf(x))) continue; const ef = bEffects(bid, x.t, o, x.lv || 1); for (const e of [...ef.prod, ...ef.use]) tot[e.k] = (tot[e.k] || 0) + e.v; }
        const b = D.BUILD[bid], extra = [];
        if (b.store) extra.push(`+${groups[bid].reduce((n, x) => n + Math.round(b.store * D.LV_MULT[x.lv || 1]), 0)} capacità`);
        if (b.def) extra.push(`+${Math.round(groups[bid].reduce((n, x) => n + Math.round(b.def * D.LV_MULT[x.lv || 1]), 0) * D.mod(myFac(), 'def'))} difesa`);
        const lvs = groups[bid].map(x => x.lv || 1).filter(l => l > 1);
        return `<div class="prow"><img src="${G.buildingURL(bid, col)}" alt=""><div><b>${esc(b.n)} <span class="cnt">×${groups[bid].length}</span>${nOff ? ` <em class="offb">${nOff} spent${nOff === 1 ? 'o' : 'i'}</em>` : ''}${lvs.length ? ` <span class="lvb l${Math.max(...lvs)}">liv. ${lvs.map(l => ROMAN[l]).join(' ')}</span>` : ''}</b><div class="rchips sm">${Object.keys(tot).filter(k => Math.round(tot[k] * 10)).map(k => rchipH(k, tot[k])).join('')}${extra.map(e => `<span class="rchip fx"><b>${esc(e)}</b></span>`).join('')}</div></div></div>`;
      }).join('');
      const terrs = {};
      o.tiles.forEach(x => { if (x.rev) { const r = terrs[x.t] = terrs[x.t] || { n: 0, free: 0 }; r.n++; if (!x.b && !x.c && Object.keys(D.BUILD).some(b => D.canBuildOn(b, x.t, o.ptype))) r.free++; } });
      const unexp = o.tiles.filter(x => !x.rev).length;
      html = `<h2 class="ptitle">Panoramica della colonia</h2>
        <p class="lead">Clicca una zona sulla mappa: vedrai che terreno è, quali edifici ci puoi costruire, cosa producono e cosa costano. Le zone con il <b>?</b> si esplorano con una spedizione (3 energia).</p>
        <h3>${IC('build')} Cantieri <span class="h3n">${Math.min(st.queue, st.slots)}/${st.slots} attivi · ${ordLeft} ordin${ordLeft === 1 ? 'e' : 'i'} rimast${ordLeft === 1 ? 'o' : 'i'} in questo turno</span></h3>${queueHTML()}
        <h3>${IC('zones')} Da dove arriva la produzione</h3>${rows}<div class="prow col"><span class="ri" style="color:#8fe07a">${IC('food')}</span><div><b>Coloni</b><div class="rchips sm">${rchipH('food', -1, 'Cibo')}</div></div></div>
        <h3>${IC('planet')} Terreni scoperti</h3><div class="tlist">${Object.keys(terrs).map(k => {
          const boost = Object.keys(D.BUILD).filter(b => D.BUILD[b].bonus === k || (D.BUILD[b].on && D.BUILD[b].on.includes(k))).map(b => D.BUILD[b].n);
          return `<div class="trow"><img src="${terrURL(k, o.ptype)}" alt=""><div><b>${esc(D.TERR[k].n)} <span class="cnt">${terrs[k].n} zon${terrs[k].n === 1 ? 'a' : 'e'}, ${terrs[k].free} liber${terrs[k].free === 1 ? 'a' : 'e'}</span></b><small>${boost.length ? 'Ideale per: ' + esc(boost.join(', ')) : esc(TERR_D[k] || '')}</small></div></div>`;
        }).join('')}${unexp ? `<div class="trow"><span class="qm">?</span><div><b>Inesplorate <span class="cnt">${unexp} zone</span></b><small>Manda una spedizione per scoprire il terreno.</small></div></div>` : ''}</div>`;
    } else if (!t.rev) {
      const near = o.tiles.some(x => x.rev && dist(x, t) === 1);
      const used = o.col.exp === V.turn, en = Math.floor(me().res.en);
      const reason = !near ? '' : used ? 'Questa colonia ha già inviato la spedizione di questo turno.' : en < 3 ? `Serve 3 energia, ne hai ${en}.` : !myTurn() ? 'Non è il tuo turno.' : '';
      html = `<section class="tcard"><header><span class="qm big">?</span><div><p class="tk">Zona selezionata</p><h2>Zona inesplorata</h2><span class="bbadge ${near ? 'good' : 'bad'}">${near ? 'Raggiungibile' : 'Troppo lontana'}</span></div></header>
        <p class="bd">${near ? 'Confina con il territorio della colonia: una squadra di rover può esplorarla. Ogni colonia può inviare una spedizione per turno.' : 'Non confina con nessuna zona esplorata: esplora prima quelle vicine.'}</p>
        <div class="tfacts"><div><label>Costo</label><span>${resIcon('en')} 3 energia (hai ${en})</span></div><div><label>Cosa puoi trovare</label><span>Il terreno della zona. Sulle rovine aliene si possono trovare tecnologie, risorse, carte o trappole.</span></div></div></section>
        ${near ? `<div class="bigact"><button class="primary" data-s="explore" ${reason ? 'disabled' : ''}>${IC('zones')}<span>Invia una spedizione</span></button>${reason ? `<small class="noc">${esc(reason)}</small>` : ''}</div>` : ''}`;
    } else if (t.c) {
      const active = buildQueueC(o).slice(0, st.slots).includes(t), pct = active ? Math.round((t.c.tot - t.c.left) / t.c.tot * 100) : 0;
      const up = !!t.c.lv;
      html = `<p class="tk">Zona: ${esc(D.TERR[t.t].n)}${up ? ` · potenziamento al livello ${ROMAN[t.c.lv]}` : ''}</p><div class="cprog"><label>${IC('hourglass')} ${active ? (t.c.left === 1 ? 'Pronto al tuo prossimo turno' : `${up ? 'Potenziamento' : 'In costruzione'}: mancano ${t.c.left} turni su ${t.c.tot}`) : `In coda: partirà quando si libera un cantiere (questa colonia ne ha ${st.slots})`}</label><span class="bar"><i style="width:${Math.max(6, pct)}%"></i></span></div>
        ${bCard(t.c.b, t, o, up ? 'built' : 'cons')}
        <div class="bigact"><button class="danger" data-s="demolish" ${myTurn() ? '' : 'disabled'}>${IC('x')}<span>${up ? 'Annulla il potenziamento' : 'Annulla la costruzione'}</span></button><small>Rimborso completo delle risorse.${up ? ' L\'edificio resta al livello attuale.' : ''}</small></div>`;
    } else if (t.b) {
      const b = D.BUILD[t.b];
      html = `<p class="tk">Zona: ${esc(D.TERR[t.t].n)} · edificio attivo</p>${bCard(t.b, t, o, 'built')}${levelCard(t, o, st, ordLeft)}
        ${t.b !== 'hq' ? `<div class="bigact"><button class="danger" data-s="demolish" ${myTurn() ? '' : 'disabled'}>${IC('x')}<span>Demolisci</span></button><small>Recuperi ${Math.floor((b.cost.met || 0) / 2)} metalli e liberi la zona.</small></div>` : '<p class="hint big">Il modulo di comando non si può demolire.</p>'}`;
    } else {
      const techs = me().techs || [];
      const opts = Object.keys(D.BUILD).filter(b => D.canBuildOn(b, t.t, o.ptype));
      html = terrCard(t, o, opts);
      html += `<div class="ordbox ${ordLeft > 0 ? '' : 'warn'}">${IC('build')}<div><b>${ordLeft > 0 ? `Puoi dare ancora ${ordLeft} ordin${ordLeft === 1 ? 'e' : 'i'} a questa colonia in questo turno` : 'Ordini esauriti per questo turno'}</b><small>Cantieri attivi ${Math.min(st.queue, st.slots)}/${st.slots}${st.queue > st.slots ? `, ${st.queue - st.slots} in coda` : ''} · coda massima ${D.MAX_QUEUE}. Ogni cantiere accetta un ordine a turno e lavora a un edificio alla volta; fabbriche e linee di assemblaggio aggiungono cantieri.</small></div></div>`;
      if (me().freeBuilds > 0) html += `<p class="tag up">Prossimi edifici gratuiti: ${me().freeBuilds}</p>`;
      if (me().halfBuild) html += `<p class="tag up">Prossimo edificio a metà prezzo</p>`;
      const ctx = { st, ordLeft };
      const score = b => (D.BUILD[b].bonus === t.t || (D.BUILD[b].on || []).includes(t.t) ? 0 : 1);
      const best = opts.filter(b => !score(b));
      if (best.length) html += `<div class="cat good">${IC('check')} Ideali per questa zona</div>` + best.map(b => bCard(b, t, o, 'opt', ctx)).join('');
      const rest = opts.filter(b => score(b));
      const ready = rest.filter(b => D.isUnlocked(b, techs)), locked = rest.filter(b => !D.isUnlocked(b, techs));
      for (const cat of D.BUILD_CATS) {
        const list = ready.filter(b => D.BUILD[b].cat === cat);
        if (list.length) html += `<div class="cat">${esc(cat)}</div>` + list.map(b => bCard(b, t, o, 'opt', ctx)).join('');
      }
      if (locked.length) html += `<div class="cat lock">${IC('research')} Da sbloccare con la ricerca</div>` + locked.map(b => bCard(b, t, o, 'opt', ctx)).join('');
    }
    el.innerHTML = html;
    el.querySelectorAll('[data-s]').forEach(b => b.onclick = () => {
      const a = b.dataset.s;
      if (a === 'explore') act('explore', { hex: ui.surf, tile: ui.surfTile });
      if (a === 'build') act('build', { hex: ui.surf, tile: ui.surfTile, b: b.dataset.b });
      if (a === 'demolish') act('demolish', { hex: ui.surf, tile: ui.surfTile });
      if (a === 'levelup') act('levelup', { hex: ui.surf, tile: ui.surfTile });
      if (a === 'research') openResearch();
    });
  }

  // ---------- sfondo stellato per home e lobby ----------
  function drawBg() {
    const c = $('#bg'), x = c.getContext('2d');
    const W = innerWidth, H = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
    c.width = W * dpr; c.height = H * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = x.createRadialGradient(W * 0.7, H * 0.3, 10, W / 2, H / 2, Math.max(W, H));
    g.addColorStop(0, '#1d1648'); g.addColorStop(0.5, '#0a0f22'); g.addColorStop(1, '#04060d');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const R = G.rng(77);
    // nebulose colorate
    for (const [cx, cy, r, col] of [[0.18, 0.25, 0.45, 'rgba(91,140,255,.16)'], [0.55, 0.12, 0.35, 'rgba(201,139,255,.13)'], [0.1, 0.85, 0.4, 'rgba(111,227,255,.10)'], [0.85, 0.55, 0.5, 'rgba(255,90,140,.08)']]) {
      const ng = x.createRadialGradient(W * cx, H * cy, 0, W * cx, H * cy, Math.max(W, H) * r);
      ng.addColorStop(0, col); ng.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = ng; x.fillRect(0, 0, W, H);
    }
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(220,230,255,${R() * 0.75})`; const z = R() * 1.6; x.fillRect(R() * W, R() * H, z, z); }
    for (let i = 0; i < 28; i++) {
      const sx = R() * W, sy = R() * H, sr = 1 + R() * 2.2;
      const sg = x.createRadialGradient(sx, sy, 0, sx, sy, sr * 6); sg.addColorStop(0, 'rgba(230,240,255,.9)'); sg.addColorStop(0.2, 'rgba(160,200,255,.35)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = sg; x.beginPath(); x.arc(sx, sy, sr * 6, 0, G.TAU); x.fill();
    }
    const s = Math.min(W, H) * 1.05;
    const planet = G.bodySprite({ ptype: 'gas', seed: 4242, ring: true, scale: Math.ceil(s / 160 * dpr) });
    x.globalAlpha = 0.9; x.drawImage(planet, W - s * 0.72, H - s * 0.78, s, s);
    const m = Math.min(W, H) * 0.16, moon = G.bodySprite({ ptype: 'moonice', seed: 99, scale: Math.ceil(m / 160 * dpr) });
    x.globalAlpha = 0.85; x.drawImage(moon, W * 0.58, H * 0.03, m, m); x.globalAlpha = 1;
  }
  drawBg();
  addEventListener('resize', drawBg);

  // ---------- musica ----------
  let musicOn = true;
  try { musicOn = localStorage.getItem('dp-music') !== '0'; } catch (e) { /* ignora */ }
  const vol = $('#vol'); vol.value = Music.volume;
  const syncMusic = () => {
    $('#btnMusic').textContent = Music.playing ? 'sì' : 'no';
    $('#btnSfx').textContent = Sfx.on ? 'sì' : 'no';
    $('#btnAudio').classList.toggle('off', !Music.playing && !Sfx.on);
  };
  $('#btnAudio').onclick = e => { e.stopPropagation(); const p = $('#audioPop'); p.classList.toggle('hidden'); $('#btnAudio').setAttribute('aria-expanded', String(!p.classList.contains('hidden'))); };
  document.addEventListener('click', e => { if (!e.target.closest('.music')) $('#audioPop').classList.add('hidden'); });
  const sfxVol = $('#sfxVol'); sfxVol.value = Sfx.volume;
  sfxVol.oninput = () => Sfx.setVolume(+sfxVol.value);
  sfxVol.onchange = () => Sfx.play('hit');
  $('#btnSfx').onclick = e => { e.stopPropagation(); Sfx.setOn(!Sfx.on); syncMusic(); if (Sfx.on) Sfx.play('coins'); };
  $('#btnSfxTest').onclick = e => { e.stopPropagation(); ['shot', 'hit', 'boom', 'coins', 'card', 'special'].forEach((k, i) => setTimeout(() => Sfx.play(k), i * 700)); };
  $('#btnMusic').onclick = e => {
    e.stopPropagation();
    musicOn = !Music.playing;
    try { localStorage.setItem('dp-music', musicOn ? '1' : '0'); } catch (err) { /* ignora */ }
    if (musicOn) Music.start(); else Music.stop();
    syncMusic();
  };
  vol.oninput = () => { Music.setVolume(+vol.value); if (+vol.value > 0 && !Music.playing && musicOn) { Music.start(); syncMusic(); } };
  // il browser permette l'audio solo dopo un clic: parte al primo clic se l'utente non l'ha spenta
  document.addEventListener('pointerdown', e => { if (e.target.closest('.music')) return; if (musicOn && !Music.playing) { Music.start(); syncMusic(); } });
  syncMusic();

  // all'avvio: chi è collegato? (con gli account attivi serve l'accesso prima di giocare)
  authMe().then(() => {
    if ((AU.disabled || AU.user) && sess && sess.code && !(AU.user && AU.user.mustSetup2fa)) connect();
    else { show('home'); renderHome(); }
  });
})();
