// The LED boards' display faces: SIL OFL fonts from Google Fonts, downloaded
// by tools/football3d/fetch_led_fonts.mjs into public/football/ and served by
// slk-server (web.rs FOOTBALL). They are registered under "LED <name>" so
// they never collide with the app's own faces. The canvases in ledart.js draw
// with them once loadLedFonts() resolves; until then the fallbacks stand in.

// name -> [style, weight, fallback]
export const FACES = {
  kanit: ['italic', '900', 'Impact, sans-serif'],
  orbitron: ['normal', '900', 'monospace'],
  doto: ['normal', '900', 'monospace'],
  teko: ['normal', '600', '"Arial Narrow", sans-serif'],
  bungee: ['normal', '400', 'Impact, sans-serif'],
  glitch: ['normal', '400', 'Impact, sans-serif'],
  monoton: ['normal', '400', 'sans-serif'],
  audiowide: ['normal', '400', 'sans-serif'],
  michroma: ['normal', '400', 'sans-serif'],
  cinzel: ['normal', '900', 'serif'],
  righteous: ['normal', '400', 'sans-serif'],
  racing: ['normal', '400', 'Impact, sans-serif'],
  stencil: ['normal', '400', 'Impact, sans-serif'],
  rubikmono: ['normal', '400', 'sans-serif'],
  syncopate: ['normal', '700', 'sans-serif'],
  pacifico: ['normal', '400', 'cursive'],
};

/** A canvas font string for a face at a pixel size. */
export function face(name, px) {
  const [style, weight, fallback] = FACES[name] || FACES.teko;
  return `${style} ${weight} ${Math.round(px)}px "LED ${name}", ${fallback}`;
}

let loading = null;
/** Registers every face (once). Resolves when all have loaded or failed; never rejects. */
export function loadLedFonts(base = '/football/') {
  if (loading) return loading;
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return (loading = Promise.resolve(false));
  loading = Promise.all(Object.entries(FACES).map(([name, [style, weight]]) => {
    const f = new FontFace(`LED ${name}`, `url(${base}led_${name}.woff2)`, { style, weight });
    return f.load().then((ok) => { document.fonts.add(ok); return true; }).catch(() => false);
  })).then((r) => r.every(Boolean));
  return loading;
}
