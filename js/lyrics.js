// Letras: lector de LRC y almacenamiento local (IndexedDB, por id de canción).
// La letra viene del catálogo o de un archivo aportado por el oyente al dispositivo.

// Lee el formato LRC estándar: [mm:ss.xx] texto. Conserva las líneas vacías (pausas instrumentales),
// admite varias marcas por línea ([00:10.00][01:20.00] texto), [mm:ss] sin décimas, [offset:±ms] y
// etiquetas de metadatos ([ar:], [ti:], …). Si no hay marcas de tiempo, devuelve la letra sin sincronizar.
export function parseLRC(text = '') {
  const lines = []; let offset = 0; let synced = false;
  const stamp = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
  for (const raw of String(text).replace(/\r/g, '').split('\n')) {
    let rest = raw.trim(); const ts = []; let m;
    while ((m = rest.match(stamp))) { ts.push(+m[1] * 60 + +m[2] + (m[3] ? +('0.' + m[3]) : 0)); rest = rest.slice(m[0].length); }
    if (!ts.length) {
      const tag = rest.match(/^\[([a-z]{2,6}):(.*)\]$/i);
      if (tag) { if (tag[1].toLowerCase() === 'offset') offset = (parseInt(tag[2], 10) || 0) / 1000; continue; }
      if (rest) lines.push({ t: null, text: rest });
      continue;
    }
    synced = true;
    rest = rest.replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').replace(/\s+/g, ' ').trim(); // marcas por palabra (LRC extendido)
    ts.forEach((t) => lines.push({ t, text: rest }));
  }
  if (synced) {
    const out = lines.filter((l) => l.t != null).map((l) => ({ t: Math.max(0, l.t - offset), text: l.text }));
    out.sort((a, b) => a.t - b.t);
    return { lines: out, synced: true };
  }
  return { lines, synced: false };
}

// Índice de la línea que suena en el segundo `t` (-1 si todavía no empieza la letra).
export function lineAt(lines, t) {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (lines[mid].t <= t + 0.12) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return ans;
}

// Mantén el título de la canción durante la entrada y los descansos instrumentales.
export function systemLyricAt(lyrics, seconds, translate, index) {
  if (!lyrics?.synced || seconds < 2.5 || index < 0) return '';
  const cue = lyrics.lines[index];
  return cue?.text ? ((translate && lyrics.tr?.[index]) || cue.text) : '';
}

// Empareja la traducción con cada línea: por tiempo (±1 s) o, si ambas tienen el mismo largo, por posición.
export function alignTranslation(lines, tr) {
  if (!tr || !tr.lines.length) return null;
  const out = lines.map(() => '');
  if (tr.synced && lines[0]?.t != null) {
    const used = new Set();
    lines.forEach((l, i) => {
      let best = -1, bd = 1.01;
      tr.lines.forEach((x, k) => { const d = Math.abs(x.t - l.t); if (d < bd && !used.has(k)) { bd = d; best = k; } });
      if (best >= 0) { used.add(best); out[i] = tr.lines[best].text; }
    });
  } else if (tr.lines.length === lines.length) tr.lines.forEach((x, i) => (out[i] = x.text));
  return out.some(Boolean) ? out : null;
}

/* ---------- almacenamiento local ---------- */
const DB = 'wavyn-local-lyrics', STORE = 'lyrics';
let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB no disponible'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}
const tx = (mode, fn) => open().then((db) => new Promise((resolve, reject) => {
  const t = db.transaction(STORE, mode); const r = fn(t.objectStore(STORE));
  t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error);
}));
export const localLyrics = {
  get: (id) => tx('readonly', (s) => s.get(id)).catch(() => undefined),
  put: (id, lrc, tr = '') => tx('readwrite', (s) => s.put({ lrc, tr, at: Date.now() }, id)),
  remove: (id) => tx('readwrite', (s) => s.delete(id)),
  keys: () => open().then((db) => new Promise((resolve, reject) => { const t = db.transaction(STORE, 'readonly'); const r = t.objectStore(STORE).getAllKeys(); t.oncomplete = () => resolve(r.result); t.onerror = () => reject(t.error); })).catch(() => []),
};

// Carga la letra de una canción: primero la local del dispositivo, luego el campo `lyrics` del catálogo.
export async function loadLyrics(t, r) {
  const loc = await localLyrics.get(t.id);
  let lrc = '', tr = '', source = '';
  if (loc && loc.lrc) { lrc = loc.lrc; tr = loc.tr || ''; source = 'local'; }
  else {
    const f = t.lyrics ?? '', g = t.lyricsTranslation ?? '';
    const get = async (v) => (/^(\/|https?:)/.test(v) ? fetch(v).then((x) => (x.ok ? x.text() : '')).catch(() => '') : v);
    [lrc, tr] = await Promise.all([get(f), get(g)]); if (lrc) source = 'catalogo';
  }
  if (!lrc) return null;
  const main = parseLRC(lrc);
  if (!main.lines.length) return null;
  return { ...main, tr: alignTranslation(main.lines, tr ? parseLRC(tr) : null), source };
}
