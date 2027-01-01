/**
 * Where every board hangs, and where its picture lives.
 *
 * There is one canvas for the whole hall, a texel to a lamp, and each board shows its own slice. Boards are placed by
 * bearing (radians clockwise from twelve, as the Keep reads its heading), so what a board shows can be true of the spot
 * it stands on: that is what lets the coping say when the Window will reach it.
 */
export const KIND = { coping: 0, fascia: 1, crown: 2, blade: 3, oculus: 4 } as const;
export type Kind = keyof typeof KIND;
/** Radius, foot, height (m) and lamps up. `out` boards are read from outside their own ring. */
export interface Lane { r: number; y: number; h: number; dots: number; out?: true }

/** Two metres of yellow gate either side of twelve and of six (3.3): pads, not lamps, because people climb over them. */
export const GATE = 2 / 18;
/** The fascia runs 224 of its own heights round, the least length on which the kit's travelling objects (16) and its painted wall (14) both close. */
const FASCIA_R = 21.53;
export const LANES: Record<Kind, Lane> = {
	coping: { r: 17.985, y: 0.02, h: 0.86, dots: 64 },
	fascia: { r: FASCIA_R, y: 1.3, h: (2 * Math.PI * FASCIA_R) / 224, dots: 40 },
	crown: { r: 4.4, y: 12.35, h: 3, dots: 192, out: true },
	blade: { r: 40.8, y: 13.05, h: 4.2, dots: 112 },
	oculus: { r: 4.15, y: 12.3, h: 8.3, dots: 224 },
};
export const BLADES = 24, BLADE_W = 1.5, SHEET_W = 4096, GUTTER = 3;

/** One rectangle of the canvas: its place there, the bearings it spans, and how far along its lane it begins and ends (in board heights). */
export interface Seg { kind: Kind; index: number; x: number; y: number; w: number; h: number; b0: number; b1: number; s0: number; s1: number; len: number }
const T = 2 * Math.PI;

export const layout = (): { segs: Seg[]; height: number } => {
	const segs: Seg[] = []; let x = GUTTER, y = GUTTER, tall = 0;
	const place = (s: Omit<Seg, "x" | "y">): void => { if (x + s.w + GUTTER > SHEET_W) { x = GUTTER; y += tall + 2 * GUTTER; tall = 0; } segs.push({ ...s, x, y }); x += s.w + 2 * GUTTER; tall = Math.max(tall, s.h); };
	const run = (kind: Kind, index: number, b0: number, b1: number, from: number, len: number): void => { const L = LANES[kind], s1 = from + (Math.abs(b1 - b0) * L.r) / L.h; place({ kind, index, w: Math.round((s1 - from) * L.dots), h: L.dots, b0, b1, s0: from, s1, len }); };
	for (let k = 0; k < 2; k++) { const b0 = k * Math.PI + GATE, b1 = (k + 1) * Math.PI - GATE; run("coping", k, b0, b1, 0, ((b1 - b0) * LANES.coping.r) / LANES.coping.h); }
	for (let k = 0; k < 3; k++) run("fascia", k, (k / 3) * T, ((k + 1) / 3) * T, (k / 3) * 224, 224);
	// The crown is read from outside, so its words run against the clock. Its first face looks south, at the gantry.
	const c = LANES.crown, face = Math.PI + Math.PI / 4; run("crown", 0, face, face - T, 0, (T * c.r) / c.h);
	const b = LANES.blade; for (let k = 0; k < BLADES; k++) { const m = ((k + 0.5) / BLADES) * T, a = BLADE_W / 2 / b.r; run("blade", k, m - a, m + a, 0, BLADE_W / b.h); }
	const o = LANES.oculus; place({ kind: "oculus", index: 0, w: o.dots, h: o.dots, b0: 0, b1: T, s0: 0, s1: 1, len: 1 });
	return { segs, height: y + tall + GUTTER };
};
