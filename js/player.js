// Reproductor global: HTML5 Audio + cola + Media Session. Sobrevive a la navegación SPA.
import { prefs } from './store.js';
import { artworkSet } from './color.js';

const audio = new Audio();
audio.preload = 'auto';
audio.setAttribute('playsinline', '');

const listeners = new Set();
const local = new Map(); // trackId -> blob URL de audio cargado desde el dispositivo (IndexedDB)
let videoSource = '';
const srcOf = (item) => (item && ((item === current() && videoSource) || item.t.audio || local.get(item.t.id))) || '';
const emit = (type) => listeners.forEach((fn) => fn(type, player.state));

const state = {
  queue: [],      // [{ r: lanzamiento, t: canción }]
  order: [],      // índices de queue en el orden de reproducción
  pos: -1,        // posición dentro de order
  playing: false,
  pending: '',    // '' | mensaje (audio pendiente / error)
  shuffle: prefs.get('shuffle', false),
  repeat: prefs.get('repeat', 'off'), // off | all | one
  volume: prefs.get('volume', 0.8),
  muted: false,
  cur: 0,
  dur: 0,
  ctx: { label: '', url: '/' },
};
audio.volume = state.volume;

const shuffled = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function buildOrder(currentIdx, shuffle = state.shuffle) {
  const idx = state.queue.map((_, i) => i);
  if (!shuffle) { state.order = idx; state.pos = Math.max(0, currentIdx); return; }
  const rest = shuffled(idx.filter((i) => i !== currentIdx));
  state.order = currentIdx >= 0 ? [currentIdx, ...rest] : rest;
  state.pos = 0;
}

function current() { return state.queue[state.order[state.pos]] || null; }

function load(autoplay) {
  const item = current(); if (!item) return;
  videoSource = '';
  state.cur = 0; state.dur = item.t.duration || 0; state.pending = '';
  const src = srcOf(item);
  if (!src) {
    audio.pause(); audio.removeAttribute('src'); audio.load();
    state.playing = false; state.pending = 'Audio pendiente';
    emit('track'); updateMediaSession(); if (autoplay) emit('pending');
    return;
  }
  audio.src = src;
  emit('track'); updateMediaSession();
  if (autoplay) play();
}

function play() {
  const item = current(); if (!item) return;
  if (!srcOf(item)) { state.pending = 'Audio pendiente'; state.playing = false; emit('state'); emit('pending'); return; }
  const p = audio.play();
  if (p && p.catch) p.catch((e) => { if (e.name !== 'AbortError') { state.playing = false; emit('state'); } });
}

audio.addEventListener('play', () => { state.playing = true; state.pending = ''; emit('state'); setPlaybackState(); });
audio.addEventListener('playing', () => { if (state.playing && current()) { emit('listened'); syncArtworkFrames(); } });
audio.addEventListener('pause', () => { state.playing = false; emit('state'); setPlaybackState(); });
audio.addEventListener('loadedmetadata', () => { if (isFinite(audio.duration)) { state.dur = audio.duration; emit('time'); updatePosition(); } });
function syncAudioTime() {
  if (!current() || !srcOf(current())) return;
  state.cur = audio.currentTime; emit('time'); updatePosition(); updateArtworkFrame();
}
audio.addEventListener('timeupdate', syncAudioTime);
audio.addEventListener('seeked', syncAudioTime);
document.addEventListener('visibilitychange', syncAudioTime);
window.addEventListener('pageshow', syncAudioTime);
audio.addEventListener('ended', () => { if (state.repeat === 'one') { audio.currentTime = 0; play(); } else advance(true); });
audio.addEventListener('error', () => {
  if (!audio.getAttribute('src')) return;
  const it = current();
  state.playing = false; state.pending = 'No se pudo reproducir el audio'; state.errorLocal = !!(it && !it.t.audio && local.get(it.t.id)); syncArtworkFrames(); emit('state'); emit('pending');
});
audio.addEventListener('ratechange', updatePosition);

function advance(auto) {
  if (!state.queue.length) return;
  if (state.pos + 1 < state.order.length) { state.pos++; load(true); return; }
  if (state.repeat === 'all') { if (state.shuffle) buildOrder(-1); else state.pos = 0; load(true); return; }
  // fin de la cola: se detiene en la última canción
  audio.pause(); audio.currentTime = 0; state.cur = 0; emit('time'); emit('state');
}

export const player = {
  state,
  audio,
  local,
  hasAudio: (item = current()) => !!srcOf(item),
  reload() { if (current()) load(true); },
  stopIfCurrent(tid) { const c = current(); if (c && c.t.id === tid) { audio.pause(); load(false); } },
  current,
  musicVideoOffset() { return videoSource ? current()?.t.videoAudioOffset || 0 : 0; },
  setMusicVideo(enabled) {
    const item = current();
    if (!item?.t.videoUrl || enabled === Boolean(videoSource)) return;
    const autoplay = !audio.paused;
    const offset = item.t.videoAudioOffset || 0;
    const duration = enabled ? item.t.videoDuration || 0 : item.t.duration || 0;
    const position = Math.max(0, Math.min(duration || Infinity, audio.currentTime + (enabled ? offset : -offset)));
    videoSource = enabled ? item.t.videoUrl : '';
    audio.pause();
    const source = srcOf(item);
    if (source) { audio.src = source; audio.currentTime = position; }
    else { audio.removeAttribute('src'); audio.load(); }
    state.playing = false;
    state.cur = position;
    state.dur = duration;
    state.pending = '';
    emit('state'); emit('time');
    if (autoplay) play();
  },
  setMediaLyric,
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  playQueue(items, start = 0, ctx = state.ctx, { autoplay = true } = {}) {
    state.queue = items.slice(); state.ctx = ctx;
    buildOrder(start, !ctx.ordered && state.shuffle); load(autoplay);
  },
  enqueue(items) {
    if (!state.queue.length) return this.playQueue(items, 0);
    const base = state.queue.length;
    state.queue.push(...items);
    const added = items.map((_, i) => base + i);
    state.order.push(...(state.shuffle ? shuffled(added) : added));
    emit('queue');
  },
  // Cola "A continuación": lo que sigue después de la canción actual, en el orden de reproducción.
  upNext() { return state.order.slice(state.pos + 1).map((qi, k) => ({ item: state.queue[qi], pos: state.pos + 1 + k })); },
  moveUpNext(pos, dir) {
    const to = pos + dir;
    if (pos <= state.pos || to <= state.pos || to >= state.order.length) return;
    [state.order[pos], state.order[to]] = [state.order[to], state.order[pos]]; emit('queue');
  },
  removeUpNext(pos) {
    if (pos <= state.pos || pos >= state.order.length) return;
    const qi = state.order[pos];
    state.queue.splice(qi, 1);
    state.order = state.order.filter((_, p) => p !== pos).map((i) => (i > qi ? i - 1 : i));
    emit('queue');
  },
  playAt(pos) { if (pos < 0 || pos >= state.order.length) return; state.pos = pos; load(true); },
  toggle() {
    if (!current()) return;
    if (!srcOf(current())) { state.pending = 'Audio pendiente'; emit('state'); emit('pending'); return; }
    if (state.playing) audio.pause(); else play();
  },
  next() { if (!state.queue.length) return; const wasEnd = state.pos + 1 >= state.order.length && state.repeat !== 'all'; if (wasEnd) { audio.pause(); audio.currentTime = 0; state.cur = 0; emit('time'); return; } advance(true); },
  prev() {
    if (!state.queue.length) return;
    if (audio.currentTime > 3) { audio.currentTime = 0; return; }
    if (state.pos > 0) { state.pos--; load(true); }
    else if (state.repeat === 'all') { state.pos = state.order.length - 1; load(true); }
    else { audio.currentTime = 0; state.cur = 0; emit('time'); }
  },
  seek(frac) { const d = state.dur; if (!d || !srcOf(current())) return; audio.currentTime = Math.max(0, Math.min(d, frac * d)); state.cur = audio.currentTime; emit('time'); },
  seekBy(s) { if (!srcOf(current())) return; audio.currentTime = Math.max(0, Math.min(state.dur || Infinity, audio.currentTime + s)); },
  setVolume(v) { state.volume = Math.max(0, Math.min(1, v)); audio.volume = state.volume; audio.muted = false; state.muted = false; prefs.set('volume', state.volume); emit('volume'); },
  toggleMute() { state.muted = !state.muted; audio.muted = state.muted; emit('volume'); },
  toggleShuffle() {
    state.shuffle = !state.shuffle; prefs.set('shuffle', state.shuffle);
    if (state.queue.length) { const cur = state.order[state.pos]; buildOrder(cur); if (!state.shuffle) state.pos = cur; }
    emit('mode');
  },
  cycleRepeat() { state.repeat = { off: 'all', all: 'one', one: 'off' }[state.repeat]; prefs.set('repeat', state.repeat); emit('mode'); },
};

// ---- Media Session (controles en pantalla de bloqueo / auriculares) ----
const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;
const absUrl = (u) => new URL(u, location.href).href;
let systemMetadata = null;
let artworkTimer = null;
const reduceArtworkMotion = matchMedia('(prefers-reduced-motion: reduce)');

function updateArtworkFrame() {
  const m = systemMetadata;
  const frames = m?.item.r.coverFrames;
  if (!frames || m.item !== current() || !state.playing || audio.paused || reduceArtworkMotion.matches) return;
  const index = Math.floor(audio.currentTime * frames.fps) % frames.count;
  const src = absUrl(frames.directory + String(index).padStart(2, '0') + '.jpg');
  if (m.frame?.src === src) return;
  m.frame = { src, sizes: '256x256', type: 'image/jpeg' };
  publishMediaTitle(true);
}

function syncArtworkFrames() {
  clearInterval(artworkTimer);
  artworkTimer = null;
  const m = systemMetadata;
  const frames = m?.item.r.coverFrames;
  if (!frames) return;
  if (reduceArtworkMotion.matches) {
    if (m.frame) { m.frame = null; publishMediaTitle(true); }
    return;
  }
  if (!state.playing || audio.paused) return;
  updateArtworkFrame();
  artworkTimer = setInterval(updateArtworkFrame, 1000 / frames.fps);
}

reduceArtworkMotion.addEventListener?.('change', syncArtworkFrames);

function publishMediaTitle(force = false) {
  const m = systemMetadata;
  if (!ms || typeof MediaMetadata !== 'function' || !m || m.item !== current()) return;
  const title = m.lyric || m.base.title;
  if (!force && m.title === title) return;
  try {
    const artwork = m.frame ? [m.frame] : m.artwork;
    ms.metadata = new MediaMetadata({ ...m.base, title, artwork });
    m.title = title;
  } catch { /* Algunos navegadores exponen Media Session sin metadata completa. */ }
}
function setMediaLyric(tid, value) {
  const m = systemMetadata;
  if (!m || m.item !== current() || m.item.t.id !== tid) return;
  const next = typeof value === 'string' ? value.trim() : '';
  if (m.lyric === next) return;
  m.lyric = next; publishMediaTitle();
}
function updateMediaSession() {
  if (!ms) return;
  const item = current(); if (!item) return;
  const { r, t } = item;
  const album = (r.shortTitle || r.title) + (t.video ? ' · ▶ Video disponible' : '');
  const base = { title: t.title, artist: t.artist || r.artist, album };
  const fallback = [{ src: absUrl(r.cover), sizes: '640x640' }];
  if (r.coverSmall) fallback.unshift({ src: absUrl(r.coverSmall), sizes: '300x300' });
  const m = { item, base, artwork: fallback, lyric: '', title: null };
  systemMetadata = m;
  publishMediaTitle();
  syncArtworkFrames();
  void artworkSet(absUrl(r.cover)).then((list) => {
    if (systemMetadata !== m || current() !== item) return;
    m.artwork = [...list, ...fallback];
    publishMediaTitle(true);
  }).catch(() => {});
}
function setPlaybackState() {
  if (ms) ms.playbackState = state.playing ? 'playing' : (current() ? 'paused' : 'none');
  syncArtworkFrames();
}
function updatePosition() {
  if (!ms || !ms.setPositionState || !isFinite(state.dur) || !state.dur) return;
  try { ms.setPositionState({ duration: state.dur, playbackRate: audio.playbackRate || 1, position: Math.min(state.cur, state.dur) }); } catch {}
}
if (ms) {
  const set = (a, fn) => { try { ms.setActionHandler(a, fn); } catch {} };
  set('play', () => player.toggle());
  set('pause', () => player.toggle());
  set('previoustrack', () => player.prev());
  set('nexttrack', () => player.next());
  set('seekto', (d) => { if (d.seekTime != null) { audio.currentTime = d.seekTime; } });
  set('seekbackward', (d) => player.seekBy(-(d.seekOffset || 10)));
  set('seekforward', (d) => player.seekBy(d.seekOffset || 10));
  set('stop', () => { audio.pause(); audio.currentTime = 0; });
}
