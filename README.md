# Wavyn

Streaming de música de **Forge Records** hecho con HTML, CSS y JavaScript puro (sin frameworks ni paso de build).
Interfaz oscura estilo "reproductor moderno" con barra lateral, tarjetas, tabla de canciones y barra de reproducción;
en celular tiene barra de pestañas, mini reproductor flotante y pantalla completa de "Reproduciendo".

> La diferencia clave: **en la página de cada lanzamiento la portada va GRANDE detrás del título**, a todo lo ancho,
> con un degradado oscuro (teñido con el color dominante de la portada) para que el texto se lea. Si el lanzamiento
> tiene `coverVideo`, el video reemplaza a la imagen detrás del texto.

Marca original: nombre Wavyn, logo SVG propio, acento violeta `#a68bff`, fuente [Figtree](https://github.com/erikdkennedy/figtree) (SIL OFL, autoalojada)
e iconos en SVG (trazos de [Lucide](https://lucide.dev), licencia ISC/MIT, más play/pause dibujados a mano).

- Sitio: https://wavyn.vercel.app
- Repo: https://github.com/dereckdfx/Wavyn

## URLs

Cada lanzamiento tiene un **ID único de 22 caracteres alfanuméricos** (base62, generado con un generador aleatorio criptográfico):

| Ruta | Qué muestra |
| --- | --- |
| `/track/<id>` | Una canción: sencillos de una sola pista y también cada canción de un álbum (cada canción tiene su propio ID y página). |
| `/album/<id>` | Un álbum, EP o sencillo con varias canciones |
| `/artist/<id>` | Página del artista |
| `/playlist/<id>` | Una playlist de Wavyn (lista simple de canciones) |
| `/`, `/search`, `/library`, `/liked`, `/create` | Inicio, búsqueda, biblioteca, canciones que te gustan y crear |

Funciona al recargar y al compartir el enlace gracias a los `rewrites` de `vercel.json`. La navegación dentro de la app usa la
History API (sin recargar), así que **la música sigue sonando y la cola se conserva** al cambiar de página.

## Agregar un lanzamiento

1. Genera un ID (uno por lanzamiento, otro por cada canción y por artista nuevo):

   ```bash
   node scripts/new-id.js        # imprime 1 ID
   node scripts/new-id.js 5      # imprime 5 IDs
   ```

2. Agrega el lanzamiento en `data/releases.json` (arreglo `releases`):

   ```json
   {
     "id": "ID_DEL_LANZAMIENTO",
     "type": "album",
     "title": "Nombre",
     "artist": "Dereck DFX",
     "artistIds": ["ID_DEL_ARTISTA"],
     "year": 2026,
     "date": "2026-12-31",
     "label": "EP",
     "cover": "/assets/covers/ID_DEL_LANZAMIENTO.jpg",
     "coverVideo": "/assets/covers/ID_DEL_LANZAMIENTO.mp4",
     "tracks": [
       { "id": "ID_DE_LA_CANCION", "title": "Canción 1", "duration": 201, "audio": "/assets/audio/ID_DE_LA_CANCION.mp3" }
     ]
   }
   ```

   - `type`: `"track"` (un solo tema; el `id` de la canción debe ser **igual** al del lanzamiento, y se abre en `/track/<id>`) o `"album"` (álbum, EP o sencillo con varias canciones; se abre en `/album/<id>`).
   - `label`: opcional, `"EP"` para mostrar "EP" en lugar de "Álbum". `date` y `plays` también son opcionales.
   - `cover`: imagen cuadrada (JPG/PNG/WebP/SVG, ideal 1200×1200 o más). Se usa grande detrás del título.
   - `coverVideo`: opcional, MP4/WebM cuadrado o vertical (sin audio; se reproduce en bucle, mudo y en línea). Mientras carga, o si el usuario tiene "reducir movimiento", se ve la portada fija.
   - `audio`: ruta o URL del archivo (MP3/M4A/WAV). Si está vacío, la app muestra el aviso **"Audio pendiente"** en lugar de reproducir.

   Campos opcionales extra (todos dirigidos por datos, ver `data/releases.json`):

   - `shortTitle`: título corto para la barra fija al hacer scroll y la pantalla "Reproduciendo".
   - `coverSmall`: versión pequeña de la portada (p. ej. 300 px) para filas, miniaturas y mini reproductor. `cover` puede ser WebP de 640 px.
   - `accent`: color hex que reemplaza el acento (botón de reproducir, ✓, texto de la canción sonando) solo en esa página y en el reproductor mientras suena.
   - `video`: en una canción, `true` si tiene video (muestra "▶ Video disponible" en la fila y en el reproductor del dispositivo).
   - `relatedVideos`: arreglo de tarjetas 16:9 ("Videos musicales relacionados"): `title`, `artist`, `artistId`, `date`, `duration`, `poster` y `video` (URL; si está vacío la tarjeta solo muestra el póster, si existe se reproduce al tocarla).
   - `alsoLike`: IDs de `playlists` para la sección "También te podría gustar".
   - `copyright` y `phonographic`: las líneas legales (© y ℗) al final de la página.

   Las playlists viven en `playlists` (`id`, `title`, `desc` de 2 líneas, `cover`, `tracks`: IDs de canciones) y se abren en `/playlist/<id>`.

3. Copia los archivos a `assets/covers/` y `assets/audio/` (o usa URLs completas, p. ej. Cloudinary).
4. Revisa que todo esté bien y publica:

   ```bash
   node scripts/check.js         # valida IDs (22 caracteres, únicos) y que existan los archivos
   git add -A && git commit -m "Nuevo lanzamiento" && git push origin main
   ```

   Vercel publica solo al hacer push a `main`.

Para agregar un artista nuevo, añádelo a `artists` (`id`, `name`, `bio`, `colors`: dos colores hex para su degradado).

## Reproductor

- Reproducir/pausar, anterior/siguiente (si pasaron más de 3 s, "anterior" reinicia la canción), barra de progreso con búsqueda, volumen y silencio, aleatorio y repetir (todo / una).
- Cola y reproducción continúan entre páginas. Menú "⋯" por canción: guardar, agregar a la cola, ir al lanzamiento/artista, copiar enlace.
- **Media Session API**: título, artistas (todos, unidos por coma), álbum y portada en seis tamaños (96, 128, 192, 256, 384 y 512 px, generados con `<canvas>` a partir de la portada) en la pantalla de bloqueo y en audífonos. Acciones: play, pause, anterior, siguiente, `seekto`, `seekbackward`, `seekforward` y `setPositionState` (barra de progreso del sistema).
- **Video disponible**: Media Session no tiene un campo para "hay video", así que en las canciones con `video: true` el campo *álbum* termina en "· ▶ Video disponible".
- **Portada animada**: si el lanzamiento define `coverVideo`, se reproduce mudo y en bucle en la cabecera de la página y en la pantalla completa "Reproduciendo". **Limitación del sistema: la pantalla de bloqueo solo acepta imágenes estáticas** (iOS y Android ignoran el video en `artwork`), así que allí se usa siempre la portada fija como alternativa.
- **Cómo cargar tu audio y tu letra en el iPhone**: abre Wavyn en Safari → entra a la canción → ⋯ → *Cargar audio desde tu dispositivo* (elige un .m4a o .mp3 desde Archivos) → abre Reproduciendo → *Agregar letra* → pega el LRC o elige el .lrc. Si quieres que funcione como app, usa Compartir → *Agregar a pantalla de inicio*.
- **Cargar audio desde tu dispositivo**: si una canción está en "Audio pendiente", el menú "⋯" y el aviso ofrecen *Cargar audio desde tu dispositivo* (selector de archivos: FLAC, M4A, MP3…). El archivo se guarda **solo en ese navegador** (IndexedDB, por ID de canción) y se reproduce desde un `blob:`; no se sube a ningún servidor ni al repositorio. También hay *Quitar audio local*. Media Session funciona igual. Safari de iPhone puede no reproducir FLAC: si falla, la app sugiere usar M4A o MP3.
- **Guardar**: el + de un álbum y de cada canción se vuelve ✓ (con el acento del lanzamiento), se recuerda en el navegador y llena *Tu biblioteca* (álbumes guardados) y *Canciones que te gustan* (`/liked`).
- **Descargar**: baja el archivo de audio si ya existe; si el audio está pendiente, solo lo marca para descargar (insignia ↓ junto a la canción).
- Los guardados, el volumen, el aleatorio y el repetir se recuerdan en el navegador (`localStorage`).
- El color dominante de cada portada se calcula en el navegador con `<canvas>` y tiñe el degradado, el mini reproductor y la pantalla "Reproduciendo".

## Reproduciendo (pantalla completa en móvil, panel en escritorio)

Tocar el mini reproductor abre la pantalla **Reproduciendo**; deslizar hacia abajo (o la flecha ⌄) la cierra. En escritorio, el botón de panel (▯) de la barra inferior abre un panel equivalente a la derecha. Todo está en `js/np.js`, con el fondo teñido del color de la portada.

De arriba abajo: barra fija al hacer scroll (título, artistas, ✓, play/pausa y línea de progreso) · "Cambiar a video" (si la canción tiene `video`) · título con marquesina · barra de progreso con tiempo transcurrido/restante · controles · **Letra** · **ADN de la canción** · **Acerca de la canción** · **Créditos** · **Videos relacionados** · **Descubre más** · **Explorar** · **Acerca del artista** · **A continuación** (con "Abrir cola": reordenar y quitar). El orden está en la constante `ORDER` de `js/np.js`.

### Letra sincronizada (LRC) — Wavyn no incluye ninguna letra
- Cada persona agrega la suya: **Agregar letra** (en la tarjeta vacía o en el menú ⋯ de la canción). Se pega texto en formato LRC (`[mm:ss.xx] texto`, también `[mm:ss]`, varias marcas por línea y `[offset:±ms]`; las líneas vacías son pausas) o se elige un archivo `.lrc`. Opcionalmente una **traducción** (otro LRC). Se guarda **solo en ese navegador** (IndexedDB, por ID de canción) y no se sube a ningún lado. **Quitar letra** la borra.
- La línea actual se resalta y la tarjeta se desplaza sola; tocar una línea salta a ese momento; el botón de traducción muestra/oculta la segunda línea; el de expandir abre la letra a pantalla completa. La línea actual también se ve bajo la portada.
- Para canciones propias (de Dereck) el catálogo puede traer su letra: campos `lyrics` y `lyricsTranslation` de la canción, con el texto LRC o una ruta (`/assets/lyrics/id.lrc`). **No pongas letras de terceros en el repositorio.**

### Datos de las tarjetas (en `data/releases.json`)
- Canción (`tracks[]`): `about` (lista de `{ text, source }`; `*texto*` resalta nombres), `credits` (`{ artistId, name, roles[] }`), `relatedVideos` (`{ id, title, artist, duration, poster, video }`), `video` y `videoUrl` (para "Cambiar a video").
- Lanzamiento: `explore` (IDs de `playlists` para "Explorar"; su `art` es la imagen vertical).
- Artista: `bio` y `discover` (`{ id, title, kind, source, thumb }`).
- **Seguir**: se guarda en el navegador y los artistas seguidos aparecen en *Tu biblioteca*. El botón + de "Descubre más" también se recuerda.
- Wavyn no inventa cifras (oyentes, rankings): solo muestra datos propios, como cuántas canciones hay en Wavyn.

## Desarrollo local

```bash
node scripts/serve.js      # http://localhost:3000, con los mismos rewrites que Vercel
```

No hay dependencias: solo Node 18+ para los scripts.

## Estructura

```
index.html            estructura de la app (una sola página)
css/app.css           estilos (escritorio + móvil)
js/app.js             enrutador, vistas e interfaz del reproductor
js/player.js          HTML5 Audio, cola, aleatorio/repetir, Media Session
js/localaudio.js      audio local del usuario (IndexedDB + blob:)
js/np.js              pantalla Reproduciendo / panel de escritorio (tarjetas, hojas)
js/lyrics.js          lector de LRC y letras locales (IndexedDB)
js/color.js           color dominante de la portada (canvas)
js/icons.js, store.js iconos SVG y almacenamiento local
data/releases.json    catálogo: artistas y lanzamientos
assets/               logo, fuentes, portadas de ejemplo
scripts/              new-id.js, check.js, serve.js
vercel.json           rewrites de /track /album /artist /playlist y cabeceras
```

## Contenido de ejemplo

- **The Idol Episode 4** es la maqueta de diseño para igualar la interfaz de una referencia móvil (tipografía Figtree, portada centrada con degradado del color dominante, fila de acciones, barra fija, mini reproductor, videos relacionados, playlists y créditos). **La portada pertenece a HBO / Republic Records** y se usa solo como maqueta; para reemplazarla cambia `cover` y `coverSmall` en `data/releases.json`. No incluye audio: se prueba con *Cargar audio desde tu dispositivo*.
- Las 3 playlists (Esto es The Weeknd, Madrugada, Sesiones Forge) y los otros 3 lanzamientos son originales de Wavyn, con portadas generadas, sin audio y con cifras inventadas (`"placeholder": true`).
  Reemplázalos con el material real de Dereck DFX / Forge Records.

> No subas audio comercial al repositorio: `assets/audio/` es para material propio.
