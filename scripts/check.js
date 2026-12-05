#!/usr/bin/env node
// Valida data/releases.json: IDs de 22 caracteres base62, sin repetidos, archivos existentes.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const db = JSON.parse(fs.readFileSync(path.join(root, 'data/releases.json'), 'utf8'));
const re = /^[0-9A-Za-z]{22}$/;
const seen = new Set();
let errors = 0;
const bad = (m) => { console.error('✗ ' + m); errors++; };
const uniq = (id, what) => { if (!re.test(id || '')) bad(`${what}: ID inválido "${id}" (deben ser 22 caracteres base62)`); if (seen.has(id)) bad(`${what}: ID repetido ${id}`); seen.add(id); };
const exists = (p) => !p || /^https?:/.test(p) || fs.existsSync(path.join(root, p));
const artistIds = new Set((db.artists || []).map((a) => a.id));
(db.artists || []).forEach((a) => uniq(a.id, `artista ${a.name}`));
for (const r of db.releases) {
  uniq(r.id, `lanzamiento ${r.title}`);
  if (!['track', 'album'].includes(r.type)) bad(`${r.title}: type debe ser track o album`);
  if (r.type === 'track' && r.tracks.length !== 1) bad(`${r.title}: un track debe tener exactamente 1 canción`);
  (r.artistIds || []).forEach((a) => { if (!artistIds.has(a)) bad(`${r.title}: artistId desconocido ${a}`); });
  for (const f of ['cover', 'coverVideo']) if (!exists(r[f])) bad(`${r.title}: no existe ${f} → ${r[f]}`);
  for (const t of r.tracks) {
    if (!(r.type === 'track' && t.id === r.id)) uniq(t.id, `canción ${t.title}`);
    if (!exists(t.audio)) bad(`${t.title}: no existe el audio → ${t.audio}`);
  }
}
if (errors) { console.error(`\n${errors} problema(s).`); process.exit(1); }
console.log(`✓ ${db.releases.length} lanzamientos, ${seen.size} IDs, todo en orden.`);
