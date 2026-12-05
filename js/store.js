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

let libraryAccount = null;
const pendingKey = (owner) => `wavyn:pending:${owner}`;

export function pendingLibraryChanges(owner) {
  return read(pendingKey(owner), []);
}

export function acknowledgeLibraryChanges(owner, sent) {
  const acknowledged = new Set(sent.map((row) => row.changeId));
  const remaining = pendingLibraryChanges(owner).filter((row) => !acknowledged.has(row.changeId));
  ls.set(pendingKey(owner), JSON.stringify(remaining));
}

function recordChange(collection, item_id, present) {
  const pending = pendingLibraryChanges(libraryAccount).filter((row) => row.collection !== collection || row.item_id !== item_id);
  pending.push({ collection, item_id, present, changeId: crypto.randomUUID() });
  ls.set(pendingKey(libraryAccount), JSON.stringify(pending));
  window.dispatchEvent(new Event('wavyn:library-change'));
}

export function setLibraryAccount(owner) {
  libraryAccount = owner;
  for (const set of Object.values(cloudCollections)) set.init();
}

function makeSet(key, collection = null) {
  let set = null;
  const storageKey = () => collection && libraryAccount ? `${key}:${libraryAccount}` : key;
  const persist = () => ls.set(storageKey(), JSON.stringify([...set]));
  let guestDefaults = [];
  function change(id, present) {
    if (present) set.add(id);
    else set.delete(id);
    persist();
    if (collection && libraryAccount) recordChange(collection, id, present);
    return present;
  }
  return {
    init(defaults = guestDefaults) {
      guestDefaults = defaults;
      set = new Set(read(storageKey(), libraryAccount && collection ? [] : defaults));
      persist();
    },
    has: (id) => set.has(id),
    add: (id) => change(id, true),
    delete: (id) => change(id, false),
    toggle: (id) => change(id, !set.has(id)),
    all: () => [...set],
    guestItems: () => read(key, guestDefaults),
    replace(items) { set = new Set(items); persist(); },
  };
}
export const saves = makeSet('wavyn:saved', 'saved');
export const downloads = makeSet('wavyn:downloads');
export const follows = makeSet('wavyn:follows', 'follows');
export const added = makeSet('wavyn:added', 'added');
export const cloudCollections = { saved: saves, follows, added };
