#!/usr/bin/env node
// Amministrazione degli account dalla riga di comando (funziona anche a server acceso).
//   node server/admin.js list
//   node server/admin.js reset-2fa <utente>        toglie il secondo fattore (telefono perso)
//   node server/admin.js passwd <utente> <nuova>   imposta una nuova password
//   node server/admin.js logout <utente>           chiude tutte le sessioni dell'utente
//   node server/admin.js delete <utente>           elimina l'account (le partite restano)
// Con Docker: docker compose exec dominio-profondo node server/admin.js list
const path = require('path');
const fs = require('fs');
const { hashPassword } = require('./auth.js');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'users.json');
let db;
try { db = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { console.error('Nessun archivio utenti in ' + FILE); process.exit(1); }
db.users = db.users || {}; db.sessions = db.sessions || {};
const [cmd, who, arg] = process.argv.slice(2);
const k = String(who || '').trim().toLowerCase();
const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db, null, 1), { mode: 0o600 }); fs.renameSync(FILE + '.tmp', FILE); };
const kill = u => { for (const [h, s] of Object.entries(db.sessions)) if (s.u === u) delete db.sessions[h]; };
const need = () => { if (!db.users[k]) { console.error(`Utente «${who || ''}» non trovato.`); process.exit(1); } };

(async () => {
  if (cmd === 'list') {
    const rows = Object.values(db.users).map(u => `${u.name.padEnd(20)} 2FA:${u.totp && u.totp.on ? 'sì' : 'no'}  partite:${(u.games || []).length}  ultimo accesso:${u.lastLogin ? new Date(u.lastLogin).toLocaleString('it-IT') : '-'}`);
    console.log(rows.length ? rows.join('\n') : 'Nessun utente.');
  } else if (cmd === 'reset-2fa') {
    need(); db.users[k].totp = null; db.users[k].recovery = []; delete db.users[k].totpPending; kill(k); save();
    console.log(`Secondo fattore rimosso per ${db.users[k].name}. Al prossimo accesso basta la password: può riattivarlo dalla schermata iniziale.`);
  } else if (cmd === 'passwd') {
    need(); if (!arg || arg.length < 8) { console.error('La password deve avere almeno 8 caratteri.'); process.exit(1); }
    db.users[k].pw = await hashPassword(arg); kill(k); save();
    console.log(`Password aggiornata per ${db.users[k].name}.`);
  } else if (cmd === 'logout') {
    need(); kill(k); save(); console.log(`Sessioni chiuse per ${db.users[k].name}.`);
  } else if (cmd === 'delete') {
    need(); const n = db.users[k].name; delete db.users[k]; kill(k); save(); console.log(`Account ${n} eliminato.`);
  } else {
    console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 8).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
  }
})();
