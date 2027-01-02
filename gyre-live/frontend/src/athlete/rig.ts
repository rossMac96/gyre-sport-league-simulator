/**
 * The skeleton: forward kinematics, two-bone IK and clip blending over flat arrays.
 *
 * Every bone's rotation is relative to a T pose whose axes are the body's own (x to the
 * athlete's left, y up, z ahead), so an identity pose is a T, a procedural layer can be
 * written in plain directions, and clips from another skeleton drop straight in. The
 * mesh is bound in an A pose; `align` carries each bone from the T back to its bind.
 */
import type { AthleteAsset, Clip } from "./asset";
import type { NumericArray } from "./types";

export const B = {
	pelvis: 0, spine1: 1, spine2: 2, spine3: 3, neck: 4, head: 5,
	clavL: 6, uarmL: 7, larmL: 8, handL: 9, fing1L: 10, fing2L: 11, thumbL: 12, thighL: 13, calfL: 14, footL: 15, toeL: 16,
	clavR: 17, uarmR: 18, larmR: 19, handR: 20, fing1R: 21, fing2R: 22, thumbR: 23, thighR: 24, calfR: 25, footR: 26, toeR: 27,
} as const;
export const BONES = 28;
export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];

export const v3 = {
	add: (a: V3, b: V3): V3 => [a[0]! + b[0]!, a[1]! + b[1]!, a[2]! + b[2]!],
	sub: (a: V3, b: V3): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!],
	mul: (a: V3, s: number): V3 => [a[0]! * s, a[1]! * s, a[2]! * s],
	mad: (a: V3, b: V3, s: number): V3 => [a[0]! + b[0]! * s, a[1]! + b[1]! * s, a[2]! + b[2]! * s],
	dot: (a: V3, b: V3): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!,
	cross: (a: V3, b: V3): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!],
	len: (a: V3): number => Math.sqrt(a[0]! * a[0]! + a[1]! * a[1]! + a[2]! * a[2]!),
	norm: (a: V3): V3 => { const l = Math.sqrt(a[0]! * a[0]! + a[1]! * a[1]! + a[2]! * a[2]!) || 1; return [a[0]! / l, a[1]! / l, a[2]! / l]; },
	lerp: (a: V3, b: V3, t: number): V3 => [a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t, a[2]! + (b[2]! - a[2]!) * t],
};
export const q4 = {
	mul: (a: Q4, b: Q4): Q4 => [
		a[3]! * b[0]! + a[0]! * b[3]! + a[1]! * b[2]! - a[2]! * b[1]!,
		a[3]! * b[1]! - a[0]! * b[2]! + a[1]! * b[3]! + a[2]! * b[0]!,
		a[3]! * b[2]! + a[0]! * b[1]! - a[1]! * b[0]! + a[2]! * b[3]!,
		a[3]! * b[3]! - a[0]! * b[0]! - a[1]! * b[1]! - a[2]! * b[2]!],
	conj: (a: Q4): Q4 => [-a[0]!, -a[1]!, -a[2]!, a[3]!],
	rot: (q: Q4, v: V3): V3 => {
		const tx = 2 * (q[1]! * v[2]! - q[2]! * v[1]!), ty = 2 * (q[2]! * v[0]! - q[0]! * v[2]!), tz = 2 * (q[0]! * v[1]! - q[1]! * v[0]!);
		return [v[0]! + q[3]! * tx + q[1]! * tz - q[2]! * ty, v[1]! + q[3]! * ty + q[2]! * tx - q[0]! * tz, v[2]! + q[3]! * tz + q[0]! * ty - q[1]! * tx];
	},
	axis: (x: number, y: number, z: number, a: number): Q4 => { const s = Math.sin(a / 2); return [x * s, y * s, z * s, Math.cos(a / 2)]; },
	/** Yaw then pitch then roll about the body's own axes: +yaw turns left, +pitch bows forward, +roll leans to the athlete's right. */
	ypr: (yaw: number, pitch: number, roll: number): Q4 => q4.mul(q4.axis(0, 1, 0, yaw), q4.mul(q4.axis(1, 0, 0, pitch), q4.axis(0, 0, 1, roll))),
	norm: (a: Q4): Q4 => { const l = Math.sqrt(a[0]! ** 2 + a[1]! ** 2 + a[2]! ** 2 + a[3]! ** 2) || 1; return [a[0]! / l, a[1]! / l, a[2]! / l, a[3]! / l]; },
	nlerp: (a: Q4, b: Q4, t: number): Q4 => {
		const s = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]! < 0 ? -t : t, u = 1 - t;
		return q4.norm([a[0]! * u + b[0]! * s, a[1]! * u + b[1]! * s, a[2]! * u + b[2]! * s, a[3]! * u + b[3]! * s]);
	},
	fromTo: (a: V3, b: V3): Q4 => {
		const d = v3.dot(a, b);
		if (d < -0.9999) { const p: V3 = Math.abs(a[0]!) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const c = v3.norm(v3.cross(a, p)); return [c[0]!, c[1]!, c[2]!, 0]; }
		const c = v3.cross(a, b); return q4.norm([c[0]!, c[1]!, c[2]!, 1 + d]);
	},
	/** The rotation taking the orthonormal pair (a1, a2) to (b1, b2); the second of each is squared up to the first. */
	frame: (a1: V3, a2: V3, b1: V3, b2: V3): Q4 => {
		const q = q4.fromTo(a1, b1);
		const c = q4.rot(q, a2); const t = v3.norm(v3.mad(b2, b1, -v3.dot(b2, b1)));
		const ang = Math.atan2(v3.dot(v3.cross(c, t), b1), v3.dot(c, t));
		return q4.mul(q4.axis(b1[0]!, b1[1]!, b1[2]!, ang), q);
	},
};

const canonical: Record<string, V3> = {
	uarm_l: [1, 0, 0], larm_l: [1, 0, 0], hand_l: [1, 0, 0], fing1_l: [1, 0, 0], fing2_l: [1, 0, 0],
	uarm_r: [-1, 0, 0], larm_r: [-1, 0, 0], hand_r: [-1, 0, 0], fing1_r: [-1, 0, 0], fing2_r: [-1, 0, 0],
	thigh_l: [0, -1, 0], calf_l: [0, -1, 0], thigh_r: [0, -1, 0], calf_r: [0, -1, 0],
	foot_l: [0, -0.4, 0.917], foot_r: [0, -0.4, 0.917],
};
const childOf: Record<string, string> = { uarm: "larm", larm: "hand", hand: "fing1", fing1: "fing2", thigh: "calf", calf: "foot", foot: "toe" };

export class Rig {
	/** Local rotations, world rotations (4 each) and world positions (3 each). */
	readonly q = new Float64Array(BONES * 4);
	readonly g = new Float64Array(BONES * 4);
	readonly p = new Float64Array(BONES * 3);
	readonly off: V3[] = []; readonly bind: V3[] = []; readonly align: Q4[] = [];
	readonly parent: number[];
	readonly thigh: number; readonly calf: number; readonly uarm: number; readonly larm: number; readonly hand: number; readonly hipHeight: number; readonly ankle: number;
	constructor(readonly asset: AthleteAsset, readonly mix: number, readonly scale: number) {
		const { bones, parent } = asset;
		const { jointsM, jointsF } = asset;
		this.parent = parent;
		const J: V3[] = bones.map((_, i): V3 => [0, 1, 2].map((k) => jointsM[i]![k]! + (jointsF[i]![k]! - jointsM[i]![k]!) * mix) as V3);
		bones.forEach((name, i) => {
			const c = canonical[name]!, [stem, side] = name.split("_");
			const child = side && childOf[stem!]! ? bones.indexOf(`${childOf[stem!]!}_${side}`) : -1;
			let a: Q4 = [0, 0, 0, 1];
			if (c && child >= 0) a = q4.fromTo(v3.norm(v3.sub(J[child]!, J[i]!)), v3.norm(c));
			else if (c) a = this.align[parent[i]!]!;
			else if (stem === "thumb" || stem === "toe") a = this.align[parent[i]!]!;
			this.align[i] = a; this.bind[i] = J[i]!;
			this.off[i] = parent[i]! < 0 ? [0, 0, 0] : v3.mul(q4.rot(this.align[parent[i]!]!, v3.sub(J[i]!, J[parent[i]!]!)), scale);
		});
		const l = (i: number) => v3.len(this.off[i]!);
		this.thigh = l(B.calfL); this.calf = l(B.footL); this.uarm = l(B.larmL); this.larm = l(B.handL); this.hand = l(B.fing1L);
		this.hipHeight = J[0]![1]! * scale; this.ankle = J[B.footL]![1]! * scale + 0.016;
		this.reset();
	}
	reset(): void { this.q.fill(0); for (let i = 0; i < BONES; i++) this.q[i * 4 + 3] = 1; }
	getQ(i: number): Q4 { const o = i * 4, q = this.q; return [q[o]!, q[o + 1]!, q[o + 2]!, q[o + 3]!]; }
	setQ(i: number, v: Q4): void { const o = i * 4, q = this.q; q[o] = v[0]!; q[o + 1] = v[1]!; q[o + 2] = v[2]!; q[o + 3] = v[3]!; }
	getG(i: number): Q4 { const o = i * 4, q = this.g; return [q[o]!, q[o + 1]!, q[o + 2]!, q[o + 3]!]; }
	getP(i: number): V3 { const o = i * 3, p = this.p; return [p[o]!, p[o + 1]!, p[o + 2]!]; }
	/** Rotate a bone within its parent, after what it already does. */
	turn(i: number, r: Q4): void { this.setQ(i, q4.mul(r, this.getQ(i))); }
	/** Solve world transforms from bone `from` down; the pelvis keeps the position it has. */
	fk(from = 0): void {
		const { q, g, p, parent, off } = this;
		for (let i = from; i < BONES; i++) {
			const pa = parent[i]!, o = i * 4;
			if (pa < 0) { g[o] = q[o]!; g[o + 1] = q[o + 1]!; g[o + 2] = q[o + 2]!; g[o + 3] = q[o + 3]!; continue; }
			const a = pa * 4, ax = g[a]!, ay = g[a + 1]!, az = g[a + 2]!, aw = g[a + 3]!, bx = q[o]!, by = q[o + 1]!, bz = q[o + 2]!, bw = q[o + 3]!;
			g[o] = aw * bx + ax * bw + ay * bz - az * by; g[o + 1] = aw * by - ax * bz + ay * bw + az * bx;
			g[o + 2] = aw * bz + ax * by - ay * bx + az * bw; g[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
			const v = off[i]!, tx = 2 * (ay * v[2]! - az * v[1]!), ty = 2 * (az * v[0]! - ax * v[2]!), tz = 2 * (ax * v[1]! - ay * v[0]!);
			p[i * 3] = p[pa * 3]! + v[0]! + aw * tx + ay * tz - az * ty;
			p[i * 3 + 1] = p[pa * 3 + 1]! + v[1]! + aw * ty + az * tx - ax * tz;
			p[i * 3 + 2] = p[pa * 3 + 2]! + v[2]! + aw * tz + ax * ty - ay * tx;
		}
	}
	/** Set a bone's world rotation; the caller re-solves below it. */
	setWorld(i: number, w: Q4): void { this.setQ(i, q4.norm(q4.mul(q4.conj(this.getG(this.parent[i]!)), w))); }

	/** Put the ankle on `target`, knee toward `pole`, the sole rotated to `foot`. */
	leg(side: 0 | 1, target: V3, pole: V3, foot: Q4): void {
		const t = side ? B.thighR : B.thighL, H = this.getP(t), L1 = this.thigh, L2 = this.calf;
		let d = v3.sub(target, H); let D = v3.len(d); const max = (L1 + L2) * 0.997;
		if (D > max) { d = v3.mul(d, max / D); D = max; }
		const u = v3.norm(d), a = Math.min(1, Math.max(-1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D)));
		const pr = v3.norm(v3.mad(pole, u, -v3.dot(pole, u)));
		const knee = v3.add(H, v3.add(v3.mul(u, L1 * a), v3.mul(pr, L1 * Math.sqrt(1 - a * a))));
		const d1 = v3.norm(v3.sub(knee, H)), d2 = v3.norm(v3.sub(v3.add(H, d), knee));
		this.setWorld(t, q4.frame([0, -1, 0], [0, 0, 1], d1, pr)); this.fk1(t);
		this.setWorld(t + 1, q4.frame([0, -1, 0], [0, 0, 1], d2, pr)); this.fk1(t + 1);
		this.setWorld(t + 2, foot); this.fk1(t + 2); this.fk1(t + 3);
	}
	/**
	 * Take the wrist `w` of the way to `target`: elbow toward `pole`, palm facing `palm` when given.
	 * The hand travels, not the joints. Mixing joint angles took an arm from hanging to overhead by
	 * the shortest rotation, which is round behind the back.
	 */
	arm(side: 0 | 1, target: V3, pole: V3, palm: V3 | null, w: number): void {
		if (w <= 0.001) return;
		const c = side ? B.uarmR : B.uarmL, S = this.getP(c), L1 = this.uarm, L2 = this.larm, sx = side ? -1 : 1, X: V3 = [sx, 0, 0], max = (L1 + L2) * 0.992, min = 0.16, part = w < 0.999, was = part ? [this.getG(c), this.getG(c + 1), this.getG(c + 2)] : null;
		let d = v3.sub(target, S);
		if (part) {
			const E = v3.sub(this.getP(c + 1), S), h = v3.sub(this.getP(c + 2), S), lh = v3.len(h) || 1e-6, ld = Math.min(max, Math.max(min, v3.len(d))), a = v3.mul(h, 1 / lh), b = v3.norm(d), far = (1 - v3.dot(a, b)) / 2, F = q4.rot(this.getG(B.spine3), [sx * 0.35, 0, 1]);
			d = v3.mul(v3.norm(v3.mad(v3.lerp(a, b, w), F, 3.2 * w * (1 - w) * far)), lh + (ld - lh) * w);
			const out = v3.mad(E, a, -v3.dot(E, a)), lo = v3.len(out); pole = v3.lerp(lo > 0.01 ? v3.mul(out, 1 / lo) : pole, v3.norm(pole), w);
		}
		let D = v3.len(d);
		if (D > max) { d = v3.mul(d, max / D); D = max; } else if (D < min) { d = v3.mul(v3.norm(d), min); D = min; }
		const u = v3.norm(d), a = Math.min(1, Math.max(-1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D)));
		const pr = v3.norm(v3.mad(pole, u, -v3.dot(pole, u)));
		const elbow = v3.add(S, v3.add(v3.mul(u, L1 * a), v3.mul(pr, L1 * Math.sqrt(1 - a * a))));
		const d1 = v3.norm(v3.sub(elbow, S)), d2 = v3.norm(v3.sub(v3.add(S, d), elbow));
		// The forearm folds toward the T pose's front, so "ahead" for both bones is away from the elbow's point.
		const bend = v3.mul(pr, -1);
		/** Keep the roll the bone had, on its new line, and give it up as the reach takes over. */
		const ease = (k: number, dir: V3, want: Q4): Q4 => { if (!was) return want; const g = was[k]!; return q4.nlerp(q4.mul(q4.fromTo(v3.norm(q4.rot(g, X)), dir), g), want, w); };
		this.setWorld(c, ease(0, d1, q4.frame(X, [0, 0, 1], d1, bend))); this.fk1(c);
		const low = q4.frame(X, [0, 0, 1], d2, bend), flat = palm ? q4.frame(X, [0, -1, 0], d2, palm) : low;
		this.setWorld(c + 1, ease(1, d2, palm ? q4.nlerp(low, flat, 0.5) : low)); this.fk1(c + 1);
		this.setWorld(c + 2, was ? q4.nlerp(q4.mul(this.getG(c + 1), q4.mul(q4.conj(was[1]!), was[2]!)), flat, w) : flat);
		for (let k = 2; k < 6; k++) this.fk1(c + k);
	}
	/** Solve one bone from its (already solved) parent. */
	fk1(i: number): void {
		const pa = this.parent[i]!, G = this.getG(pa), w = q4.mul(G, this.getQ(i)), v = q4.rot(G, this.off[i]!), o = i * 4, p = this.p;
		this.g[o] = w[0]!; this.g[o + 1] = w[1]!; this.g[o + 2] = w[2]!; this.g[o + 3] = w[3]!;
		p[i * 3] = p[pa * 3]! + v[0]!; p[i * 3 + 1] = p[pa * 3 + 1]! + v[1]!; p[i * 3 + 2] = p[pa * 3 + 2]! + v[2]!;
	}
	/**
	 * Write the bones as 3x4 skinning matrices, row-major, 12 floats each.
	 * An optional world transform lets one instanced squad draw athletes at
	 * different resolved pitch positions without giving each athlete a renderer.
	 */
	write(out: NumericArray, at: number, world?: { position: V3; yaw: number }): void {
		const s = this.scale;
		for (let i = 0; i < BONES; i++) {
			const localQ = q4.mul(this.getG(i), this.align[i]!), b = this.bind[i]!, o = at + i * 12;
			const turn = world === undefined ? null : q4.axis(0, 1, 0, world.yaw);
			const [x, y, z, w] = turn === null ? localQ : q4.mul(turn, localQ);
			const localP = this.getP(i);
			const p = turn === null || world === undefined ? localP : v3.add(q4.rot(turn, localP), world.position);
			const m0 = (1 - 2 * (y * y + z * z)) * s, m1 = 2 * (x * y - z * w) * s, m2 = 2 * (x * z + y * w) * s;
			const m3 = 2 * (x * y + z * w) * s, m4 = (1 - 2 * (x * x + z * z)) * s, m5 = 2 * (y * z - x * w) * s;
			const m6 = 2 * (x * z - y * w) * s, m7 = 2 * (y * z + x * w) * s, m8 = (1 - 2 * (x * x + y * y)) * s;
			out[o] = m0; out[o + 1] = m1; out[o + 2] = m2; out[o + 3] = p[0]! - (m0 * b[0]! + m1 * b[1]! + m2 * b[2]!);
			out[o + 4] = m3; out[o + 5] = m4; out[o + 6] = m5; out[o + 7] = p[1]! - (m3 * b[0]! + m4 * b[1]! + m5 * b[2]!);
			out[o + 8] = m6; out[o + 9] = m7; out[o + 10] = m8; out[o + 11] = p[2]! - (m6 * b[0]! + m7 * b[1]! + m8 * b[2]!);
		}
	}
}

/** Read a clip into local rotations; the pelvis offset (in hip heights) comes back. Phase is 0..1 for loops, seconds otherwise. */
export const sampleClip = (c: Clip, time: number, loop: boolean, out: NumericArray): V3 => {
	const N = c.frames - 1, stride = (BONES + 1) * 4;
	let f = (time / c.dur) * N;
	f = loop ? ((f % N) + N) % N : Math.max(0, Math.min(N - 1e-6, f));
	const i = Math.floor(f), t = f - i, a = i * stride, b = (i + 1) * stride, d = c.data;
	for (let k = 0; k < BONES * 4; k += 4) {
		let dot = 0; for (let j = 0; j < 4; j++) dot += d[a + k + j]! * d[b + k + j]!;
		const s = dot < 0 ? -t : t; let l = 0;
		for (let j = 0; j < 4; j++) { const v = d[a + k + j]! * (1 - t) + d[b + k + j]! * s; out[k + j] = v; l += v * v; }
		l = 1 / Math.sqrt(l); for (let j = 0; j < 4; j++) out[k + j] = out[k + j]! * l;
	}
	const o = BONES * 4;
	return [0, 1, 2].map((j) => d[a + o + j]! * (1 - t) + d[b + o + j]! * t) as V3;
};
/** dst <- dst toward src by w over a span of bones. */
export const blendPose = (dst: NumericArray, src: NumericArray, w: number, from = 0, to = BONES): void => {
	if (w <= 0) return;
	for (let k = from * 4; k < to * 4; k += 4) {
		const s = dst[k]! * src[k]! + dst[k + 1]! * src[k + 1]! + dst[k + 2]! * src[k + 2]! + dst[k + 3]! * src[k + 3]! < 0 ? -w : w;
		let l = 0; for (let j = 0; j < 4; j++) { const v = dst[k + j]! * (1 - w) + src[k + j]! * s; dst[k + j] = v; l += v * v; }
		l = 1 / Math.sqrt(l); for (let j = 0; j < 4; j++) dst[k + j] = dst[k + j]! * l;
	}
};
