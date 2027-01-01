/**
 * The lighting desk: what every lamp in the hall is doing at a second of the show.
 *
 * Like the boards (led/show.ts) nothing here is remembered. A look is chosen by the clock, a throw or a score by the event
 * list, so a replay finds the lasers where they were. The clock is also the band's: 120 to the minute, so a beat is half
 * a second, a bar two and a phrase sixteen, which is how long the fascia holds a picture.
 *
 * Two rules a real hall would be held to. No laser ever crosses the seats: twelve only reach the floor and twelve only the
 * roof. And nothing flashes faster than the beat, two to the second, well inside the three a second that can harm.
 */
import type { V3 } from "../camera/lenses";
import { clamp, mix, smooth } from "../film/film";
import type { Show } from "../led/show";

export const BEAT = 0.5, BAR = 2, PHRASE = 16, LASERS = 24, LOW = 12, MOVERS = 6;
/** The lamp ring, the crown's lower edge, and the walls: see venue/hall.ts. */
export const RIG = { r: 11.7, y: 17.9 }, CROWN = { r: 4.5, y: 12.15 }, WALL_R = 41.2, SEAT_TOP = 14.6, MIRROR = { y: 10.35, r: 0.8 };
const T = 2 * Math.PI, CONE = 36 * (Math.PI / 180);
export const polar = (b: number, r: number, y: number): V3 => [Math.sin(b) * r, y, -Math.cos(b) * r];
export type RGB = [number, number, number];
export interface Beam { from: V3; dir: V3; col: RGB; k: number }
export interface Desk {
	/** Which of the looks is up, how far through its phrase, and the beat: one as it lands, falling to nothing. */
	look: number; u: number; pulse: number;
	lasers: Beam[]; movers: Beam[]; mirror: { turn: number; k: number };
	/** How hard the house is going: 0 in open play, 1 in a celebration. The band follows it. */
	energy: number; /** The clock all of it is on. */ clock: number;
}
/** Laser light is one wavelength, so these are nearer the corners than any paint. */
const AQUA: RGB = [0.02, 0.9, 1.3], PINK: RGB = [1.4, 0.04, 0.9], GREEN: RGB = [0.05, 1.35, 0.12], BLUE: RGB = [0.10, 0.22, 1.8], GOLD: RGB = [1.5, 0.62, 0.03], VIOLET: RGB = [0.62, 0.06, 1.7], RED: RGB = [1.7, 0.02, 0.03], SPOT: RGB = [1.0, 0.94, 1.1];
const PAIRS: readonly (readonly [RGB, RGB])[] = [[AQUA, PINK], [GREEN, VIOLET], [BLUE, GOLD], [PINK, GREEN], [AQUA, GOLD]];
const mixV = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const toward = (a: V3, b: V3): V3 => { const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; return [d[0] / l, d[1] / l, d[2] / l]; };
export const pulseAt = (clock: number): number => { const p = (((clock / BEAT) % 1) + 1) % 1; return smooth(0, 0.06, p) * Math.exp(-p * 3.4); };

/** Where each of the floor lasers lands. */
const FLOOR: readonly ((i: number, c: number, h: number) => V3)[] = [
	(i, c) => polar((i / LOW) * T + c * 0.22, 15.4, 0),                                                                                         // a cage, turning
	(i, c) => polar((i / LOW) * T + 0.35 * Math.sin(c * 0.4), 9.4 + 6 * Math.sin((c / 8) * T + (i % 2) * Math.PI), 0),                              // petals, opening and closing
	(i, _c, h) => polar(h + (i % 2 ? CONE : -CONE), 3.6 + (i >> 1) * 2.55, 0),                                                                     // the Window's two edges, drawn on the boards
	(i, c) => polar((i / LOW) * T + Math.PI + 0.9 * Math.sin((c / 16) * T), 11, 0),                                                               // crossfire over the Keep
	(i, c) => polar(Math.floor(i / 3) * (T / 4) - c * 0.35 + (i % 3) * 0.10, 12 + 2.6 * Math.sin((c / 8) * T + (i % 3)), 0),                            // four hands of a clock running backwards
];
const roof = (r: number): number => 24.6 - 0.0043 * r * r;
/** And each of the roof lasers. Every target is higher than the last row, and so is everything between any two of them. */
const ROOF: readonly ((i: number, c: number, h: number) => V3)[] = [
	(i, c) => polar((i / LOW) * T - c * 0.12, 40, 17 + 1.5 * Math.sin((c / 8) * T + i * 0.52)),                                                        // a crown of thorns, rippling
	(i, c) => { const r = 14 + 22 * (0.5 + 0.5 * Math.sin((c / 16) * T + i * 0.5)); return polar((i / LOW) * T + c * 0.25, r, roof(r)); },                 // a spiral wound and unwound
	(i, c) => polar(Math.floor(i / 2) * (T / 6) + (i % 2 ? 1 : -1) * 0.42 * Math.sin((c / 8) * T), 40, 18.4),                                           // six pairs of scissors
	(i, _c, h) => polar(h + ((i + 0.5) / LOW - 0.5) * 2 * CONE, 40, 17.6),                                                                            // all of them out over the live cone
];
const lookOf = (n: number, of: number, step: number): number => ((((n * step) % of) + of) % of);
/** `ball` is where the ball is, `follow` where a spot operator is pointing: at the play, a little behind it. `glow` is each side's own ink. */
export const deskAt = (s: Show, ball: V3 | null, follow: V3 | null, glow: readonly [RGB, RGB], quiet = false): Desk => {
	const c = s.clock, n = Math.floor(c / PHRASE), u = c - n * PHRASE, turn = smooth(0, 1.5, u), look = lookOf(n, FLOOR.length, 1), was = lookOf(n - 1, FLOOR.length, 1), high = lookOf(n, ROOF.length, 3), past = lookOf(n - 1, ROOF.length, 3), k = s.take, still = quiet ? 0 : 1;
	const pulse = pulseAt(c) * still, scored = k && (k.kind === "score" || k.kind === "two" || k.kind === "win") ? smooth(0, 0.3, k.age) * smooth(0, 1.2, k.dur - k.age) : 0, foul = k && (k.kind === "foul" || k.kind === "off") ? smooth(0, 0.2, k.age) * smooth(0, 0.8, k.dur - k.age) : 0, walk = k?.kind === "walk" ? 1 : 0, shot = s.shot?.k ?? 0;
	const side = k && k.side >= 0 ? (k.side as 0 | 1) : 0, energy = clamp(Math.max(1 - 0.75 * s.calm, scored, s.count > 0 ? 0.85 : 0) - 0.4 * foul), [A, B] = PAIRS[((n % PAIRS.length) + PAIRS.length) % PAIRS.length], [A0, B0] = PAIRS[(((n - 1) % PAIRS.length) + PAIRS.length) % PAIRS.length];
	const spin = scored * (k?.age ?? 0) * 1.1, tint = (a: RGB, b: RGB): RGB => { let q = mixV(b, a, turn); if (scored) q = mixV(q, glow[side], scored); if (foul) q = mixV(q, RED, foul); return q; };
	const lasers: Beam[] = [];
	for (let i = 0; i < LASERS; i++) {
		const low = i < LOW, j = i % LOW, set = low ? FLOOR : ROOF, from = low ? polar(((j + 0.5) / LOW) * T, RIG.r, RIG.y) : polar(((j + 0.5) / LOW) * T, CROWN.r, CROWN.y);
		const now = set[low ? look : high](j, c, s.heading), then = turn < 1 ? set[low ? was : past](j, c, s.heading) : now; let to = turn < 1 ? mixV(then, now, turn) : now;
		// A score sends the floor's round and out; a throw brings every one of them to the ball.
		if (low && scored) { const b = Math.atan2(to[0], -to[2]) + spin, r = mix(Math.hypot(to[0], to[2]), 8 + 7 * Math.sin(spin * 2 + j), scored); to = polar(b, Math.min(r, 16), 0); }
		if (low && shot && ball) to = mixV(to, [ball[0], clamp(ball[1], 0.1, 3.2), ball[2]], shot);
		const group = 0.72 + 0.28 * Math.cos(((c / BAR) - (j % 4) / 4) * T) * still, play = mix(1, low ? 0.42 : 0.8, s.calm * (1 - shot) * (1 - scored)), dark = low ? mix(1, 0.25, walk) : 1;
		lasers.push({ from, dir: toward(from, to), col: tint(j % 2 ? B : A, j % 2 ? B0 : A0), k: group * play * dark * (0.8 + 0.35 * pulse) * (1 + 0.5 * shot + 0.6 * scored) * (1 - 0.5 * foul) });
	}
	const movers: Beam[] = [];
	for (let i = 0; i < MOVERS; i++) {
		const spot = i % 3 === 0, from = polar(((i + 0.25) / MOVERS) * T, RIG.r, RIG.y), roam = polar((i / MOVERS) * T + c * (i % 2 ? -0.16 : 0.19), 9.5 + 4.5 * Math.sin(c * 0.31 + i * 1.7), 0);
		// Two of the six are follow spots, and are always on the ball if there is one.
		const to = spot && follow ? follow : roam, col = spot && follow ? mixV(SPOT, glow[side], scored * 0.8) : tint(i % 2 ? B : A, i % 2 ? B0 : A0); movers.push({ from, dir: toward(from, to), col, k: spot && follow ? 1 : mix(1, 0.4, s.calm) * (1 - 0.6 * shot) * (0.75 + 0.35 * pulse) * (1 + 0.5 * scored) });
	}
	return { look, u, pulse, lasers, movers, mirror: { turn: c * 0.17, k: mix(1, 0.55, s.calm) * (1 - 0.45 * shot) * (1 + 0.35 * scored) * (1 - 0.7 * foul) }, energy, clock: c };
};
/** How far a beam goes before the hall stops it, and what stopped it. */
export const reach = (o: V3, d: V3): { len: number; hit: "floor" | "seats" | "wall" | "roof" } => {
	for (let t = 0.5; t < 90; t += 0.12) { const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t, r = Math.hypot(x, z); if (y <= 0) return { len: o[1] / -d[1], hit: "floor" }; if (r >= WALL_R) return { len: t, hit: "wall" }; if (y > roof(r)) return { len: t, hit: "roof" }; if (r > 21.55 && y < 1.95 && r < 21.9) return { len: t, hit: "wall" }; if (r > 21.9 && y < 2.6 + (r - 21.9) * 0.74 && y < SEAT_TOP) return { len: t, hit: "seats" }; }
	return { len: 90, hit: "roof" };
};
/** The changeover, from house lights (0) to cosmic (1): three banks of lamps go one after another, a beat of dark, the tubes strike, and the rig comes up. */
export const change = (m: number): { house: number; uv: number; rig: number; drop: number } => {
	if (m <= 0) return { house: 1, uv: 0, rig: 0, drop: 0 }; if (m >= 1) return { house: 0, uv: 1, rig: 1, drop: 1 };
	const bank = (a: number): number => smooth(a, a + 0.015, m), house = 1 - (bank(0.03) + bank(0.11) + bank(0.19)) / 3, strike = smooth(0.34, 0.36, m) * (1 - smooth(0.37, 0.41, m)) * 0.35;
	return { house, uv: Math.max(strike, smooth(0.47, 0.60, m)), rig: smooth(0.62, 0.88, m), drop: smooth(0.5, 1, m) };
};
