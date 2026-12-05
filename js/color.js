// Color dominante de una portada, calculado en tiempo de ejecución con <canvas>.
const cache = new Map();

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0; const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}
function hslToRgb(h, s, l) {
  if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255));
}
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null;
  const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function derive([r, g, b]) {
  const [h, s] = rgbToHsl(r, g, b);
  const sat = Math.max(0.35, Math.min(0.85, s));
  return {
    base: [r, g, b].join(','),
    dark: hslToRgb(h, sat, 0.2).join(','),   // fondo del degradado y del mini reproductor
    mid: hslToRgb(h, sat, 0.3).join(','),
    hi: hslToRgb(h, Math.min(0.9, sat + 0.05), 0.45).join(','), // botón de atrás, detalles
  };
}
export function fallbackColor(seedText = '') {
  let x = 0; for (const c of seedText) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return derive(hslToRgb((x % 360) / 360, 0.6, 0.5));
}

export function dominantColor(src, hint) {
  if (cache.has(src)) return cache.get(src);
  const p = new Promise((resolve) => {
    const fb = () => resolve(derive(hexToRgb(hint) || hslToRgb(((src.length * 47) % 360) / 360, 0.6, 0.5)));
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const N = 32, c = document.createElement('canvas'); c.width = c.height = N;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, N, N);
        const d = ctx.getImageData(0, 0, N, N).data;
        let R = 0, G = 0, B = 0, W = 0, r0 = 0, g0 = 0, b0 = 0;
        for (let i = 0; i < d.length; i += 4) {
          const [r, g, b] = [d[i], d[i + 1], d[i + 2]]; r0 += r; g0 += g; b0 += b;
          const [, s, l] = rgbToHsl(r, g, b);
          const w = (s * s + 0.02) * (1 - Math.abs(2 * l - 1)) ** 1.5; // favorece colores vivos, ni muy claros ni muy oscuros
          R += r * w; G += g * w; B += b * w; W += w;
        }
        const n = d.length / 4;
        resolve(derive(W > 0.001 ? [R / W, G / W, B / W].map(Math.round) : [r0 / n, g0 / n, b0 / n].map(Math.round)));
      } catch { fb(); }
    };
    img.onerror = fb;
    img.src = src;
  });
  cache.set(src, p);
  return p;
}

export function applyTint(el, c) {
  el.style.setProperty('--tint-rgb', c.dark);
  el.style.setProperty('--tint-mid-rgb', c.mid);
  el.style.setProperty('--hi-rgb', c.hi);
}
export const DEFAULT_TINT = derive([88, 80, 140]);

// Devuelve una URL (blob) PNG de 512px de la portada para Media Session (iOS no acepta bien SVG).
const artCache = new Map();
export function artworkBlobUrl(src) {
  if (artCache.has(src)) return artCache.get(src);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 512;
        c.getContext('2d').drawImage(img, 0, 0, 512, 512);
        c.toBlob((b) => resolve(b ? URL.createObjectURL(b) : src), 'image/png');
      } catch { resolve(src); }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
  artCache.set(src, p);
  return p;
}

export function tintFromHex(hex) { return derive(hexToRgb(hex) || [88, 80, 140]); }
