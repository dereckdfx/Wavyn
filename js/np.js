// Pantalla "Reproduciendo" (móvil, a pantalla completa) y panel equivalente en escritorio.
// Dibuja portada, controles, letra sincronizada, acerca de la canción, créditos, videos, explorar, artista, cola y ADN.
import { icon, hydrateIcons } from './icons.js';
import { loadLyrics, localLyrics, parseLRC, lineAt, systemLyricAt } from './lyrics.js';

// Orden de las tarjetas bajo los controles (igual que la referencia). Cambia el arreglo para reordenar.
const ORDER = ['lyrics', 'dna', 'about', 'credits', 'videos', 'discover', 'explore', 'artist', 'next'];

export function createNP(env) {
  const { $, $$, esc, fmt, player, saves, follows, added, prefs, byArtist, byPlaylist, byTrack, navigate, toast, shareLink, trackMenu, relUrl, cover, avatar, isMobile, reduceMotion, closeFull, sync, refreshLibrary, pickAudio, artistColors, artistArtwork, artistBadge, creditsOf, songDnaUrl, trackArtistLinks } = env;
  const full = $('#fullnp'), scroller = $('#fn-scroll'), sticky = $('#fn-sticky'), panel = $('#npanel'), pbody = $('#npanel-body');
  const lyrfull = $('#lyrfull'), sheet = $('#sheet'), sheetBody = $('#sheet-body');
  const app = $('#app');

  let lyr = null;               // { lines, synced, tr, source } de la canción actual
  let lyrFor = '';              // id de canción de `lyr`
  let lyricsReady = Promise.resolve();
  let curLine = -2;
  let lyricsTrigger = null;
  let showTr = prefs.get('lyrTr', true);
  let systemLyrics = prefs.get('systemLyrics', true);
  let showVideo = false;
  let bioOpen = false;
  const aboutIdx = {};          // id de canción -> índice del texto visible
  let userScrollAt = 0;
  let sheetKind = '';
  const lyrSet = new Set();      // canciones con letra guardada en este dispositivo
  localLyrics.keys().then((ks) => ks.forEach((k) => lyrSet.add(k)));

  /* ---------- datos de la canción actual ---------- */
  const cur = () => player.current();
  const artistsOf = (r, t) => (((t.artistIds || r.artistIds) || []).map((id) => byArtist.get(id)).filter(Boolean));
  const richText = (s) => esc(s).replace(/\*([^*]+)\*/g, '<b>$1</b>');
  const hasTr = () => !!(lyr && lyr.tr);

  /* ---------- piezas ---------- */
  const mq = (inner, cls = '') => `<div class="mq ${cls}"><span class="mq-in">${inner}</span></div>`;
  const followBtn = (aid, cls = '') => { const on = follows.has(aid); return `<button class="follow-btn ${cls}" data-np="follow" data-aid="${aid}" aria-pressed="${on}">${on ? 'Siguiendo' : 'Seguir'}</button>`; };
  const card = (key, title, inner, { head = '', cls = '' } = {}) => `<section class="npc ${cls}" data-sec="${key}"><div class="npc-head"><h2>${title}</h2>${head}</div>${inner}</section>`;

  function lyrLines(big) {
    if (!lyr) return '';
    return lyr.lines.map((l, i) => {
      const tr = showTr && lyr.tr && lyr.tr[i] ? `<span class="l2" lang="es-MX">${esc(lyr.tr[i])}</span>` : '';
      const body = `<span class="l1">${l.text ? esc(l.text) : '<i class="gap-dot" aria-hidden="true">♪</i>'}</span>${tr}`;
      return lyr.synced ? `<button class="ly${l.text ? '' : ' gap'}" data-np="seekline" data-i="${i}" ${l.text ? '' : 'aria-label="Pausa instrumental"'}>${body}</button>` : `<p class="ly static">${body}</p>`;
    }).join('');
  }
  function lyricsCard(r, t) {
    const tools = lyr ? `<div class="lyr-tools">
        <button class="lyr-btn ${showTr && hasTr() ? 'on' : ''}" data-np="lyr-tr" aria-label="Traducir letra" aria-haspopup="dialog" aria-pressed="${showTr && hasTr()}">${icon('languages', 22)}</button>
        <button class="lyr-btn" data-np="share" aria-label="Compartir">${icon('share', 22)}</button>
        <button class="lyr-btn" data-np="lyr-expand" aria-label="Letra a pantalla completa">${icon('expand', 20)}</button></div>` : '';
    const body = lyr
      ? `<div class="lyr-scroll"><div class="lyr-lines">${lyrLines()}</div></div>`
      : `<div class="lyr-empty"><p>Todavía no hay letra de esta canción en tu dispositivo.</p><button class="lyr-add" data-np="add-lyrics">Agregar letra</button></div>`;
    return `<section class="npc lyr-card ${lyr ? '' : 'is-empty'}" data-sec="lyrics" data-track="${esc(t.id)}"><div class="npc-head"><h2>Letra</h2>${tools}</div>${body}</section>`;
  }
  function dnaCard(r, t) {
    const people = artistsOf(r, t);
    if (!people.length) return '';
    const items = people.map((a) => `<span class="dna-it"><span class="dna-av" style="--c1:${a.colors?.[0] || '#7a5cff'};--c2:${a.colors?.[1] || '#22d3ee'}" aria-hidden="true">${esc(a.name.replace(/^the\s+/i, '')[0].toUpperCase())}</span><b>${esc(a.name)}</b></span>`).join('');
    return `<a class="npc dna-card" data-sec="dna" href="${songDnaUrl(t)}"><div class="npc-head"><h2><span class="dna-ic">${icon('disc', 20)}</span>Song DNA</h2><span class="beta">Beta</span></div>
      <div class="dna-node"><span class="dna-song">${cover(r, 'sm')}<b>${esc(t.title)}</b></span></div><div class="dna-row">${items}</div></a>`;
  }
  function aboutCard(r, t) {
    const list = t.about || []; if (!list.length) return '';
    const i = Math.min(aboutIdx[t.id] || 0, list.length - 1); const it = list[i];
    const vote = prefs.get(`about:${t.id}:${i}`, '');
    const nav = list.length > 1 ? `<span class="npc-nav"><button class="icon-btn" data-np="about-prev" aria-label="Anterior" ${i === 0 ? 'disabled' : ''}>${icon('chevron-left', 22)}</button><button class="icon-btn" data-np="about-next" aria-label="Siguiente" ${i === list.length - 1 ? 'disabled' : ''}>${icon('chevron-right', 22)}</button></span>` : '';
    return `<section class="npc about-card" data-sec="about"><div class="npc-head"><h2>Acerca de la canción</h2><span class="beta">Beta</span><span class="grow"></span>${nav}</div>
      <p class="abt-text">${richText(it.text)}</p>
      <span class="src-chip">${esc(it.source || 'Wavyn')}</span>
      <div class="abt-vote"><button class="icon-btn" data-np="vote" data-v="up" aria-pressed="${vote === 'up'}" aria-label="Me gusta este resumen">${icon('thumbs-up', 22)}</button><button class="icon-btn" data-np="vote" data-v="down" aria-pressed="${vote === 'down'}" aria-label="No me gusta este resumen">${icon('thumbs-down', 22)}</button></div>
      <small class="abt-note">Texto escrito por Wavyn.</small></section>`;
  }
  function creditsCard(r, t) {
    const cr = creditsOf(r, t); if (!cr.length) return '';
    const rows = cr.slice(0, 3).map((c) => `<div class="cr-row"><div class="cr-txt"><span class="cr-name">${esc(c.name)}</span><small>${esc(c.roles.join(' • '))}</small></div>${c.artistId ? followBtn(c.artistId) : ''}</div>`).join('');
    return card('credits', 'Créditos', rows, { head: '<button class="link-act" data-np="credits-all">Ver todo</button>' });
  }
  function videosCard(r, t) {
    const vs = t.relatedVideos || r.relatedVideos || []; if (!vs.length) return '';
    const cards = vs.map((v, i) => `<article class="rv" data-i="${i}">
        <div class="rv-thumb" style="background-image:url('${esc(v.poster || r.cover)}')"><span class="vbadge">${String(Math.floor(v.duration / 60)).padStart(2, '0')}:${String(v.duration % 60).padStart(2, '0')}</span>
          <button class="rv-play" data-np="video-play" data-i="${i}" aria-label="Reproducir video: ${esc(v.title)}"><span class="vc-circ">${icon('play', 16)}</span></button></div>
        <div class="rv-meta"><span class="rv-txt"><b>${esc(v.title)}</b><small>${esc(v.artist)}</small></span><button class="icon-btn" data-np="video-menu" data-i="${i}" aria-label="Más opciones del video">${icon('ellipsis', 22)}</button></div></article>`).join('');
    return card('videos', 'Videos relacionados', `<div class="rv-row">${cards}</div>`);
  }
  function discoverCard(r, t) {
    const a = artistsOf(r, t)[0]; const items = a?.discover || []; if (!items.length) return '';
    const rows = items.slice(0, 3).map((d) => { const on = added.has(d.id); return `<div class="ds-row"><span class="ds-th"><img src="${esc(d.thumb)}" alt="" loading="lazy" decoding="async"></span><span class="ds-txt"><b>${esc(d.title)}</b><small>${esc(d.kind)} • ${esc(d.source)}</small></span><button class="icon-btn ds-add ${on ? 'on' : ''}" data-np="add-disc" data-id="${d.id}" aria-pressed="${on}" aria-label="${on ? 'Quitar' : 'Agregar'}: ${esc(d.title)}">${icon(on ? 'check-fill' : 'circle-plus', 28)}</button></div>`; }).join('');
    return card('discover', `Descubre más sobre ${esc(a.name)}`, rows);
  }
  function exploreCard(r, t) {
    const pls = (r.explore || []).map((id) => byPlaylist.get(id)).filter(Boolean); if (!pls.length) return '';
    return card('explore', 'Explorar', `<div class="ex-row">${pls.map((p) => `<a class="ex-card" href="/playlist/${p.id}" style="background-image:url('${esc(p.art || p.cover)}')"><b>${esc(p.title)}</b></a>`).join('')}</div>`);
  }
  function artistCard(r, t) {
    const a = artistsOf(r, t)[0]; if (!a) return '';
    const n = [...byTrack.values()].filter((x) => ((x.t.artistIds || x.r.artistIds) || []).includes(a.id)).length;
    return `<section class="npc art-card" data-sec="artist"><div class="art-img" style="${artistColors(a)}">${artistArtwork(a)}<h2>Acerca del artista</h2></div>
      <div class="art-body"><div class="art-row"><div class="art-id"><a class="art-name" href="/artist/${a.id}">${esc(a.name)}</a>${artistBadge()}<small>${n} ${n === 1 ? 'canción' : 'canciones'} en Wavyn</small></div>${followBtn(a.id)}</div>
      <p class="bio ${bioOpen ? '' : 'clamp'}">${esc(a.bio || '')}</p>${a.bio && a.bio.length > 120 ? `<button class="link-act more" data-np="bio-more" aria-expanded="${bioOpen}">${bioOpen ? 'mostrar menos' : 'mostrar más'}</button>` : ''}</div></section>`;
  }
  function nextCard() {
    const up = player.upNext();
    const rows = up.slice(0, 3).map(({ item, pos }) => `<button class="nx-row" data-np="play-at" data-pos="${pos}">${cover(item.r, 'sm')}<span class="nx-txt"><b>${esc(item.t.title)}</b><small>${esc(item.t.artist || item.r.artist)}</small></span></button>`).join('') || '<p class="nx-empty">No hay más canciones en la cola.</p>';
    return card('next', 'A continuación', rows, { head: '<button class="link-act" data-np="queue-open">Abrir cola</button>' });
  }
  const SECTIONS = { lyrics: lyricsCard, dna: dnaCard, about: aboutCard, credits: creditsCard, videos: videosCard, discover: discoverCard, explore: exploreCard, artist: artistCard, next: nextCard };

  function artBox(r, t) {
    if (showVideo && t.video) {
      const src = t.videoUrl;
      if (src) return `<video class="fn-video fn-music-video" src="${esc(src)}" poster="${esc(r.cover)}" muted playsinline preload="none"></video>`;
      const poster = (t.relatedVideos || r.relatedVideos || [])[0]?.poster || r.cover;
      return `<div class="fn-vidph" style="background-image:url('${esc(poster)}')"><span class="vc-circ">${icon('play', 22)}</span><small>Video pendiente: aún no hay archivo</small></div>`;
    }
    return cover(r, 'big');
  }

  function motionArtwork(r) {
    return `${cover(r, 'big')}${reduceMotion.matches ? '' : `<video class="fn-video np-motion-video" src="${esc(r.coverVideo)}" poster="${esc(r.cover)}" muted loop playsinline preload="none" aria-hidden="true"></video>`}`;
  }

  function build(mode) {
    const c = cur(); if (!c) return '';
    const { r, t } = c;
    const f = mode === 'full';
    const motion = !!r.coverVideo && !(showVideo && t.video);
    const backdrop = motion && !f;
    const links = trackArtistLinks(r, t);
    const titleEl = f
      ? `<a class="fn-title" href="${relUrl(r)}">${esc(t.title)}</a>`
      : `<span class="fn-title">${esc(t.title)}</span>`;
    return `${backdrop ? '<div class="np-motion-stage">' : ''}${f ? `<header class="fn-top"><button class="round-btn flat" data-np="close" aria-label="Cerrar reproductor">${icon('chevron-down', 26)}</button><div class="fn-from"><small>Reproduciendo desde</small><strong>${esc(player.state.ctx.label || r.title)}</strong></div><button class="round-btn flat" data-np="more" aria-label="Más opciones">${icon('ellipsis', 24)}</button></header>` : ''}
    ${backdrop ? `<div class="fn-art np-motion-art" aria-hidden="true">${motionArtwork(r)}</div>`
      : `<div class="fn-art ${showVideo && t.video ? 'is-video' : ''}" data-np="art">${motion ? motionArtwork(r) : artBox(r, t)}</div>`}
    ${f && lyr?.synced ? '<p class="fn-lyric-now" data-lyr-preview hidden></p>' : ''}
    ${t.video ? `<button class="vid-pill" data-np="video" aria-pressed="${showVideo}">${icon('video', 18)}<span>${showVideo ? 'Cambiar a audio' : 'Cambiar a video'}</span></button>` : ''}
    <div class="fn-info"><div class="fn-text">${mq(titleEl, 'big')}${mq(`<span class="fn-artist">${links}</span>`)}</div>
      <button class="round-btn flat np-save" data-do="save-track" data-tid="${t.id}" aria-label="Guardar canción"></button></div>
    <div class="pending-pill np-pending" data-pill hidden></div>
    ${f ? `<div class="fn-seek"><input class="rng" type="range" min="0" max="1000" value="0" step="1" data-bind="seek" aria-label="Posición de la canción"><div class="fn-times"><span class="time" data-bind="cur">0:00</span><span class="time" data-bind="rem">-0:00</span></div></div>
    <div class="fn-controls controls">
      <button class="icon-btn" data-act="shuffle" aria-label="Aleatorio" aria-pressed="false" data-icon="shuffle"></button>
      <button class="icon-btn big" data-act="prev" aria-label="Anterior" data-icon="skip-back"></button>
      <button class="play-btn xl" data-act="toggle" aria-label="Reproducir"></button>
      <button class="icon-btn big" data-act="next" aria-label="Siguiente" data-icon="skip-forward"></button>
      <button class="icon-btn" data-act="repeat" aria-label="Repetir" aria-pressed="false"></button></div>
    <div class="fn-foot"><button class="icon-btn" data-np="device" aria-label="Dispositivos">${icon('devices', 24)}</button><span class="grow"></span>${lyr?.synced ? `<button class="icon-btn fn-lyrics-access" data-np="lyr-expand" aria-label="Letras sincronizadas">${icon('mic', 24)}</button>` : ''}<button class="icon-btn" data-np="share" aria-label="Compartir">${icon('share', 24)}</button><button class="icon-btn" data-np="queue-open" aria-label="Cola">${icon('queue', 24)}</button></div>` : ''}
    ${backdrop ? '</div>' : ''}<div class="np-cards">${ORDER.map((k) => SECTIONS[k](r, t, mode)).join('')}</div>`;
  }
  function stickyHtml() {
    const c = cur(); if (!c) return '';
    const { r, t } = c;
    return `<div class="fs-text"><b><a href="${relUrl(r)}">${esc(t.title)}</a></b><span class="fs-artist">${trackArtistLinks(r, t)}</span></div>
      <button class="round-btn flat np-save" data-do="save-track" data-tid="${t.id}" aria-label="Guardar canción"></button>
      <button class="round-btn flat" data-act="toggle" aria-label="Reproducir"></button><span class="fs-prog"><i></i></span>`;
  }

  function syncMusicVideo(video) {
    const host = video.closest('.fullnp, .npanel');
    const visible = host === full ? full.classList.contains('open') : !panel.hidden;
    if (!visible || document.hidden) { video.pause(); return; }
    video.preload = 'metadata';
    const { audio } = player;
    const paused = audio.paused || audio.seeking || audio.readyState < 3;
    if (video.readyState && Math.abs(video.currentTime - audio.currentTime) > 0.25) {
      video.currentTime = audio.currentTime;
    }
    if (paused) video.pause();
    else if (video.paused) video.play().catch(() => {});
  }

  const syncMusicVideos = () => $$('.fn-music-video').forEach(syncMusicVideo);
  ['playing', 'pause', 'waiting', 'seeking', 'seeked', 'timeupdate', 'ended'].forEach((event) => {
    player.audio.addEventListener(event, syncMusicVideos);
  });

  // Mantén la imagen fija si el navegador no reproduce el video.
  let coverObserver = null;
  function syncMotionCovers() {
    syncMusicVideos();
    $$('.np-motion-video').forEach((v) => {
      const host = v.closest('.fullnp, .npanel');
      const visible = host === full ? full.classList.contains('open') : !panel.hidden;
      if (!visible || v.dataset.inViewport === 'false' || document.hidden || reduceMotion.matches) v.pause();
      else { v.muted = true; v.play().catch(() => {}); }
    });
  }
  function bindMotionCovers() {
    coverObserver?.disconnect();
    $$('.fn-music-video').forEach((v) => {
      v.addEventListener('loadedmetadata', () => syncMusicVideo(v), { once: true });
    });
    syncMusicVideos();
    const videos = $$('.np-motion-video');
    if (!videos.length) return;
    videos.forEach((v) => {
      v.addEventListener('playing', () => v.classList.add('ready'));
      v.addEventListener('error', () => v.classList.remove('ready'));
    });
    if ('IntersectionObserver' in window) {
      coverObserver = new IntersectionObserver((entries) => {
        entries.forEach(({target, isIntersecting}) => {
          target.dataset.inViewport = String(isIntersecting);
        });
        syncMotionCovers();
      });
      videos.forEach((v) => coverObserver.observe(v));
    }
    syncMotionCovers();
  }
  document.addEventListener('visibilitychange', syncMotionCovers);
  reduceMotion.addEventListener?.('change', () => { if (cur()?.r.coverVideo) render(); });

  /* ---------- dibujado ---------- */
  function render() {
    const c = cur();
    const st = scroller.scrollTop, pt = pbody.scrollTop;
    syncLyricsButtons();
    if (!c) { scroller.innerHTML = ''; pbody.innerHTML = ''; sticky.innerHTML = ''; return; }
    scroller.innerHTML = build('full'); pbody.innerHTML = build('panel'); sticky.innerHTML = stickyHtml();
    hydrateIcons(scroller); hydrateIcons(pbody); hydrateIcons(sticky); bindMotionCovers();
    scroller.scrollTop = st; pbody.scrollTop = pt;
    $('#npanel-from').textContent = player.state.ctx.label || c.r.title;
    sync(); fitMarquee(); curLine = -2; syncLyric(true); updateSticky();
    $$('.lyr-scroll', document).forEach((s) => ['touchstart', 'wheel', 'pointerdown'].forEach((ev) => s.addEventListener(ev, () => { userScrollAt = Date.now(); }, { passive: true })));
  }
  function fitMarquee() {
    $$('.mq').forEach((w) => {
      w.classList.remove('run'); w.style.removeProperty('--mq');
      if (reduceMotion.matches || !w.clientWidth) return;
      const over = w.scrollWidth - w.clientWidth;
      if (over > 2) { w.style.setProperty('--mq', -(over + 14) + 'px'); w.classList.add('run'); }
    });
  }
  function updateSticky() {
    const info = $('.fn-info', scroller); if (!info) return;
    const show = full.classList.contains('open') && scroller.scrollTop > info.offsetTop + info.offsetHeight - 40;
    sticky.classList.toggle('show', show);
  }

  /* ---------- letra sincronizada ---------- */
  async function loadLyr() {
    const c = cur(); const id = c?.t.id || '';
    if (!c) { lyr = null; lyrFor = ''; return; }
    if (lyrFor !== id) { lyr = null; curLine = -2; }
    lyrFor = id;
    const got = await loadLyrics(c.t, c.r);
    if (cur()?.t.id !== id) return;
    lyr = got; curLine = -2;
  }
  function syncLyric(force = false) {
    const lyricTime = player.state.cur - player.musicVideoOffset();
    const idx = lyr && lyr.synced ? lineAt(lyr.lines, lyricTime) : -1;
    const preview = systemLyrics ? systemLyricAt(lyr, lyricTime, showTr, idx) : '';
    player.setMediaLyric(lyrFor, preview);
    $$('[data-lyr-preview]').forEach((el) => {
      if (el.textContent !== preview) el.textContent = preview;
      el.hidden = !preview;
    });
    if (!force && idx === curLine) return;
    curLine = idx;
    const boxes = [...$$('.lyr-lines'), ...$$('.lf-lines')];
    boxes.forEach((box) => {
      [...box.children].forEach((el, i) => { el.classList.toggle('now', i === idx); el.classList.toggle('past', i < idx); });
      const el = box.children[idx]; const sc = box.closest('.lyr-scroll, .lf-scroll');
      if (!el || !sc || !sc.clientHeight) return;
      if (Date.now() - userScrollAt < 2800) return;
      const big = sc.classList.contains('lf-scroll');
      const top = Math.max(0, el.offsetTop - (big ? sc.clientHeight * 0.32 : 8));
      sc.scrollTo({ top, behavior: reduceMotion.matches || force ? 'auto' : 'smooth' });
    });
  }

  /* ---------- hojas ---------- */
  function openSheet(kind, title, html) {
    sheetKind = kind; $('#sheet-title').textContent = title; sheetBody.innerHTML = html; hydrateIcons(sheetBody);
    sheet.hidden = false; requestAnimationFrame(() => sheet.classList.add('open'));
    sheet.dataset.kind = kind;
    $('.sheet', sheet).querySelector('button, textarea')?.focus({ preventScroll: true });
  }
  function closeSheet() {
    if (sheet.hidden) return; sheet.classList.remove('open'); sheetKind = '';
    setTimeout(() => { if (!sheet.classList.contains('open')) sheet.hidden = true; }, 450);
  }
  const sheetOpen = () => !sheet.hidden && sheet.classList.contains('open');

  async function lyricsSheet(focusTr = false, tid = cur()?.t.id) {
    const x = byTrack.get(tid); if (!x) return; const { t } = x;
    const loc = await localLyrics.get(t.id);
    openSheet('lyrics', loc ? 'Editar letra' : 'Agregar letra', `
      <p class="sh-hint">Pega la letra en formato <b>LRC</b> (<code>[mm:ss.xx] texto</code>, una línea por renglón; las líneas vacías son pausas) o elige un archivo <b>.lrc</b>. Se guarda solo en este dispositivo y Wavyn no la sube a ningún servidor.</p>
      <label class="sh-label" for="lyr-lrc">Letra (LRC)</label>
      <textarea id="lyr-lrc" class="sh-text" rows="7" spellcheck="false" autocapitalize="off" placeholder="[00:12.50] Primera línea&#10;[00:16.00] Segunda línea">${esc(loc?.lrc || '')}</textarea>
      <div class="sh-line"><button class="sh-btn" data-sh="pick-lrc">${icon('upload', 18)}<span>Elegir archivo .lrc</span></button><small id="lyr-info"></small></div>
      <label class="sh-label" for="lyr-tr">Traducción (opcional, también en LRC)</label>
      <textarea id="lyr-tr" class="sh-text" rows="5" spellcheck="false" autocapitalize="off" placeholder="[00:12.50] Primera línea traducida">${esc(loc?.tr || '')}</textarea>
      <div class="sh-line"><button class="sh-btn" data-sh="pick-tr">${icon('upload', 18)}<span>Elegir archivo de traducción</span></button><small id="tr-info"></small></div>
      <div class="sh-actions">${loc ? '<button class="sh-btn danger" data-sh="lyr-remove">Quitar letra</button>' : '<span></span>'}<div><button class="sh-btn" data-sh="close">Cancelar</button><button class="sh-btn primary" data-sh="lyr-save">Guardar</button></div></div>`);
    sheet.dataset.tid = t.id; lyrInfo();
    if (focusTr) $('#lyr-tr')?.focus({ preventScroll: true });
  }
  function lyrInfo() {
    const f = (id, out) => { const el = $(id), o = $(out); if (!el || !o) return; const v = el.value.trim(); if (!v) { o.textContent = ''; return; } const p = parseLRC(v); o.textContent = p.synced ? `${p.lines.length} líneas sincronizadas` : p.lines.length ? 'Sin marcas de tiempo: se mostrará sin sincronizar' : 'No se reconoció texto'; };
    f('#lyr-lrc', '#lyr-info'); f('#lyr-tr', '#tr-info');
  }
  async function saveLyrics() {
    const tid = sheet.dataset.tid; if (!tid) return; const lrc = $('#lyr-lrc').value.trim(), tr = $('#lyr-tr').value.trim();
    if (!lrc) { toast('Pega o elige una letra primero.'); return; }
    if (!parseLRC(lrc).lines.length) { toast('No se reconoció ninguna línea de letra.'); return; }
    try { await localLyrics.put(tid, lrc, tr); } catch { toast('No se pudo guardar en este navegador.'); return; }
    lyrSet.add(tid); closeSheet(); if (cur()?.t.id === tid) { await loadLyr(); render(); } toast('Letra guardada en este dispositivo');
  }
  async function removeLyrics(tid = sheet.dataset.tid || cur()?.t.id) {
    if (!tid) return; try { await localLyrics.remove(tid); } catch {}
    lyrSet.delete(tid);
    if (cur()?.t.id === tid) { await loadLyr(); render(); }
    closeSheet(); toast('Letra quitada');
  }

  function creditsSheet() {
    const c = cur(); if (!c) return; const { r, t } = c;
    const cr = creditsOf(r, t);
    const groups = new Map(); cr.forEach((x) => x.roles.forEach((ro) => { if (!groups.has(ro)) groups.set(ro, []); groups.get(ro).push(x); }));
    const rows = cr.map((x) => `<div class="cr-row"><div class="cr-txt"><span class="cr-name">${esc(x.name)}</span><small>${esc(x.roles.join(' • '))}</small></div>${x.artistId ? followBtn(x.artistId) : ''}</div>`).join('');
    const by = [...groups].map(([ro, xs]) => `<div class="cr-group"><b>${esc(ro)}</b><span>${esc(xs.map((x) => x.name).join(', '))}</span></div>`).join('');
    openSheet('credits', 'Créditos', `<div class="cr-song">${cover(r, 'sm')}<span><b>${esc(t.title)}</b><small>${esc(t.artist || r.artist)}</small></span></div><h3 class="sh-sub">Personas</h3>${rows}<h3 class="sh-sub">Por función</h3>${by}${r.copyright || r.phonographic ? `<h3 class="sh-sub">Fuentes</h3><p class="cr-legal">${esc(r.copyright || '')}</p><p class="cr-legal">${esc(r.phonographic || '')}</p>` : ''}`);
  }

  function queueSheet() {
    const c = cur(); if (!c) return;
    const up = player.upNext();
    const row = (item, pos, i, n) => `<div class="q-row"><span class="q-main">${cover(item.r, 'sm')}<span class="q-txt"><b>${esc(item.t.title)}</b><small>${esc(item.t.artist || item.r.artist)}</small></span></span>
      <span class="q-btns"><button class="icon-btn" data-sh="q-up" data-pos="${pos}" aria-label="Subir" ${i === 0 ? 'disabled' : ''}>${icon('arrow-up', 20)}</button><button class="icon-btn" data-sh="q-down" data-pos="${pos}" aria-label="Bajar" ${i === n - 1 ? 'disabled' : ''}>${icon('arrow-down', 20)}</button><button class="icon-btn" data-sh="q-del" data-pos="${pos}" aria-label="Quitar de la cola">${icon('x', 20)}</button></span></div>`;
    const html = `<h3 class="sh-sub">Reproduciendo ahora</h3><div class="q-row now"><span class="q-main">${cover(c.r, 'sm')}<span class="q-txt"><b>${esc(c.t.title)}</b><small>${esc(c.t.artist || c.r.artist)}</small></span></span><span class="eq on" aria-hidden="true"><i></i><i></i><i></i></span></div>
      <h3 class="sh-sub">A continuación</h3>${up.length ? up.map(({ item, pos }, i) => row(item, pos, i, up.length)).join('') : '<p class="nx-empty">No hay más canciones en la cola.</p>'}`;
    if (sheetKind === 'queue' && !sheet.hidden) { const st = sheetBody.scrollTop; sheetBody.innerHTML = html; hydrateIcons(sheetBody); sheetBody.scrollTop = st; }
    else openSheet('queue', 'Cola', html);
  }

  /* ---------- letra a pantalla completa ---------- */
  const translationLabel = () => showTr && hasTr() ? 'Español' : 'Traducir';
  function lyricsOptionsSheet() {
    openSheet('lyric-options', 'Letras sincronizadas',
      `<button type="button" class="tr-option" role="switch" aria-checked="${systemLyrics}" data-sh="system-lyrics">
        <span>Letra en pantalla bloqueada</span><small aria-hidden="true">${systemLyrics ? 'Activada' : 'Desactivada'}</small>
      </button>
      <button class="tr-option" data-sh="tr-open">Traducir letra</button>
      <button class="tr-option" data-sh="tr-share">Compartir canción</button>`);
  }
  function translationSheet() {
    const original = !showTr || !hasTr();
    const row = (key, label, active) => `<button class="tr-option" data-sh="tr-select" data-lang="${key}" aria-pressed="${active}"><span>${label}</span>${active ? icon('check-fill', 23) : ''}</button>`;
    openSheet('translate', 'Traducir letra', row('off', 'Desactivado', original) +
      (hasTr() ? row('es', 'Español', !original) : '<p class="tr-note">No hay traducciones para esta canción.</p><button class="tr-option" data-sh="tr-local">Agregar traducción LRC</button>'));
  }
  function refreshFullTranslation() {
    if (!lyrFullOpen()) return;
    $('.lf-lines', lyrfull).innerHTML = lyrLines(true);
    const pill = $('.lf-translate', lyrfull);
    pill.setAttribute('aria-pressed', showTr && hasTr());
    $('span', pill).textContent = translationLabel();
    curLine = -2; syncLyric(true);
  }
  function openLyrFull(trigger) {
    const c = cur(); if (!c || !lyr) return;
    lyricsTrigger = trigger || document.activeElement;
    lyrfull.dataset.track = c.t.id;
    lyrfull.innerHTML = `<header class="lf-top">
      <button class="round-btn flat" data-np="lyr-close" aria-label="Cerrar letra">${icon('chevron-down', 25)}</button>
      <div class="lf-meta"><b>${esc(c.t.title)}</b><small>${trackArtistLinks(c.r, c.t)}</small></div>
      <button class="round-btn flat" data-np="lyr-more" aria-label="Más opciones de la letra">${icon('ellipsis', 23)}</button></header>
      <div class="lf-scroll"><div class="lf-lines${lyr.synced ? ' is-synced' : ''}">${lyrLines(true)}</div></div>
      <footer class="lf-foot">
        <button class="lf-translate" data-np="lyr-tr" aria-label="Traducir letra" aria-haspopup="dialog" aria-pressed="${showTr && hasTr()}">${icon('languages', 19)}<span>${translationLabel()}</span></button>
        <div class="lf-seek"><input class="rng" type="range" min="0" max="1000" value="0" step="1" data-bind="seek" aria-label="Posición de la canción"><div class="fn-times"><span class="time" data-bind="cur">0:00</span><span class="time" data-bind="rem">-0:00</span></div></div>
        <div class="lf-controls"><button class="play-btn xl" data-act="toggle" aria-label="Reproducir"></button><button class="round-btn flat lf-share" data-np="share" aria-label="Compartir canción">${icon('share', 25)}</button></div>
      </footer>`;
    hydrateIcons(lyrfull);
    lyrfull.classList.add('open'); lyrfull.removeAttribute('inert'); lyrfull.setAttribute('aria-hidden', 'false');
    ['touchstart', 'wheel', 'pointerdown'].forEach((ev) => $('.lf-scroll', lyrfull).addEventListener(ev, () => { userScrollAt = Date.now(); }, { passive: true }));
    sync(); userScrollAt = 0; curLine = -2; syncLyric(true);
    $('[data-np=lyr-close]', lyrfull).focus({ preventScroll: true });
  }
  function closeLyrFull(restore = false) {
    const open = lyrfull.classList.contains('open');
    lyrfull.classList.remove('open'); lyrfull.setAttribute('inert', ''); lyrfull.setAttribute('aria-hidden', 'true');
    if (open && restore && lyricsTrigger?.isConnected) lyricsTrigger.focus({ preventScroll: true });
    lyricsTrigger = null;
    setTimeout(() => { if (!lyrfull.classList.contains('open')) lyrfull.innerHTML = ''; }, 600);
  }
  const lyrFullOpen = () => lyrfull.classList.contains('open');

  /* ---------- panel de escritorio ---------- */
  function setPanel(on, persist = true) {
    if (persist) prefs.set('npPanel', on);
    const show = on && !!cur();
    panel.hidden = !show; app.classList.toggle('panel-open', show);
    $('#np-panel-btn').setAttribute('aria-pressed', on); $('#np-panel-btn').classList.toggle('on', on);
    if (show) requestAnimationFrame(fitMarquee);
    syncMotionCovers();
  }

  /* ---------- eventos ---------- */
  function actions(e) {
    const el = e.target.closest('[data-np]'); if (!el) return false;
    const a = el.dataset.np; const c = cur();
    switch (a) {
      case 'close': closeFull(); break;
      case 'more': c && trackMenu(c.t.id, el); break;
      case 'art': if (!e.target.closest('video, a')) player.toggle(); break;
      case 'video':
        showVideo = !showVideo;
        if (c?.t.videoUrl) player.setMusicVideo(showVideo);
        render();
        break;
      case 'share': c && shareLink(`/track/${c.t.id}`, c.t.title); break;
      case 'device': toast('Reproduciendo en este dispositivo'); break;
      case 'queue-open': queueSheet(); break;
      case 'add-lyrics': lyricsSheet(); break;
      case 'lyr-tr': if (lyr) translationSheet(); break;
      case 'lyr-more': lyricsOptionsSheet(); break;
      case 'lyr-expand': openLyrFull(el); break;
      case 'lyr-close': closeLyrFull(true); break;
      case 'seekline': { const l = lyr?.lines[+el.dataset.i]; if (!l || l.t == null) break; if (!player.hasAudio()) { toast('Carga el audio para saltar a esta línea.'); break; } player.seek((l.t + player.musicVideoOffset()) / (player.state.dur || 1)); userScrollAt = 0; curLine = -2; syncLyric(true); break; }
      case 'about-prev': case 'about-next': if (c) { const n = (c.t.about || []).length; aboutIdx[c.t.id] = Math.max(0, Math.min(n - 1, (aboutIdx[c.t.id] || 0) + (a === 'about-next' ? 1 : -1))); render(); } break;
      case 'vote': { if (!c) break; const i = aboutIdx[c.t.id] || 0; const k = `about:${c.t.id}:${i}`; const v = el.dataset.v; prefs.set(k, prefs.get(k, '') === v ? '' : v); render(); break; }
      case 'credits-all': creditsSheet(); break;
      case 'follow': { const id = el.dataset.aid; const on = follows.toggle(id); const x = byArtist.get(id); toast(on ? `Sigues a ${x?.name || 'este artista'}` : 'Dejaste de seguir'); refreshLibrary(); render(); if (sheetKind === 'credits') creditsSheet(); break; }
      case 'video-play': { const v = (c?.t.relatedVideos || c?.r.relatedVideos || [])[+el.dataset.i]; if (!v) break; if (!v.video) { toast('Video pendiente: aún no hay archivo de video.'); break; } const th = el.closest('.rv-thumb'); if (!th.querySelector('video')) { const vid = document.createElement('video'); vid.src = v.video; vid.poster = v.poster || ''; vid.controls = true; vid.autoplay = true; vid.playsInline = true; vid.className = 'vid-el'; th.prepend(vid); player.audio.pause(); } break; }
      case 'video-menu': { const v = (c?.t.relatedVideos || c?.r.relatedVideos || [])[+el.dataset.i]; if (v) shareLink(`/track/${c.t.id}`, v.title); break; }
      case 'add-disc': { const on = added.toggle(el.dataset.id); toast(on ? 'Agregado a tu biblioteca' : 'Quitado de tu biblioteca'); render(); break; }
      case 'bio-more': bioOpen = !bioOpen; render(); break;
      case 'play-at': player.playAt(+el.dataset.pos); break;
      default: return false;
    }
    return true;
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('#sheet') || e.target.closest('#fullnp') || e.target.closest('#npanel') || e.target.closest('#lyrfull')) {
      if (e.target.closest('a[href]') && !e.target.closest('[data-np]')) return; // los enlaces los maneja el enrutador
      if (actions(e)) { e.stopPropagation(); }
    }
    const sh = e.target.closest('[data-sh]');
    if (sh && e.target.closest('#sheet')) {
      const a = sh.dataset.sh;
      if (a === 'close') closeSheet();
      else if (a === 'pick-lrc' || a === 'pick-tr') { lrcTarget = a === 'pick-lrc' ? '#lyr-lrc' : '#lyr-tr'; $('#lrc-file').value = ''; $('#lrc-file').click(); }
      else if (a === 'system-lyrics') {
        systemLyrics = !systemLyrics; prefs.set('systemLyrics', systemLyrics);
        sh.setAttribute('aria-checked', systemLyrics);
        $('small', sh).textContent = systemLyrics ? 'Activada' : 'Desactivada';
        syncLyric();
      }
      else if (a === 'tr-open') translationSheet();
      else if (a === 'tr-share') { const c = cur(); closeSheet(); if (c) shareLink(`/track/${c.t.id}`, c.t.title); }
      else if (a === 'tr-local') lyricsSheet(true);
      else if (a === 'tr-select') {
        showTr = sh.dataset.lang === 'es' && hasTr(); prefs.set('lyrTr', showTr);
        closeSheet(); render(); refreshFullTranslation();
        if (lyrFullOpen()) $('.lf-translate', lyrfull)?.focus({ preventScroll: true });
      }
      else if (a === 'lyr-save') saveLyrics();
      else if (a === 'lyr-remove') removeLyrics();
      else if (a === 'q-up') player.moveUpNext(+sh.dataset.pos, -1);
      else if (a === 'q-down') player.moveUpNext(+sh.dataset.pos, 1);
      else if (a === 'q-del') player.removeUpNext(+sh.dataset.pos);
    }
  }, true);
  let lrcTarget = '#lyr-lrc';
  $('#lrc-file').addEventListener('change', async () => {
    const f = $('#lrc-file').files[0]; if (!f) return; const ta = $(lrcTarget); if (!ta) return;
    try { ta.value = (await f.text()).replace(/^\uFEFF/, ''); lyrInfo(); } catch { toast('No se pudo leer el archivo.'); }
  });
  sheet.addEventListener('input', lyrInfo);
  $('#np-panel-btn').addEventListener('click', () => setPanel(!(prefs.get('npPanel', false))));
  $('#npanel-close').addEventListener('click', () => setPanel(false));
  $('#np-queue-btn').addEventListener('click', () => { if (cur()) queueSheet(); });
  $('#np-lyrics-btn').addEventListener('click', (e) => { const c = cur(); if (c) void showLyrics(c.t.id, e.currentTarget); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (sheetOpen()) { closeSheet(); e.stopImmediatePropagation(); } else if (lyrFullOpen()) { closeLyrFull(true); e.stopImmediatePropagation(); }
  }, true);
  scroller.addEventListener('scroll', () => updateSticky(), { passive: true });
  addEventListener('resize', () => { clearTimeout(fitMarquee.t); fitMarquee.t = setTimeout(fitMarquee, 200); });

  // Deslizar hacia abajo (desde el inicio de la pantalla) cierra el reproductor.
  let ts = null;
  full.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || e.target.closest('input, .lyr-scroll, .rv-row, .ex-row, .dna-row') || scroller.scrollTop > 0) { ts = null; return; }
    ts = { y: e.touches[0].clientY, x: e.touches[0].clientX, t: Date.now(), drag: false };
  }, { passive: true });
  full.addEventListener('touchmove', (e) => {
    if (!ts) return; const dy = e.touches[0].clientY - ts.y, dx = e.touches[0].clientX - ts.x;
    if (!ts.drag) { if (dy > 10 && dy > Math.abs(dx) * 1.3) ts.drag = true; else if (dy < -4 || Math.abs(dx) > 14) { ts = null; return; } else return; }
    e.preventDefault(); full.style.transition = 'none'; full.style.transform = `translateY(${Math.max(0, dy) * 0.9}px)`;
  }, { passive: false });
  const endDrag = (e) => {
    if (!ts || !ts.drag) { ts = null; return; }
    const dy = (e.changedTouches?.[0]?.clientY ?? ts.y) - ts.y, v = dy / Math.max(1, Date.now() - ts.t); ts = null;
    full.style.transition = ''; full.style.transform = '';
    if (dy > 120 || v > 0.6) closeFull();
  };
  full.addEventListener('touchend', endDrag); full.addEventListener('touchcancel', endDrag);

  /* ---------- API ---------- */
  function syncLyricsButtons() {
    $('#np-lyrics-btn').disabled = !lyr?.synced;
  }
  async function onTrack() {
    showVideo = false; bioOpen = false; closeLyrFull();
    if (sheetKind === 'translate' || sheetKind === 'lyric-options') closeSheet();
    lyricsReady = loadLyr(); syncLyricsButtons(); syncLyric(true);
    await lyricsReady;
    syncLyricsButtons(); render(); setPanel(prefs.get('npPanel', false), false);
  }
  async function showLyrics(id, trigger) {
    if (cur()?.t.id !== id) return;
    await lyricsReady;
    if (cur()?.t.id !== id || !lyr) return;
    openLyrFull(trigger);
  }
  return {
    onTrack, showLyrics,
    onPlayer(type) {
      if (type === 'time') { syncLyric(); const f = player.state.dur ? player.state.cur / player.state.dur : 0; $$('.fs-prog i').forEach((i) => (i.style.width = (f * 100).toFixed(2) + '%')); return; }
      if (type === 'queue') { $$('[data-sec=next]').forEach((s) => { const n = document.createElement('div'); n.innerHTML = nextCard(); s.replaceWith(n.firstElementChild); }); if (sheetKind === 'queue') queueSheet(); }
    },
    render, lyrSet, openLyricsSheet: (tid) => lyricsSheet(false, tid), removeLyrics, closeSheet, setPanel, fitMarquee, updateSticky,
    syncMotionCovers,
    onOpen() { scroller.scrollTop = 0; syncMotionCovers(); requestAnimationFrame(() => { fitMarquee(); syncLyric(true); updateSticky(); }); },
    hasLyrics: () => !!lyr, lyrics: () => lyr,
    sheetOpen, lyrFullOpen, closeLyrFull,
  };
}
