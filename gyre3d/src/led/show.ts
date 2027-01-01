/**
 * What the boards are doing at film second t.
 *
 * A real hall has somebody at a desk pressing buttons, and a show built that way remembers what was pressed: scrub it and
 * the boards are left in the wrong night. Here the desk is read off the event list, so a replay finds the hall lit the
 * way it was, and nothing on a board knows more than the crowd does.
 */
import { clamp, smooth, wrapPi, type Film } from "../film/film";
import { G, type FilmEvent } from "../film/record";
import type { Phase } from "../play";

export const TAKE = { score: 1, two: 2, block: 3, foul: 4, off: 5, turn: 6, win: 7, walk: 8 } as const;
export type TakeKind = keyof typeof TAKE;
/** A moment that takes every board, spreading round the hall from the bearing it happened on. */
export interface Take { kind: TakeKind; age: number; dur: number; origin: number; side: 0 | 1 | -1; hero: string; top: string; foot: string }
export interface Show {
	/** The boards' own clock: film time, running on through an interval that the film sits out. */
	clock: number; heading: number; rate: number; open: number; calm: number;
	score: [number, number]; /** Seconds left in the Turn, or -1 when there is no match. */ left: number; turn: number; owner: 0 | 1 | -1; mood: [number, number];
	/** The last ten seconds of a Turn, or -1. */
	count: number;
	shot: { k: number; from: number; u: number; side: 0 | 1 } | null; ball: { bearing: number; r: number } | null;
	take: Take | null; fact: string;
}
/** Where the evening has got to, for the parts of it that are not film. */
export interface House { phase: Phase; u: number }
export interface Names { club: [string, string]; abbrev: [string, string]; who(id: string): { name: string; number: number; side: 0 | 1 } }

const D = Math.PI / 180, LASTS: Record<TakeKind, number> = { score: 4.6, two: 5.4, block: 2.4, foul: 3.6, off: 4.2, turn: 4, win: 1e9, walk: 1e9 };
/** Which of two moments has the boards when both are running. */
const RANK: Record<TakeKind, number> = { block: 1, turn: 2, foul: 3, score: 4, two: 4, off: 5, win: 9, walk: 9 };
const FOUL: Partial<Record<string, string>> = { crowding: "CROWDING", holding: "HOLDING", pushing: "PUSHING", wardenContact: "ON THE WARDEN", plugging: "PLUGGING", highContact: "HIGH CONTACT", dissent: "DISSENT", simulation: "SIMULATION", footLift: "FOOT LIFT", deadBallInterference: "DEAD BALL" };
const caps = (s: string): string => s.toUpperCase();
export const TURN = (n: number): string => (n <= 3 ? `TURN ${n}` : n === 4 ? "SUDDEN TURN" : "SHOOTOUT");

export const takeOf = (e: FilmEvent, t: number, N: Names): Take | null => {
	const age = t - e.film, line = `${N.abbrev[0]} ${e.score[0]} - ${e.score[1]} ${N.abbrev[1]}`, mk = (kind: TakeKind, side: 0 | 1 | -1, hero: string, top: string, foot: string, at = e.heading): Take | null => (age < LASTS[kind] ? { kind, age, dur: LASTS[kind], origin: at * D, side, hero, top: caps(top), foot: caps(foot) } : null);
	const tag = (id: string): string => { const p = N.who(id); return `${p.name.split(" ").slice(-1)[0]} ${p.number}`; };
	switch (e.kind) {
		case "score": return e.points >= 2 ? mk("two", e.side === "home" ? 0 : 1, "TWO POINTS", tag(e.player), line, e.headingAtEntry) : mk("score", e.side === "home" ? 0 : 1, "SCORE", tag(e.player), line, e.headingAtEntry);
		case "shot": return e.outcome === "blocked_warden" && e.blocker ? mk("block", N.who(e.blocker).side, "DENIED", tag(e.blocker), "THE WARDEN HOLDS") : null;
		case "foul": return e.class !== "major" ? null : e.sanction === "dismissal" ? mk("off", e.side === "home" ? 0 : 1, "DISMISSED", tag(e.offender), "STILL SHOT TO FOLLOW") : mk("foul", e.side === "home" ? 0 : 1, "MAJOR FOUL", tag(e.offender), FOUL[e.type] ?? "STILL SHOT TO FOLLOW");
		case "turnStart": return mk("turn", -1, TURN(e.turn), "THE KEEP TURNS", e.direction === "cw" ? "WITH THE CLOCK" : "AGAINST THE CLOCK");
		case "matchEnd": { const s = e.winner === "home" ? 0 : 1; return mk("win", s, `${N.abbrev[s]} WIN`, N.club[s], line); }
		default: return null;
	}
};
const pick = (F: Film, t: number, N: Names): Take | null => {
	let best: Take | null = null; const last = F.events[F.events.length - 1], E = F.eventsBetween(t - 6, t); if (last?.kind === "matchEnd" && last.film <= t) E.push(last);
	for (const e of E) { const k = takeOf(e, t, N); if (k && (!best || RANK[k.kind] >= RANK[best.kind])) best = k; } return best;
};
/** Film stops at the last whistle, a frame short of the result, so the winners are timed by the house. */
const won = (F: Film, u: number, N: Names): Take | null => { const e = F.events[F.events.length - 1]; return e?.kind === "matchEnd" ? takeOf(e, e.film + u, N) : null; };
/** Titles, then each side in its own colours: the times are the line-up graphics' own (ui/hud.ts). */
const walk = (u: number, N: Names): Take => { const s: 0 | 1 | -1 = u < 4 ? -1 : u < 8.3 ? 0 : 1; return { kind: "walk", age: u - (s < 0 ? 0 : s ? 8.3 : 4), dur: 1e9, origin: s === 1 ? Math.PI : 0, side: s, hero: "", top: "", foot: "" }; };

/** The house lights: down for the walk-out, half up between Turns, down again for the winners. Play is always fully lit. */
export const houseAt = ({ phase, u }: House): number => (phase === "intro" ? 0.05 + 0.95 * smooth(10.6, 12.9, u) : phase === "break" ? 1 - 0.6 * smooth(0, 1.2, u) * (1 - smooth(10, 11.4, u)) : phase === "end" ? 1 - 0.75 * smooth(0, 2, u) : 1);

export const showAt = (F: Film, t: number, house: House, N: Names, mood: [number, number], facts: readonly string[] = []): Show => {
	const lo = F.sceneStart(t), hi = F.sceneEnd(t), a = clamp(t - 0.4, lo, hi), b = clamp(t + 0.4, lo, hi), live = house.phase === "live", clock = t + (live ? 0 : house.u);
	const rate = b - a > 0.1 ? ((F.num(b, G.heading) - F.num(a, G.heading)) / (b - a)) * D : 0, playing = F.step(t, G.phase) === 0, left = F.num(t, G.clock);
	let calm = 0; for (let i = 0; i < 6; i++) calm += F.step(clamp(t - i * 0.12, lo, hi), G.phase) === 0 ? 1 / 6 : 0;
	const f = F.flightAt(t), p = F.ball(t), bearing = (x: number, y: number): number => Math.atan2(x, y); let shot: Show["shot"] = null;
	if (live && f?.purpose === "shot" && f.by >= 0) { const o = F.ball(f.start + 1e-3), u = clamp((t - f.start) / Math.max(0.05, f.end - f.start)); shot = { k: smooth(0, 0.18, u), from: bearing(o.x, o.y), u, side: F.players[f.by]?.side ?? 0 }; }
	let owner: 0 | 1 | -1 = -1; const E = F.eventsBetween(t - 30, t); for (let i = E.length - 1; i >= 0; i--) { const e = E[i]; if (e.kind === "score") break; if (e.kind === "play" || e.kind === "catch") { owner = e.side === "home" ? 0 : 1; break; } }
	return {
		clock, heading: wrapPi(F.num(t, G.heading) * D), rate: live ? rate : 0, open: live && F.step(t, G.phase) !== 2 ? 1 : 0.35, calm: live ? calm : 0, score: [F.step(t, G.home), F.step(t, G.away)], left, turn: F.step(t, G.turn), owner, mood,
		count: live && playing && left <= 10 && left > 0 && F.step(t, G.turn) <= 4 ? Math.ceil(left) : -1, shot, ball: live && p.visible ? { bearing: bearing(p.x, p.y), r: Math.hypot(p.x, p.y) } : null,
		take: house.phase === "intro" ? walk(house.u, N) : house.phase === "break" ? null : house.phase === "end" ? won(F, house.u, N) : pick(F, t, N), fact: facts.length ? facts[Math.floor(clock / 16) % facts.length] : "",
	};
};
/** An empty hall between fixtures: the loop and the Window, and nobody to shout for. */
export const idleShow = (real: number, heading: number): Show => ({ clock: real, heading: wrapPi(heading), rate: 0.105, open: 1, calm: 0, score: [0, 0], left: -1, turn: 0, owner: -1, mood: [0.12, 0.12], count: -1, shot: null, ball: null, take: null, fact: "SEVEN A SIDE, ONE WINDOW" });
