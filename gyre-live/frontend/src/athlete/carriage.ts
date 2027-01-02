/**
 * How the clips hold themselves up.
 *
 * The library's mannequin stands like a brawler: hips tucked under, the two upper spine
 * joints folded eleven degrees each, the neck craned back to see over it. Every clip has
 * it (21 degrees of rounding at rest, 37 at a jog, 62 in a crouch), so everybody on the
 * floor was a hunchback whatever was layered on top. Here each clip keeps its movement and
 * loses its average trunk: the mean pitch of every joint from hips to skull is swapped for
 * a carriage chosen for that gait, and the arms are let hang as they did.
 */
import type { Clip } from "./asset";
import { B, BONES, q4, type Q4 } from "./rig";

const D = Math.PI / 180;
/** Mean forward tilt in degrees of hips, rib cage and skull. */
const HOLD: Record<string, [number, number, number]> = {
	Idle_Loop: [2, 0, 2], Idle_Talking_Loop: [2, 0, 2], Idle_FoldArms_Loop: [1, -1, 2], Idle_No_Loop: [2, 0, 4], Yes: [2, 0, 4],
	Walk_Loop: [3, 2, 3], Jog_Fwd_Loop: [7, 8, 4], Sprint_Loop: [11, 14, 6], Crouch_Idle_Loop: [24, 28, 8],
	Sitting_Idle_Loop: [-4, 8, 4], Sitting_Talking_Loop: [0, 9, 4],
};
const TRUNK = [B.pelvis, B.spine1, B.spine2, B.spine3, B.neck, B.head];
/** How the bend from hips to rib cage is shared out: most of it low, where a back does bend. */
const SHARE = [0.4, 0.35, 0.25];

export const carry = (name: string, c: Clip): Clip => {
	const stride = (BONES + 1) * 4, data = Float32Array.from(c.data), at = (f: number, b: number): Q4 => { const o = f * stride + b * 4; return [c.data[o]!, c.data[o + 1]!, c.data[o + 2]!, c.data[o + 3]!]; };
	const mean = TRUNK.map((b) => { let s = 0; for (let f = 0; f < c.frames; f++) { const q = at(f, b), a = 2 * Math.atan2(q[0]!, q[3]!); s += Math.atan2(Math.sin(a), Math.cos(a)); } return s / c.frames; });
	const was = mean[0]! + mean[1]! + mean[2]! + mean[3]!, hold = HOLD[name]!, hips = hold ? hold[0]! * D : mean[0]!, chest = hold ? hold[1]! * D : mean[0]! + (was - mean[0]!) * 0.25, skull = hold ? hold[2]! * D : Math.min(0.2, chest);
	const want = [hips, ...SHARE.map((k) => (chest - hips) * k), (skull - chest) * 0.45, (skull - chest) * 0.55], arms = (was - chest) * 0.9;
	const turn = (f: number, b: number, a: number): void => { const r = q4.mul(q4.axis(1, 0, 0, a), at(f, b)), o = f * stride + b * 4; for (let k = 0; k < 4; k++) data[o + k] = r[k]!; };
	for (let f = 0; f < c.frames; f++) { TRUNK.forEach((b, i) => turn(f, b, want[i]! - mean[i]!)); turn(f, B.uarmL, arms); turn(f, B.uarmR, arms); }
	return { ...c, data };
};
