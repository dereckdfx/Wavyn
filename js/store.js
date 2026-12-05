// Preferencias y guardados en localStorage (con respaldo en memoria si no está disponible).
const mem = {};
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { mem[k] = v; } },
};
const read = (k, d) => { try { const v = ls.get(k); return v == null ? d : JSON.parse(v); } catch { return d; } };

export const prefs = {
  get: (k, d) => read('wavyn:' + k, d),
  set: (k, v) => ls.set('wavyn:' + k, JSON.stringify(v)),
};

function makeSet(key) {
  let set = null;
  const persist = () => ls.set(key, JSON.stringify([...set]));
  return {
    init(defaults = []) { const s = read(key, null); set = new Set(s ?? defaults); if (!s) persist(); },
    has: (id) => set.has(id),
    add(id) { set.add(id); persist(); },
    delete(id) { set.delete(id); persist(); },
    toggle(id) { set.has(id) ? set.delete(id) : set.add(id); persist(); return set.has(id); },
    all: () => [...set],
  };
}
export const saves = makeSet('wavyn:saved');          // álbumes/sencillos y canciones guardados
export const downloads = makeSet('wavyn:downloads');  // canciones marcadas para descarga
export const follows = makeSet('wavyn:follows');      // artistas que sigues (aparecen en Tu biblioteca)
export const added = makeSet('wavyn:added');          // elementos agregados con + (p. ej. "Descubre más")
