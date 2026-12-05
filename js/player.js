// Reproductor global: HTML5 Audio + cola + Media Session. Sobrevive a la navegación SPA.
import { prefs } from './store.js';
import { artworkBlobUrl } from './color.js';

const audio = new Audio();
audio.preload = 'auto';
audio.setAttribute('playsinline', '');

const listeners = new Set();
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
function buildOrder(currentIdx) {
  const idx = state.queue.map((_, i) => i);
  if (!state.shuffle) { state.order = idx; state.pos = Math.max(0, currentIdx); return; }
  const rest = shuffled(idx.filter((i) => i !== currentIdx));
  state.order = currentIdx >= 0 ? [currentIdx, ...rest] : rest;
  state.pos = 0;
}

function current() { return state.queue[state.order[state.pos]] || null; }

function load(autoplay) {
  const item = current(); if (!item) return;
  state.cur = 0; state.dur = item.t.duration || 0; state.pending = '';
  const src = item.t.audio;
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
  if (!item.t.audio) { state.pending = 'Audio pendiente'; state.playing = false; emit('state'); emit('pending'); return; }
  const p = audio.play();
  if (p && p.catch) p.catch((e) => { if (e.name !== 'AbortError') { state.playing = false; emit('state'); } });
}

audio.addEventListener('play', () => { state.playing = true; state.pending = ''; emit('state'); setPlaybackState(); });
audio.addEventListener('pause', () => { state.playing = false; emit('state'); setPlaybackState(); });
audio.addEventListener('loadedmetadata', () => { if (isFinite(audio.duration)) { state.dur = audio.duration; emit('time'); updatePosition(); } });
audio.addEventListener('timeupdate', () => { state.cur = audio.currentTime; emit('time'); updatePosition(); });
audio.addEventListener('ended', () => { if (state.repeat === 'one') { audio.currentTime = 0; play(); } else advance(true); });
audio.addEventListener('error', () => {
  if (!audio.getAttribute('src')) return;
  state.playing = false; state.pending = 'No se pudo cargar el audio'; emit('state'); emit('pending');
});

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
  current,
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  playQueue(items, start = 0, ctx = state.ctx) {
    state.queue = items.slice(); state.ctx = ctx;
    buildOrder(start); load(true);
  },
  enqueue(items) {
    if (!state.queue.length) return this.playQueue(items, 0);
    const base = state.queue.length;
    state.queue.push(...items);
    const added = items.map((_, i) => base + i);
    state.order.push(...(state.shuffle ? shuffled(added) : added));
    emit('queue');
  },
  toggle() {
    if (!current()) return;
    if (!current().t.audio) { state.pending = 'Audio pendiente'; emit('state'); emit('pending'); return; }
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
  seek(frac) { const d = state.dur; if (!d || !current()?.t.audio) return; audio.currentTime = Math.max(0, Math.min(d, frac * d)); state.cur = audio.currentTime; emit('time'); },
  seekBy(s) { if (!current()?.t.audio) return; audio.currentTime = Math.max(0, Math.min(state.dur || Infinity, audio.currentTime + s)); },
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
function updateMediaSession() {
  if (!ms) return;
  const it = current(); if (!it) return;
  const base = { title: it.t.title, artist: it.t.artist || it.r.artist, album: it.r.title };
  ms.metadata = new MediaMetadata({ ...base, artwork: [{ src: new URL(it.r.cover, location.href).href, sizes: '512x512' }] });
  artworkBlobUrl(new URL(it.r.cover, location.href).href).then((url) => {
    if (current() !== it) return;
    ms.metadata = new MediaMetadata({ ...base, artwork: [{ src: url, sizes: '512x512', type: 'image/png' }] });
  });
}
function setPlaybackState() { if (ms) ms.playbackState = state.playing ? 'playing' : (current() ? 'paused' : 'none'); }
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
