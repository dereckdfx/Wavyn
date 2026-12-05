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

let saved = null;
export const saves = {
  init(defaultIds) {
    const s = read('wavyn:saved', null);
    saved = new Set(s ?? defaultIds);
    if (!s) this.persist();
  },
  has: (id) => saved.has(id),
  toggle(id) { saved.has(id) ? saved.delete(id) : saved.add(id); this.persist(); return saved.has(id); },
  persist() { ls.set('wavyn:saved', JSON.stringify([...saved])); },
  all: () => [...saved],
};
