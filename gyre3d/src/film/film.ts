/** The film as the main thread holds it: append chunks, sample anything at any time. */
import { A, AN, CHUNK, DT, FLAG, G, GN, MAX_PLAYERS, S, type Chunk, type FilmEvent, type FilmPlayer, type Flight, type Gather, type Segment } from "./record";
import type { MatchResult } from "../../../src/engine/types";

export const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
export const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const wrapPi = (a: number): number => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
/** Last index whose start is at or before t, or -1. */
export const seek = <T,>(list: readonly T[], t: number, key: (v: T) => number): number => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >>> 1; if (key(list[m]) <= t) lo = m + 1; else hi = m; } return lo - 1; };

export const segAt = (s: Segment, t: number): { x: number; y: number; h: number; vx: number; vy: number; vz: number } => {
	const d = Math.max(1e-6, s.t1 - s.t0), u = clamp(t - s.t0, 0, d), vz = (s.h1 - s.h0) / d + (s.g * d) / 2, vx = (s.bx - s.ax) / d, vy = (s.by - s.ay) / d;
	return { x: s.ax + vx * u, y: s.ay + vy * u, h: Math.max(0.09, s.h0 + vz * u - (s.g * u * u) / 2), vx, vy, vz: vz - s.g * u };
};

export class Film {
	frames = 0; done = false; result: MatchResult | null = null;
	readonly flights: Flight[] = []; readonly gathers: Gather[] = []; readonly events: FilmEvent[] = []; readonly cuts: number[] = [];
	private readonly chunks: Chunk[] = [];
	constructor(readonly players: readonly FilmPlayer[]) {}
	add(c: Chunk): void {
		this.chunks.push(c); this.frames = c.from + c.frames; this.flights.push(...c.flights); this.gathers.push(...c.gathers); this.events.push(...c.events);
		for (let i = 0; i < c.frames; i++) if (c.g[i * GN + G.cut]) this.cuts.push(c.from + i);
		if (c.result) { this.result = c.result; this.done = true; }
	}
	/** Seconds of film solved so far. */
	get length(): number { return Math.max(0, this.frames - 1) * DT; }
	private at(f: number): [Chunk, number] { const i = clamp(f, 0, this.frames - 1) | 0, c = this.chunks[(i / CHUNK) | 0]; return [c, i - c.from]; }
	g(f: number, k: number): number { const [c, i] = this.at(f); return c.g[i * GN + k]; }
	a(f: number, p: number, k: number): number { const [c, i] = this.at(f); return c.a[(i * MAX_PLAYERS + p) * AN + k]; }
	/** Frames either side of t and the fraction between, never across a cut. */
	private span(t: number): [number, number, number] {
		const f = clamp(t / DT, 0, this.frames - 1), i = Math.floor(f), j = Math.min(this.frames - 1, i + 1);
		return this.isCut(j) ? [i, i, 0] : [i, j, f - i];
	}
	isCut(f: number): boolean { return this.cuts.length > 0 && this.cuts.includes(f); }
	num(t: number, k: number): number { const [i, j, u] = this.span(t); return mix(this.g(i, k), this.g(j, k), u); }
	step(t: number, k: number): number { return this.g(Math.floor(clamp(t / DT, 0, this.frames - 1) + 1e-6), k); }
	/** Position on a Catmull-Rom through the frames, so velocity has no corners. */
	pos(p: number, t: number): [number, number] {
		const [i, j, u] = this.span(t); if (i === j) return [this.a(i, p, A.x) / S.pos, this.a(i, p, A.y) / S.pos];
		const h = this.isCut(i) ? i : Math.max(0, i - 1), k = this.isCut(j + 1) ? j : Math.min(this.frames - 1, j + 1), out: [number, number] = [0, 0];
		for (let c = 0; c < 2; c++) {
			const a = this.a(h, p, c), b = this.a(i, p, c), d = this.a(j, p, c), e = this.a(k, p, c), u2 = u * u, u3 = u2 * u;
			out[c] = 0.5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u2 + (3 * b - a - 3 * d + e) * u3) / S.pos;
		}
		return out;
	}
	vel(p: number, t: number, h = 0.1): [number, number] {
		const lo = this.sceneStart(t), hi = this.sceneEnd(t), a = clamp(t - h, lo, hi), b = clamp(t + h, lo, hi); if (b - a < 1e-3) return [0, 0];
		const p0 = this.pos(p, a), p1 = this.pos(p, b); return [(p1[0] - p0[0]) / (b - a), (p1[1] - p0[1]) / (b - a)];
	}
	/** The bounds of the uncut stretch holding t. */
	sceneStart(t: number): number { const i = seek(this.cuts, t / DT + 1e-6, (v) => v); return i < 0 ? 0 : this.cuts[i] * DT; }
	sceneEnd(t: number): number { const i = seek(this.cuts, t / DT + 1e-6, (v) => v); return i + 1 < this.cuts.length ? (this.cuts[i + 1] - 1) * DT : this.length; }
	/** Facing in radians, bearing convention (clockwise from +y), averaged over a window so a changed mind is a turn and not a snap. */
	facing(p: number, t: number, window = 0.16): number {
		let x = 0, y = 0; const lo = this.sceneStart(t), hi = this.sceneEnd(t);
		for (let k = -3; k <= 3; k++) { const [i, j, u] = this.span(clamp(t + (k / 3) * window, lo, hi)), w = 4 - Math.abs(k), a = (this.a(i, p, A.facing) / S.deg) * (Math.PI / 180), b = (this.a(j, p, A.facing) / S.deg) * (Math.PI / 180); x += w * (Math.sin(a) * (1 - u) + Math.sin(b) * u); y += w * (Math.cos(a) * (1 - u) + Math.cos(b) * u); }
		return Math.atan2(x, y);
	}
	val(p: number, t: number, k: number, scale: number): number { const [i, j, u] = this.span(t); return mix(this.a(i, p, k), this.a(j, p, k), u) / scale; }
	flag(p: number, t: number, bit: number): boolean { return (this.a(Math.floor(clamp(t / DT, 0, this.frames - 1) + 1e-6), p, A.flags) & bit) !== 0; }
	visible(p: number, t: number): boolean { return this.flag(p, t, FLAG.visible); }
	flightAt(t: number): Flight | null { const i = seek(this.flights, t, (f) => f.start); const f = i < 0 ? null : this.flights[i]; return f && t < f.end ? f : null; }
	/** Where the ball is in the air, or null when it is not. */
	air(t: number): ReturnType<typeof segAt> | null { const f = this.flightAt(t); if (!f || !f.segs.length) return null; return segAt(f.segs.find((s) => t <= s.t1) ?? f.segs[f.segs.length - 1], t); }
	/** The ball ignoring hands: flight, floor, or the carrier's own spot. */
	ball(t: number): { x: number; y: number; h: number; visible: boolean } {
		const a = this.air(t); if (a) return { x: a.x, y: a.y, h: a.h, visible: true };
		return { x: this.num(t, G.bx), y: this.num(t, G.by), h: this.num(t, G.bh), visible: this.step(t, G.visible) > 0 };
	}
	eventsBetween(a: number, b: number): FilmEvent[] { const i = seek(this.events, a, (e) => e.film), j = seek(this.events, b, (e) => e.film); return this.events.slice(i + 1, j + 1); }
}
