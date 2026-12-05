// Audio cargado desde el dispositivo del usuario: se guarda en IndexedDB (clave = id de la canción)
// y se reproduce desde una URL blob. Nada de esto se sube a ningún servidor.
const DB = 'wavyn-local-audio', STORE = 'tracks';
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
export const localAudio = {
  put: (id, file) => tx('readwrite', (s) => s.put({ blob: file, name: file.name, type: file.type, size: file.size, at: Date.now() }, id)),
  remove: (id) => tx('readwrite', (s) => s.delete(id)),
  all: () => open().then((db) => new Promise((resolve, reject) => {
    const out = []; const t = db.transaction(STORE, 'readonly'); const cur = t.objectStore(STORE).openCursor();
    cur.onsuccess = () => { const c = cur.result; if (c) { out.push([c.key, c.value]); c.continue(); } };
    t.oncomplete = () => resolve(out); t.onerror = () => reject(t.error);
  })).catch(() => []),
};
