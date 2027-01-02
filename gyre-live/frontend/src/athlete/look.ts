/** What an athlete looks like: body, skin, hair and kit, all derived from ids so a player is the same person every night. */
import * as THREE from "three";

export interface Kit { a: string; b: string; shorts: string; socks: string; pattern: number; band: string }
export interface Look {
	mix: number; scale: number; skin: string; hair: string; hairStyle: number; eye: string; stubble: number; boot: string;
	kit: Kit; number: number; nameRow: number;
}

export const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** A small seeded stream; presentation only, so it owes the engine's Rng nothing. */
export const stream = (seed: string | number) => {
	let a = typeof seed === "number" ? seed >>> 0 : hash(seed);
	return (): number => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};
const SKIN = ["#f0c8a8", "#e8b48e", "#dca27a", "#cf9068", "#b97a52", "#a06543", "#875336", "#6d412b", "#553222", "#40261b"];
const HAIR = ["#17120f", "#17120f", "#1f1712", "#2b1d14", "#3f2a1b", "#5b3c22", "#8a5f34", "#c39a5b", "#8c3f1e", "#6f6a66"];
const EYES = ["#3a2415", "#4a2f1b", "#5b4a2a", "#4d6a4a", "#47708f", "#5f7f95"];
const BOOTS = ["#f4f6f6", "#f4f6f6", "#15181c", "#ef7d22", "#e8e23c", "#5fb3e0", "#d9d9d9"];

export const lookOf = (id: string, heightCm: number, kit: Kit, number: number, nameRow: number): Look => {
	const r = stream(id), pick = <T,>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
	// Two overlapping humps rather than a coin: the sport is mixed, and so is everyone in it.
	const f = r() < 0.46, mix = Math.max(-0.18, Math.min(1.15, (f ? 0.92 : 0.06) + (r() - 0.5) * 0.36));
	const tone = Math.floor(r() * SKIN.length), dark = tone > 5;
	const styles = f ? [4, 5, 5, 7, 6, 3, 1, 4] : [0, 1, 1, 2, 2, 1, 3, 6];
	let hairStyle = pick(styles);
	if (!dark && hairStyle === 3 && r() < 0.6) hairStyle = 2;
	return {
		mix, scale: heightCm / (168.5 - 4.5 * mix) / 1.0, skin: SKIN[tone]!, hair: dark ? HAIR[Math.floor(r() * 4)]! : pick(HAIR), hairStyle,
		eye: dark ? EYES[Math.floor(r() * 2)]! : pick(EYES), stubble: f ? 0 : r() < 0.5 ? r() * 0.8 : 0, boot: pick(BOOTS), kit, number, nameRow,
	};
};
export const rgb = (c: string): [number, number, number] => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
export const luma = (c: string): number => { const [r, g, b] = rgb(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
