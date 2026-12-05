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
- **Media Session API**: controles y portada en la pantalla de bloqueo del celular y en audífonos.
- **Guardar**: el + de un álbum y de cada canción se vuelve ✓ (acento violeta), se recuerda en el navegador y llena *Tu biblioteca* (álbumes guardados) y *Canciones que te gustan* (`/liked`).
- **Descargar**: baja el archivo de audio si ya existe; si el audio está pendiente, solo lo marca para descargar (insignia ↓ junto a la canción).
- Los guardados, el volumen, el aleatorio y el repetir se recuerdan en el navegador (`localStorage`).
- El color dominante de cada portada se calcula en el navegador con `<canvas>` y tiñe el degradado, el mini reproductor y la pantalla "Reproduciendo".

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
js/color.js           color dominante de la portada (canvas)
js/icons.js, store.js iconos SVG y almacenamiento local
data/releases.json    catálogo: artistas y lanzamientos
assets/               logo, fuentes, portadas de ejemplo
scripts/              new-id.js, check.js, serve.js
vercel.json           rewrites de /track /album /artist y cabeceras
```

## Contenido de ejemplo

El primer lanzamiento es una **maqueta de diseño** (para comparar la interfaz con una referencia): usa nombres de ejemplo, una portada generada (sin imágenes ni audio de terceros) y sin audio. Se reemplaza editando `data/releases.json` y `assets/covers/`.


Los 3 lanzamientos incluidos (portadas generadas con degradados, sin audio, cifras de reproducciones inventadas) son marcadores de posición con `"placeholder": true`.
Reemplázalos con el material real de Dereck DFX / Forge Records.
