/**
 * The cameras in the building, each a pure function of film time.
 *
 * An operator does not track the ball, they anticipate it with a slight lag; here that is
 * a centred average over film that has already been solved, so a pan eases into a pass
 * before it is thrown and a scrub or a replay frames the shot exactly the same way.
 */
import type { Tracks } from "../film/tracks";
import { clamp, mix, smooth, type Film } from "../film/film";
import { DT, G, type Flight } from "../film/record";

export type V3 = [number, number, number];
export interface Lens { pos: V3; at: V3; fov: number; focus: number; aperture: number; near?: number; up?: V3 }
export type CamId = "main" | "tight" | "cable" | "reverse" | "iso" | "keep" | "rail" | "beauty" | "overhead" | "follow";
export interface Cue { cam: CamId; start: number; subject?: number; flight?: Flight; seed?: number }

const D = 180 / Math.PI, dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const wob = (t: number, s: number): number => Math.sin(t * 1.31 + s) * 0.5 + Math.sin(t * 2.17 + s * 2.3) * 0.3 + Math.sin(t * 3.7 + s * 0.7) * 0.2;
/** The larger of two, rounded where they cross: a zoom that changes its mind at a corner is seen to. */
const over = (a: number, b: number, w = 0.8): number => (a + b + Math.hypot(a - b, w)) / 2;
/** A point `r` out from the Keep on bearing `b` (radians, clockwise from twelve). */
export const polar = (b: number, r: number, y: number): V3 => [Math.sin(b) * r, y, -Math.cos(b) * r];

export class Lenses {
	constructor(readonly film: Film, readonly tracks: Tracks) {}
	/**
	 * A weighted mean over every frame of film in the window, the weight falling to nothing at both ends. It was thirteen
	 * spot samples, and a ball placed for a restart passed them one at a time: the pan lurched on every eighth frame.
	 */
	private avg(t: number, back: number, ahead: number, f: (u: number) => V3): V3 {
		const lo = this.film.sceneStart(t), hi = this.film.sceneEnd(t), a = t - back, l = back + ahead; let x = 0, y = 0, z = 0, w = 0;
		for (let i = Math.ceil(a / DT); i * DT < a + l; i++) { const g = Math.sin((Math.PI * (i * DT - a)) / l) ** 2, v = f(clamp(i * DT, lo, hi)); x += v[0] * g; y += v[1] * g; z += v[2] * g; w += g; } return [x / w, y / w, z / w];
	}
	ball(t: number, back = 0.9, ahead = 0.7): V3 { return this.avg(t, back, ahead, (u) => { const b = this.film.ball(u); return [b.x, Math.min(b.h, 3), -b.y]; }); }
	body(r: number, t: number, h = 1.25, back = 0.35, ahead = 0.25): V3 { const k = this.tracks.all[r]; return this.avg(t, back, ahead, (u) => [k.px(u), k.height(u) > 0 ? h : h, k.pz(u)]); }
	heading(t: number, w = 1.2): number { return (this.avg(t, w, w, (u) => [this.film.num(u, G.heading), 0, 0])[0]) / D; }
	/** Does the Keep stand between two floor points? */
	private hidden(a: V3, b: V3): boolean { const dx = b[0] - a[0], dz = b[2] - a[2], l = dx * dx + dz * dz, u = clamp(-(a[0] * dx + a[2] * dz) / l); return Math.hypot(a[0] + dx * u, a[2] + dz * u) < 1.25; }
	/** The walkway position that sees this athlete's face with the fewest people crossing in front, over the few seconds the shot lasts. */
	private clearest(r: number, start: number): V3 {
		const key = r + start * 100; if (this.spot?.key === key) return this.spot.pos; const k = this.tracks.all[r], end = this.film.sceneEnd(start); let best = 1e9, pos: V3 = polar(0, 19, 1.72);
		for (let a = 0; a < 48; a++) { const b = (a / 48) * Math.PI * 2, p: V3 = [Math.sin(b) * 18.9, 1.85, -Math.cos(b) * 18.9]; let bad = 0;
			for (let i = 0; i <= 8; i++) { const s = Math.min(end, start + 0.15 + i * 0.38), q: V3 = [k.px(s), 1.3, k.pz(s)], dx = p[0] - q[0], dz = p[2] - q[2], d = Math.hypot(dx, dz), face = Math.cos(Math.atan2(dx, dz) - k.heading(s)), wt = i < 6 ? 1 : 0.6; bad += (1 - face) * 0.55 * wt + (d < 7 ? 3 : 0) + Math.max(0, d - 22) * 0.04; if (this.hidden(q, p)) bad += 3 * wt; if (this.blocked(r, s, q, p)) bad += 1.5 * wt; }
			if (bad < best) { best = bad; pos = p; } }
		this.spot = { key, pos }; return pos;
	}
	private spot: { key: number; pos: V3 } | null = null;
	/** Is anyone else standing in the shot? */
	private blocked(r: number, t: number, a: V3, b: V3): boolean { const l = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / l, uz = (b[2] - a[2]) / l; return this.film.players.some((_, i) => { if (i === r || !this.film.visible(i, t)) return false; const k = this.tracks.all[i], dx = k.px(t) - a[0], dz = k.pz(t) - a[2], f = dx * ux + dz * uz; return f > 0.1 && f < l && Math.abs(dx * uz - dz * ux) < 0.55; }); }
	private gantry(t: number, tight: number, side: 1 | -1): Lens {
		const b = this.ball(t), hd = this.heading(t), pos: V3 = [side * 1.5, 15.2, 35 * side], w: V3 = polar(hd, 1.2, 1.1), k = mix(0.70, 0.95, tight), at: V3 = [mix(w[0], b[0], k), mix(0.7, 1.0, tight), mix(w[2], b[2], k)], d = dist(pos, at);
		const spread = over(over(5.4, Math.hypot(b[0] - at[0], (b[2] - at[2]) * 0.55) + 3.0), Math.hypot(at[0] * 0.62, at[2] * 0.5) + 1.7), air = this.avg(t, 0.45, 0.7, (u) => [Math.max(0, this.film.ball(u).h - 2.4), 0, 0])[0], fov = -over(-27, -Math.max(6, 2 * Math.atan(mix(spread, 2.7 + air, tight) / d) * D * 0.86), 2); return { pos, at, fov, focus: d, aperture: 0 };
	}
	at(c: Cue, t: number): Lens {
		switch (c.cam) {
			case "main": return this.gantry(t, 0, 1);
			case "reverse": return this.gantry(t, 0, -1);
			case "tight": return this.gantry(t, 0.85, 1);
			case "cable": { const b = this.ball(t, 1.2, 0.8), h = this.heading(t, 1.6), a = h + 0.16 * Math.sin(t * 0.09), low = polar(a, 16.4, 0), under = 1 - smooth(4, 12.5, Math.hypot(b[0] - low[0], b[2] - low[2])), pos = polar(a, 16.4 + 2.2 * under, 6.9 + 3.6 * under + 0.5 * Math.sin(t * 0.13)), k = 0.42 + 0.30 * under, at: V3 = [b[0] * k, 0.95, b[2] * k]; return { pos, at, fov: 37 + 17 * under, focus: dist(pos, at), aperture: 0 }; }
			case "keep": { // Pans by bearing. Aiming at a point part way to the ball swept that point through the lens whenever play went round the back.
				const h = this.heading(t, 0.2), b = this.ball(t, 0.6, 0.45), r = Math.hypot(b[0], b[2]) || 1, rel = Math.atan2(b[0], -b[2]) - h, k = 0.75 * smooth(1.5, 5, r) * (1 + Math.cos(rel)) / 2, a = h + Math.sin(rel) * k, pos = polar(h, 0.97, 2.32), o = polar(a, 6, 0); return { pos, at: [pos[0] + o[0], mix(1.1, mix(1.0, b[1], 0.5), k), pos[2] + o[2]], fov: 66, focus: 6, aperture: 0 }; }
			case "rail": { // Low on the coping beside the shot, looking across it into the Window.
				const f = c.flight, s = f?.start ?? c.start, h0 = this.film.num(s, G.heading) / D, bs = this.film.ball(Math.max(0, s - 0.2)), sb = Math.atan2(bs.x, bs.y), off = Math.sin(sb - h0) >= 0 ? -1 : 1, pos = polar(h0 + off * (c.seed && c.seed % 2 ? 1.05 : 0.62), 17.4, 2.35), b = this.ball(t, 0.55, 0.4), at: V3 = [b[0] * 0.86, 1.3, b[2] * 0.86], d = dist(pos, at), r = Math.hypot(b[0], b[2]); return { pos: [pos[0], pos[1] + wob(t, 1) * 0.02, pos[2]], at, fov: clamp(2 * Math.atan((1.45 + r * 0.10) / d) * D, 8, 24), focus: dist(pos, [b[0], 1.2, b[2]]), aperture: 7 }; }
			case "iso": { // A long lens from the walkway, on whichever side of the hall can see the face.
				const r = c.subject ?? 0, pos = this.clearest(r, c.start);
				const at = this.body(r, t, 1.22), d = dist(pos, at), z = 1 - 0.12 * smooth(0, 3.5, t - c.start); return { pos: [pos[0] + wob(t, 3) * 0.02, pos[1] + wob(t, 9) * 0.015, pos[2]], at: [at[0] + wob(t * 0.8, 5) * 0.03, at[1], at[2]], fov: clamp(2 * Math.atan(1.12 / d) * D * z, 4, 20), focus: d, aperture: 14 }; }
			case "follow": { // Over the shoulder. It swings by the angle turned, so an about-face is an orbit and not a whip, and goes up over the Keep rather than stopping against it.
				const r = c.subject ?? 0, k = this.tracks.all[r], p = this.body(r, t, 1.15, 0.6, 0.5), a = this.avg(t, 3.0, 2.4, (u) => [k.heading(u), 0, 0])[0], hx = Math.sin(a), hz = Math.cos(a), x = p[0] - hx * 4.4, z = p[2] - hz * 4.4, up = 1 - smooth(0.5, 7, Math.hypot(x, z));
				return { pos: [x, 2.5 + 2.3 * up, z], at: [p[0] + hx * 1.6 * (1 - up), 1.15, p[2] + hz * 1.6 * (1 - up)], fov: 48, focus: Math.hypot(4.4, 1.35 + 2.3 * up), aperture: 2 }; }
			case "overhead": return { pos: [0, 21.5, 0.01], at: [0, 0, 0], fov: 80, focus: 21, aperture: 0, near: 9.5, up: [0, 0, -1] };
			case "beauty": { const a = (c.seed ?? 0) * 1.7 + (t - c.start) * 0.028, pos: V3 = [Math.sin(a) * 27, 11.6, Math.cos(a) * 27]; return { pos, at: [0, 4.6, 0], fov: 54, focus: 27, aperture: 0 }; }
		}
	}
}
