// Shared GLSL for the LED boards of both 3D grounds (football3d, cricket3d).
// Chunks, composed by each sport's own shader in this order: kitDefines,
// KIT_UNIFORMS, KIT_TOOLS, KIT_SAMPLERS, KIT_STUDIO, KIT_PARADE, KIT_FX,
// KIT_HERO3D. They draw with the masks, glyph sheets, words and distance
// fields of ./art.js.
//
// - KIT_STUDIO: a sponsor's spot as a lit 3D studio. The lockup is a solid,
//   its distance field extruded and bevelled, on a mirror floor, in front of
//   a wall carrying the sponsor's own motion; eight motion identities.
// - KIT_PARADE: sponsor objects travelling along a lane (tyre, plane, ball).
// - KIT_HERO3D: the kinetic line (uKin) as solids thrown out of the lens.
// - KIT_FX: fire and confetti.
//
// Every division, pow and log is guarded: Metal evaluates untaken branches,
// and one NaN blacks the frame through the bloom.

/** The defines every chunk needs. */
export function kitDefines({ sponsors, glyphs, glyphRowsPerSet, glyphSets, wordRows, spread }) {
  return `#define PI 3.14159265
#define NSPON ${sponsors}
#define NGLYPH ${glyphs}
#define GROWS ${glyphRowsPerSet}.0
#define GSETS ${glyphSets}.0
#define WROWS ${wordRows}.0
#define SPREAD ${spread}.0
`;
}

export const KIT_UNIFORMS = /* glsl */`
uniform sampler2D tSpon, tGlyph, tWords, tCrest, tSponSdf, tGlyphSdf;
uniform vec3 uPal[NSPON * 3];
uniform float uIdent[NSPON];
uniform float uAdv[NGLYPH * 4];
uniform float uKin[20], uKin2[12];
uniform vec4 uKinInfo;     // n, set, width (cell heights), -
uniform vec4 uKin2Info;
uniform float uWordW[10];
`;

export const KIT_TOOLS = /* glsl */`
// ---- tools ---------------------------------------------------------------------------------------
float sat(float x){ return clamp(x, 0.0, 1.0); }
float ppow(float b, float e){ return b <= 0.0 ? 0.0 : pow(b, e); }
float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float h11(float n){ return h21(vec2(n, n * 0.37 + 1.7)); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
float wrapA(float a){ return atan(sin(a), cos(a)); }
vec3 hsv(float h, float s, float v){ vec3 k = clamp(abs(mod(h * 6.0 + vec3(0, 4, 2), 6.0) - 3.0) - 1.0, 0.0, 1.0); return v * mix(vec3(1), k, s); }
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float easeOut(float t){ t = sat(t); return 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t); }
float lodFor(float texels, float h, float dpx){ return log2(max(texels / max(h * dpx, 1e-3), 1.0)); }
float dotHash(){ return h21(floor(gl_FragCoord.xy)); }

`;

export const KIT_SAMPLERS = /* glsl */`
// ---- samplers ------------------------------------------------------------------------------------
/** Sponsor k, frame f (0 lockup, 1 tagline), at l in its 8:1 cell. rgba = fill, mark, glow. */
vec4 spon(float k, float f, vec2 l, float lod){
  float inside = step(0.0, l.x) * step(l.x, 1.0) * step(0.0, l.y) * step(l.y, 1.0);
  vec2 c = clamp(l, vec2(0.001, 0.012), vec2(0.999, 0.988));
  vec2 uv = vec2(c.x, 1.0 - (k * 2.0 + f + 1.0 - c.y) / (float(NSPON) * 2.0));
  return textureLod(tSpon, uv, lod) * inside;
}
/** One glyph of a set at l in its square cell: (fill, glow). */
vec2 glyph(float set, float code, vec2 l, float lod){
  if (l.x < 0.0 || l.x > 1.0 || l.y < 0.0 || l.y > 1.0) return vec2(0.0);
  float col = mod(code, 8.0), row = set * GROWS + floor(code / 8.0 + 1e-3);
  vec2 c = clamp(l, 0.004, 0.996);
  vec2 uv = vec2((col + c.x) / 8.0, 1.0 - (row + 1.0 - c.y) / (GROWS * GSETS));
  return textureLod(tGlyph, uv, lod).rb;
}
/** Row r of the words, its left edge at x0 and bottom at yb, h tall: (fill, glow). */
vec2 words(float r, vec2 p, float x0, float yb, float h, float dpx){
  vec2 l = vec2((p.x - x0) / h, (p.y - yb) / h);
  float w = uWordW[int(r + 0.5)];
  if (l.x < 0.0 || l.x > w || l.y < 0.0 || l.y > 1.0) return vec2(0.0);
  vec2 uv = vec2(l.x * (128.0 / 2048.0), 1.0 - (r + 1.0 - clamp(l.y, 0.006, 0.994)) / WROWS);
  return textureLod(tWords, uv, lodFor(128.0, h, dpx)).rb;
}
float wordW(float r){ return uWordW[int(r + 0.5)]; }
/** A crest, centred at c, h tall: rgba. */
vec4 crest(float side, vec2 p, vec2 c, float h, float dpx){
  vec2 l = (p - c) / h + 0.5;
  if (l.x < 0.0 || l.x > 1.0 || l.y < 0.0 || l.y > 1.0) return vec4(0.0);
  return textureLod(tCrest, vec2((side + clamp(l.x, 0.01, 0.99)) * 0.5, clamp(l.y, 0.01, 0.99)), lodFor(256.0, h, dpx));
}
/** Digits and signs from the glyph sheet at a centre: codes are sheet indices. */
float adv(float set, float code){ return uAdv[int(set + 0.5) * NGLYPH + int(code + 0.5)]; }
float digitCode(float d){ return 26.0 + d; }
// A number of up to three digits (0..999), centred at cx, the cells yb..yb+h: (fill, glow, width).
vec3 number(float value, float set, vec2 p, float cx, float yb, float h, float lod){
  float v = floor(max(value, 0.0) + 0.5);
  float d2 = floor(v / 100.0 + 1e-4), d1 = floor(mod(v, 100.0) / 10.0 + 1e-4), d0 = floor(mod(v, 10.0) + 1e-4);
  float n = v >= 100.0 ? 3.0 : v >= 10.0 ? 2.0 : 1.0;
  float w = 0.0;
  for (int i = 0; i < 3; i++) { if (float(i) >= n) break; float d = i == 0 ? (n == 3.0 ? d2 : n == 2.0 ? d1 : d0) : i == 1 ? (n == 3.0 ? d1 : d0) : d0; w += adv(set, digitCode(d)); }
  float x = cx - w * h * 0.5;
  vec2 o = vec2(0.0);
  for (int i = 0; i < 3; i++) {
    if (float(i) >= n) break;
    float d = i == 0 ? (n == 3.0 ? d2 : n == 2.0 ? d1 : d0) : i == 1 ? (n == 3.0 ? d1 : d0) : d0;
    float a = adv(set, digitCode(d));
    o = max(o, glyph(set, digitCode(d), vec2((p.x - x - a * h * 0.5) / h + 0.5, (p.y - yb) / h), lod));
    x += a * h;
  }
  return vec3(o, w * h);
}
vec2 sign1(float set, float code, vec2 p, float cx, float yb, float h, float lod){
  return glyph(set, code, vec2((p.x - cx) / h + 0.5, (p.y - yb) / h), lod);
}

/**
 * A kinetic line (line 0: uKin, line 1: uKin2), centred at cx, cells from yb
 * up, h tall; each letter lands in turn. style 0 slam (from big), 1 drop (from
 * above, bouncing), 2 flicker on, 3 rise from below. (fill, glow).
 */
vec2 kinetic(int line, vec2 p, float cx, float yb, float h, float lt, float stag, float style, float dpx){
  vec4 info = line == 0 ? uKinInfo : uKin2Info;
  float n = info.x, set = info.y;
  float lod = lodFor(128.0, h, dpx);
  float x = cx - info.z * h * 0.5;
  vec2 o = vec2(0.0);
  if (abs(p.x - cx) > info.z * h * 0.5 + h * 1.5) return o;
  for (int i = 0; i < 20; i++) {
    if (float(i) >= n) break;
    float code = line == 0 ? uKin[i] : uKin2[i < 12 ? i : 11];
    float a = adv(set, code);
    float mid = x + a * h * 0.5;
    x += a * h;
    float ti = lt - float(i) * stag;
    if (ti < 0.0) continue;
    float s = 1.0, dy = 0.0, al = 1.0;
    if (style < 0.5) { s = 1.0 + 2.4 * exp(-13.0 * ti); al = sat(ti * 14.0); }
    else if (style < 1.5) { dy = h * 1.4 * exp(-7.0 * ti) * abs(cos(ti * 14.0)); al = sat(ti * 10.0); }
    else if (style < 2.5) { al = ti > 0.35 ? 1.0 : step(0.45, h11(floor(ti * 30.0) + float(i) * 7.0)); }
    else { dy = -h * 0.9 * (1.0 - easeOut(ti * 3.0)); al = sat(ti * 6.0); }
    vec2 l = vec2((p.x - mid) / (h * s) + 0.5, (p.y - yb - dy - h * 0.5) / (h * s) + 0.5);
    o = max(o, glyph(set, code, l, lod) * al);
  }
  return o;
}
float kinWidth(int line, float h){ return (line == 0 ? uKinInfo.z : uKin2Info.z) * h; }

`;

export const KIT_STUDIO = /* glsl */`
// ---- sponsor spots: a lit 3D studio in every panel ----------------------------------------------
// q: panel-local, x from the panel centre in board heights, y 0..1; t: seconds into the spot.
// The lockup is a solid: its distance field (ledart.js sdfTexture) extruded and bevelled,
// lit by a softbox, a sweeping strip light and coloured rims, standing on a gloss floor that
// reflects it, in front of a wall that carries the sponsor's own motion. The camera looks
// through the board: at z = 0 the scene is at the board's own scale.
const float HL = 0.64;      // flat lockup height (flap, credits), board heights
const float SL = 0.72;      // the solid lockup's height
const float DEPTH = 0.075;  // half its depth
const float CAMY = 0.66, CAMD = 3.0, FLOORY = 0.14, WALLZ = 2.2;
vec2 lockupUV(vec2 q, float hl){ return vec2(q.x / (8.0 * hl) + 0.5, (q.y - 0.5) / hl + 0.5); }

/** Signed distance to sponsor k's lockup at l in its cell (cell heights, + outside). */
float sponDist(float k, vec2 l){
  vec2 c = clamp(l, vec2(0.0015, 0.004), vec2(0.9985, 0.996));
  float r = textureLod(tSponSdf, vec2(c.x, 1.0 - (k * 2.0 + 1.0 - c.y) / (float(NSPON) * 2.0)), 0.0).r;
  vec2 o = max(max(-l, l - 1.0), 0.0) * vec2(8.0, 1.0);
  return (0.5 - r) * 2.0 * SPREAD / 128.0 + length(o);
}
float objSdf(vec3 p, float k){
  float d2 = sponDist(k, vec2(p.x / (8.0 * SL) + 0.5, p.y / SL + 0.5)) * SL;
  vec2 w = vec2(d2 + 0.006, abs(p.z) - DEPTH);
  return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - 0.006;
}
vec3 objNormal(vec3 p, float k){
  const vec2 e = vec2(1.0, -1.0) * 0.007;
  return normalize(e.xyy * objSdf(p + e.xyy, k) + e.yyx * objSdf(p + e.yyx, k) + e.yxy * objSdf(p + e.yxy, k) + e.xxx * objSdf(p + e.xxx, k));
}

// The lockup's pose: where it stands, how it turns, per identity and time.
struct Pose { vec3 pos; float yaw; float pitch; float scale; };
Pose poseOf(float id, float t){
  Pose o;
  o.pos = vec3(0.0, FLOORY + SL * 0.5, 0.0); o.yaw = 0.0; o.pitch = 0.0; o.scale = 1.0;
  float e = easeOut(t / 0.9);
  if (id < 0.5) { o.pos.z = 1.6 * (1.0 - e); o.yaw = 0.5 * (1.0 - e) + 0.16 * sin(t * 0.7); o.pitch = 0.04 * sin(t * 0.5); }
  else if (id < 1.5) {
    float a = sat(t / 0.22);
    o.pos.z = mix(-2.6, 0.0, a * a) + 0.12 * sin(max(t - 0.22, 0.0) * 22.0) * exp(-max(t - 0.22, 0.0) * 7.0) * step(0.22, t);
    o.yaw = 0.05 * sin(t * 1.3); o.pos.x += 0.03 * sin(t * 60.0) * exp(-max(t - 0.22, 0.0) * 9.0) * step(0.22, t);
  }
  else if (id < 2.5) { o.pos.y -= 0.95 * (1.0 - easeOut(t / 1.1)); o.yaw = 0.12 * sin(t * 0.6); }
  else if (id < 3.5) { o.yaw = -1.3 * (1.0 - easeOut(t / 1.4)) + 0.24 * sin(t * 0.45); o.pitch = -0.05; }
  else if (id < 4.5) { o.pos.z = 0.9 * (1.0 - e); o.pos.y += 0.02 * sin(t * 1.7); o.yaw = 0.1 * sin(t * 0.8); }
  else if (id < 6.5) { o.yaw = 0.06 * sin(t * 0.4); }
  else { float a = easeOut(t / 0.7); o.pos.x = 9.0 * (1.0 - a); o.yaw = -0.5 * (1.0 - a) + 0.06 * sin(t); o.pos.x -= 9.0 * ppow(sat((mod(t, 7.0) - 6.4) / 0.6), 2.0) * step(1.0, t); }
  return o;
}
vec3 toObj(vec3 p, Pose o){
  p -= o.pos; p /= o.scale;
  float c = cos(o.yaw), s = sin(o.yaw);
  p.xz = vec2(c * p.x - s * p.z, s * p.x + c * p.z);
  c = cos(o.pitch); s = sin(o.pitch);
  p.yz = vec2(c * p.y - s * p.z, s * p.y + c * p.z);
  return p;
}
vec3 dirToObj(vec3 d, Pose o){
  float c = cos(o.yaw), s = sin(o.yaw);
  d.xz = vec2(c * d.x - s * d.z, s * d.x + c * d.z);
  c = cos(o.pitch); s = sin(o.pitch);
  d.yz = vec2(c * d.y - s * d.z, s * d.y + c * d.z);
  return d;
}
vec3 dirToWorld(vec3 d, Pose o){
  float c = cos(o.pitch), s = sin(o.pitch);
  d.yz = vec2(c * d.y + s * d.z, -s * d.y + c * d.z);
  c = cos(o.yaw); s = sin(o.yaw);
  d.xz = vec2(c * d.x + s * d.z, -s * d.x + c * d.z);
  return d;
}
/** March the lockup: world ray in, world distance out (1e9 on a miss), object-space hit point. */
float marchObj(vec3 ro, vec3 rd, Pose o, float k, int steps, out vec3 hp){
  vec3 r0 = toObj(ro, o), d = dirToObj(rd, o) / o.scale;
  float dl = length(d); d /= dl;
  vec3 b = vec3(4.0 * SL + 0.05, SL * 0.5 + 0.05, DEPTH + 0.03);
  vec3 inv = 1.0 / (abs(d) + 1e-6) * sign(d + 1e-7);
  vec3 t0 = (-b - r0) * inv, t1 = (b - r0) * inv;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  float a = max(max(tn.x, tn.y), max(tn.z, 0.0)), z = min(min(tf.x, tf.y), tf.z);
  hp = vec3(0.0);
  if (a > z) return 1e9;
  float t = a;
  for (int i = 0; i < 40; i++) {
    if (i >= steps) break;
    vec3 p = r0 + d * t;
    float s = objSdf(p, k);
    if (s < 0.0015) { hp = p; return t / dl; }
    t += max(s * 0.9, 0.003);
    if (t > z) break;
  }
  return 1e9;
}

/** The studio's light, seen in a reflection. */
vec3 env(vec3 r, vec3 fg, vec3 ac, float t, float id){
  vec3 c = mix(vec3(0.015), vec3(0.08), sat(r.y * 0.5 + 0.5));
  c += mix(fg, vec3(1.0), 0.7) * 1.7 * smoothstep(0.45, 0.85, r.y);
  float sweep = sin(t * 0.9 + id * 1.7) * 0.9;
  c += vec3(2.4) * exp(-ppow(abs(r.x - sweep) * 7.0, 2.0)) * smoothstep(-0.3, 0.3, r.y);
  c += ac * 2.2 * smoothstep(0.55, 0.95, abs(r.x)) * smoothstep(-0.4, 0.2, r.y);
  c += ac * 0.35 * smoothstep(0.0, -0.5, r.y);
  // In front of the lockup (behind the camera): the chrome horizon, bright sky over a dark
  // ground with a hot line between, so every bevel and face carries a crisp reflection.
  float hy = r.y + 0.03 * sin(r.x * 4.0 + t * 0.6);
  vec3 sky = mix(mix(fg, vec3(1.0), 0.55) * 0.8, vec3(1.7), sat(hy * 3.0));
  vec3 ground = mix(ac * 0.5 + vec3(0.12), vec3(0.03), sat(-hy * 5.0));
  vec3 front = (hy > 0.0 ? sky : ground) + vec3(2.2) * exp(-abs(hy) * 55.0);
  c = mix(c, front, smoothstep(0.05, 0.6, -r.z));
  return c;
}

/** The wall behind the lockup: the sponsor's own motion, lit by a pool of light. */
vec3 wallOf(float id, vec2 w, float t, vec3 bg, vec3 fg, vec3 ac){
  float pool = exp(-dot(w - vec2(0.0, 0.5), w - vec2(0.0, 0.5)) * 0.06);
  // Dark brand colours get a strong pool of light; pale ones are held down so the lockup reads.
  float gain = mix(1.5, 0.45, sat(lum(bg) * 1.6));
  vec3 c = bg * (0.3 + gain * pool) + fg * 0.04;
  if (id < 0.5) {
    float s = ppow(max(0.0, sin(w.x * 1.6 - t * 0.9)), 40.0) + 0.5 * ppow(max(0.0, sin(w.x * 3.7 + t * 0.6)), 60.0);
    c += mix(ac, vec3(1.0), 0.3) * s * 1.6 * sat(w.y + 0.3);
  } else if (id < 1.5) {
    float st = step(0.5, fract((w.x + w.y * 0.8) * 0.7 - t * (0.35 + 3.0 * exp(-t * 1.5))));
    c = mix(c, c * 1.8 + ac * 0.25, st);
  } else if (id < 2.5) {
    vec2 g = w * 2.4, r = vec2(1.0, 1.7320508);
    vec2 a = mod(g, r) - r * 0.5, b = mod(g - r * 0.5, r) - r * 0.5;
    vec2 hp = dot(a, a) < dot(b, b) ? a : b;
    vec2 id2 = g - hp;
    float edge = 0.5 - max(abs(hp.x) * 0.5 + abs(hp.y) * 0.866, abs(hp.x));
    float wave = ppow(max(0.0, sin(length(id2 / 2.4) * 1.6 - t * 3.2)), 6.0);
    c = bg * 0.3 + ac * (smoothstep(0.06, 0.0, edge) * (0.3 + 2.2 * wave) + step(0.9, h21(id2 + floor(t * 1.3))) * 0.5);
  } else if (id < 3.5) {
    float f1 = fbm(w * 0.6 + vec2(t * 0.15, 0.0));
    float f = fbm(w * 0.8 + vec2(f1 * 2.4, -t * 0.1));
    c = mix(bg * 0.6, bg * 2.4, sat(f * 1.3)) + ac * ppow(sat(1.0 - abs(f - 0.6) * 7.0), 3.0) * 1.4;
  } else if (id < 4.5) {
    for (int L = 0; L < 3; L++) {
      float z = float(L);
      vec2 g = vec2(w.x * (2.2 + z * 1.5) + t * (0.8 + z * 1.4), w.y * (2.2 + z * 1.5) + z * 5.0);
      vec2 cid = floor(g), f = fract(g) - 0.5;
      float rnd = h21(cid + z * 11.0);
      vec2 d = (f - (vec2(h21(cid + 3.1), h21(cid + 7.7)) - 0.5) * 0.6) * vec2(0.4, 1.0);
      c += mix(ac, vec3(1.0), rnd) * exp(-dot(d, d) * (90.0 - z * 25.0)) * step(0.3, rnd) * (1.0 + z);
    }
  } else if (id < 6.5) {
    vec2 b = vec2(w.x * 1.6 + step(1.0, mod(floor(w.y * 3.0), 2.0)) * 0.5, w.y * 3.0);
    float m = min(smoothstep(0.0, 0.05, fract(b.x)) * smoothstep(1.0, 0.95, fract(b.x)), smoothstep(0.0, 0.07, fract(b.y)) * smoothstep(1.0, 0.93, fract(b.y)));
    c = bg * (0.15 + 0.5 * pool) * (0.55 + 0.45 * m) + fg * 0.12 * pool;
  } else {
    float row = floor(w.y * 14.0);
    float f = fract(w.x * 0.05 + t * (0.5 + h11(row) * 1.5) + h11(row + 9.0));
    c += mix(ac, fg, h11(row + 5.0)) * smoothstep(0.0, 0.6, f) * step(f, 0.62) * step(0.35, h11(row + 3.0)) * 1.4;
  }
  return c;
}

/** The lockup's surface: gold, matte brand, glass, chrome or neon by identity. */
vec3 shadeObj(vec3 po, vec3 rd, Pose o, float k, float id, vec3 bg, vec3 fg, vec3 ac, float t){
  vec3 no = objNormal(po, k);
  vec3 n = normalize(dirToWorld(no, o));
  vec3 r = reflect(rd, n);
  float fres = 0.04 + 0.96 * ppow(1.0 - max(dot(-rd, n), 0.0), 5.0);
  float face = smoothstep(-0.6, -0.9, no.z);
  vec2 l = vec2(po.x / (8.0 * SL) + 0.5, po.y / SL + 0.5);
  vec4 m = spon(k, 0.0, l, 0.0);
  vec3 L = normalize(vec3(-0.45, 0.75, -0.55));
  float diff = max(dot(n, L), 0.0);
  vec3 E = env(r, fg, ac, t, id);
  vec3 c;
  if (id < 0.5) c = E * mix(vec3(1.0, 0.74, 0.36), vec3(1.0), 0.15) * (0.65 + 0.35 * fres) + mix(fg, ac, m.g) * face * 0.12;
  else if (id < 1.5 || id > 4.5 && id < 5.5) c = mix(fg * (0.18 + 0.95 * diff), fg * 0.3 * (0.3 + 0.7 * diff), 1.0 - face) + E * (0.08 + 0.6 * fres) + ac * m.g * face * 0.8;
  else if (id < 2.5 || (id > 3.5 && id < 4.5)) {
    vec3 tint = mix(fg, ac, 0.35);
    c = tint * (0.25 + 0.5 * diff) + mix(tint * 0.5, E, fres * 0.9 + 0.1) + ac * 0.6 * (1.0 - face);
  }
  else if (id < 3.5 || id > 6.5) c = E * mix(vec3(1.0), fg, 0.25) * (0.7 + 0.3 * fres) + ac * m.g * face * 0.4;
  else {
    // Neon: a dark tube body; the face burns along the stroke, flickering as it strikes.
    float on = t > 1.2 ? 1.0 : step(0.5, h11(floor(t * 16.0) + k * 3.0)) * sat(t * 3.0);
    on *= 1.0 - 0.85 * step(0.975, h11(floor(po.x * 1.3 + 40.0) + floor(t * 2.5) * 11.0));
    c = vec3(0.02) + E * fres * 0.15 + (fg * 2.6 + vec3(0.8)) * face * on * (0.94 + 0.06 * sin(t * 9.0 + po.x));
  }
  return c;
}

vec3 spotStudio(float k, vec2 q, float t, float id, vec3 bg, vec3 fg, vec3 ac){
  vec3 ro = vec3(0.0, CAMY, -CAMD);
  vec3 rd = normalize(vec3(q.x, q.y, 0.0) - ro);
  Pose o = poseOf(id, t);
  vec3 hp;
  float to = marchObj(ro, rd, o, k, 26, hp);
  float tf = rd.y < -1e-4 ? (FLOORY - ro.y) / rd.y : 1e9;
  float tw = (WALLZ - ro.z) / max(rd.z, 1e-4);
  vec3 col;
  if (to < min(tf, tw)) {
    col = shadeObj(hp, rd, o, k, id, bg, fg, ac, t);
  } else if (tf < tw) {
    vec3 pf = ro + rd * tf;
    // The gloss floor: tiles, a pattern by identity, the lockup and the wall mirrored in it.
    vec2 fp = pf.xz;
    vec3 base = bg * 0.08;
    float tile = smoothstep(0.02, 0.0, abs(fract(fp.x * 1.2) - 0.5) - 0.48) + smoothstep(0.02, 0.0, abs(fract(fp.y * 1.2) - 0.5) - 0.48);
    base += ac * 0.05 * tile;
    if (id > 6.5) base += ac * 1.2 * smoothstep(0.9, 1.0, fract(fp.x * 0.3 + t * 1.5 + h11(floor(fp.y * 6.0)))) * step(0.5, h11(floor(fp.y * 6.0) + 2.0));
    if (id > 1.5 && id < 2.5) base += ac * 0.4 * ppow(max(0.0, sin(length(fp) * 3.0 - t * 3.2)), 8.0);
    vec3 rr = vec3(rd.x, -rd.y, rd.z);
    vec3 rh;
    float rt = abs(pf.x - o.pos.x) < 4.0 * SL * o.scale + 0.3 ? marchObj(pf, rr, o, k, 14, rh) : 1e9;
    float rtw = (WALLZ - pf.z) / max(rr.z, 1e-4);
    vec3 refl = rt < rtw ? shadeObj(rh, rr, o, k, id, bg, fg, ac, t) : wallOf(id, (pf + rr * rtw).xy, t, bg, fg, ac);
    float fade = exp(-(rt < rtw ? rt : rtw) * 0.9);
    // Contact shadow under the lockup.
    float sh = smoothstep(0.0, 0.28, objSdf(toObj(vec3(pf.x, o.pos.y - SL * 0.5 + 0.01, pf.z), o), k));
    col = (base + refl * 0.42 * fade) * mix(0.35, 1.0, sh);
  } else {
    vec3 pw = ro + rd * tw;
    col = wallOf(id, pw.xy, t, bg, fg, ac);
    // The lockup's glow on the wall behind it.
    col += ac * 0.18 * exp(-abs(pw.x - o.pos.x) * 0.3) * step(0.0, t);
  }
  // The slam's impact: a white flash and a ring on everything.
  if (id > 0.5 && id < 1.5) {
    float it = t - 0.22;
    col += vec3(2.2) * exp(-max(it, 0.0) * 9.0) * step(0.0, it);
    float d = length(q - vec2(0.0, 0.5)) - it * 11.0;
    col += mix(ac, vec3(1.0), 0.5) * 2.2 * exp(-d * d * 12.0) * exp(-max(it, 0.0) * 1.8) * step(0.0, it);
  }
  return col;
}

vec3 spotFlap(float k, vec2 q, float t, vec3 bg, vec3 fg, vec3 ac, float lod, float P){
  // A split-flap board: columns flip in a cascade between the lockup and the tagline every 6 s.
  float cw = 0.34;
  float c = floor((q.x + 60.0) / cw);
  float cyc = floor(t / 6.0);
  float fp = sat((mod(t, 6.0) - (c - floor((60.0 - P * 0.5) / cw)) * 0.028 - 0.1) / 0.32);
  float fNew = mod(cyc, 2.0), fOld = 1.0 - fNew;
  bool first = cyc < 0.5;
  float shown = fp < 0.5 ? fOld : fNew;
  float sq = max(abs(cos(fp * PI)), 0.04);
  float y = 0.5 + (q.y - 0.5) / sq;
  float inside = step(0.0, y) * step(y, 1.0);
  vec3 tile = mix(bg * 1.2, bg * 2.0, 1.0 - q.y) * (0.85 + 0.3 * h11(c)) + vec3(0.02);
  vec2 l = shown < 0.5 ? lockupUV(vec2(q.x, y), 0.8) : lockupUV(vec2(q.x, y), 0.66);
  vec4 m = (first && fp < 0.5) ? vec4(0.0) : spon(k, shown, l, lod);
  vec3 col = mix(tile, (shown < 0.5 ? fg : ac) * 1.6 + vec3(0.2), m.r);
  col *= mix(0.3, 1.0, sq) * inside;
  col += vec3(1.5) * (1.0 - sq) * inside * step(0.02, fp) * step(fp, 0.98) * 0.4;
  float gx = abs(fract((q.x + 60.0) / cw) - 0.5) * cw;
  col *= smoothstep(0.0, 0.02, cw * 0.5 - gx);
  col *= smoothstep(0.0, 0.012, abs(q.y - 0.5));
  return col;
}

vec3 spot(float k, vec2 q, float t, float dpx, float P){
  int ki = int(k + 0.5);
  vec3 bg = uPal[ki * 3], fg = uPal[ki * 3 + 1], ac = uPal[ki * 3 + 2];
  float id = uIdent[ki];
  if (t < 0.0) return bg * 0.2;
  if (id > 4.5 && id < 5.5) return spotFlap(k, q, t, bg, fg, ac, lodFor(128.0, 0.8, dpx), P);
  return spotStudio(k, q, t, id, bg, fg, ac);
}

`;

export const KIT_PARADE = /* glsl */`
// ---- parade: sponsor objects travelling round the whole ground ----------------------------------------
// A camera orthographic along the lane (so the scene runs on without a seam from board to board)
// and in perspective in depth. One object every PSPAN board heights, moving at its own speed.
const float PSPAN = 16.0;
float sdTorusX(vec3 p, float R, float r){ vec2 q = vec2(length(p.xy) - R, p.z); return length(q) - r; }
float sdCapsule(vec3 p, vec3 a, vec3 b, float r){ vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0); return length(pa - ba * h) - r; }
float sdBox3(vec3 p, vec3 b){ vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// kind: 0 tyre, 1 plane, 2 ball, 3 ferry, 4 cricket ball. p is object-local; roll is the distance travelled (board heights).
float paradeSdf(vec3 p, float kind, float roll, float t){
  if (kind < 0.5) {
    vec3 q = p; q.xy = rot2(roll / 0.46) * q.xy;
    float a = atan(q.y, q.x);
    float d = sdTorusX(q, 0.3, 0.13) - 0.008 * step(0.0, sin(a * 36.0));
    float hub = max(length(q.xy) - 0.2, abs(q.z) - 0.05);
    return min(d, hub);
  }
  if (kind < 1.5) {
    vec3 q = p; q.yz = rot2(0.25 * sin(t * 1.3)) * q.yz;
    float body = sdCapsule(q, vec3(-0.55, 0.0, 0.0), vec3(0.55, 0.02, 0.0), 0.085);
    float wing = sdBox3(q - vec3(0.05, 0.0, 0.0), vec3(0.14, 0.012, 0.62)) - 0.01;
    float tail = sdBox3(q - vec3(-0.5, 0.1, 0.0), vec3(0.07, 0.1, 0.01));
    float stab = sdBox3(q - vec3(-0.5, 0.03, 0.0), vec3(0.06, 0.01, 0.22));
    return min(min(body, wing), min(tail, stab));
  }
  if (kind > 2.5 && kind < 3.5) {
    // A harbour ferry: hull, deckhouse, bridge and funnel, pitching on the swell.
    vec3 q = p; q.xy = rot2(0.05 * sin(t * 1.7)) * q.xy;
    float hull = sdBox3(q - vec3(0.0, -0.08, 0.0), vec3(0.95 - 0.25 * sat((q.y + 0.2) * -4.0), 0.14, 0.3)) - 0.02;
    hull = max(hull, -(q.x - 0.62 + (q.y + 0.25) * 1.4));
    float house = sdBox3(q - vec3(-0.1, 0.14, 0.0), vec3(0.5, 0.1, 0.24)) - 0.015;
    float bridge = sdBox3(q - vec3(0.12, 0.3, 0.0), vec3(0.18, 0.07, 0.2)) - 0.01;
    float funnel = sdCapsule(q, vec3(-0.32, 0.22, 0.0), vec3(-0.36, 0.48, 0.0), 0.07);
    return min(min(hull, house), min(bridge, funnel));
  }
  return length(p) - 0.3;
}
vec3 paradeNormal(vec3 p, float kind, float roll, float t){
  const vec2 e = vec2(1.0, -1.0) * 0.004;
  return normalize(e.xyy * paradeSdf(p + e.xyy, kind, roll, t) + e.yyx * paradeSdf(p + e.yyx, kind, roll, t) + e.yxy * paradeSdf(p + e.yxy, kind, roll, t) + e.xxx * paradeSdf(p + e.xxx, kind, roll, t));
}
/** The object's centre ay (height) at a time, and its speed. */
vec3 paradeObj(float kind, float t){
  if (kind < 0.5) return vec3(FLOORY + 0.43, 0.0, 7.0);
  if (kind < 1.5) return vec3(0.58 + 0.06 * sin(t * 1.1), 0.9, 11.0);
  if (kind > 2.5 && kind < 3.5) return vec3(FLOORY + 0.2 + 0.025 * sin(t * 1.9), 0.0, 4.0);
  return vec3(FLOORY + 0.3 + 0.32 * abs(sin(t * 3.4)), 0.3, 5.5);
}
float marchParade(vec3 ro, vec3 rd, float kind, float roll, float t, out vec3 hp){
  float tt = 0.0;
  hp = vec3(0.0);
  // The object lives within 1.2 of the origin: start near it.
  float b = dot(ro, rd), c = dot(ro, ro) - 2.6, h = b * b - c;
  if (h < 0.0) return 1e9;
  tt = max(-b - sqrt(h), 0.0);
  float tEnd = -b + sqrt(h);
  for (int i = 0; i < 36; i++) {
    vec3 q = ro + rd * tt;
    float d = paradeSdf(q, kind, roll, t);
    if (d < 0.0015) { hp = q; return tt; }
    tt += max(d * 0.9, 0.003);
    if (tt > tEnd) break;
  }
  return 1e9;
}

/** kind: 0 tyre, 1 plane, 2 ball. */
vec3 parade(float k, float kind, vec2 p, float age, float dpx){
  int ki = int(k + 0.5);
  vec3 bg = uPal[ki * 3], fg = uPal[ki * 3 + 1], ac = uPal[ki * 3 + 2];
  float id = uIdent[ki];
  vec3 ob = paradeObj(kind, age);
  float travel = age * ob.z;
  float lx = mod(p.x - travel, PSPAN) - PSPAN * 0.5;
  vec3 ro = vec3(lx, CAMY, -CAMD);
  vec3 rd = normalize(vec3(0.0, p.y - CAMY, CAMD));
  vec3 oc = vec3(0.0, ob.x, ob.y);
  vec3 hp;
  float to = marchParade(ro - oc, rd, kind, travel + lx * 0.0, age, hp);
  float tf = rd.y < -1e-4 ? (FLOORY - ro.y) / rd.y : 1e9;
  float tw = (WALLZ - ro.z) / max(rd.z, 1e-4);
  vec3 col;
  if (to < min(tf, tw)) {
    vec3 n = paradeNormal(hp, kind, travel, age);
    vec3 r = reflect(rd, n);
    float fres = 0.04 + 0.96 * ppow(1.0 - max(dot(-rd, n), 0.0), 5.0);
    float diff = max(dot(n, normalize(vec3(-0.4, 0.8, -0.5))), 0.0);
    vec3 E = env(r, fg, ac, age, id);
    if (kind < 0.5) {
      // Rubber, with a chrome hub.
      float hub = step(length(hp.xy), 0.21);
      col = mix(vec3(0.02) + E * fres * 0.4 + vec3(0.03) * diff, E * 0.9 + ac * 0.2, hub);
    } else if (kind < 1.5) {
      col = mix(fg, vec3(1.0), 0.5) * (0.3 + 0.8 * diff) + E * (0.2 + 0.6 * fres);
      col = mix(col, ac * 1.3, step(0.02, hp.y) * step(hp.x, -0.42));
    } else if (kind > 2.5 && kind < 3.5) {
      // Painted in the line's colours: a white superstructure over a hull in its brand colour, lit windows.
      float hull = step(hp.y, 0.02);
      col = mix(vec3(0.92), bg * 1.4 + 0.05, hull) * (0.3 + 0.8 * diff) + E * (0.08 + 0.5 * fres);
      col = mix(col, ac * 1.2, step(abs(hp.y + 0.03), 0.018));
      float win = step(0.6, fract(hp.x * 9.0)) * step(abs(hp.y - 0.15), 0.035) * step(abs(hp.z), 0.24);
      col += vec3(1.6, 1.3, 0.8) * win * 0.8;
      col = mix(col, ac * 1.1, step(0.4, hp.y) * step(hp.x, -0.25));
    } else if (kind > 3.5) {
      // A cricket ball: red leather, the seam's white stitching round its middle, rolling.
      vec3 q = hp; q.xy = rot2(travel / 0.3) * q.xy;
      vec3 nn = normalize(q);
      float seam = smoothstep(0.06, 0.02, abs(nn.z));
      float stitch = seam * step(0.5, fract(atan(nn.y, nn.x) * 12.0));
      vec3 base = mix(vec3(0.55, 0.03, 0.03), vec3(0.95, 0.9, 0.8), stitch * 0.8);
      col = base * (0.3 + 0.8 * diff) + E * (0.15 + 0.8 * fres);
    } else {
      // A match ball: white panels, dark pentagons, rolling.
      vec3 q = hp; q.xy = rot2(travel / 0.3) * q.xy;
      vec3 nn = normalize(q);
      float pent = 0.0;
      vec3 dirs[6] = vec3[6](vec3(0, 1, 0), vec3(0.894, 0.447, 0), vec3(0.276, 0.447, 0.851), vec3(-0.724, 0.447, 0.526), vec3(-0.724, 0.447, -0.526), vec3(0.276, 0.447, -0.851));
      for (int i = 0; i < 6; i++) pent = max(pent, max(dot(nn, dirs[i]), dot(nn, -dirs[i])));
      vec3 base = mix(vec3(0.9), ac * 0.6, step(0.93, pent));
      col = base * (0.3 + 0.8 * diff) + E * (0.1 + 0.6 * fres);
    }
  } else if (tf < tw) {
    vec3 pf = ro + rd * tf;
    col = bg * 0.06 + ac * 0.04 * (smoothstep(0.02, 0.0, abs(fract(pf.z * 1.2) - 0.5) - 0.48));
    if (kind > 2.5 && kind < 3.5) {
      // Open water: a swell running with the ferry, glints on its crests, and a wake behind it.
      float w1 = fbm(vec2(pf.x * 1.2 - age * 0.6, pf.z * 3.0 + age * 0.3));
      float w2 = fbm(vec2(pf.x * 3.0 + age * 0.9, pf.z * 6.0 - age * 0.5));
      col = mix(vec3(0.004, 0.025, 0.05), vec3(0.03, 0.2, 0.3), w1);
      col += vec3(1.2) * ppow(sat(w2 * 1.5 - 0.62), 3.0) * 1.5;
      float behindW = max(-lx - 0.8, 0.0);
      col += vec3(0.9) * ppow(sat(1.0 - abs(pf.z - ob.y) * 3.0 / (1.0 + behindW * 0.15)), 2.0) * exp(-behindW * 0.2) * step(0.8, -lx) * (0.4 + 0.6 * w2);
    }
    // Its reflection, and what it leaves behind: skid marks and smoke, or a shadow.
    vec3 rr = vec3(rd.x, -rd.y, rd.z), rh;
    float rt = marchParade(pf - oc, rr, kind, travel, age, rh);
    if (rt < 1e8) col += mix(fg, vec3(1.0), 0.5) * 0.25 * exp(-rt * 1.5);
    float behind = -lx;
    if (kind < 0.5) col += vec3(0.0) - bg * 0.05 * step(0.0, behind) * step(abs(pf.z - ob.y), 0.14) * exp(-behind * 0.2);
    float sh = smoothstep(0.1, 0.5, length(vec2(pf.x, pf.z - ob.y)));
    col *= mix(0.4, 1.0, sh);
  } else {
    vec3 pw = ro + rd * tw;
    if (kind > 2.5 && kind < 3.5) {
      // A harbour dusk: the sky warm at the horizon, clouds drifting, a far shore of lights.
      float hy = pw.y - FLOORY;
      col = mix(vec3(1.0, 0.45, 0.18), vec3(0.08, 0.1, 0.28), sat(hy * 1.4));
      col = mix(col, vec3(1.1, 0.7, 0.45), fbm(vec2(pw.x * 0.4 - age * 0.05, pw.y * 2.0)) * sat(hy * 2.0 - 0.3) * 0.5);
      float shore = step(hy, 0.07 + 0.03 * vnoise(vec2(pw.x * 2.0, 1.0)));
      col = mix(col, vec3(0.02, 0.02, 0.04), shore);
      col += vec3(1.4, 1.0, 0.5) * shore * step(0.93, h21(floor(vec2(pw.x * 14.0, pw.y * 40.0)))) * 0.8;
    } else col = wallOf(id, vec2(pw.x + travel * 0.0, pw.y), age, bg, fg, ac);
    // The sponsor's lockup printed along the wall, the object passing in front of it.
    float wx = mod(p.x, 14.0) - 7.0;
    vec4 m = spon(k, 0.0, vec2(wx / (8.0 * 0.62) + 0.5, (pw.y - 0.62) / 0.62 + 0.5), lodFor(128.0, 0.62, dpx) + 1.0);
    col = mix(col, fg * 1.1, m.r * 0.85);
  }
  // Trails in the air: the plane's contrails, the tyre's smoke.
  if (kind > 0.5 && kind < 1.5) {
    float trail = step(0.0, -lx) * exp(-max(-lx, 0.0) * 0.12) * exp(-ppow(abs(p.y - ob.x - 0.02) * 30.0, 2.0));
    col += vec3(1.3) * trail;
  }
  if (kind < 0.5) {
    float behind = max(-lx - 0.3, 0.0);
    float smoke = fbm(vec2(p.x * 1.5 - age * 0.5, p.y * 3.0)) * exp(-behind * 0.25) * step(0.3, -lx) * smoothstep(0.7, 0.1, p.y);
    col = mix(col, vec3(0.5), sat(smoke * 0.9));
  }
  return col;
}

`;

export const KIT_FX = /* glsl */`
vec3 flames(vec2 p, float t, vec3 a, vec3 b){
  // Tongues of fire licking up the board: ridged noise drifting up, hottest at the roots.
  float n = fbm(vec2(p.x * 1.9, p.y * 1.4 - t * 3.1));
  float r = 1.0 - abs(fbm(vec2(p.x * 3.3 + 7.0, p.y * 2.2 - t * 4.4)) * 2.0 - 1.0);
  float f = (0.95 - p.y * 1.35) * 1.15 + (n - 0.5) * 1.9 + (r - 0.5) * 0.7;
  // Saturated all the way: team colour at the tips, orange body, yellow roots, white only in pockets.
  vec3 col = a * 0.7 * smoothstep(0.02, 0.28, f);
  col = mix(col, vec3(0.95, 0.16, 0.01), smoothstep(0.3, 0.62, f));
  col = mix(col, vec3(1.15, 0.52, 0.03), smoothstep(0.72, 1.0, f));
  col = mix(col, vec3(1.5, 1.15, 0.55), smoothstep(1.25, 1.5, f));
  return col;
}

vec3 confetti(vec2 p, float t, vec3 a, vec3 b){
  vec3 col = vec3(0.0);
  for (int L = 0; L < 2; L++) {
    float z = float(L);
    vec2 g = vec2(p.x * (7.0 + z * 4.0), (p.y + t * (0.35 + z * 0.2)) * (5.0 + z * 3.0));
    vec2 id = floor(g), f = fract(g) - 0.5;
    float r = h21(id + z * 17.0);
    float spin = abs(sin(t * 6.0 + r * 30.0));
    vec2 d = (f - vec2(r - 0.5, h21(id + 3.0) - 0.5) * 0.5) / vec2(0.18 * spin + 0.04, 0.12);
    float piece = step(dot(d, d), 1.0) * step(0.55, r);
    col += (r < 0.7 ? a : r < 0.85 ? b : vec3(1.0)) * piece * 1.6;
  }
  return col;
}

`;

export const KIT_HERO3D = /* glsl */`
// ---- 3D kinetic type: every letter of line 0 a solid ------------------------------------------------
const float GDEPTH = 0.09;
float glyphDist(float set, float code, vec2 l){
  float col = mod(code, 8.0), row = set * GROWS + floor(code / 8.0 + 1e-3);
  vec2 c = clamp(l, 0.004, 0.996);
  float r = textureLod(tGlyphSdf, vec2((col + c.x) / 8.0, 1.0 - (row + 1.0 - c.y) / (GROWS * GSETS)), 0.0).r;
  vec2 o = max(max(-l, l - 1.0), 0.0);
  return (0.5 - r) * 2.0 * SPREAD / 128.0 + length(o);
}
float letterSdf(vec3 p, float set, float code, float h){
  float d2 = glyphDist(set, code, vec2(p.x / h + 0.5, p.y / h + 0.5)) * h;
  vec2 w = vec2(d2 + 0.008, abs(p.z) - GDEPTH);
  return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - 0.008;
}
/** A letter's pose ti seconds after it is thrown: out of the lens, tumbling, landing with a bounce. */
Pose letterPose(float i, float ti, float mid, float h){
  Pose o;
  float e = sat(ti / 0.42);
  float fly = 1.0 - e;
  float after = max(ti - 0.42, 0.0);
  o.pos = vec3(mid, FLOORY + h * 0.32, -2.4 * fly * fly + 0.1 * sin(after * 18.0) * exp(-after * 6.0) * step(0.42, ti));
  o.pos.x += (h11(i + 3.0) - 0.5) * 3.0 * fly * fly;
  o.pos.y += 0.9 * fly * fly * (h11(i + 7.0) - 0.3) + 0.018 * sin(ti * 2.1 + i);
  o.yaw = (h11(i) - 0.5) * 5.0 * fly * fly + 0.09 * sin(ti * 1.3 + i * 1.7);
  o.pitch = (h11(i + 1.0) - 0.5) * 3.0 * fly * fly;
  o.scale = 1.0;
  return o;
}
/** March one letter; world distance or 1e9, object-space hit point. */
float marchLetter(vec3 ro, vec3 rd, Pose o, float set, float code, float h, out vec3 hp){
  vec3 r0 = toObj(ro, o), d = normalize(dirToObj(rd, o));
  vec3 b = vec3(h * 0.5 + 0.04, h * 0.5 + 0.04, GDEPTH + 0.04);
  vec3 inv = 1.0 / (abs(d) + 1e-6) * sign(d + 1e-7);
  vec3 t0 = (-b - r0) * inv, t1 = (b - r0) * inv;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  float a = max(max(tn.x, tn.y), max(tn.z, 0.0)), z = min(min(tf.x, tf.y), tf.z);
  hp = vec3(0.0);
  if (a > z) return 1e9;
  float t = a;
  for (int i = 0; i < 32; i++) {
    vec3 q = r0 + d * t;
    float sd = letterSdf(q, set, code, h);
    if (sd < 0.002) { hp = q; return t; }
    t += max(sd * 0.9, 0.004);
    if (t > z) break;
  }
  return 1e9;
}
/**
 * The hero line as solids in a studio: letters thrown out of the lens one by one, landing on a
 * mirror floor. Returns rgb and alpha (1 on a letter, less on its reflection).
 */
vec4 hero3d(vec2 px, float cx, float h, float lt, float stag, vec3 A, vec3 B, vec3 INK){
  vec3 ro = vec3(0.0, CAMY, -CAMD);
  vec3 rd = normalize(vec3(px.x, px.y, 0.0) - ro);
  float n = uKinInfo.x, set = uKinInfo.y;
  float x = cx - uKinInfo.z * h * 0.5;
  // Once every letter has landed the line stays within its own width.
  bool landed = lt - (n - 1.0) * stag > 0.5;
  if (landed && (abs(px.x - cx) > uKinInfo.z * h * 0.5 + h * 0.6 || px.y > FLOORY + h * 0.95)) return vec4(0.0);
  float best = 1e9; vec3 bh = vec3(0.0); Pose bo = letterPose(0.0, 1.0, 0.0, h); float bc = 0.0;
  float bestR = 1e9;
  float tf = rd.y < -1e-4 ? (FLOORY - ro.y) / rd.y : 1e9;
  vec3 pf = ro + rd * min(tf, 100.0);
  vec3 rr = vec3(rd.x, -rd.y, rd.z);
  for (int i = 0; i < 12; i++) {
    if (float(i) >= n) break;
    float code = uKin[i];
    float a = adv(set, code);
    float mid = x + a * h * 0.5;
    x += a * h;
    float ti = lt - float(i) * stag;
    if (ti <= 0.0) continue;
    Pose o = letterPose(float(i), ti, mid, h);
    vec3 hp;
    float t = marchLetter(ro, rd, o, set, code, h, hp);
    if (t < best) { best = t; bh = hp; bo = o; bc = code; }
    if (tf < 1e8 && ti > 0.3 && abs(pf.x - mid) < a * h * 0.7) {
      float r = marchLetter(pf, rr, o, set, code, h, hp);
      bestR = min(bestR, r);
    }
  }
  if (best < 1e8 && best < tf) {
    const vec2 e = vec2(1.0, -1.0) * 0.008;
    vec3 no = normalize(e.xyy * letterSdf(bh + e.xyy, set, bc, h) + e.yyx * letterSdf(bh + e.yyx, set, bc, h) + e.yxy * letterSdf(bh + e.yxy, set, bc, h) + e.xxx * letterSdf(bh + e.xxx, set, bc, h));
    vec3 nw = normalize(dirToWorld(no, bo));
    vec3 r = reflect(rd, nw);
    float face = smoothstep(-0.6, -0.9, no.z);
    vec3 E = env(r, INK, A, lt, 3.0);
    // A glossy face in the scorers' colour, dark sides, a rim of light on every bevel.
    float fres = 0.04 + 0.96 * ppow(1.0 - max(dot(-rd, nw), 0.0), 5.0);
    bool pale = lum(A) > 0.45;
    vec3 faceCol = A * 1.5 + vec3(0.05);
    vec3 sideCol = pale ? INK * 0.5 + vec3(0.02) : A * 0.18 + vec3(0.01);
    float diff = max(dot(nw, normalize(vec3(-0.4, 0.8, -0.5))), 0.0);
    vec3 c = mix(sideCol * (0.4 + 0.8 * diff), faceCol * (0.55 + 0.6 * diff), face);
    c += E * (0.12 + 0.8 * fres) * mix(0.5, 1.0, face);
    c += vec3(2.8) * exp(-ppow(abs(bh.x / h + bh.y / h * 0.6 - (fract(lt * 0.4) * 3.0 - 1.5)) * 5.0, 2.0)) * face;
    return vec4(c, 1.0);
  }
  if (bestR < 1e8 && tf < 1e8) {
    vec3 c = A * 0.9 + vec3(0.4);
    float k = exp(-bestR * 1.2);
    return vec4(c * 0.35 * k, 0.5 * k);
  }
  return vec4(0.0);
}

`;

