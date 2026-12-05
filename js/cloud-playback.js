import { player } from './player.js';
import { prefs } from './store.js';

export function syncLastPlayed(client, restoreLastTrack) {
  let account = null;
  const key = (id) => `lastTrackPending:${id}`;

  async function sync() {
    const owner = account;
    if (!owner || owner.busy) return;
    owner.busy = true;
    try {
      while (owner === account) {
        const pending = prefs.get(key(owner.id), null);
        if (!pending) break;
        const { error } = await client.rpc('save_last_played', pending);
        if (error) return;
        const latest = prefs.get(key(owner.id), null);
        if (latest?.p_listened_at === pending.p_listened_at && latest.p_track_id === pending.p_track_id) {
          prefs.set(key(owner.id), null);
        }
      }

      if (owner !== account || !owner.restore) return;
      const before = player.current();
      const { data, error } = await client.from('last_played').select('track_id').eq('user_id', owner.id).maybeSingle();
      if (error || owner !== account || !owner.restore) return;
      owner.restore = false;
      if (data && before === player.current() && player.audio.paused) restoreLastTrack(data.track_id);
    } catch {
      // La siguiente reproducción o la reconexión vuelve a intentar el guardado.
    } finally {
      owner.busy = false;
      // Puede haber empezado otra pista mientras se consultaba el estado remoto.
      if (owner === account && owner.playedDuringRead) {
        owner.playedDuringRead = false;
        void sync();
      }
    }
  }

  client.auth.onAuthStateChange((_, session) => {
    const id = session?.user.id;
    if (!id) account = null;
    else if (account?.id !== id) {
      account = { id, restore: true, busy: false, playedDuringRead: false };
      setTimeout(sync, 0);
    }
  });

  player.subscribe((type) => {
    if (type !== 'listened' || !account) return;
    account.playedDuringRead ||= account.restore && account.busy;
    account.restore = false;
    prefs.set(key(account.id), { p_track_id: player.current().t.id, p_listened_at: new Date().toISOString() });
    void sync();
  });
  window.addEventListener('online', sync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void sync(); });
}
