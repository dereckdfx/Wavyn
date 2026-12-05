import { cloudCollections, setLibraryAccount, pendingLibraryChanges, acknowledgeLibraryChanges } from './store.js';

export async function connectCloudLibrary({ url, publishableKey }, refresh, report) {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
  const client = createClient(url, publishableKey);
  let userId = null;
  let syncing = false;
  let requested = false;

  async function sync() {
    requested = true;
    if (syncing) return;
    syncing = true;
    try {
      while (requested && userId) {
        requested = false;
        const owner = userId;
        const changes = pendingLibraryChanges(owner);
        if (changes.length) {
          const rows = changes.map(({ collection, item_id, present }) => ({
            user_id: owner, collection, item_id, present,
          }));
          const { error } = await client.from('library_items').upsert(rows);
          if (error) throw error;
          acknowledgeLibraryChanges(owner, changes);
        }

        const remote = Object.fromEntries(Object.keys(cloudCollections).map((key) => [key, new Set()]));
        for (let offset = 0;; offset += 500) {
          const { data, error } = await client.from('library_items')
            .select('collection,item_id').eq('user_id', owner).eq('present', true)
            .order('collection').order('item_id').range(offset, offset + 499);
          if (error) throw error;
          if (owner !== userId) break;
          for (const row of data) remote[row.collection].add(row.item_id);
          if (data.length < 500) break;
        }
        if (owner !== userId) continue;
        for (const { collection, item_id, present } of pendingLibraryChanges(owner)) {
          if (present) remote[collection].add(item_id);
          else remote[collection].delete(item_id);
        }
        for (const [key, set] of Object.entries(cloudCollections)) set.replace(remote[key]);
        refresh();
        report('Biblioteca sincronizada');
      }
    } catch {
      report('Sin conexión con la biblioteca. Tus cambios siguen en este dispositivo.');
    } finally {
      syncing = false;
    }
  }

  client.auth.onAuthStateChange((_event, session) => {
    const next = session?.user.id ?? null;
    if (next !== userId) {
      userId = next;
      setLibraryAccount(next);
      refresh();
    }
    if (next) setTimeout(sync, 0);
    else report('');
  });

  window.addEventListener('wavyn:library-change', sync);
  window.addEventListener('online', sync);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void sync();
  });
  return { client, sync };
}
