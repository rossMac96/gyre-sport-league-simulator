/**
 * Where every body goes and where its feet land.
 *
 * The engine moves points. A point that travels needs feet that do not: this plans each
 * footfall against the solved path, planting a foot where the hips will be half way
 * through its stance, so nothing slides at any speed in any direction. It also walks
 * substitutes to their seats and gives the three officials the orbits section 11 asks for.
 *
 * Scene axes: x is three o'clock, -z is twelve, y is up; yaw 0 faces +z.
 */
import { A, DT, FLAG, G, MAX_PLAYERS, S, type Flight } from "./record";
import { clamp, mix, seek, smooth, wrapPi, type Film } from "./film";

export const ARBITER = MAX_PLAYERS, WING1 = MAX_PLAYERS + 1, WING2 = MAX_PLAYERS + 2, ACTORS = MAX_PLAYERS + 3;
export const BENCH_R = 20.35, WALK_R = 18.95, WALL = 18;
/** The engine plays right up to here. Only a substitute goes further, and only they climb the coping. */
export const PLAY_R = 17.82;
export interface Step { land: number; lift: number; x: number; z: number; yaw: number }

/** Beats of a stride by speed: cycles per second and the share of one a foot spends down. */
export const cadence = (v: number): number => 0.78 + 0.262 * v - 0.0165 * v * v;
/** A foot is down for as long as the hips take to pass over eighty centimetres, which is what a leg can span without sinking into a lunge. */
export const duty = (v: number): number => clamp((0.80 * cadence(v)) / Math.max(v, 0.1), 0.24, 0.64);

/** A stride going `side` ways (0 to 1). Walking pace taken sideways crossed the feet a quarter of a metre past each other; a shuffle is quick and short, and the feet never meet. */
export const beat = (v: number, side: number, spin = 0): { c: number; d: number } => {
	const c0 = Math.max(1.05, cadence(v) * (1 + 0.22 * side)) * (v < 0.8 ? 1.25 : 1), d0 = duty(v), k = side * side * smooth(0.3, 0.8, v), c1 = mix(c0, clamp(1.25 + 0.85 * v, 1.5, 3.3), k), d1 = mix(d0, clamp((0.40 * c1) / Math.max(v, 0.1), 0.34, 0.62), k);
	// Coming round on the spot takes three or four little steps, or the body winds itself over its own feet.
	const r = smooth(0.9, 3.5, spin) * (1 - smooth(2.6, 4.6, v)); return { c: mix(c1, Math.max(c1, 2.9), r), d: mix(d1, Math.min(d1, 0.5), r) };
};

class Column { private a = new Float32Array(4096); n = 0; push(v: number): void { if (this.n === this.a.length) { const b = new Float32Array(this.n * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; } set(i: number, v: number): void { this.a[i] = v; } at(i: number): number { return this.a[i < 0 ? 0 : i >= this.n ? this.n - 1 : i]; } }

/** The coping is ninety centimetres high. A hand goes on it, the hips rise this much and the legs swing over; they used to float a metre up, bolt upright. */
export const VAULT = 0.50;
const vault = (r: number): number => smooth(17.15, 17.95, r) * (1 - smooth(18.2, 19.0, r));

/** Frames either side a turn is spread over. */
const TURN = 12;

/** Headings run on past a full turn, so their difference is the turn actually made. Only a jump across a cut needs folding; folding every one sent the foot round the wrong way in a spin. */
const turned = (d: number): number => (Math.abs(d) > 5.5 ? wrapPi(d) : d);
export class Track {
	readonly x = new Column(); readonly z = new Column(); readonly yaw = new Column(); readonly raw = new Column(); readonly up = new Column(); readonly seat = new Column(); readonly wall = new Column();
	readonly feet: [Step[], Step[]] = [[], []];
	/** Landings of both feet in order, for the phase of the stride. */
	readonly beats: { t: number; foot: 0 | 1 }[] = [];
	private phase = 0; private down: [boolean, boolean] = [true, true]; private going = false; private planned = 0;
	constructor(private readonly film: Film, readonly hips: number, readonly row = -1) {}
	/** The throw this body is about to make or has just made, and how far into the step it is: a thrower opens the stance and puts the far foot toward the target. */
	private throwing(t: number): [number, number, number] | null {
		const L = this.throws; let i = this.near; while (i < L.length && L[i].start < t - 0.25) i++; while (i > 0 && L[i - 1].start >= t - 0.25) i--; this.near = i; const f = L[i]; if (!f || f.start - t > 0.5 || !f.segs.length) return null;
		const s = f.segs[0], dx = s.bx - s.ax, dz = -(s.by - s.ay), l = Math.hypot(dx, dz) || 1, k = (f.purpose === "shot" ? 1 : 0.7) * smooth(0.5, 0.36, f.start - t); return [(dx / l) * k, (dz / l) * k, 1];
	}
	readonly throws: Flight[] = []; private near = 0;
	get n(): number { return this.x.n; }
	/** The engine may change its mind about a facing between frames. A body starts round early and arrives: weigh the wanted heading over half a second either side. */
	turn(until: number): void {
		for (let i = this.yaw.n; i < until; i++) {
			let s = this.raw.at(i), w = 1; const c = s; s = 0;
			for (const d of [-1, 1]) for (let k = 1; k <= TURN; k++) { const j = i + d * k; if (j < 0 || j >= this.x.n || this.film.isCut(d > 0 ? j : j + 1)) break; const g = Math.exp(-((k / 4.2) ** 2) / 2); s += (this.raw.at(j) - c) * g; w += g; }
			this.yaw.push(c + s / w);
		}
	}
	private cubic(c: Column, t: number): number {
		const f = clamp(t / DT, 0, this.n - 1), i = Math.floor(f), u = f - i, j = this.film.isCut(i + 1) ? i : i + 1, h = this.film.isCut(i) ? i : i - 1, k = this.film.isCut(j + 1) ? j : j + 1;
		const a = c.at(h), b = c.at(i), d = c.at(j), e = c.at(k), u2 = u * u;
		return 0.5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u2 + (3 * b - a - 3 * d + e) * u2 * u);
	}
	px(t: number): number { return this.cubic(this.x, t); }
	pz(t: number): number { return this.cubic(this.z, t); }
	/** Unwrapped, so it lerps. */
	heading(t: number): number { const f = clamp(t / DT, 0, this.n - 1), i = Math.floor(f); return this.film.isCut(i + 1) ? this.yaw.at(i) : mix(this.yaw.at(i), this.yaw.at(i + 1), f - i); }
	height(t: number): number { const f = clamp(t / DT, 0, this.n - 1), i = Math.floor(f); return this.film.isCut(i + 1) ? this.up.at(i) : mix(this.up.at(i), this.up.at(i + 1), f - i); }
	seated(t: number): number { const f = clamp(t / DT, 0, this.n - 1), i = Math.floor(f); return this.film.isCut(i + 1) ? this.seat.at(i) : mix(this.seat.at(i), this.seat.at(i + 1), f - i); }
	/** How far over the coping a substitute is, 0 to 1 and back. */
	over(t: number): number { const f = clamp(t / DT, 0, this.n - 1), i = Math.floor(f); return this.film.isCut(i + 1) ? this.wall.at(i) : mix(this.wall.at(i), this.wall.at(i + 1), f - i); }
	vel(t: number, h = 0.09): [number, number] {
		const lo = this.film.sceneStart(t), hi = Math.min(this.film.sceneEnd(t), (this.n - 1) * DT), a = clamp(t - h, lo, hi), b = clamp(t + h, lo, hi);
		return b - a < 1e-3 ? [0, 0] : [(this.px(b) - this.px(a)) / (b - a), (this.pz(b) - this.pz(a)) / (b - a)];
	}
	/** Where foot f belongs under the body at time t. */
	private home(f: 0 | 1, t: number, v: number, side = 0): [number, number, number] {
		const yaw = this.heading(t), w = this.hips * mix(mix(1.35, 0.55, smooth(0.8, 4.5, v)), 2.0, side * side * smooth(0.3, 0.9, v)) * (f ? -1 : 1), out = mix(0.22, 0.03, smooth(0.5, 3, v)) * (f ? -1 : 1), ahead = v < 0.6 ? (f ? -0.03 : 0.05) : 0;
		const c = Math.cos(yaw), s = Math.sin(yaw);
		const T = v < 2.2 ? this.throwing(t) : null, g = T ? (f ? -0.17 : 0.30) * (1 - smooth(1.2, 2.2, v)) : 0;
		return [this.px(t) + c * w + s * ahead + (T ? T[0] * g : 0), this.pz(t) - s * w + c * ahead + (T ? T[1] * g : 0), yaw + out];
	}
	private land(f: 0 | 1, t: number, v: number, stance: number, side: number): void {
		const mid = Math.min(t + stance * mix(0.5, 0.40, smooth(1.5, 4.5, v)), this.film.sceneEnd(t)), [x, z, yaw] = this.home(f, mid, v, side);
		this.feet[f].push({ land: t, lift: Infinity, x, z, yaw }); this.beats.push({ t, foot: f });
	}
	/** Plan footfalls up to frame `until`; the path must already be solved half a second past it. */
	plan(until: number): void {
		for (; this.planned < until; this.planned++) {
			const i = this.planned, t = i * DT;
			if (i === 0 || this.film.isCut(i)) {
				for (const f of [0, 1] as const) { const l = this.feet[f][this.feet[f].length - 1]; if (l && l.lift === Infinity) l.lift = t; this.feet[f].push({ land: t, lift: Infinity, ...(([x, z, yaw]) => ({ x, z, yaw }))(this.home(f, t, 0)) }); }
				this.down = [true, true]; this.going = false; this.phase = 0; continue;
			}
			const [vx, vz] = this.vel(t, 0.14), v = Math.hypot(vx, vz), yaw = this.heading(t), side = v > 0.3 ? Math.abs(vx * Math.cos(yaw) - vz * Math.sin(yaw)) / v : 0, spin = Math.abs(turned(this.heading(Math.min(t + 0.16, this.film.sceneEnd(t))) - this.heading(Math.max(t - 0.10, this.film.sceneStart(t))))) / 0.26, { c, d } = beat(v, side, spin), err = ([0, 1] as const).map((f) => { const h = this.home(f, t, v, side), s = this.feet[f][this.feet[f].length - 1]; return Math.hypot(h[0] - s.x, h[1] - s.z) + 0.3 * Math.max(0, Math.abs(wrapPi(h[2] - s.yaw)) - 0.35); });
			if (!this.going) {
				if (v > 0.45 || err[0] > 0.17 || err[1] > 0.17) {
					// The foot with further to go leaves first.
					const f = err[1] > err[0] ? 1 : 0; this.going = true; this.phase = (d + f * 0.5 + 1e-6) % 1;
					const other = (f ? 0 : 1) as 0 | 1; if (((this.phase - other * 0.5 + 1) % 1) >= d) this.phase = (this.phase + 0) % 1;
				} else continue;
			}
			const before = this.phase; this.phase = (before + c * DT) % 1;
			for (const f of [0, 1] as const) {
				const p = (this.phase - f * 0.5 + 1) % 1, q = (before - f * 0.5 + 1) % 1, s = this.feet[f][this.feet[f].length - 1];
				if (this.down[f]) { if (p >= d && t - s.land > 0.1) { s.lift = t; this.down[f] = false; } }
				if (!this.down[f] && p < q) { this.down[f] = true; this.land(f, t, v, d / c, side); }
			}
			if (this.down[0] && this.down[1] && v < 0.3 && err[0] < 0.13 && err[1] < 0.13) this.going = false;
		}
	}
	/** Foot f at time t: where, which way, and how far through its swing (0 when planted). */
	/** An ankle and a hip give about a radian between them. Past that the shoe spins on its ball rather than being left behind pointing backwards. */
	private pivot(foot: number, t: number): number { const h = this.heading(t), d = turned(foot - h), a = Math.abs(d); return a < 0.6 ? foot : h + Math.sign(d) * (0.6 + 0.4 * Math.tanh((a - 0.6) / 0.4)); }
	foot(f: 0 | 1, t: number): { x: number; z: number; yaw: number; swing: number; since: number; left: number; span: number } {
		const L = this.feet[f], i = Math.max(0, seek(L, t, (s) => s.land)), a = L[i], b = L[i + 1];
		if (!a) return { x: this.px(t), z: this.pz(t), yaw: this.heading(t), swing: 0, since: 1, left: 1, span: 1 };
		if (t <= a.lift || !b) return { x: a.x, z: a.z, yaw: this.pivot(a.yaw, t), swing: 0, since: t - a.land, left: a.lift - t, span: 1 };
		const s = clamp((t - a.lift) / Math.max(1e-3, b.land - a.lift)), e = s * s * (3 - 2 * s) * 0.72 + s * 0.28;
		return { x: mix(a.x, b.x, e), z: mix(a.z, b.z, e), yaw: this.pivot(a.yaw + turned(b.yaw - a.yaw) * e, t), swing: s, since: 0, left: 0, span: b.land - a.lift };
	}
	/** Phase of the stride, 0 as the left foot lands and one half as the right does. */
	stride(t: number): number {
		const i = seek(this.beats, t, (b) => b.t), a = this.beats[i], b = this.beats[i + 1]; if (!a) return 0;
		const base = a.foot * 0.5; if (!b) return base; const u = clamp((t - a.t) / Math.max(0.05, b.t - a.t)); return (base + (b.foot === a.foot ? u : u * 0.5)) % 1;
	}
}

export class Tracks {
	readonly all: Track[] = [];
	private off: (number | null)[] = new Array(MAX_PLAYERS).fill(null);
	private readonly debt = Array.from({ length: MAX_PLAYERS }, () => ({ x: 0, z: 0 })); private seen = 0; private scored = 0; private star: { at: number; row: number } | null = null; private built = 0; private arb = { x: 0, z: 12.5, vx: 0, vz: 0 };
	constructor(private readonly film: Film, hips: readonly number[]) { for (let i = 0; i < ACTORS; i++) this.all.push(new Track(film, hips[i] ?? 0.1, i)); }
	/** The film is playable up to here: everything on screen looks a little way ahead. */
	get ready(): number { return this.film.done ? this.film.length : Math.max(0, (this.built - 25 - TURN) * DT - 1.6); }
	/** Which end a player is waiting at, read from where the engine keeps them. The sides change gates after Turn 1, and somebody who sat through the change still comes on from the old one. */
	private six(p: number, i: number): boolean { const y = this.film.a(i, p, A.y); return y === 0 ? this.film.players[p]?.side === 1 : y < 0; }
	private seatOf(p: number, i: number): [number, number] {
		const side = this.six(p, i), k = p % (MAX_PLAYERS / 2), a = ((k - 5.5) * 0.62) / BENCH_R, x = Math.sin(a) * BENCH_R, z = -Math.cos(a) * BENCH_R; return side ? [x, -z] : [x, z];
	}
	extend(): void {
		const F = this.film, LAG = F.done ? 0 : 100;             // four seconds, so a substitute can set off before he is wanted
		const end = Math.max(0, F.frames - LAG);
		for (let i = this.built; i < end; i++) {
			const t = i * DT, cut = F.isCut(i);
			for (let p = 0; p < MAX_PLAYERS; p++) {
				const T = this.all[p]; if (!F.players[p]) { T.x.push(0); T.z.push(-40); T.raw.push(0); T.up.push(0); T.seat.push(0); T.wall.push(0); continue; }
				const vis = (F.a(i, p, A.flags) & FLAG.visible) !== 0; let x = F.a(i, p, A.x) / S.pos, z = -F.a(i, p, A.y) / S.pos, yaw = Math.PI - F.facing(p, t, 0.05), up = F.a(i, p, A.lift) / S.lift, seat = 0, wall = 0;
				if (vis) { this.off[p] = null; // Nobody runs flat out sideways: past a jog the hips go where the feet are going and the head does the watching.
					const [vx, vy] = F.vel(p, t, 0.12), v = Math.hypot(vx, vy); if (v > 2.4) { const go = Math.atan2(vx, -vy), d = wrapPi(go - yaw); yaw += d * smooth(2.4, 4, v); }
					const r = Math.hypot(x, z); if (r > 17) { let sub = r > PLAY_R + 0.1; for (let k = 5; k <= 50 && !sub; k += 5) sub = (i + k < F.frames && !(F.a(i + k, p, A.flags) & FLAG.visible)) || (i > k && !(F.a(i - k, p, A.flags) & FLAG.visible)); if (sub) wall = vault(r); } }
				else {
					if (this.off[p] === null || cut) this.off[p] = i === 0 || cut ? -1e9 : i;
					let back = 1e9; for (let k = 1; k <= 95 && i + k < F.frames; k++) if (F.a(i + k, p, A.flags) & FLAG.visible) { back = k; break; }
					const [sx, sz] = this.seatOf(p, i), side = this.six(p, i) ? 1 : -1, w = Math.min(smooth(0, 75, i - this.off[p]!), smooth(4, 80, back)), known = Math.hypot(x, z) > 17, gx = known ? x : 0, gz = known ? z : 19.05 * side; // the step over the wall they are halfway through
					const gone = w >= 1; x = mix(gx, sx, w); z = mix(gz, sz, w); seat = gone ? 1 : smooth(0.74, 1, w); wall = vault(Math.hypot(x, z)); up = 0;
					yaw = Math.PI - Math.atan2(-x * 0.5, z);                       // watching the middle of the pitch
					if (!gone) { const leaving = i - this.off[p]! < 80; const dx = (sx - gx) * (leaving ? 1 : -1), dz = (sz - gz) * (leaving ? 1 : -1); const wy = Math.atan2(dx, dz); yaw = wy + wrapPi(yaw - wy) * smooth(0.75, 1, leaving ? w : 1 - w); }
				}
				// When two bodies are told to trade places the engine settles it in a tick. Whatever is faster than a sprint is carried as a debt and walked off.
				const O = this.debt[p]; if (cut || T.n === 0 || !vis) O.x = O.z = 0; else { const b = i - 1, dx = x - F.a(b, p, A.x) / S.pos, dz = z + F.a(b, p, A.y) / S.pos, d = Math.hypot(dx, dz); O.x *= 0.88; O.z *= 0.88; if (d > 0.34 && F.a(b, p, A.flags) & FLAG.visible) { const k = 1 - 0.2 / d; O.x -= dx * k; O.z -= dz * k; } x += O.x; z += O.z; }
				const prev = T.raw.at(T.n - 1); T.raw.push(T.n > 0 ? prev + wrapPi(yaw - prev) : yaw); T.x.push(x); T.z.push(z); T.up.push(up + VAULT * wall); T.seat.push(seat); T.wall.push(wall);
			}
			// After a score the one who got it is given room: the engine leaves the marker at arm's length until the restart.
			for (; this.scored < F.events.length && F.events[this.scored].film <= t; this.scored++) { const e = F.events[this.scored]; if (e.kind === "score") this.star = { at: e.film, row: F.players.findIndex((p) => p.id === e.player) }; }
			const st = this.star, room = st && st.row >= 0 && t < st.at + 3.4 ? smooth(st.at + 0.2, st.at + 1.1, t) * (1 - smooth(st.at + 2.5, st.at + 3.4, t)) : 0;
			if (st && room > 0 && F.visible(st.row, t)) { const H = this.all[st.row], hx = H.x.at(i), hz = H.z.at(i); for (let p = 0; p < F.players.length; p++) { if (p === st.row || !F.visible(p, t)) continue; const T = this.all[p], dx = T.x.at(i) - hx, dz = T.z.at(i) - hz, d = Math.hypot(dx, dz) || 0.01; if (d < 1.7) { const k = ((1.7 - d) * 0.68 * room) / d; T.x.set(i, T.x.at(i) + dx * k); T.z.set(i, T.z.at(i) + dz * k); } } }
			this.officials(i, cut);
		}
		this.built = Math.max(this.built, end);
		for (let p = 0; p < MAX_PLAYERS; p++) this.all[p].turn(this.built - (F.done ? 0 : TURN));
		for (; this.seen < F.flights.length; this.seen++) { const f = F.flights[this.seen]; if (f.by >= 0 && !f.leg && (f.purpose === "pass" || f.purpose === "shot" || f.purpose === "wallPass")) this.all[f.by].throws.push(f); }
		for (const T of this.all) T.plan(Math.max(0, this.built - (F.done ? 0 : 25 + TURN)));
	}
	/** The Arbiter orbits on the Spout side looking through the Keep; the Wings pace the walkway at ninety degrees either side. */
	private officials(i: number, cut: boolean): void {
		const F = this.film, h = (F.g(i, G.heading) * Math.PI) / 180, bx = F.g(i, G.bx), bz = -F.g(i, G.by), a = this.arb;
		const wantX = -Math.sin(h) * 12.6, wantZ = Math.cos(h) * 12.6; let ax = 0, az = 0;
		if (i === 0 || cut) { a.x = wantX; a.z = wantZ; a.vx = a.vz = 0; }
		ax = (wantX - a.x) * 1.6 - a.vx * 2.4; az = (wantZ - a.z) * 1.6 - a.vz * 2.4;
		for (let p = 0; p < MAX_PLAYERS; p++) { const T = this.all[p], dx = a.x - T.x.at(i), dz = a.z - T.z.at(i), d = Math.hypot(dx, dz) || 1; if (d < 2.6) { const k = 9 * (1 - d / 2.6); ax += (dx / d) * k; az += (dz / d) * k; } }
		{ const dx = a.x - bx, dz = a.z - bz, d = Math.hypot(dx, dz) || 1; if (d < 3) { ax += (dx / d) * 5 * (1 - d / 3); az += (dz / d) * 5 * (1 - d / 3); } }
		const m = Math.hypot(ax, az); if (m > 5) { ax *= 5 / m; az *= 5 / m; }
		a.vx += ax * DT; a.vz += az * DT; const v = Math.hypot(a.vx, a.vz); if (v > 4.6) { a.vx *= 4.6 / v; a.vz *= 4.6 / v; } a.x += a.vx * DT; a.z += a.vz * DT;
		const r = Math.hypot(a.x, a.z); if (r > 17) { a.x *= 17 / r; a.z *= 17 / r; }
		const put = (k: number, x: number, z: number, yaw: number, ease: number) => { const T = this.all[k], prev = T.yaw.at(T.n - 1); T.x.push(x); T.z.push(z); T.up.push(0); T.seat.push(0); T.wall.push(0); T.yaw.push(T.n > 0 && !cut ? prev + clamp(wrapPi(yaw - prev), -ease, ease) : yaw); };
		put(ARBITER, a.x, a.z, Math.atan2(bx - a.x, bz - a.z), 0.16);
		for (const [k, off] of [[WING1, Math.PI / 2], [WING2, -Math.PI / 2]] as const) { const b = h + off, x = Math.sin(b) * WALK_R, z = -Math.cos(b) * WALK_R; put(k, x, z, Math.atan2(-x, -z) + (F.g(i, G.dir) > 0 ? 1 : -1) * 0.7, 0.2); }
	}
}
