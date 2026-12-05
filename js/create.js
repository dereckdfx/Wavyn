import { icon } from './icons.js';
import { prefs } from './store.js';

const modes = {
  playlist: ['Playlist', 'Elige canciones para tu biblioteca.', 'music'],
  collaborative: ['Playlist colaborativa', 'Comparte una copia editable con tus amigos.', 'user'],
  mixed: ['Playlist mixta', 'Alterna artistas en una misma lista.', 'shuffle'],
  blend: ['Blend', 'Combina tus guardados con otra selección.', 'disc'],
  jam: ['Jam', 'Comparte una cola con una hora de inicio común.', 'devices'],
};
const limit = 30;
const trackId = /^[0-9A-Za-z]{22}$/;
const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 22);
const fallbackCover = '/assets/logo.svg';

export const personalPlaylists = new Map();
export const createModeName = (mode) => modes[mode]?.[0] || '';
export function loadPersonalPlaylists(byTrack) {
  const stored = prefs.get('personalPlaylists', []);
  if (!Array.isArray(stored)) return;
  for (const list of stored) {
    const playlist = readList(list, byTrack);
    if (playlist && trackId.test(list.id)) personalPlaylists.set(list.id, { ...playlist, id: list.id });
  }
}

function uniqueTracks(ids, byTrack, playable = false) {
  if (!Array.isArray(ids)) return [];
  return [...new Set(ids)].filter((id) => {
    const item = byTrack.get(id);
    return item && (!playable || item.t.audio);
  }).slice(0, limit);
}

function readList(item, byTrack) {
  if (!item || !Object.hasOwn(modes, item.mode) || typeof item.title !== 'string') return null;
  const title = item.title.trim().slice(0, 72);
  if (!title) return null;
  const tracks = uniqueTracks(item.tracks, byTrack, item.mode === 'jam');
  const at = item.mode === 'jam' && Number.isSafeInteger(item.at) && item.at > 0 && item.at <= 8.64e15 ? item.at : null;
  return { title, mode: item.mode, tracks, at, cover: byTrack.get(tracks[0])?.r.cover || fallbackCover, desc: modes[item.mode][0] };
}

export function readSharedPlaylist(payload, byTrack) {
  if (typeof payload !== 'string' || payload.length > 3000) return null;
  try { return readList(JSON.parse(payload), byTrack); }
  catch { return null; }
}

export function sharedPlaylistUrl(list) {
  const { title, mode, tracks, at } = list;
  return '/create?' + new URLSearchParams({ list: JSON.stringify({ title, mode, tracks, at }) });
}

function alternateArtists(ids, byTrack) {
  const groups = new Map();
  for (const id of ids) {
    const { r, t } = byTrack.get(id);
    const artist = t.artistIds?.[0] || r.artistIds?.[0] || t.artist || r.artist;
    if (!groups.has(artist)) groups.set(artist, []);
    groups.get(artist).push(id);
  }
  const mixed = [];
  while (groups.size) {
    for (const [artist, tracks] of groups) {
      mixed.push(tracks.shift());
      if (!tracks.length) groups.delete(artist);
    }
  }
  return mixed;
}

export function initCreateMenu({ byTrack, saves, esc, onSave }) {
  const dialog = document.querySelector('#create-menu');
  const body = dialog.querySelector('.create-menu-body');
  const heading = dialog.querySelector('#create-menu-title');
  let editing = null;

  function showOptions() {
    editing = null;
    heading.textContent = 'Crear';
    body.innerHTML = Object.entries(modes).map(([key, [name, description, symbol]]) =>
      `<button type="button" class="create-option" data-create-mode="${key}">
        <span class="create-option-icon">${icon(symbol, 24)}</span>
        <span><strong>${name}</strong><small>${description}</small></span>
      </button>`).join('');
  }

  function editor(mode, existing = null) {
    editing = existing;
    const [name, description] = modes[mode];
    const trackRows = [...byTrack.values()].filter(({ t }) => mode !== 'jam' || t.audio);
    const saved = uniqueTracks(saves.all(), byTrack);
    const checked = new Set(existing?.tracks || (mode === 'blend' ? saved : []));
    heading.textContent = name;
    body.innerHTML = `<form class="create-editor" data-playlist-mode="${mode}">
      <p>${description}</p>
      <label for="playlist-title">Nombre</label>
      <input id="playlist-title" name="title" maxlength="72" required value="${esc(existing?.title || name)}">
      <fieldset><legend>Canciones <small>Hasta ${limit}</small></legend>
        <div class="create-track-list">${trackRows.map(({ r, t }) => `<label class="create-track">
          <input type="checkbox" name="tracks" value="${esc(t.id)}" ${checked.has(t.id) ? 'checked' : ''}>
          <span><strong>${esc(t.title)}</strong><small>${esc(t.artist || r.artist)}</small></span>
        </label>`).join('') || '<p class="empty">Todavía no hay canciones reproducibles.</p>'}</div>
      </fieldset>
      ${mode === 'jam' ? '<p>La sesión empezará un minuto después de crearla.</p>' : ''}
      <p class="create-error" role="status"></p>
      <div class="create-editor-actions">
        <button type="button" class="pill-btn" data-create-back>Volver</button>
        <button type="submit" class="pill-btn create-primary">${existing?.id ? 'Guardar' : 'Crear'}</button>
      </div>
    </form>`;
    body.querySelector('#playlist-title').focus();
  }

  function open(existing) {
    if (!dialog.open) dialog.showModal();
    if (existing) editor(existing.mode, existing);
    else { showOptions(); body.querySelector('button').focus(); }
  }

  body.addEventListener('click', (event) => {
    const button = event.target.closest('[data-create-mode], [data-create-back]');
    if (!button) return;
    if (button.hasAttribute('data-create-back')) { showOptions(); body.querySelector('button').focus(); }
    else editor(button.dataset.createMode);
  });

  body.addEventListener('submit', (event) => {
    const form = event.target;
    if (!form.matches('.create-editor')) return;
    event.preventDefault();
    const values = new FormData(form);
    const mode = form.dataset.playlistMode;
    const selected = values.getAll('tracks');
    const error = form.querySelector('.create-error');
    if (selected.length > limit) { error.textContent = `Puedes elegir hasta ${limit} canciones.`; return; }
    if (mode === 'jam' && !selected.length) { error.textContent = 'Elige al menos una canción para la Jam.'; return; }
    const chosen = new Set(selected);
    const tracks = [...new Set([...(editing?.tracks || []).filter((id) => chosen.has(id)), ...selected])];
    const list = readList({
      title: values.get('title'),
      tracks: mode === 'mixed' ? alternateArtists(tracks, byTrack) : tracks,
      mode,
      at: mode === 'jam' ? (editing?.at ?? Date.now() + 60_000) : null,
    }, byTrack);
    if (!list) { error.textContent = 'Escribe un nombre para continuar.'; return; }
    const item = { ...list, id: editing?.id || newId() };
    personalPlaylists.set(item.id, item);
    prefs.set('personalPlaylists', [...personalPlaylists.values()]);
    dialog.close();
    onSave(item);
  });

  dialog.querySelector('[data-create-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  return open;
}
