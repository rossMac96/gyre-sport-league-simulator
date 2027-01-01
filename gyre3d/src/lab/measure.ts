/**
 * A body read as numbers.
 *
 * Posture used to be judged from broadcast pictures, where a rounded back is thirty pixels
 * tall and looks like a style. These are the angles a coach or a physio would name, taken
 * off the solved joints, each with the band it should live in. The bands are this game's
 * targets for an upright athlete, not clinical norms.
 */
import { B, q4, v3, type Q4, type Rig, type V3 } from "../athlete/rig";

const DEG = 180 / Math.PI;
export interface Reading {
	/** Forward tilt from upright, degrees: the hips, the rib cage, the skull. */
	pelvis: number; chest: number; head: number;
	/** How much the back rounds between hips and rib cage. This is the hunch. */
	round: number;
	/** Hips to the base of the neck against the vertical, ahead and to the left. */
	lean: number; tip: number;
	/** The skull carried ahead of the base of the neck, and the shoulder joints ahead of it, centimetres in the chest's own frame. */
	poke: number; shoulders: number;
	/** Shoulder joints above the bind pose's, centimetres. */
	shrug: number;
	/** Shoulders turned against hips. */
	twist: number;
	kneeL: number; kneeR: number; hipL: number; hipR: number; elbowL: number; elbowR: number;
	/** Hand heights as a share of standing height. */
	handL: number; handR: number;
	/** Lower ankle above its standing height, and feet apart, centimetres: under nothing they are crossed. */
	air: number; width: number;
	/** Centre of mass ahead of the middle of the feet, centimetres. */
	over: number;
}
export type Metric = keyof Reading;

const tilt = (g: Q4, f: V3): number => { const u = q4.rot(g, [0, 1, 0]); return Math.atan2(v3.dot(u, f), u[1]) * DEG; };
const between = (a: V3, b: V3): number => Math.acos(Math.max(-1, Math.min(1, v3.dot(v3.norm(a), v3.norm(b))))) * DEG;
/** Share of body mass carried by each segment, joint to joint. */
const MASS: [number, number, number][] = [[B.pelvis, B.spine2, 0.27], [B.spine2, B.neck, 0.23], [B.neck, B.head, 0.08], [B.uarmL, B.larmL, 0.028], [B.uarmR, B.larmR, 0.028], [B.larmL, B.handL, 0.022], [B.larmR, B.handR, 0.022], [B.thighL, B.calfL, 0.10], [B.thighR, B.calfR, 0.10], [B.calfL, B.footL, 0.06], [B.calfR, B.footR, 0.06]];
export const centreOfMass = (r: Rig): V3 => { let c: V3 = [0, 0, 0], m = 0; for (const [a, b, w] of MASS) { c = v3.mad(c, v3.lerp(r.getP(a), r.getP(b), 0.45), w); m += w; } return v3.mul(c, 1 / m); };

export const measure = (r: Rig, yaw: number): Reading => {
	const f: V3 = [Math.sin(yaw), 0, Math.cos(yaw)], l: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)], P = (i: number) => r.getP(i), G = (i: number) => r.getG(i), cg = q4.conj(G(B.spine3)), up = v3.sub(P(B.neck), P(B.pelvis));
	const local = (i: number): V3 => q4.rot(cg, v3.sub(P(i), P(B.neck))), sh = v3.mul(v3.add(local(B.uarmL), local(B.uarmR)), 50), rest = v3.mul(v3.sub(v3.lerp(r.bind[B.uarmL], r.bind[B.uarmR], 0.5), r.bind[B.neck]), 100 * r.scale);
	const flat = (i: number): number => { const v = q4.rot(G(i), [1, 0, 0]); return Math.atan2(-v3.dot(v, f), v3.dot(v, l)) * DEG; }, tall = 1.75 * r.scale, feet = v3.lerp(P(B.footL), P(B.footR), 0.5), com = centreOfMass(r), pelvis = tilt(G(B.pelvis), f), chest = tilt(G(B.spine3), f), H = local(B.head), hr = v3.mul(v3.sub(r.bind[B.head], r.bind[B.neck]), r.scale), tw = flat(B.spine3) - flat(B.pelvis);
	const knee = (t: number) => 180 - between(v3.sub(P(t), P(t + 1)), v3.sub(P(t + 2), P(t + 1))), hip = (t: number) => { const d = q4.rot(q4.conj(G(B.pelvis)), v3.sub(P(t + 1), P(t))); return Math.atan2(d[2], -d[1]) * DEG; };
	return {
		pelvis, chest, head: tilt(G(B.head), f), round: chest - pelvis, lean: Math.atan2(v3.dot(up, f), up[1]) * DEG, tip: Math.atan2(v3.dot(up, l), up[1]) * DEG,
		poke: (H[2] - hr[2]) * 100, shoulders: sh[2] - rest[2], shrug: sh[1] - rest[1], twist: Math.atan2(Math.sin(tw / DEG), Math.cos(tw / DEG)) * DEG,
		kneeL: knee(B.thighL), kneeR: knee(B.thighR), hipL: hip(B.thighL), hipR: hip(B.thighR), elbowL: knee(B.uarmL), elbowR: knee(B.uarmR), handL: P(B.handL)[1] / tall, handR: P(B.handR)[1] / tall,
		air: (Math.min(P(B.footL)[1], P(B.footR)[1]) - r.ankle) * 100, width: v3.dot(v3.sub(P(B.footL), P(B.footR)), l) * 100, over: v3.dot(v3.sub(com, feet), f) * 100,
	};
};

/** What an athlete is doing, coarsely enough to have an expected posture. */
export type Manner = "stand" | "walk" | "jog" | "run" | "guard" | "work" | "sit";
/** Where the back should be in each: [low, high]. Only what has a right answer is judged. */
export const BANDS: Record<Manner, Partial<Record<Metric, [number, number]>>> = {
	stand: { head: [-15, 32], width: [12, 55], pelvis: [-6, 8], chest: [-6, 8], round: [-8, 10], lean: [-4, 6], poke: [-3, 4], shoulders: [-4, 2], shrug: [-3, 3] },
	walk: { pelvis: [-6, 9], chest: [-5, 10], round: [-8, 10], lean: [-3, 8], poke: [-3, 4], shoulders: [-4, 2], shrug: [-3, 3] },
	jog: { pelvis: [-4, 14], chest: [0, 17], round: [-8, 12], lean: [0, 14], poke: [-3, 4], shoulders: [-4, 2], shrug: [-3, 3] },
	run: { pelvis: [0, 22], chest: [4, 25], round: [-8, 13], lean: [3, 22], poke: [-3, 4], shoulders: [-4, 2], shrug: [-3, 3] },
	guard: { width: [10, 80], pelvis: [0, 28], chest: [4, 34], round: [-8, 14], lean: [2, 30], poke: [-3, 4], shoulders: [-4, 3], shrug: [-3, 3] },
	work: { round: [-15, 24] },
	sit: { round: [-10, 26] },
};
/** The readings outside their band, worst first, each with how far out in band widths. */
export const faults = (r: Reading, m: Manner): { metric: Metric; value: number; off: number }[] => (Object.entries(BANDS[m]) as [Metric, [number, number]][]).map(([metric, [lo, hi]]) => ({ metric, value: r[metric], off: Math.max(lo - r[metric], r[metric] - hi, 0) / (hi - lo) })).filter((x) => x.off > 0).sort((a, b) => b.off - a.off);
