// Wavyn — app de una sola página: enrutador (history API), vistas y UI del reproductor.
import { icon, hydrateIcons } from './icons.js';
import { dominantColor, applyTint, DEFAULT_TINT, tintFromHex } from './color.js';
import { player } from './player.js';
import { saves, downloads, prefs, follows, added } from './store.js';
import { localAudio } from './localaudio.js';
import { initCreateMenu, personalPlaylists, loadPersonalPlaylists, readSharedPlaylist, sharedPlaylistUrl } from './create.js';
import { createNP } from './np.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const main = $('#main'), view = $('#view'), app = $('#app');
const ID_RE = /^[0-9A-Za-z]{22}$/;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const isMobile = matchMedia('(max-width: 899px)');

let db = { artists: [], releases: [] };
const byRelease = new Map(), byTrack = new Map(), byArtist = new Map(), byPlaylist = new Map();

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const kindLabel = (r) => r.label || (r.type === 'track' ? 'Sencillo' : 'Álbum');
const relUrl = (r) => (r.type === 'track' ? `/track/${r.id}` : `/album/${r.id}`);
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const fmtDate = (r) => (r.date ? new Date(r.date + 'T12:00:00').toLocaleDateString(r.locale || 'es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '') : String(r.year));
const totalMin = (r) => Math.max(1, Math.round(r.tracks.reduce((a, t) => a + (t.duration || 0), 0) / 60));
const relArtists = (r) => (r.artistIds || []).map((id) => byArtist.get(id)).filter(Boolean);
const trackArtists = (r, t) => ((t.artistIds || r.artistIds) || []).map((id) => byArtist.get(id)).filter(Boolean);
const songDnaUrl = (t) => `/track/${t.id}?view=dna`;
const creditsOf = (r, t) => t.credits || trackArtists(r, t).map((a) => ({ artistId: a.id, name: a.name, roles: ['Artista principal'] }));
const linksOf = (as, fallback) => (as.length ? as.map((a) => `<a href="/artist/${a.id}">${esc(a.name)}</a>`).join('<span class="sep"> • </span>') : esc(fallback));
const relDownloaded = (r) => r.tracks.length > 0 && r.tracks.every((t) => downloads.has(t.id));
const totalsText = (r) => `${plural(r.tracks.length, 'canción', 'canciones')} • ${totalMin(r)} min`;

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- piezas de HTML ---------- */
const avatar = (a, cls = '') => `<span class="av ${cls}" style="--c1:${a.colors?.[0] || '#7a5cff'};--c2:${a.colors?.[1] || '#22d3ee'}" aria-hidden="true">${esc(a.name.replace(/^the\s+/i, '')[0].toUpperCase())}</span>`;
const cover = (r, cls = '') => `<span class="cv ${cls}"><img src="${esc(cls.includes('big') ? r.cover : r.coverSmall || r.cover)}" alt="" loading="lazy" decoding="async" draggable="false"></span>`;
const trackArtistLinks = (r, t) => linksOf(trackArtists(r, t), t.artist || r.artist);
const eq = '<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>';

function card(r) {
  return `<a class="card" href="${relUrl(r)}">
    <span class="card-art">${cover(r)}<button class="card-play" data-do="play-rel" data-rid="${r.id}" aria-label="Reproducir ${esc(r.title)}" tabindex="-1">${icon('play', 24)}</button></span>
    <span class="card-title">${esc(r.title)}</span>
    <span class="card-sub">${r.year} • ${kindLabel(r)}</span></a>`;
}
function artistCard(a) {
  return `<a class="card artist" href="/artist/${a.id}"><span class="card-art">${avatar(a, 'xl')}</span><span class="card-title">${esc(a.name)}</span><span class="card-sub">Artista</span></a>`;
}

function trackRow(r, t, i, { thumb = false, queueCtx = '' } = {}) {
  const sv = saves.has(t.id);
  return `<div class="trow" data-tid="${t.id}" data-rid="${r.id}" data-idx="${i}" ${queueCtx ? `data-ctx="${queueCtx}"` : ''}>
    <div class="tnum"><span class="n">${i + 1}</span>${eq}<span class="tp">${icon('play', 16)}</span></div>
    <button class="tmain" data-do="play-track" data-tid="${t.id}" data-rid="${r.id}" data-idx="${i}" ${queueCtx ? `data-ctx="${queueCtx}"` : ''} aria-label="Reproducir ${esc(t.title)}">
      ${thumb ? cover(r, 'sm') : ''}
      <span class="tt-wrap"><span class="tt">${esc(t.title)}</span><span class="ta">${downloads.has(t.id) ? `<span class="badge dl">${icon('down-fill', 16)}</span>` : ''}${t.video ? `<span class="badge vid">${icon('video', 16)}</span>Video • ` : ''}${esc(t.artist || r.artist)}</span></span>
    </button>
    <span class="tplays">${t.plays != null ? Number(t.plays).toLocaleString('es-MX') : '—'}</span>
    <button class="icon-btn sv ${sv ? 'on' : ''}" data-do="save-track" data-tid="${t.id}" aria-pressed="${sv}" aria-label="${sv ? 'Quitar de guardados' : 'Guardar'}: ${esc(t.title)}">${icon(sv ? 'check-fill' : 'circle-plus', 22)}</button>
    <span class="tdur">${fmt(t.duration)}</span>
    <button class="icon-btn mr" data-do="menu-track" data-tid="${t.id}" aria-label="Más opciones: ${esc(t.title)}">${icon('ellipsis', 22)}</button>
  </div>`;
}
const tracksHead = '<div class="thead" aria-hidden="true"><span>#</span><span>Título</span><span>Reproducciones</span><span></span><span class="c">' + icon('clock', 16) + '</span><span></span></div>';

/* ---------- vistas ---------- */
function greeting() { const h = new Date().getHours(); return h < 6 ? 'Buenas noches' : h < 12 ? 'Buenos días' : h < 20 ? 'Buenas tardes' : 'Buenas noches'; }
const chipsRow = (items, active, act) => `<div class="chips" role="group">${items.map(([k, l]) => `<button class="chip ${active === k ? 'on' : ''}" data-do="${act}" data-f="${k}" aria-pressed="${active === k}">${l}</button>`).join('')}</div>`;

function homeView() {
  const rels = db.releases;
  const savedTracks = saves.all().filter((id) => byTrack.has(id)).length;
  const latest = [...rels].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const singles = rels.filter((r) => r.type === 'track' || r.label === 'EP');
  return `<div class="home">
    <div class="m-head"><a class="brand sm" href="/" aria-label="Wavyn"><img src="/assets/logo.svg" alt="" width="32" height="32"><span>Wavyn</span></a><span class="avatar-me" aria-hidden="true">D</span></div>
    <h1 class="greet">${greeting()}</h1>
    <div class="quick">
      <a class="qtile liked" href="/liked"><span class="qcv">${icon('heart', 24)}</span><span class="qt">Tus guardados<small>${plural(savedTracks, 'canción', 'canciones')}</small></span></a>
      ${rels.map((r) => `<a class="qtile" href="${relUrl(r)}">${cover(r, 'q')}<span class="qt">${esc(r.title)}</span><button class="qplay" data-do="play-rel" data-rid="${r.id}" aria-label="Reproducir ${esc(r.title)}" tabindex="-1">${icon('play', 22)}</button></a>`).join('')}
    </div>
    <section class="shelf"><h2>Lanzamientos recientes</h2><div class="row-scroll">${latest.map(card).join('')}</div></section>
    <section class="shelf"><h2>Artistas</h2><div class="row-scroll">${db.artists.map(artistCard).join('')}</div></section>
    ${singles.length ? `<section class="shelf"><h2>Sencillos y EPs</h2><div class="row-scroll">${singles.map(card).join('')}</div></section>` : ''}
    <p class="foot-note">Wavyn • Forge Records. Contenido de ejemplo.</p>
  </div>`;
}

function mediaHtml(r) {
  const vid = r.coverVideo ? `<video class="hero-video" src="${esc(r.coverVideo)}" poster="${esc(r.cover)}" muted loop playsinline preload="metadata" ${reduceMotion.matches ? '' : 'autoplay'} aria-hidden="true"></video>` : '';
  return `<div class="hero-media"><img class="hero-img" src="${esc(r.cover)}" alt="" fetchpriority="high" decoding="async">${vid}</div>`;
}

function releaseView(r, tr = null) {
  const as = tr ? trackArtists(r, tr) : relArtists(r);
  const n = r.tracks.length;
  const id = tr ? tr.id : r.id;
  const sv = saves.has(id);
  const dl = tr ? downloads.has(tr.id) : relDownloaded(r);
  const title = tr ? tr.title : r.title;
  const rows = tr ? [tr] : r.tracks;
  const saveDo = tr ? `data-do="save-track" data-tid="${tr.id}"` : `data-do="save-rel" data-rid="${r.id}"`;
  const dlDo = tr ? `data-do="dl-track" data-tid="${tr.id}"` : `data-do="dl-rel" data-rid="${r.id}"`;
  const moreDo = tr ? `data-do="menu-track" data-tid="${tr.id}"` : `data-do="menu-rel" data-rid="${r.id}"`;
  const playDo = tr ? `data-do="play-track" data-tid="${tr.id}" data-rid="${r.id}"` : `data-do="play-rel" data-rid="${r.id}"`;
  const motion = !!r.coverVideo;
  const actions = `<div class="actions">
        <span class="stack-thumb m-only" aria-hidden="true">${cover(r, 'st')}</span>
        <button class="icon-btn lg a-save ${sv ? 'on' : ''}" ${saveDo} aria-pressed="${sv}" aria-label="${sv ? 'Quitar de tu biblioteca' : 'Guardar en tu biblioteca'}">${icon(sv ? 'check-fill' : 'circle-plus', 30)}</button>
        <button class="icon-btn lg a-dl ${dl ? 'on' : ''}" ${dlDo} aria-pressed="${dl}" aria-label="${dl ? 'Quitar descarga' : 'Descargar'}">${icon(dl ? 'down-fill' : 'circle-down', 30)}</button>
        <button class="icon-btn lg a-more" ${moreDo} aria-label="Más opciones">${icon('ellipsis', 30)}</button>
        <span class="grow"></span>
        <button class="icon-btn lg a-shuffle" data-act="shuffle" aria-label="Aleatorio" aria-pressed="false">${icon('shuffle', 26)}</button>
        <button class="play-btn a-play" ${playDo} aria-label="Reproducir"></button>
      </div>`;
  return `<article class="rel${motion ? ' motion-release' : ''}" data-rid="${r.id}" ${tr ? `data-tid="${tr.id}"` : ''}>
    ${stickyBar(title, playDo)}
    <header class="hero">
      ${mediaHtml(r)}
      <div class="hero-scrim"></div>
      <button class="round-btn back-fab" data-do="back" aria-label="Atrás">${icon('chevron-left', 26)}</button>
      <div class="hero-text">
        <span class="kind d-only">${tr ? 'Canción' : esc(kindLabel(r))}</span>
        <h1 class="h-title${title.length > 28 ? ' long' : ''}">${esc(title)}</h1>
        <div class="h-line">
          <span class="by"><span class="avs">${as.map((a) => avatar(a)).join('')}</span><span class="names">${linksOf(as, tr ? tr.artist || r.artist : r.artist)}</span></span>
          <span class="h-meta d-only"><span class="sep"> • </span>${tr ? `<a href="${relUrl(r)}">${esc(r.title)}</a><span class="sep"> • </span>${r.year}<span class="sep"> • </span>${fmt(tr.duration)}` : `${r.year}<span class="sep"> • </span>${totalsText(r)}`}</span>
          <span class="h-meta m-only">${tr ? 'Canción' : esc(kindLabel(r))} • ${esc(fmtDate(r))}</span>
        </div>
      </div>
      ${motion ? actions : ''}
    </header>
    <div class="rel-body">
      ${motion ? '' : actions}
      <div class="tracks">${tracksHead}${rows.map((t) => trackRow(r, t, r.tracks.indexOf(t))).join('')}</div>
      ${tr?.lyrics && tr.audio ? `<button class="pill-btn track-lyrics-link" data-do="track-lyrics" data-tid="${tr.id}">${icon('mic', 19)} Reproducir con letra</button>` : ''}
      ${tr ? `<section class="shelf"><h2>${esc(r.type === 'track' ? 'Lanzamiento' : kindLabel(r) === 'Álbum' ? 'Del álbum' : 'Del lanzamiento')}</h2><div class="row-scroll">${card(r)}</div></section>` : `<p class="tot">${totalsText(r)}</p>`}
      ${tr ? '' : relatedHtml(r)}
      ${tr ? '' : alsoLikeHtml(r)}
      ${tr ? '' : legalHtml(r)}
      <p class="foot-note">${esc(kindLabel(r))} • ${esc(fmtDate(r))}${r.placeholder ? '<br>Maqueta de diseño de Wavyn.' : ''}</p>
    </div>
  </article>`;
}
const stickyBar = (title, playAttrs) => `<div class="sticky-bar"><button class="round-btn sb-back" data-do="back" aria-label="Atrás">${icon('chevron-left', 24)}</button><span class="sb-title">${esc(title)}</span><button class="play-btn a-play sm" ${playAttrs} aria-label="Reproducir"></button></div>`;
const mmss = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
function relatedHtml(r) {
  if (!r.relatedVideos?.length) return '';
  return `<section class="related"><h2 class="sec">Videos musicales relacionados</h2><div class="vcards">${r.relatedVideos.map((v, i) => {
    const a = byArtist.get(v.artistId); const sv = saves.has('v:' + v.id);
    return `<article class="vcard" data-rid="${r.id}" data-i="${i}">
      <div class="vthumb" style="background-image:url('${esc(v.poster || r.cover)}')">
        <span class="vbadge">${mmss(v.duration)}</span>
        <button class="vc-tap" data-do="video-play" data-rid="${r.id}" data-i="${i}" aria-label="Reproducir video: ${esc(v.title)}"></button>
        <span class="vctrls">
          <button class="vc-btn vc-save ${sv ? 'on' : ''}" data-do="video-save" data-vid="${v.id}" aria-pressed="${sv}" aria-label="${sv ? 'Quitar de guardados' : 'Guardar video'}">${icon(sv ? 'check-fill' : 'circle-plus', 24)}</button>
          <button class="vc-btn vc-mute" data-do="video-mute" aria-pressed="true" aria-label="Activar sonido">${icon('volume-x', 24)}</button>
          <button class="vc-btn vc-play" data-do="video-play" data-rid="${r.id}" data-i="${i}" aria-label="Reproducir video"><span class="vc-circ">${icon('play', 16)}</span></button>
        </span>
      </div>
      <div class="vmeta">${a ? avatar(a, 'md') : ''}<span class="vtext"><b class="vt">${esc(v.title)}</b><span class="vs"><span class="vsa">${esc(v.artist)}</span><span class="vsd"> • ${esc(fmtDate(v))}</span></span></span>
        <button class="icon-btn" data-do="video-menu" data-rid="${r.id}" data-i="${i}" aria-label="Más opciones del video">${icon('ellipsis', 22)}</button></div>
    </article>`; }).join('')}</div></section>`;
}
function alsoLikeHtml(r) {
  const pls = (r.alsoLike || []).map((id) => byPlaylist.get(id)).filter(Boolean);
  if (!pls.length) return '';
  return `<section class="also"><h2 class="sec">También te podría gustar</h2><div class="row-scroll pcards">${pls.map((p) => `<a class="pcard" href="/playlist/${p.id}" aria-label="Playlist ${esc(p.title)}"><span class="cv"><img src="${esc(p.cover)}" alt="" loading="lazy" decoding="async" draggable="false"></span><span class="pc-desc">${esc(p.desc)}</span></a>`).join('')}</div></section>`;
}
const legalHtml = (r) => (r.copyright || r.phonographic ? `<div class="legal">${r.copyright ? `<p>${esc(r.copyright)}</p>` : ''}${r.phonographic ? `<p>${esc(r.phonographic)}</p>` : ''}</div>` : '');

function playlistView(pl) {
  const list = pl.tracks.map((id) => byTrack.get(id)).filter(Boolean);
  const mins = Math.max(1, Math.round(list.reduce((a, x) => a + (x.t.duration || 0), 0) / 60));
  return `<article class="rel playlist-page" data-pid="${pl.id}">
    ${list.length ? stickyBar(pl.title, `data-do="play-playlist" data-pid="${pl.id}"`) : ''}
    <header class="hero">${mediaHtml(pl)}<div class="hero-scrim"></div>
      <button class="round-btn back-fab" data-do="back" aria-label="Atrás">${icon('chevron-left', 26)}</button>
      <div class="hero-text"><span class="kind d-only">Playlist</span><h1 class="h-title">${esc(pl.title)}</h1>
        <div class="h-line"><span class="by"><span class="names">Wavyn</span></span><span class="h-meta d-only"><span class="sep"> • </span>${plural(list.length, 'canción', 'canciones')}, ${mins} min</span><span class="h-meta m-only">${esc(pl.desc)}</span></div></div></header>
    <div class="rel-body"><div class="actions"><span class="grow"></span><button class="icon-btn lg a-shuffle" data-act="shuffle" aria-label="Aleatorio" aria-pressed="false">${icon('shuffle', 26)}</button><button class="play-btn a-play" data-do="play-playlist" data-pid="${pl.id}" aria-label="Reproducir"></button></div>
      ${personalPlaylists.has(pl.id) ? `<div class="create-playlist-tools">
        <button class="pill-btn" data-do="edit-playlist" data-pid="${pl.id}">Editar canciones</button>
        <button class="pill-btn" data-do="share-playlist" data-pid="${pl.id}">Compartir enlace</button>
        ${pl.at ? `<button class="pill-btn" data-do="join-jam" data-pid="${pl.id}">Unirme a la Jam</button><small>Inicio: ${jamTime(pl.at)}</small>` : ''}
      </div>` : ''}
      ${!list.length ? '<p class="empty">Esta playlist todavía no tiene canciones.</p>' : ''}
      <p class="pl-desc d-only">${esc(pl.desc)}</p>
      <div class="tracks">${tracksHead}${list.map((x, k) => trackRow(x.r, x.t, k, { thumb: true, queueCtx: 'pl:' + pl.id })).join('')}</div>
      <p class="tot">${plural(list.length, 'canción', 'canciones')} • ${mins} min</p>
    </div></article>`;
}

function likedTracks() { return saves.all().map((id) => byTrack.get(id)).filter(Boolean); }
function likedView() {
  const list = likedTracks();
  return `<article class="rel liked-page"><header class="hero artist-hero" style="--c1:#5b3df5;--c2:#5eead4"><div class="hero-media art-bg"></div><div class="hero-scrim"></div>
    <button class="round-btn back-fab" data-do="back" aria-label="Atrás">${icon('chevron-left', 26)}</button>
    <div class="hero-text"><span class="kind">Playlist</span><h1 class="h-title">Canciones que te gustan</h1><div class="h-line"><span class="h-meta">${plural(list.length, 'canción', 'canciones')}</span></div></div></header>
    <div class="rel-body"><div class="actions"><span class="grow"></span><button class="icon-btn lg a-shuffle" data-act="shuffle" aria-label="Aleatorio" aria-pressed="false">${icon('shuffle', 26)}</button><button class="play-btn a-play" data-do="play-liked" aria-label="Reproducir" ${list.length ? '' : 'disabled'}></button></div>
    ${list.length ? `<div class="tracks">${tracksHead}${list.map((x, k) => trackRow(x.r, x.t, k, { thumb: true, queueCtx: 'liked' })).join('')}</div>` : '<p class="empty big">Aún no tienes canciones guardadas.<br><small>Toca el + junto a una canción para guardarla aquí.</small></p>'}
    </div></article>`;
}

function topTracksOf(a) {
  const list = [];
  db.releases.forEach((r) => r.tracks.forEach((t, i) => ((t.artistIds || r.artistIds) || []).includes(a.id) && list.push({ r, t, i })));
  return list.sort((x, y) => (y.t.plays || 0) - (x.t.plays || 0));
}
const artistColors = (a) => `--c1:${esc(a.colors?.[0] || '#7a5cff')};--c2:${esc(a.colors?.[1] || '#22d3ee')}`;
const artistBadge = () => `<span class="wavyn-verified">${icon('check-fill', 18)}<span>Verificado por Wavyn</span></span>`;
const artistImage = (a) => a.image || '';
function artistArtwork(a) {
  const src = artistImage(a);
  return src ? `<img class="artist-photo" src="${esc(src)}" alt="" decoding="async" referrerpolicy="no-referrer">`
    : `<span class="artist-monogram" aria-hidden="true">${esc(a.name.replace(/^the\s+/i, '').slice(0, 1).toUpperCase())}</span>`;
}
function artistLiked(a, all) {
  const songs = all.filter(({t}) => saves.has(t.id)), albums = new Set(songs.map(({r}) => r.id));
  if (!songs.length) return '';
  const src = artistImage(a);
  return `<details class="profile-liked"><summary><span class="profile-liked-avatar">${src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : avatar(a)}<span aria-hidden="true">${icon('heart', 15)}</span></span>
    <span class="profile-liked-text"><b>Te gusta</b><small>${plural(songs.length, 'canción', 'canciones')} • ${plural(albums.size, 'lanzamiento', 'lanzamientos')} • ${esc(a.name)}</small></span></summary>
    <div class="tracks">${songs.map((x, k) => trackRow(x.r, x.t, k, { thumb: true, queueCtx: 'artist:' + a.id })).join('')}</div></details>`;
}
function artistView(a) {
  const rels = db.releases.filter((r) => (r.artistIds || []).includes(a.id) || r.tracks.some((t) => (t.artistIds || []).includes(a.id)));
  const all = topTracksOf(a), top = all.slice(0, 5), following = follows.has(a.id);
  const count = plural(all.length, 'canción', 'canciones') + ' en Wavyn';
  const first = top[0]?.r || rels[0], videos = rels.filter((r) => r.relatedVideos?.length);
  return `<article class="rel artist-page" data-aid="${a.id}">
    <header class="hero artist-hero profile-hero${artistImage(a) ? ' has-portrait' : ''}" style="${artistColors(a)}">
      <div class="hero-media art-bg">${artistArtwork(a)}</div><div class="hero-scrim"></div>
      <button class="round-btn back-fab" data-do="back" aria-label="Atrás">${icon('chevron-left', 26)}</button>
      <div class="hero-text"><h1 class="h-title">${esc(a.name)}</h1>${artistBadge()}</div>
    </header>
    <div class="rel-body profile-body">
      <p class="profile-listeners">${count}</p>
      <div class="actions profile-actions">
        ${first ? `<a class="stack-thumb profile-release-link" href="${relUrl(first)}" aria-label="Ver ${esc(first.title)}">${cover(first, 'st')}</a>` : ''}
        <button class="follow-btn" data-do="follow-profile" data-aid="${a.id}" aria-pressed="${following}">${following ? 'Siguiendo' : 'Seguir'}</button>
        <button class="icon-btn" data-do="menu-profile" data-aid="${a.id}" aria-label="Más opciones del artista">${icon('ellipsis', 23)}</button>
        <span class="grow"></span><button class="icon-btn lg a-shuffle" data-act="shuffle" aria-label="Aleatorio" aria-pressed="false">${icon('shuffle', 26)}</button>
        <button class="play-btn a-play" data-do="play-artist" data-aid="${a.id}" aria-label="Reproducir" ${all.length ? '' : 'disabled'}></button>
      </div>
      <div class="profile-tabs" role="group" aria-label="Contenido del artista">
        ${[['music', 'Música'], ['video', 'Video'], ['merch', 'Merch']].map(([k, label]) => `<button type="button" data-do="profile-tab" data-section="${k}" aria-pressed="${k === 'music'}" aria-controls="profile-${k}">${label}</button>`).join('')}
      </div>
      <div id="profile-music" data-profile-panel="music">
        <div class="profile-liked-slot">${artistLiked(a, all)}</div>
        ${top.length ? `<section class="profile-popular"><h2 class="sec">Populares</h2><div class="tracks">${top.map((x, k) => trackRow(x.r, x.t, k, { thumb: true, queueCtx: 'artist:' + a.id })).join('')}</div></section>` : '<p class="empty">Todavía no hay canciones en este perfil.</p>'}
        ${rels.length ? `<section class="shelf"><h2>Discografía</h2><div class="row-scroll">${rels.map(card).join('')}</div></section>` : ''}
        <section class="profile-about" style="${artistColors(a)}">
          <div class="profile-about-art">${artistArtwork(a)}<h2>Acerca del artista</h2></div>
          <div class="profile-about-copy"><h3>${esc(a.name)}</h3>${artistBadge()}<small>${count}</small>${a.bio ? `<p>${esc(a.bio)}</p>` : ''}</div>
        </section>
      </div>
      <div id="profile-video" data-profile-panel="video" hidden>${videos.length ? videos.map(relatedHtml).join('') : '<p class="empty">Todavía no hay videos de este artista en Wavyn.</p>'}</div>
      <div id="profile-merch" data-profile-panel="merch" hidden><p class="empty">Todavía no hay merch de este artista en Wavyn.</p></div>
    </div></article>`;
}

function libItems(filter) {
  const rels = db.releases.filter((r) => saves.has(r.id) && (filter === 'all' || filter === r.type));
  const arts = filter === 'all' || filter === 'artist' ? db.artists.filter((a) => follows.has(a.id)) : [];
  const out = [];
  if (filter === 'all') { const n = likedTracks().length; out.push({ href: '/liked', cv: `<span class="cv liked-cv">${icon('heart', 22)}</span>`, title: 'Canciones que te gustan', sub: `Playlist • ${plural(n, 'canción', 'canciones')}` }); }
  if (filter === 'all' || filter === 'playlist') personalPlaylists.forEach((pl) => out.push({ href: '/playlist/' + pl.id, cv: cover(pl), title: pl.title, sub: pl.desc }));
  if (filter !== 'artist') rels.forEach((r) => out.push({ href: relUrl(r), cv: cover(r), title: r.title, sub: `${kindLabel(r)} • ${r.artist}`, rid: r.id }));
  arts.forEach((a) => out.push({ href: `/artist/${a.id}`, cv: avatar(a, 'round'), title: a.name, sub: 'Artista', aid: a.id }));
  return out;
}
const LIB_FILTERS = [['all', 'Todo'], ['playlist', 'Playlists'], ['album', 'Álbumes'], ['track', 'Sencillos'], ['artist', 'Artistas']];
let libFilter = prefs.get('libFilter', 'all');
const libListHtml = (cls = '') => {
  const items = libItems(libFilter);
  return items.length ? items.map((i) => `<a class="lib-item ${cls}" href="${i.href}" data-rid="${i.rid || ''}" data-aid="${i.aid || ''}">${i.cv}<span class="li-text"><b>${esc(i.title)}</b><small>${esc(i.sub)}</small></span></a>`).join('') : '<p class="empty">Nada por aquí todavía. Guarda lanzamientos con el botón +.</p>';
};
function renderSidebarLib() { $('#lib-chips').innerHTML = LIB_FILTERS.map(([k, l]) => `<button class="chip ${libFilter === k ? 'on' : ''}" data-do="lib-filter" data-f="${k}" aria-pressed="${libFilter === k}">${l}</button>`).join(''); $('#lib-list').innerHTML = libListHtml(); markPlayingRows(); }

function libraryView() {
  return `<div class="page"><div class="m-head"><span class="avatar-me" aria-hidden="true">D</span><h1 class="page-title">Tu biblioteca</h1></div><h1 class="page-title d-only">Tu biblioteca</h1>
    <div id="lib-view-chips">${chipsRow(LIB_FILTERS, libFilter, 'lib-filter')}</div><div class="lib-grid" id="lib-view-list">${libListHtml('wide')}</div></div>`;
}
const jamTime = (at) => new Date(at).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
function createView(payload) {
  const shared = readSharedPlaylist(payload, byTrack);
  if (!shared) return `<div class="page"><h1 class="page-title">Crear</h1><button class="pill-btn" data-do="create-menu" aria-haspopup="dialog">Abrir menú Crear</button></div>`;
  return `<div class="page"><h1 class="page-title">${esc(shared.title)}</h1>
    <p class="lead">${esc(shared.desc)}${shared.at ? ' · ' + jamTime(shared.at) : ''}</p>
    <button class="pill-btn" data-do="${shared.mode === 'jam' ? 'join-jam' : 'import-playlist'}">${shared.mode === 'jam' ? 'Unirme a la Jam' : 'Guardar copia editable'}</button>
    <ol class="shared-tracks">${shared.tracks.map((id) => `<li>${esc(byTrack.get(id).t.title)}</li>`).join('')}</ol>
    </div>`;
}

function joinJam(list) {
  if (!list?.at || !list.tracks.length) return;
  let seconds = (Date.now() - list.at) / 1000;
  if (seconds < 0) { toast(`La Jam empieza a las ${jamTime(list.at)}.`); return; }
  const items = list.tracks.map((id) => byTrack.get(id)).filter(Boolean);
  const start = items.findIndex(({ t }) => {
    if (seconds < t.duration) return true;
    seconds -= t.duration;
    return false;
  });
  if (start < 0) { toast('Esta Jam ya terminó.'); return; }
  player.playQueue(items, start, { label: list.title, url: location.pathname + location.search, ordered: true });
  if (seconds > 0) player.seek(seconds / items[start].t.duration);
}
const openCreateMenu = initCreateMenu({
  byTrack, saves, esc,
  onSave(item) {
    byPlaylist.set(item.id, item);
    refreshLibrary();
    const path = '/playlist/' + item.id;
    if (location.pathname === path) void render({ scroll: false });
    else navigate(path);
  },
});

let searchState = { q: '', type: '' };
function searchView() {
  return `<div class="page search-page"><h1 class="page-title m-only">Buscar</h1>
    <form class="searchbox m-only" id="msearch" role="search"><span>${icon('search', 22)}</span><input id="mq" type="search" placeholder="¿Qué quieres escuchar?" aria-label="Buscar" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></form>
    <div id="results"></div></div>`;
}
function searchResults() {
  const q = norm(searchState.q.trim()), type = searchState.type;
  const box = $('#results'); if (!box) return;
  const tiles = [['album', 'Álbumes', '#7a1fff', '#ff3d6e'], ['track', 'Sencillos', '#2563eb', '#22d3ee'], ['ep', 'EPs', '#e8431f', '#ffb703'], ['artist', 'Artistas', '#0f766e', '#5eead4']];
  if (!q && !type) {
    box.innerHTML = `<h2 class="sec">Explora todo</h2><div class="tiles">${tiles.map(([k, l, a, b]) => `<a class="tile" href="/search?type=${k}" style="--c1:${a};--c2:${b}"><b>${l}</b></a>`).join('')}</div>`;
    return;
  }
  const matchRel = (r) => (!type || (type === 'ep' ? r.label === 'EP' : type === 'artist' ? false : r.type === type)) && (!q || norm([r.title, r.artist, kindLabel(r)].join(' ')).includes(q));
  const rels = db.releases.filter(matchRel);
  const arts = (!type || type === 'artist') ? db.artists.filter((a) => !q || norm(a.name).includes(q)) : [];
  const trs = !type && q ? db.releases.flatMap((r) => r.tracks.map((t, i) => ({ r, t, i }))).filter((x) => norm(x.t.title).includes(q)) : [];
  if (!rels.length && !arts.length && !trs.length) { box.innerHTML = `<p class="empty big">No encontramos resultados${q ? ` para “${esc(searchState.q)}”` : ''}.<br><small>Prueba con otro nombre o revisa la ortografía.</small></p>`; return; }
  box.innerHTML = `${type ? `<h2 class="sec">${{ album: 'Álbumes', track: 'Sencillos', ep: 'EPs', artist: 'Artistas' }[type] || ''}</h2>` : ''}
    ${trs.length ? `<h2 class="sec">Canciones</h2><div class="tracks nohead">${trs.map((x, k) => trackRow(x.r, x.t, k, { thumb: true, queueCtx: 'search' })).join('')}</div>` : ''}
    ${rels.length ? `<h2 class="sec">Lanzamientos</h2><div class="grid-cards">${rels.map(card).join('')}</div>` : ''}
    ${arts.length ? `<h2 class="sec">Artistas</h2><div class="grid-cards">${arts.map(artistCard).join('')}</div>` : ''}`;
  hydrateIcons(box); markPlayingRows();
}
function songDnaView(r, t) {
  const contributors = creditsOf(r, t).map(({ artistId, name, roles = [] }) => {
    const artist = byArtist.get(artistId);
    const tag = artist ? 'a' : 'div';
    return `<${tag} class="song-dna-person"${artist ? ` href="/artist/${artist.id}"` : ''}>
      <span class="song-dna-portrait"${artist ? ` style="${artistColors(artist)}"` : ''}>${artist ? artistArtwork(artist) : icon('user', 34)}</span>
      <strong>${esc(name)}</strong>
      <small>${esc(roles.join(' · '))}</small>
    </${tag}>`;
  });
  return `<article class="rel song-dna" data-rid="${r.id}" data-tid="${t.id}">
    <header class="song-dna-head">
      <button class="round-btn" data-do="back" aria-label="Atrás">${icon('chevron-left', 24)}</button>
      <h1>${icon('disc', 22)} Song DNA <span class="beta">Beta</span></h1>
      <div class="song-dna-tools">
        <button class="round-btn" data-do="share-dna" data-tid="${t.id}" aria-label="Compartir Song DNA">${icon('share', 22)}</button>
        <a class="round-btn" href="/track/${t.id}" aria-label="Cerrar Song DNA">${icon('x', 22)}</a>
      </div>
    </header>
    <div class="song-dna-track">
      ${cover(r, 'sm')}
      <div class="song-dna-meta"><h2>${esc(t.title)}</h2><p>${[r.year, t.artist || r.artist].filter(Boolean).map(esc).join(' · ')}</p></div>
      <button class="icon-btn" data-do="menu-track" data-tid="${t.id}" aria-label="Más opciones">${icon('ellipsis', 22)}</button>
      <button class="play-btn a-play sm" data-do="play-track" data-tid="${t.id}" aria-label="Reproducir"></button>
    </div>
    <section aria-labelledby="song-dna-contributors">
      <h2 id="song-dna-contributors">Colaboradores</h2>
      ${contributors.length ? `<div class="song-dna-people">${contributors.join('')}</div>` : '<p class="empty">Esta canción todavía no tiene créditos en WAVYN.</p>'}
    </section>
  </article>`;
}
function notFoundView() {
  return `<div class="page nf"><h1 class="page-title">No encontramos esa página</h1><p class="lead">El enlace no corresponde a ningún lanzamiento de Wavyn.</p><a class="pill-btn" href="/">Volver al inicio</a></div>`;
}

function setAccent(el, accent) {
  if (accent) { el.style.setProperty('--accent', accent); el.style.setProperty('--on-accent', '#04150a'); }
  else { el.style.removeProperty('--accent'); el.style.removeProperty('--on-accent'); }
}
/* ---------- enrutador ---------- */
function parse(url) {
  const u = new URL(url, location.origin); const p = u.pathname.replace(/\/+$/, '') || '/';
  const m = p.match(/^\/(track|album|artist|playlist)\/([^/]+)$/);
  return { path: p, params: u.searchParams, kind: m?.[1], id: m?.[2] };
}
let navToken = 0;
async function render({ scroll = true } = {}) {
  const token = ++navToken;
  const { path, params, kind, id } = parse(location.href);
  let html = '', title = 'Wavyn', nav = '', bleed = false, tint = null, post = null, target = null, accent = null;

  if (path === '/') { html = homeView(); nav = 'home'; }
  else if (path === '/search') { html = searchView(); nav = 'search'; title = 'Buscar'; searchState = { q: params.get('q') || '', type: params.get('type') || '' }; post = () => { searchResults(); $('#mq') && ($('#mq').value = searchState.q); }; }
  else if (path === '/library') { html = libraryView(); nav = 'library'; title = 'Tu biblioteca'; }
  else if (path === '/liked') { html = likedView(); nav = 'library'; title = 'Canciones que te gustan'; bleed = true; tint = tintFromHex('#5b3df5'); }
  else if (path === '/create') { html = createView(params.get('list')); nav = 'create'; title = 'Crear'; }
  else if (kind && ID_RE.test(id)) {
    if (kind === 'playlist') {
      const pl = byPlaylist.get(id);
      if (pl) { html = playlistView(pl); title = pl.title; bleed = true; tint = await Promise.race([dominantColor(pl.cover), new Promise((res) => setTimeout(() => res(null), 350))]); }
    } else if (kind === 'artist') {
      const a = byArtist.get(id);
      if (a) { html = artistView(a); title = a.name; bleed = true; tint = tintFromHex(a.colors?.[0]); }
    } else if (kind === 'track' && params.get('view') === 'dna' && byTrack.has(id)) {
      const { r, t } = byTrack.get(id);
      html = songDnaView(r, t); title = `Song DNA • ${t.title}`; bleed = true;
      tint = tintFromHex(r.color);
    } else {
      let r = byRelease.get(id);
      let tr = null;
      if (!r && kind === 'track' && byTrack.has(id)) { ({ r, t: tr } = byTrack.get(id)); }
      if (r) {
        const canon = tr ? null : relUrl(r);
        if (canon && canon !== path) history.replaceState(history.state, '', canon + location.search);
        accent = r.accent; html = releaseView(r, tr); title = `${tr ? tr.title : r.title} • ${tr ? tr.artist || r.artist : r.artist}`; bleed = true;
        tint = await Promise.race([dominantColor(r.cover, r.color), new Promise((res) => setTimeout(() => res(null), 350))]);
        if (!tint) dominantColor(r.cover, r.color).then((c) => token === navToken && applyTint(main, c));
      }
    }
  }
  if (token !== navToken) return;
  if (!html) { html = notFoundView(); title = 'No encontrado'; }
  document.title = title === 'Wavyn' ? 'Wavyn' : `${title} • Wavyn`;
  main.classList.toggle('bleed', bleed);
  applyTint(main, tint || DEFAULT_TINT);
  setAccent(main, accent);
  closeMenu();
  view.innerHTML = html;
  view.className = 'view enter';
  hydrateIcons(view);
  $$('[data-nav]').forEach((a) => { const on = a.dataset.nav === nav; a.classList.toggle('active', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  const tq = $('#q'); if (tq && path !== '/search') tq.value = ''; else if (tq && document.activeElement !== tq) tq.value = searchState.q;
  if (scroll) main.scrollTo(0, 0);
  main.classList.remove('scrolled');
  post && post();
  syncAll(); updateSticky();
  initVideos();
  if (target) { const row = $(`.trow[data-tid="${target}"]`); row && (row.classList.add('target'), row.scrollIntoView({ block: 'center', behavior: reduceMotion.matches ? 'auto' : 'smooth' })); }
}
function navigate(url, { replace = false } = {}) {
  const to = new URL(url, location.origin);
  if (to.origin !== location.origin) { location.href = url; return; }
  if (to.pathname + to.search === location.pathname + location.search) { main.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  history[replace ? 'replaceState' : 'pushState']({}, '', to.pathname + to.search);
  return render();
}
function initVideos() {
  $$('.hero-video', view).forEach((v) => {
    const on = () => v.classList.add('ready');
    if (v.readyState >= 3) on(); else v.addEventListener('canplay', on, { once: true });
    if (!reduceMotion.matches) v.play?.().catch(() => {});
  });
}
reduceMotion.addEventListener?.('change', () => { $$('.hero-video').forEach((v) => (reduceMotion.matches ? v.pause() : v.play().catch(() => {}))); });

/* ---------- menú contextual / hoja inferior ---------- */
let menuBd = null;
function openMenu(items, anchor, head) {
  const m = $('#menu'); closeMenu();
  m.innerHTML = (head ? `<div class="menu-head">${head}</div>` : '') + items.map((it, i) => `<button role="menuitem" data-i="${i}">${icon(it.icon, 20)}<span>${esc(it.label)}</span></button>`).join('');
  m.hidden = false; m.classList.remove('show');
  menuBd = document.createElement('div'); menuBd.className = 'menu-bd'; app.appendChild(menuBd);
  menuBd.addEventListener('click', closeMenu);
  m.onclick = (e) => { const b = e.target.closest('button[data-i]'); if (!b) return; const it = items[+b.dataset.i]; closeMenu(); it.fn(); };
  if (!isMobile.matches && anchor) {
    const r = anchor.getBoundingClientRect(); const w = 240, h = items.length * 44 + 12;
    m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    m.style.top = Math.max(8, Math.min(innerHeight - h - 100, r.bottom + 4)) + 'px';
  } else { m.style.left = m.style.top = ''; }
  requestAnimationFrame(() => { m.classList.add('show'); menuBd?.classList.add('show'); });
  m.querySelector('button')?.focus({ preventScroll: true });
}
function closeMenu() { const m = $('#menu'); if (m.hidden) return; m.hidden = true; m.classList.remove('show'); menuBd?.remove(); menuBd = null; }
const shareUrl = (path) => location.origin + path;
async function shareLink(path, title) {
  const url = shareUrl(path);
  if (navigator.share && isMobile.matches) {
    try { await navigator.share({ title, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('Enlace copiado'); }
  catch { toast(url); }
}
const itemsOf = (r) => r.tracks.map((t) => ({ r, t }));

// Guardar / descargar (con persistencia)
function refreshLibrary() {
  $$("[data-do=follow-profile]").forEach((b) => { const on = follows.has(b.dataset.aid); b.textContent = on ? "Siguiendo" : "Seguir"; b.setAttribute("aria-pressed", on); });
  renderSidebarLib();
  if ($('#lib-view-list')) $('#lib-view-list').innerHTML = libListHtml('wide');
  markPlayingRows();
}
function toggleSave(id) {
  const on = saves.toggle(id);
  const x = byTrack.get(id);
  toast(on ? (x && x.r.id !== id ? 'Agregada a Canciones que te gustan' : 'Guardado en Tu biblioteca') : 'Quitado de Tu biblioteca');
  const artistPage = $('.artist-page', view), slot = artistPage && $('.profile-liked-slot', artistPage);
  const artist = artistPage && byArtist.get(artistPage.dataset.aid);
  if (artist && slot) { const wasOpen = !!$('details[open]', slot); slot.innerHTML = artistLiked(artist, topTracksOf(artist)); if (wasOpen && $('details', slot)) $('details', slot).open = true; }
  syncAll(); refreshLibrary();
  if (parse(location.href).path === '/liked') render({ scroll: false });
}
function triggerFile(src, name) {
  const a = document.createElement('a'); a.href = src; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
}
const fileName = (r, t) => `${t.title} - ${t.artist || r.artist}`.replace(/[\\/:*?"<>|]+/g, ' ').trim() + (t.audio ? t.audio.slice(t.audio.lastIndexOf('.')).split('?')[0] : '');
function toggleDownload(tracks) {
  const all = tracks.every(({ t }) => downloads.has(t.id));
  if (all) { tracks.forEach(({ t }) => downloads.delete(t.id)); toast('Descarga quitada'); }
  else {
    const withAudio = tracks.filter(({ t }) => t.audio);
    tracks.forEach(({ t }) => downloads.add(t.id));
    withAudio.forEach(({ r, t }, i) => setTimeout(() => triggerFile(t.audio, fileName(r, t)), i * 600));
    toast(withAudio.length ? `Descargando ${plural(withAudio.length, 'archivo', 'archivos')}…` : 'Marcado para descargar: el audio aún está pendiente');
  }
  syncAll();
}
function syncDownloads() {
  $$('.a-dl').forEach((b) => {
    const rel = b.closest('.rel'); const r = rel && byRelease.get(rel.dataset.rid); if (!r) return;
    const on = rel.dataset.tid ? downloads.has(rel.dataset.tid) : relDownloaded(r);
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Quitar descarga' : 'Descargar'); b.innerHTML = icon(on ? 'down-fill' : 'circle-down', 30);
  });
  $$('.trow').forEach((row) => {
    const ta = row.querySelector('.ta'); if (!ta) return; const has = downloads.has(row.dataset.tid); const cur = ta.querySelector('.badge.dl');
    if (has && !cur) ta.insertAdjacentHTML('afterbegin', `<span class="badge dl">${icon('down-fill', 16)}</span>`); else if (!has && cur) cur.remove();
  });
}

function artistItems(artists) {
  return artists.slice(0, 3).map((a) => ({ icon: 'user', label: artists.length > 1 ? `Ir al artista: ${a.name}` : 'Ir al artista', fn: () => navigate('/artist/' + a.id) }));
}
function trackMenu(tid, anchor) {
  const x = byTrack.get(tid); if (!x) return; const { r, t } = x; const sv = saves.has(t.id); const dl = downloads.has(t.id);
  openMenu([
    { icon: sv ? 'check-fill' : 'circle-plus', label: sv ? 'Quitar de Canciones que te gustan' : 'Guardar', fn: () => toggleSave(t.id) },
    { icon: 'queue', label: 'Agregar a la cola', fn: () => { player.enqueue([{ r, t }]); toast('Agregada a la cola'); } },
    { icon: dl ? 'down-fill' : 'download', label: dl ? 'Quitar descarga' : 'Descargar', fn: () => toggleDownload([{ r, t }]) },
    ...(t.audio ? [] : [player.local.has(t.id) ? { icon: 'x', label: 'Quitar audio local', fn: () => removeLocalAudio(t.id) } : { icon: 'upload', label: 'Cargar audio desde tu dispositivo', fn: () => pickAudio(t.id) }]),
    ...(t.lyrics ? [] : np.lyrSet.has(t.id) ? [{ icon: 'mic', label: 'Editar letra', fn: () => np.openLyricsSheet(t.id) }, { icon: 'x', label: 'Quitar letra', fn: () => np.removeLyrics(t.id) }] : [{ icon: 'mic', label: 'Agregar letra', fn: () => np.openLyricsSheet(t.id) }]),
    ...(!anchor.closest('.song-dna') ? [{ icon: 'disc', label: 'Song DNA', fn: () => closeFull().then(() => navigate(songDnaUrl(t))) }] : []),
    ...artistItems(trackArtists(r, t)),
    ...(r.type === 'track' ? [] : [{ icon: 'music', label: 'Ir al lanzamiento', fn: () => navigate(relUrl(r)) }]),
    { icon: 'link', label: 'Compartir', fn: () => shareLink(`/track/${t.id}`, t.title) },
  ], anchor, `${cover(r, 'sm')}<span><b>${esc(t.title)}</b><small>${esc(t.artist || r.artist)}</small></span>`);
}
function relMenu(rid, anchor) {
  const r = byRelease.get(rid); if (!r) return; const sv = saves.has(r.id); const dl = relDownloaded(r);
  openMenu([
    { icon: sv ? 'check-fill' : 'circle-plus', label: sv ? 'Quitar de Tu biblioteca' : 'Guardar en Tu biblioteca', fn: () => toggleSave(r.id) },
    { icon: 'queue', label: 'Agregar a la cola', fn: () => { player.enqueue(itemsOf(r)); toast('Agregado a la cola'); } },
    { icon: dl ? 'down-fill' : 'download', label: dl ? 'Quitar descarga' : 'Descargar', fn: () => toggleDownload(itemsOf(r)) },
    ...artistItems(relArtists(r)),
    { icon: 'link', label: 'Compartir', fn: () => shareLink(relUrl(r), r.title) },
  ], anchor, `${cover(r, 'sm')}<span><b>${esc(r.title)}</b><small>${esc(kindLabel(r))} • ${esc(r.artist)}</small></span>`);
}

function playVideo(btn) {
  const card = btn.closest('.vcard'); const r = byRelease.get(card.dataset.rid); const v = r.relatedVideos[+card.dataset.i];
  if (!v.video) { toast('Video pendiente: aún no hay archivo de video.'); return; }
  const thumb = card.querySelector('.vthumb'); let vid = thumb.querySelector('video');
  if (!vid) {
    vid = document.createElement('video'); vid.src = v.video; vid.poster = v.poster || r.cover; vid.playsInline = true; vid.controls = true; vid.autoplay = true;
    vid.muted = card.querySelector('.vc-mute').getAttribute('aria-pressed') === 'true'; vid.className = 'vid-el';
    thumb.prepend(vid); thumb.classList.add('playing');
  }
  player.audio.pause(); vid.play().catch(() => {});
}

/* ---------- audio desde el dispositivo ---------- */
const fileInput = $('#audio-file'); let loadTid = null;
function pickAudio(tid) { if (!tid) return; loadTid = tid; fileInput.value = ''; fileInput.click(); }
fileInput.addEventListener('change', async () => {
  const f = fileInput.files[0]; const tid = loadTid; if (!f || !tid) return;
  const x = byTrack.get(tid); if (!x) return;
  const guess = f.type || ({ flac: 'audio/flac', m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', aac: 'audio/aac' }[f.name.split('.').pop().toLowerCase()] || '');
  const maybe = guess ? player.audio.canPlayType(guess) : 'maybe';
  let stored = true;
  try { await localAudio.put(tid, f); } catch { stored = false; }
  const old = player.local.get(tid); if (old) URL.revokeObjectURL(old);
  player.local.set(tid, URL.createObjectURL(f));
  const cur = player.current();
  if (cur && cur.t.id === tid) player.reload(); else playTrack(x.r, x.t);
  syncAll();
  toast(!maybe ? 'Tu navegador quizá no reproduce este formato. Si falla, prueba con un archivo .m4a o .mp3.' : stored ? 'Audio cargado en este dispositivo' : 'Audio cargado solo para esta sesión (no se pudo guardar en el navegador)');
});
async function removeLocalAudio(tid) {
  try { await localAudio.remove(tid); } catch {}
  const u = player.local.get(tid); if (u) URL.revokeObjectURL(u);
  player.local.delete(tid); player.stopIfCurrent(tid);
  toast('Audio local quitado'); syncAll();
}

/* ---------- acciones de reproducción ---------- */
function playRelease(r) {
  const cur = player.current();
  if (cur && player.state.queue.length === r.tracks.length && cur.r.id === r.id && player.state.ctx.url === relUrl(r)) return player.toggle();
  const items = itemsOf(r);
  const start = player.state.shuffle ? Math.floor(Math.random() * items.length) : 0;
  player.playQueue(items, start, { label: r.title, url: relUrl(r) });
}
function playTrack(r, t, ctx) {
  const cur = player.current();
  if (cur && cur.t.id === t.id && cur.r.id === r.id) return player.toggle();
  if (ctx?.startsWith('artist:')) { const a = byArtist.get(ctx.slice(7)); const list = topTracksOf(a).slice(0, 5); const k = list.findIndex((x) => x.t.id === t.id); return player.playQueue(list.map((x) => ({ r: x.r, t: x.t })), Math.max(0, k), { label: a.name, url: '/artist/' + a.id }); }
  if (ctx?.startsWith('pl:')) { const pl = byPlaylist.get(ctx.slice(3)); const list = pl.tracks.map((id) => byTrack.get(id)).filter(Boolean).map((x) => ({ r: x.r, t: x.t })); const k = list.findIndex((x) => x.t.id === t.id); return player.playQueue(list, Math.max(0, k), { label: pl.title, url: '/playlist/' + pl.id }); }
  if (ctx === 'liked') { const list = likedTracks().map((x) => ({ r: x.r, t: x.t })); const k = list.findIndex((x) => x.t.id === t.id); return player.playQueue(list, Math.max(0, k), { label: 'Canciones que te gustan', url: '/liked' }); }
  if (ctx === 'search') { const q = norm(searchState.q.trim()); const list = db.releases.flatMap((rr) => rr.tracks.map((tt) => ({ r: rr, t: tt }))).filter((x) => norm(x.t.title).includes(q)); const k = list.findIndex((x) => x.t.id === t.id); return player.playQueue(list, Math.max(0, k), { label: 'Búsqueda', url: '/search' }); }
  const idx = r.tracks.findIndex((x) => x.id === t.id);
  player.playQueue(itemsOf(r), idx, { label: r.title, url: relUrl(r) });
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  const dd = e.target.closest('[data-do]');
  if (a && !(dd && a.contains(dd)) && !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !a.target && !a.hasAttribute('download')) {
    const href = a.getAttribute('href');
    if (href && href.startsWith('/') && !href.startsWith('//')) {
      e.preventDefault();
      if (a.closest('#fullnp, #lyrfull')) {
        if (np.lyrFullOpen()) np.closeLyrFull();
        closeFull().then(() => navigate(href)).then(() => view.focus({ preventScroll: true }));
      } else {
        navigate(href);
      }
      return;
    }
    if (href === '#') e.preventDefault();
  }
  const el = e.target.closest('[data-do]');
  if (!el) {
    const row = e.target.closest('.trow');
    if (row && !e.target.closest('button,a')) row.querySelector('.tmain')?.click();
    return;
  }
  if (el.closest('a') && el.tagName !== 'A') e.preventDefault();
  const { do: act, rid, tid, idx } = el.dataset;
  switch (act) {
    case 'create-menu': openCreateMenu(); break;
    case 'edit-playlist': { const list = personalPlaylists.get(el.dataset.pid); if (list) openCreateMenu(list); break; }
    case 'share-playlist': { const list = personalPlaylists.get(el.dataset.pid); if (list) shareLink(sharedPlaylistUrl(list), list.title); break; }
    case 'import-playlist': { const list = readSharedPlaylist(parse(location.href).params.get('list'), byTrack); if (list) openCreateMenu(list); break; }
    case 'join-jam': { const list = personalPlaylists.get(el.dataset.pid) || readSharedPlaylist(parse(location.href).params.get('list'), byTrack); joinJam(list); break; }
    case 'play-rel': { e.stopPropagation(); const r = byRelease.get(rid); r && playRelease(r); break; }
    case 'play-track': { const x = byTrack.get(tid); x && playTrack(x.r, x.t, el.dataset.ctx); break; }
    case 'track-lyrics': {
      const x = byTrack.get(tid); if (!x?.t.lyrics || !x.t.audio) break;
      if (player.current()?.t.id !== tid) playTrack(x.r, x.t);
      else if (player.audio.paused) player.toggle();
      if (isMobile.matches) openFull();
      void np.showLyrics(tid);
      break;
    }
    case 'follow-profile': { const a = byArtist.get(el.dataset.aid); if (!a) break; const on = follows.toggle(a.id); refreshLibrary(); np.render(); toast(on ? `Sigues a ${a.name}` : 'Dejaste de seguir'); break; }
    case 'menu-profile': { const a = byArtist.get(el.dataset.aid); if (a) openMenu([{ icon: 'link', label: 'Compartir perfil', fn: () => shareLink('/artist/' + a.id, a.name) }], el, `<span><b>${esc(a.name)}</b><small>Verificado por Wavyn</small></span>`); break; }
    case 'profile-tab': {
      const page = el.closest('.artist-page'), section = el.dataset.section;
      $$('[data-profile-panel]', page).forEach((node) => { node.hidden = node.dataset.profilePanel !== section; });
      $$('[data-do=profile-tab]', page).forEach((button) => button.setAttribute('aria-pressed', button === el));
      break;
    }
    case 'play-artist': { const a = byArtist.get(el.dataset.aid); if (!a) break; const list = topTracksOf(a); if (!list.length) break; const ctx = { label: a.name, url: '/artist/' + a.id }; if (player.state.ctx.url === ctx.url && player.current()) return player.toggle(); player.playQueue(list.map((x) => ({ r: x.r, t: x.t })), player.state.shuffle ? Math.floor(Math.random() * list.length) : 0, ctx); break; }
    case 'save-track': toggleSave(tid); break;
    case 'save-rel': toggleSave(rid); break;
    case 'dl-track': { const x = byTrack.get(tid); x && toggleDownload([x]); break; }
    case 'dl-rel': { const r = byRelease.get(rid); r && toggleDownload(itemsOf(r)); break; }
    case 'play-liked': { const list = likedTracks().map((x) => ({ r: x.r, t: x.t })); if (!list.length) break; if (player.state.ctx.url === '/liked' && player.current()) { player.toggle(); break; } player.playQueue(list, player.state.shuffle ? Math.floor(Math.random() * list.length) : 0, { label: 'Canciones que te gustan', url: '/liked' }); break; }
    case 'play-playlist': { const pl = byPlaylist.get(el.dataset.pid); if (!pl?.tracks.length) break; const list = pl.tracks.map((id) => byTrack.get(id)).filter(Boolean).map((x) => ({ r: x.r, t: x.t })); const ctx = { label: pl.title, url: '/playlist/' + pl.id }; if (player.state.ctx.url === ctx.url && player.current()) { player.toggle(); break; } player.playQueue(list, player.state.shuffle ? Math.floor(Math.random() * list.length) : 0, ctx); break; }
    case 'load-audio': pickAudio(tid); break;
    case 'video-play': playVideo(el); break;
    case 'video-mute': { const card = el.closest('.vthumb'); const on = el.getAttribute('aria-pressed') !== 'true'; el.setAttribute('aria-pressed', on); el.setAttribute('aria-label', on ? 'Activar sonido' : 'Silenciar'); el.innerHTML = icon(on ? 'volume-x' : 'volume-2', 24); const v = card.querySelector('video'); if (v) v.muted = on; break; }
    case 'video-save': { const id = 'v:' + el.dataset.vid; const on = saves.toggle(id); el.classList.toggle('on', on); el.setAttribute('aria-pressed', on); el.innerHTML = icon(on ? 'check-fill' : 'circle-plus', 24); toast(on ? 'Video guardado' : 'Video quitado de guardados'); break; }
    case 'video-menu': { const r = byRelease.get(rid); const v = r.relatedVideos[+el.dataset.i]; openMenu([{ icon: 'link', label: 'Compartir', fn: () => shareLink(relUrl(r), v.title) }, { icon: 'music', label: 'Ir al lanzamiento', fn: () => navigate(relUrl(r)) }], el, `<span class="cv sm"><img src="${esc(v.poster || r.cover)}" alt=""></span><span><b>${esc(v.title)}</b><small>${esc(v.artist)}</small></span>`); break; }
    case 'share-dna': { const x = byTrack.get(tid); if (x) shareLink(songDnaUrl(x.t), `Song DNA • ${x.t.title}`); break; }
    case 'menu-track': trackMenu(tid, el); break;
    case 'menu-rel': relMenu(rid, el); break;
    case 'back': history.length > 1 ? history.back() : navigate('/'); break;
    case 'lib-filter': libFilter = el.dataset.f; prefs.set('libFilter', libFilter); renderSidebarLib(); if ($('#lib-view-list')) { $('#lib-view-list').innerHTML = libListHtml('wide'); $('#lib-view-chips').innerHTML = chipsRow(LIB_FILTERS, libFilter, 'lib-filter'); markPlayingRows(); } break;
  }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  ({ toggle: () => player.toggle(), next: () => player.next(), prev: () => player.prev(), shuffle: () => player.toggleShuffle(), repeat: () => player.cycleRepeat() })[b.dataset.act]?.();
});
$('#btn-back').addEventListener('click', () => history.back());
$('#btn-fwd').addEventListener('click', () => history.forward());
window.addEventListener('popstate', () => { if ($('#fullnp').classList.contains('open')) { closeFull(true); return; } render({ scroll: false }); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (!$('#menu').hidden) closeMenu(); else if ($('#fullnp').classList.contains('open')) closeFull(); }
  if (e.code === 'Space' && !e.target.closest('input,textarea,button,a,select,[role=menuitem]') && player.current()) { e.preventDefault(); player.toggle(); }
});
function updateSticky() { const t = $('.h-title', view), bar = $('.sticky-bar', view); const away = !!(t && bar) && t.getBoundingClientRect().bottom < (isMobile.matches ? 64 : 76); bar && bar.classList.toggle('show', away); main.classList.toggle('title-away', away); }
main.addEventListener('scroll', () => { updateSticky(); main.classList.toggle('scrolled', main.scrollTop > (main.classList.contains('bleed') ? 220 : 8)); }, { passive: true });

// Búsqueda (barra superior en escritorio, campo propio en móvil)
function onSearchInput(val) {
  searchState.q = val;
  const url = '/search' + (val ? '?q=' + encodeURIComponent(val) : '');
  if (parse(location.href).path !== '/search') { history.pushState({}, '', url); render({ scroll: false }).then(() => {}); }
  else { history.replaceState({}, '', url + (searchState.type && !val ? '?type=' + searchState.type : '')); searchResults(); }
}
let st; const debounced = (v) => { clearTimeout(st); st = setTimeout(() => onSearchInput(v), 120); };
document.addEventListener('input', (e) => {
  if (e.target.id === 'q') { const v = e.target.value; if (parse(location.href).path !== '/search') { searchState.type = ''; } debounced(v); const mq = $('#mq'); if (mq) mq.value = v; }
  if (e.target.id === 'mq') { const v = e.target.value; debounced(v); const q = $('#q'); if (q) q.value = v; }
});
$('#searchform').addEventListener('submit', (e) => e.preventDefault());
document.addEventListener('submit', (e) => { if (e.target.id === 'msearch') { e.preventDefault(); document.activeElement?.blur(); } });
$('#q').addEventListener('focus', () => { if (!isMobile.matches && parse(location.href).path !== '/search') navigate('/search'); });

/* ---------- pantalla "Reproduciendo" y panel de escritorio (js/np.js) ---------- */
const np = createNP({
  $, $$, esc, fmt, player, saves, follows, added, prefs, byArtist, byPlaylist, byTrack, navigate, toast, shareLink, trackMenu, relUrl, cover, avatar,
  isMobile, reduceMotion, refreshLibrary, pickAudio, artistColors, artistArtwork, artistBadge, creditsOf, songDnaUrl, trackArtistLinks,
  closeFull: () => closeFull(),
  sync: () => { syncControls(); syncTime(); syncSaves(); },
});

/* ---------- UI del reproductor ---------- */
let dragging = false;
function setRange(input, frac) { input.value = Math.round(frac * 1000); input.style.setProperty('--p', (frac * 100).toFixed(2) + '%'); }
function syncTime() {
  const s = player.state; const frac = s.dur ? Math.min(1, s.cur / s.dur) : 0;
  $$('[data-bind=cur]').forEach((el) => (el.textContent = fmt(s.cur)));
  $$('[data-bind=dur]').forEach((el) => (el.textContent = fmt(s.dur)));
  $$('[data-bind=rem]').forEach((el) => (el.textContent = '-' + fmt(Math.max(0, s.dur - s.cur))));
  if (!dragging) $$('[data-bind=seek]').forEach((el) => setRange(el, frac));
  $('#mini-bar').style.width = (frac * 100).toFixed(2) + '%';
}
function syncControls() {
  const s = player.state, cur = player.current();
  $$('[data-act=toggle]').forEach((b) => { b.innerHTML = icon(s.playing ? 'pause' : 'play', b.classList.contains('xl') ? 30 : 22); b.setAttribute('aria-label', s.playing ? 'Pausar' : 'Reproducir'); b.disabled = !cur; });
  $$('[data-act=shuffle]').forEach((b) => { b.classList.toggle('on', s.shuffle); b.setAttribute('aria-pressed', s.shuffle); });
  $$('[data-act=repeat]').forEach((b) => { b.innerHTML = icon(s.repeat === 'one' ? 'repeat-1' : 'repeat', 22); b.classList.toggle('on', s.repeat !== 'off'); b.setAttribute('aria-pressed', s.repeat !== 'off'); b.setAttribute('aria-label', { off: 'Repetir', all: 'Repetir todo', one: 'Repetir una' }[s.repeat]); });
  $$('[data-act=prev],[data-act=next],[data-act=shuffle][class~="icon-btn"]').forEach((b) => { if (b.closest('.np,.fullnp,.fn-sticky')) b.disabled = !cur; });
  $$('[data-bind=seek]').forEach((el) => (el.disabled = !cur || !player.hasAudio()));
  const vl = s.muted || s.volume === 0 ? 'volume-x' : s.volume < 0.5 ? 'volume-1' : 'volume-2';
  $('#vol-btn').innerHTML = icon(vl, 22);
  $('#vol').value = Math.round((s.muted ? 0 : s.volume) * 100); $('#vol').style.setProperty('--p', (s.muted ? 0 : s.volume * 100) + '%');
  $$('[data-pill]').forEach((p) => { p.hidden = !s.pending || !cur; const act = cur && !cur.t.audio ? `<button class="pill-act" data-do="load-audio" data-tid="${cur.t.id}">${player.local.has(cur.t.id) ? 'Elegir otro archivo' : 'Cargar audio'}</button>` : ''; p.innerHTML = s.pending ? `${icon('clock', 14)}<span>${esc(s.pending)}</span>${act}` : ''; });
  $('#mini-artist').dataset.pending = s.pending ? '1' : '';
  $$('.hero .a-play, .a-play').forEach((b) => {
    const rel = b.closest('.rel'); const rid = rel?.dataset.rid; const aid = rel?.dataset.aid; const tid = rel?.dataset.tid; const pid = rel?.dataset.pid;
    const mine = cur && (pid ? s.ctx.url === '/playlist/' + pid : tid ? cur.t.id === tid : (rid && cur.r.id === rid && s.ctx.url === relUrl(cur.r)) || (aid && s.ctx.url === '/artist/' + aid) || (rel.classList.contains('liked-page') && s.ctx.url === '/liked'));
    const on = !!(mine && s.playing); b.innerHTML = icon(on ? 'pause' : 'play', b.classList.contains('sm') ? 22 : 28); b.setAttribute('aria-label', on ? 'Pausar' : 'Reproducir');
  });
  document.body.classList.toggle('is-playing', s.playing);
}
function markPlayingRows() {
  const s = player.state, cur = player.current();
  $$('.trow').forEach((row) => { const is = !!cur && row.dataset.tid === cur.t.id; row.classList.toggle('is-current', is); row.classList.toggle('is-playing', is && s.playing); const n = row.querySelector('.tmain'); n && n.setAttribute('aria-current', is ? 'true' : 'false'); });
  $$('.lib-item').forEach((li) => li.classList.toggle('is-current', !!cur && ((li.dataset.rid && li.dataset.rid === cur.r.id) || (li.dataset.aid && (cur.r.artistIds || []).includes(li.dataset.aid) && false))));
}
function syncSaves() {
  const cur = player.current();
  const mk = (b, id, size) => { const on = !!id && saves.has(id); b.innerHTML = icon(on ? 'check-fill' : 'circle-plus', size); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Quitar de guardados' : 'Guardar canción'); b.dataset.do = 'save-track'; b.dataset.tid = id || ''; b.disabled = !id; };
  mk($('#np-save'), cur?.t.id, 20); mk($('#mini-save'), cur?.t.id, 24); $$('.np-save').forEach((b) => mk(b, cur?.t.id, 28));
  $$('.trow .sv').forEach((b) => { const on = saves.has(b.dataset.tid); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.innerHTML = icon(on ? 'check-fill' : 'circle-plus', 22); });
  $$('.a-save').forEach((b) => { const on = saves.has(b.dataset.tid || b.dataset.rid); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.innerHTML = icon(on ? 'check-fill' : 'circle-plus', 30); });
}
let lastTrackKey = '';
async function syncTrack() {
  const cur = player.current(); const key = cur ? cur.r.id + cur.t.id : '';
  document.body.classList.toggle('has-player', !!cur);
  $('#mini').hidden = !cur;
  if (!cur) return;
  const { r, t } = cur;
  ['#np', '#mini', '#fullnp', '#npanel', '#lyrfull', '#sheet'].forEach((q) => setAccent($(q), r.accent));
  $('#np-cover').innerHTML = cover(r); $('#mini-cover').innerHTML = cover(r);
  $('#np-title').textContent = t.title;
  const artists = trackArtistLinks(r, t);
  $('#np-artist').innerHTML = artists;
  $('#mini-title').textContent = t.title;
  $('#mini-artist').innerHTML = artists;
  if (key !== lastTrackKey) {
    lastTrackKey = key;
    const c = await dominantColor(r.cover, r.color);
    if (player.current() === cur) { ['#mini', '#fullnp', '#npanel', '#lyrfull'].forEach((q) => applyTint($(q), c)); }
  }
}
function syncAll() { syncTrack(); syncControls(); syncTime(); markPlayingRows(); syncSaves(); syncDownloads(); }

function restoreLastTrack(id) {
  const entry = byTrack.get(id);
  if (!entry || player.current()?.t.id === id) return;
  const { r, i } = entry;
  player.playQueue(itemsOf(r), i, { label: r.title, url: relUrl(r) }, { autoplay: false });
}

player.subscribe((type) => {
  if (type === 'listened') {
    prefs.set('lastTrack', player.current().t.id);
    return;
  }
  if (type === 'time') { np.onPlayer('time'); return syncTime(); }
  if (type === 'queue') np.onPlayer('queue');
  if (type === 'track') { syncAll(); np.onTrack(); return; }
  if (type === 'pending') { const s = player.state; toast(s.errorLocal ? 'No se pudo reproducir este archivo en tu navegador. Prueba con un archivo .m4a o .mp3 (el FLAC no funciona en todos los dispositivos).' : s.pending === 'Audio pendiente' ? 'Audio pendiente: aún no hay archivo. Puedes cargarlo desde tu dispositivo con ⋯ → Cargar audio.' : 'No se pudo reproducir el audio.'); }
  syncControls(); markPlayingRows(); syncTime();
});

// Controles deslizantes
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.matches('[data-bind=seek]')) { dragging = true; const f = el.value / 1000; el.style.setProperty('--p', (f * 100) + '%'); $$('[data-bind=cur]').forEach((c) => (c.textContent = fmt(f * player.state.dur))); $$('[data-bind=seek]').forEach((o) => o !== el && setRange(o, f)); }
  if (el.id === 'vol') player.setVolume(el.value / 100);
});
document.addEventListener('change', (e) => { if (e.target.matches('[data-bind=seek]')) { player.seek(e.target.value / 1000); dragging = false; syncTime(); } });
$('#vol-btn').addEventListener('click', () => player.toggleMute());
$('#mini-device').addEventListener('click', () => toast('Reproduciendo en este dispositivo'));

// Reproduciendo (pantalla completa en móvil)
const full = $('#fullnp');
let fullHist = false;
function openFull() {
  if (!player.current() || full.classList.contains('open')) return;
  full.classList.add('open'); full.removeAttribute('inert'); full.setAttribute('aria-hidden', 'false'); document.body.classList.add('np-open');
  history.pushState({ np: 1 }, '', location.href); fullHist = true;
  np.onOpen(); full.querySelector('[data-np=close]')?.focus({ preventScroll: true });
}
function closeFull(fromPop = false) {
  return new Promise((resolve) => {
    if (!full.classList.contains('open')) return resolve();
    full.classList.remove('open'); full.setAttribute('inert', ''); full.setAttribute('aria-hidden', 'true'); document.body.classList.remove('np-open'); np.syncMotionCovers();
    if (fromPop === true) { fullHist = false; return resolve(); }
    if (fullHist) { fullHist = false; window.addEventListener('popstate', () => setTimeout(resolve, 0), { once: true }); history.back(); } else resolve();
  });
}
$('#mini-open').addEventListener('click', openFull);
isMobile.addEventListener?.('change', () => { if (!isMobile.matches) closeFull(); closeMenu(); });

/* ---------- arranque ---------- */
async function boot() {
  hydrateIcons(document);
  try {
    const res = await fetch('/data/releases.json', { cache: 'no-cache' });
    db = await res.json();
  } catch { view.innerHTML = '<div class="page"><h1 class="page-title">No pudimos cargar el catálogo</h1><p class="lead">Revisa tu conexión e inténtalo de nuevo.</p></div>'; return; }
  db.artists.forEach((a) => byArtist.set(a.id, a));
  (db.playlists || []).forEach((p) => byPlaylist.set(p.id, p));
  db.releases.forEach((r) => { byRelease.set(r.id, r); r.tracks.forEach((t, i) => byTrack.set(t.id, { r, t, i })); });
  loadPersonalPlaylists(byTrack);
  personalPlaylists.forEach((pl) => byPlaylist.set(pl.id, pl));
  const demo = db.releases[0]; saves.init(demo ? [demo.id, demo.tracks[0]?.id, demo.tracks[1]?.id, demo.relatedVideos?.[0] && 'v:' + demo.relatedVideos[0].id].filter(Boolean) : []); downloads.init([]); follows.init(db.artists.filter((a) => a.name === 'JENNIE' || a.name === 'Dereck DFX').map((a) => a.id)); added.init([]);
  (await localAudio.all()).forEach(([id, v]) => byTrack.has(id) && player.local.set(id, URL.createObjectURL(v.blob)));
  restoreLastTrack(prefs.get('lastTrack', null));
  renderSidebarLib();
  syncControls();
  await render({ scroll: false });
  if (location.pathname === '/create' && !location.search) openCreateMenu();
  document.body.classList.add('ready');
}
boot();
window.wavyn = { player, navigate }; // depuración desde la consola
