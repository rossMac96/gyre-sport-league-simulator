// The LED boards' art, shared by both 3D grounds: canvases the shaders sample
// (./glsl.js). None of it is a finished picture. Each canvas holds masks and
// type, and the shader colours, lights and moves them, so one sponsor cell
// can be a chrome plate, a neon sign or a split-flap board. Each ground has
// its own sponsor list (football3d/stage/ledart.js, cricket3d/stage/led.js).
//
// - Sponsor masks (sponsorAtlas): per sponsor, two 1024 x 128 frames (8:1).
//   R is the fill, G the mark alone, B a blurred fill (glow, bevel, neon
//   tube). Frame 0 is the lockup (mark and wordmark in the sponsor's own
//   face), frame 1 the tagline.
// - Glyph sheet (glyphSheet): four sets of capitals, digits and punctuation
//   (Kanit black italic, Orbitron, Bungee, Rubik Glitch), one 128 x 128 cell
//   each with its advance, for kinetic type the shader sets letter by letter.
// - Words (wordsAtlas): rows of set text (names, captions), redrawn when the
//   show's words change; each row's inked width is measured for layout.
// - Crests (crestAtlas): both clubs' crests side by side.
//
// Masks are linear data (no colour space). Every canvas redraws when the
// display faces (./fonts.js) have loaded.
import * as T from 'three';
import { face } from './fonts.js';

// Motion identities (glsl.js KIT_STUDIO spot()): how a sponsor's spot moves.
export const IDENTITY = { glint: 0, slam: 1, hex: 2, chrome: 3, particles: 4, flap: 5, neon: 6, streaks: 7 };


const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const dataTexture = (c) => {
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.magFilter = T.LinearFilter;
  return t;
};

/** Draw a white layer, optionally blurred, then add it into one channel of g at (0, y). */
function channel(g, w, h, y, rgb, draw, blur = 0) {
  const a = canvasOf(w, h), ag = a.getContext('2d');
  ag.fillStyle = '#ffffff'; ag.strokeStyle = '#ffffff';
  draw(ag);
  let src = a;
  if (blur) {
    const b = canvasOf(w, h), bg = b.getContext('2d');
    // A wide soft halo plus a tight one: the shader reads both a glow and a bevel slope from it.
    bg.filter = `blur(${blur}px)`; bg.drawImage(a, 0, 0);
    bg.globalCompositeOperation = 'lighter';
    bg.filter = `blur(${blur * 0.35}px)`; bg.globalAlpha = 0.6; bg.drawImage(a, 0, 0);
    src = b;
  }
  const t = canvasOf(w, h), tg = t.getContext('2d');
  tg.drawImage(src, 0, 0);
  tg.globalCompositeOperation = 'source-in'; tg.fillStyle = rgb; tg.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter'; g.drawImage(t, 0, y); g.globalCompositeOperation = 'source-over';
}

/** Fit text to a box: the font size at which it spans at most maxW. */
export function fitted(g, text, font, px, maxW) {
  g.font = face(font, px);
  const w = g.measureText(text).width;
  return w > maxW ? px * (maxW / w) : px;
}

// ---- sponsor masks ----------------------------------------------------------------------------------
/** A sponsor's mark, drawn in the current fill at centre (cx, cy), radius r. */
export function drawIcon(g, kind, cx, cy, r, letter) {
  g.save();
  g.translate(cx, cy);
  const P = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x * r, y * r) : g.moveTo(x * r, y * r))); g.closePath(); g.fill(); };
  const ring = (ro, ri) => { g.beginPath(); g.arc(0, 0, ro * r, 0, Math.PI * 2); g.arc(0, 0, ri * r, 0, Math.PI * 2, true); g.fill(); };
  g.lineCap = 'round'; g.lineJoin = 'round';
  const knock = (px) => { g.globalCompositeOperation = 'destination-out'; g.font = face('kanit', px); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(letter, 0, 0.06 * r); };
  switch (kind) {
    case 'shield': {
      g.beginPath(); g.moveTo(-0.8 * r, -0.9 * r); g.lineTo(0.8 * r, -0.9 * r); g.lineTo(0.8 * r, 0.1 * r);
      g.quadraticCurveTo(0.7 * r, 0.75 * r, 0, r); g.quadraticCurveTo(-0.7 * r, 0.75 * r, -0.8 * r, 0.1 * r); g.closePath(); g.fill();
      knock(r * 1.1);
      break;
    }
    case 'wind': {
      g.lineWidth = r * 0.22;
      for (const [y, l] of [[-0.45, 1.5], [0, 1.9], [0.45, 1.2]]) {
        g.beginPath(); g.moveTo(-0.95 * r, y * r); g.lineTo((l - 1.1) * r, y * r);
        g.arc((l - 1.1) * r, (y - 0.22) * r, 0.22 * r, Math.PI / 2, -Math.PI / 2, true); g.stroke();
      }
      break;
    }
    case 'bolt': P([[0.2, -1], [-0.65, 0.12], [-0.05, 0.12], [-0.25, 1], [0.65, -0.18], [0.05, -0.18], [0.3, -1]]); break;
    case 'bird': P([[-1, 0.15], [-0.2, -0.05], [0.25, -0.85], [0.1, -0.05], [1, -0.3], [0.2, 0.25], [-0.35, 0.35]]); break;
    case 'orbit': {
      g.beginPath(); g.arc(0, 0, 0.55 * r, 0, Math.PI * 2); g.fill();
      g.lineWidth = r * 0.14;
      g.beginPath(); g.ellipse(0, 0, 1.0 * r, 0.34 * r, -0.45, 0, Math.PI * 2); g.stroke();
      break;
    }
    case 'chevron': P([[-0.95, -0.85], [-0.15, -0.85], [0.75, 0], [-0.15, 0.85], [-0.95, 0.85], [-0.05, 0]]); break;
    case 'sun': {
      g.beginPath(); g.arc(0, 0.2 * r, 0.52 * r, Math.PI, 0); g.closePath(); g.fill();
      g.fillRect(-r, 0.3 * r, 2 * r, 0.16 * r);
      for (let k = 0; k < 7; k++) { const a = Math.PI + (k / 6) * Math.PI; g.save(); g.rotate(a); g.fillRect(0.66 * r, -0.07 * r, 0.34 * r, 0.14 * r); g.restore(); }
      break;
    }
    case 'tyre': {
      ring(1, 0.58); ring(0.36, 0.18);
      g.globalCompositeOperation = 'destination-out';
      for (let k = 0; k < 12; k++) { g.save(); g.rotate((k / 12) * Math.PI * 2); g.fillRect(0.82 * r, -0.07 * r, 0.22 * r, 0.14 * r); g.restore(); }
      break;
    }
    case 'cloud': {
      g.beginPath(); g.arc(-0.42 * r, 0.12 * r, 0.42 * r, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(0.08 * r, -0.2 * r, 0.56 * r, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(0.55 * r, 0.16 * r, 0.4 * r, 0, Math.PI * 2); g.fill();
      g.fillRect(-0.42 * r, 0.12 * r, 0.97 * r, 0.44 * r);
      break;
    }
    case 'prism': {
      P([[0, -0.95], [0.95, 0.75], [-0.95, 0.75]]);
      g.globalCompositeOperation = 'destination-out'; P([[0, -0.35], [0.45, 0.45], [-0.45, 0.45]]);
      break;
    }
    case 'watch': {
      ring(1, 0.8);
      g.fillRect(-0.06 * r, -0.62 * r, 0.12 * r, 0.66 * r);
      g.save(); g.rotate(2.1); g.fillRect(-0.05 * r, 0, 0.1 * r, 0.5 * r); g.restore();
      for (let k = 0; k < 12; k++) { g.save(); g.rotate((k / 12) * Math.PI * 2); g.fillRect(-0.03 * r, -0.72 * r, 0.06 * r, 0.12 * r); g.restore(); }
      break;
    }
    case 'waves': {
      g.lineWidth = r * 0.2;
      for (const y of [-0.5, 0, 0.5]) { g.beginPath(); for (let i = 0; i <= 40; i++) { const x = -1 + i / 20, yy = y + 0.18 * Math.sin(x * 5); i ? g.lineTo(x * r, yy * r) : g.moveTo(x * r, yy * r); } g.stroke(); }
      break;
    }
    case 'plane': {
      P([[-1, 0.12], [0.85, -0.12], [1.05, -0.04], [0.85, 0.08], [-1, 0.22]]);
      P([[-0.05, 0], [-0.45, -0.75], [-0.2, -0.75], [0.4, -0.05]]);
      P([[-0.05, 0.18], [-0.4, 0.9], [-0.15, 0.9], [0.4, 0.14]]);
      P([[-0.95, 0.12], [-1.15, -0.35], [-0.95, -0.35], [-0.7, 0.1]]);
      break;
    }
    case 'bridge': {
      g.lineWidth = r * 0.16;
      g.beginPath(); g.arc(0, 0.75 * r, r, Math.PI, 0); g.stroke();
      g.fillRect(-1.1 * r, 0.7 * r, 2.2 * r, 0.18 * r);
      g.lineWidth = r * 0.08;
      for (let i = -3; i <= 3; i++) { const x = i * 0.28; const y = 0.75 - Math.sqrt(Math.max(0, 1 - x * x)); g.beginPath(); g.moveTo(x * r, y * r); g.lineTo(x * r, 0.75 * r); g.stroke(); }
      break;
    }
    case 'ball': {
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.lineWidth = r * 0.09;
      for (const o of [-1, 1]) { g.beginPath(); g.arc(o * 0.25 * r, 0, 0.92 * r, -1.1, 1.1); g.stroke(); }
      break;
    }
    case 'columns': {
      P([[-1, -0.42], [0, -1], [1, -0.42]]);
      for (let i = -3; i <= 3; i += 2) g.fillRect((i * 0.25 - 0.09) * r, -0.3 * r, 0.18 * r, 0.95 * r);
      g.fillRect(-1.05 * r, 0.72 * r, 2.1 * r, 0.2 * r);
      break;
    }
    case 'play': {
      ring(1, 0.8);
      P([[-0.28, -0.48], [0.55, 0], [-0.28, 0.48]]);
      break;
    }
    case 'pint': {
      P([[-0.55, -0.9], [0.55, -0.9], [0.42, 0.95], [-0.42, 0.95]]);
      g.globalCompositeOperation = 'destination-out';
      g.fillRect(-0.6 * r, -0.6 * r, 1.2 * r, 0.1 * r);
      break;
    }
    case 'ferry': {
      P([[-1.05, 0.15], [1.05, 0.15], [0.8, 0.62], [-0.85, 0.62]]);
      g.fillRect(-0.62 * r, -0.3 * r, 0.95 * r, 0.45 * r);
      g.fillRect(-0.12 * r, -0.66 * r, 0.24 * r, 0.36 * r);
      g.lineWidth = r * 0.1;
      g.beginPath(); for (let i = 0; i <= 40; i++) { const x = -1.1 + i * 0.055, y = 0.86 + 0.07 * Math.sin(i * 0.9); i ? g.lineTo(x * r, y * r) : g.moveTo(x * r, y * r); } g.stroke();
      break;
    }
    case 'wave': {
      g.lineWidth = r * 0.18;
      for (const y of [-0.45, 0, 0.45]) { g.beginPath(); for (let i = 0; i <= 40; i++) { const x = -1 + i / 20, yy = y + 0.16 * Math.sin(x * 6 + y * 4); i ? g.lineTo(x * r, yy * r) : g.moveTo(x * r, yy * r); } g.stroke(); }
      break;
    }
    default: {
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      knock(r * 1.2);
    }
  }
  g.restore();
}

export const SPONSOR_CELL = [1024, 128];

/**
 * The sponsor mask atlas: a ground's sponsors x 2 frames, each 1024 x 128,
 * stacked top to bottom (row = sponsor * 2 + frame). Each sponsor is
 * { word, icon, mark, font, tag }. Returns { texture, redraw() }.
 */
export function sponsorAtlas(SPONSORS) {
  const [W, H] = SPONSOR_CELL;
  const c = canvasOf(W, H * SPONSORS.length * 2);
  const tex = dataTexture(c);
  const redraw = () => {
    const g = c.getContext('2d');
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000000'; g.fillRect(0, 0, c.width, c.height);
    const m = canvasOf(8, 8).getContext('2d');
    SPONSORS.forEach((s, i) => {
      const y0 = i * 2 * H;
      // The lockup: the mark, then the wordmark in the sponsor's face, centred as a unit.
      const px = fitted(m, s.word, s.font, H * 0.78, W - H * 1.5);
      m.font = face(s.font, px);
      const ww = m.measureText(s.word).width;
      const x0 = (W - (H * 1.12 + ww)) / 2;
      const word = (gg) => { gg.font = face(s.font, px); gg.textBaseline = 'middle'; gg.textAlign = 'left'; gg.fillText(s.word, x0 + H * 1.12, H * 0.54); };
      const mark = (gg) => drawIcon(gg, s.icon, x0 + H * 0.46, H * 0.5, H * 0.4, s.mark);
      const lockup = (gg) => { mark(gg); word(gg); };
      channel(g, W, H, y0, '#ff0000', lockup);
      channel(g, W, H, y0, '#00ff00', mark);
      channel(g, W, H, y0, '#0000ff', lockup, 9);
      // The tagline, in the condensed caption face.
      const tpx = fitted(m, s.tag, 'teko', H * 0.8, W - 80);
      const tag = (gg) => { gg.font = face('teko', tpx); gg.textBaseline = 'middle'; gg.textAlign = 'center'; gg.fillText(s.tag, W / 2, H * 0.56); };
      channel(g, W, H, y0 + H, '#ff0000', tag);
      channel(g, W, H, y0 + H, '#0000ff', tag, 8);
    });
    tex.needsUpdate = true;
  };
  redraw();
  return { texture: tex, canvas: c, redraw, cell: SPONSOR_CELL, count: SPONSORS.length };
}

// ---- glyph sheet -------------------------------------------------------------------------------------
export const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-+:'!?.#/& ";
// The kinetic sets, in sheet order: 0 hero, 1 numbers, 2 signage, 3 glitch.
export const GLYPH_SETS = ['kanit', 'orbitron', 'bungee', 'glitch'];
export const GLYPH_CELL = 128;
export const GLYPH_COLS = 8;
export const GLYPH_ROWS_PER_SET = Math.ceil(GLYPHS.length / GLYPH_COLS);

/**
 * The glyph sheet: every set's glyphs in 128 x 128 cells, 8 across, sets
 * stacked. R is the fill, B a blur (glow, extrude). adv[set][i] is the advance
 * in cell heights. codes(text) maps a string to glyph indices.
 */
export function glyphSheet() {
  const S = GLYPH_CELL;
  const rowsPer = GLYPH_ROWS_PER_SET;
  const c = canvasOf(S * GLYPH_COLS, S * rowsPer * GLYPH_SETS.length);
  const tex = dataTexture(c);
  const adv = GLYPH_SETS.map(() => new Float32Array(GLYPHS.length));
  const redraw = () => {
    const g = c.getContext('2d');
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    const draw = (gg) => {
      GLYPH_SETS.forEach((set, si) => {
        gg.font = face(set, S * 0.8);
        gg.textBaseline = 'alphabetic'; gg.textAlign = 'center';
        for (let i = 0; i < GLYPHS.length; i++) {
          const ch = GLYPHS[i];
          const x = (i % GLYPH_COLS) * S, y = (si * rowsPer + Math.floor(i / GLYPH_COLS)) * S;
          const w = ch === ' ' ? S * 0.26 : gg.measureText(ch).width;
          adv[si][i] = Math.min(S - 6, w) / S;
          if (ch !== ' ') gg.fillText(ch, x + S / 2, y + S * 0.82, S - 6);
        }
      });
    };
    channel(g, c.width, c.height, 0, '#ff0000', draw);
    channel(g, c.width, c.height, 0, '#0000ff', draw, 8);
    tex.needsUpdate = true;
  };
  redraw();
  const index = new Map([...GLYPHS].map((ch, i) => [ch, i]));
  const codes = (text) => [...String(text).toUpperCase()].map((ch) => index.get(ch) ?? index.get(' '));
  return { texture: tex, canvas: c, adv, redraw, codes, width: (text, set = 0) => codes(text).reduce((a, k) => a + adv[set][k], 0) };
}

// ---- words -------------------------------------------------------------------------------------------
export const WORD_ROWS = 10;
export const WORD_ROW = [2048, 128];

/**
 * Rows of set text for the show: draw(rows) takes up to WORD_ROWS entries of
 * { text, font } (a ledfonts.js face) and returns each row's inked width in
 * row heights. Redraws only when the text changes.
 */
export function wordsAtlas() {
  const [W, H] = WORD_ROW;
  const c = canvasOf(W, H * WORD_ROWS);
  const tex = dataTexture(c);
  const widths = new Float32Array(WORD_ROWS);
  let key = '', last = [];
  const draw = (rows) => {
    const k = JSON.stringify(rows);
    if (k === key) return widths;
    key = k; last = rows;
    const g = c.getContext('2d');
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    widths.fill(0);
    const m = canvasOf(8, 8).getContext('2d');
    const set = rows.slice(0, WORD_ROWS).map((r) => {
      if (!r?.text) return null;
      const text = r.font === 'pacifico' ? String(r.text) : String(r.text).toUpperCase();
      const px = fitted(m, text, r.font || 'teko', H * (r.font === 'teko' || !r.font ? 0.98 : 0.74), W - 24);
      m.font = face(r.font || 'teko', px);
      return { text, px, font: r.font || 'teko', w: m.measureText(text).width };
    });
    set.forEach((r, i) => { if (r) widths[i] = (r.w + 24) / H; });
    const draw = (gg) => set.forEach((r, i) => {
      if (!r) return;
      gg.font = face(r.font, r.px); gg.textBaseline = 'middle'; gg.textAlign = 'left';
      gg.fillText(r.text, 12, i * H + H * 0.54);
    });
    channel(g, W, H * WORD_ROWS, 0, '#ff0000', draw);
    channel(g, W, H * WORD_ROWS, 0, '#0000ff', draw, 7);
    tex.needsUpdate = true;
    return widths;
  };
  return { texture: tex, canvas: c, draw, widths, rows: WORD_ROWS, redraw: () => { key = ''; if (last.length) draw(last); } };
}

// ---- distance fields ---------------------------------------------------------------------------------
/** 1D squared distance transform (Felzenszwalb and Huttenlocher) of f into d, n samples. */
function edt1(f, d, v, z, n) {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
/** Squared distance to the nearest set pixel, for a w x h grid of flags. */
function edt2(inside, w, h) {
  const INF = 1e20, n = Math.max(w, h);
  const grid = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) grid[i] = inside[i] ? 0 : INF;
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    edt1(f, d, v, z, h);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    edt1(f, d, v, z, w);
    for (let x = 0; x < w; x++) grid[y * w + x] = d[x];
  }
  return grid;
}
export const SDF_SPREAD = 20;   // pixels of the source canvas either side of the edge
/**
 * A signed distance field of one channel of a mask canvas (the ink over 50%):
 * R = 0.5 at the edge, 1 SDF_SPREAD pixels inside, 0 as far outside. Linear
 * data, mipmapped. The shader reads distance = (0.5 - r) * 2 * SDF_SPREAD px.
 */
export function sdfTexture(canvas, channel = 0) {
  const w = canvas.width, h = canvas.height;
  const src = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const cov = new Float32Array(w * h), inside = new Uint8Array(w * h), outside = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { cov[i] = src[i * 4 + channel] / 255; inside[i] = cov[i] >= 0.5 ? 1 : 0; outside[i] = 1 - inside[i]; }
  const dIn = edt2(inside, w, h), dOut = edt2(outside, w, h);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    // Signed: positive outside. The anti-aliased coverage moves the edge by less than a pixel.
    const sd = inside[i] ? -(Math.sqrt(dOut[i]) - 0.5) - (cov[i] - 0.5) : Math.sqrt(dIn[i]) - 0.5 - (cov[i] - 0.5);
    out[i] = Math.max(0, Math.min(255, Math.round((0.5 - sd / (2 * SDF_SPREAD)) * 255)));
  }
  // Canvas rows run top down; the texture is not flipped, so row 0 is v = 0: the shader flips v the same way as the masks.
  const flipped = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) flipped.set(out.subarray(y * w, (y + 1) * w), (h - 1 - y) * w);
  const t = new T.DataTexture(flipped, w, h, T.RedFormat, T.UnsignedByteType);
  t.colorSpace = T.NoColorSpace;
  t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// ---- crests ------------------------------------------------------------------------------------------
/** Both crests, 256 x 256 each, home left. Colour, not masks: they are shown as they are. */
export function crestAtlas(teams) {
  const c = canvasOf(512, 256);
  const g = c.getContext('2d');
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter;
  const redraw = () => {
    g.clearRect(0, 0, 512, 256);
    [0, 1].forEach((side) => {
      const t = teams?.[side] || {};
      const k = t.kit || { jersey: side ? '#f2e8cf' : '#df423f', trim: '#ffffff', ink: '#ffffff' };
      g.save(); g.translate(side * 256 + 128, 128);
      const shield = () => { g.beginPath(); g.moveTo(-96, -108); g.lineTo(96, -108); g.lineTo(96, 10); g.quadraticCurveTo(86, 86, 0, 118); g.quadraticCurveTo(-86, 86, -96, 10); g.closePath(); };
      shield(); g.fillStyle = k.trim; g.fill();
      g.scale(0.86, 0.86); shield(); g.fillStyle = k.jersey; g.fill();
      g.save(); shield(); g.clip();
      g.fillStyle = k.trim; g.globalAlpha = 0.5; g.fillRect(-120, -34, 240, 26); g.globalAlpha = 1;
      g.restore();
      g.fillStyle = k.ink; g.font = face('kanit', 128); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(t.short || t.name || '?').slice(0, 1), 0, 16);
      g.restore();
    });
    tex.needsUpdate = true;
  };
  redraw();
  return { texture: tex, canvas: c, redraw };
}
