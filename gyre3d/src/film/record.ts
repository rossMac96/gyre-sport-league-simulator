/**
 * The match as film.
 *
 * The engine publishes a snapshot; a viewer that only ever sees the present cannot wind
 * an arm up before the throw. So the whole match is solved ahead of playback in a
 * worker and packed here, and everything on screen is a pure function of film time:
 * scrubbing, replays and slow motion are the same picture the live pass drew.
 *
 * Film time is contiguous. The five-minute intervals are cut, so film seconds are not
 * engine seconds; every event and flight is stamped in film time as it is recorded.
 */
import { createLiveMatch } from "../../../src/engine/engine";
import type { MatchSnapshot, PlayerAction } from "../../../src/engine/live";
import type { MatchEvent } from "../../../src/engine/events";
import type { MatchRequest, MatchResult } from "../../../src/engine/types";
import { Rng, type RngState } from "../../../src/rng/Rng";

export const FPS = 25, DT = 1 / FPS, CHUNK = 250, MAX_PLAYERS = 24;
/** Floats per frame: the shared state. */
export const G = { t: 0, elapsed: 1, clock: 2, heading: 3, phase: 4, turn: 5, home: 6, away: 7, ball: 8, carrier: 9, bx: 10, by: 11, bh: 12, visible: 13, dir: 14, cut: 15 } as const, GN = 16;
/** Int16s per athlete per frame. */
export const A = { x: 0, y: 1, facing: 2, lift: 3, fatigue: 4, action: 5, flags: 6, ex: 7, ey: 8, ew: 9 } as const, AN = 10;
export const S = { pos: 1500, deg: 80, lift: 10000, unit: 30000 } as const;
export const PHASES = ["play", "restart", "interval", "shootout", "finished"] as const;
export const BALLS = ["held", "flight", "ground", "transit", "dead"] as const;
export const ACTIONS: readonly PlayerAction[] = ["idle", "run", "carry", "hold", "releaseRecover", "pass", "wallPass", "shot", "block", "chase", "procedure", "off", "mark", "close", "press", "guard", "strip", "shield", "set", "show", "cut", "turned"];
export const FLAG = { onPitch: 1, visible: 2, warden: 4 } as const;

export interface FilmPlayer { id: string; name: string; number: number; side: 0 | 1; reach: number }
export interface Segment { ax: number; ay: number; bx: number; by: number; t0: number; t1: number; h0: number; h1: number; g: number }
export interface Flight {
	/** Film seconds. `end` is when the ball stopped being this flight. */
	start: number; end: number; by: number; to: number; purpose: "pass" | "wallPass" | "shot" | "rebound" | "recover"; segs: Segment[];
	touch: { by: number; at: number; kind: string } | null; set: number; shield: number;
	/** Carried on from a bounce or a deflection: `by` is still credited, but nobody threw this. */
	leg: boolean;
}
export interface Gather { start: number; dur: number; by: number; x: number; y: number; h: number; bobble: boolean; hands: number; caught: boolean }
export type FilmEvent = MatchEvent & { film: number; index: number };
export interface Chunk { from: number; frames: number; g: Float32Array; a: Int16Array; flights: Flight[]; gathers: Gather[]; events: FilmEvent[]; result: MatchResult | null }

export const rosterOf = (req: MatchRequest): FilmPlayer[] => (["home", "away"] as const).flatMap((side, s) =>
	req[side].roster.slice(0, MAX_PLAYERS / 2).map((p, i): FilmPlayer => ({ id: p.playerId, name: p.name, number: p.number ?? i + 1, side: s as 0 | 1, reach: 0 })));

/** Solve the match chunk by chunk. */
export function* record(request: MatchRequest, rngState: RngState): Generator<Chunk, void> {
	const live = createLiveMatch(request, Rng.fromState(rngState)), index = new Map(rosterOf(request).map((p, i) => [p.id, i]));
	const row = (id: string | null | undefined): number => (id == null ? -1 : index.get(id) ?? -1);
	let frame = 0, elapsed = 0, evIndex = 0, interval = 0, pendingCut = false, turned = 0, last = 0, lastKey = "", flight: Flight | null = null, gatherKey = "", done = false;
	let ballKind = "";
	while (!done) {
		const from = frame, g = new Float32Array(CHUNK * GN), a = new Int16Array(CHUNK * MAX_PLAYERS * AN);
		const flights: Flight[] = [], gathers: Gather[] = [], events: FilmEvent[] = []; let result: MatchResult | null = null, n = 0;
		while (n < CHUNK && !done) {
			elapsed += DT;
			const f = live.advanceTo(elapsed), s: MatchSnapshot = f.snapshot, film = frame * DT;
			for (const e of f.events) events.push({ ...e, film: Math.max(0, film - Math.max(0, s.elapsedSec - (e.elapsedSec ?? s.elapsedSec))), index: evIndex++ });
			if (f.result) { result = f.result; done = true; }
			if (s.phase === "interval") {
				interval += DT;
				if (interval > 3) { pendingCut = true; continue; }          // the film cuts; the engine walks them to their marks
			} else interval = 0;
			const toFilm = (t: number, base?: string): number => film + (t - (base === "elapsed" ? s.elapsedSec : s.t));
			const b = s.ball;
			if (b.flight) {
				const key = `${b.flight.by}:${b.flight.releaseT}:${b.flight.purpose}`;
				if (key !== lastKey) {
					const F = b.flight, tb = F.timeBase, o = F.trajectory?.[0]?.from, thrower = s.players.find((p) => p.id === F.by)?.pos; lastKey = key;
					const leg = ballKind === "flight" && !!o && !!thrower && Math.hypot(o.x - thrower.x, o.y - thrower.y) > 0.9;
					if (flight) flight.end = Math.min(flight.end, toFilm(F.releaseT, tb));
					flight = {
						start: toFilm(F.releaseT, tb), end: toFilm(F.arriveT, tb), by: row(F.by), to: row(F.intended), purpose: F.purpose,
						segs: (F.trajectory ?? []).map((q) => ({ ax: q.from.x, ay: q.from.y, bx: q.to.x, by: q.to.y, t0: toFilm(q.startT, tb), t1: toFilm(q.endT, tb), h0: q.startHeight, h1: q.endHeight, g: q.gravity })),
						touch: F.touch ? { by: row(F.touch.by), at: toFilm(F.touch.atT, tb), kind: F.touch.kind ?? "" } : null, set: F.releasePlay?.set ?? 0, shield: F.releasePlay?.shield ?? 0, leg,
					};
					flights.push(flight);
				} else if (flight && b.flight.touch && !flight.touch) flight.touch = { by: row(b.flight.touch.by), at: toFilm(b.flight.touch.atT, b.flight.timeBase), kind: b.flight.touch.kind ?? "" };
			}
			if (b.kind !== "flight" && ballKind === "flight" && flight) flight.end = Math.min(flight.end, b.gather ? toFilm(b.gather.startedT) : film);
			if (b.gather && b.carrier) {
				const key = `${b.carrier}:${b.gather.startedT}`;
				if (key !== gatherKey) { gatherKey = key; gathers.push({ start: toFilm(b.gather.startedT), dur: b.gather.durationSec, by: row(b.carrier), x: b.gather.from.x, y: b.gather.from.y, h: b.gather.height, bobble: b.gather.catch?.grade === "bobble", hands: b.gather.catch?.hands ?? 2, caught: !!b.gather.catch }); }
			}
			ballKind = b.kind;
			// The heading is kept unwrapped so a lerp never spins the drum the long way round.
			let d = s.heading - (last % 360); d = ((d % 360) + 540) % 360 - 180; turned = last + d; last = turned;
			const o = n * GN;
			g[o + G.t] = s.t; g[o + G.elapsed] = s.elapsedSec; g[o + G.clock] = s.clock; g[o + G.heading] = turned; g[o + G.phase] = PHASES.indexOf(s.phase); g[o + G.turn] = s.turn;
			g[o + G.home] = s.score.home; g[o + G.away] = s.score.away; g[o + G.ball] = BALLS.indexOf(b.kind); g[o + G.carrier] = row(b.carrier);
			g[o + G.bx] = b.pos?.x ?? 0; g[o + G.by] = b.pos?.y ?? 0; g[o + G.bh] = b.height; g[o + G.visible] = b.visible && b.pos ? 1 : 0; g[o + G.dir] = s.direction === "cw" ? 1 : -1; g[o + G.cut] = pendingCut ? 1 : 0; pendingCut = false;
			for (const p of s.players) {
				const r = index.get(p.id); if (r === undefined) continue;
				const q = (n * MAX_PLAYERS + r) * AN;
				a[q + A.x] = p.pos.x * S.pos; a[q + A.y] = p.pos.y * S.pos; a[q + A.facing] = p.facing * S.deg; a[q + A.lift] = p.lift * S.lift; a[q + A.fatigue] = Math.min(1, p.fatigue) * S.unit;
				a[q + A.action] = ACTIONS.indexOf(p.action); a[q + A.flags] = (p.onPitch ? 1 : 0) | (p.visible ? 2 : 0) | (p.isWarden ? 4 : 0);
				a[q + A.ex] = (p.engage?.at.x ?? 0) * S.pos; a[q + A.ey] = (p.engage?.at.y ?? 0) * S.pos; a[q + A.ew] = (p.engage?.weight ?? 0) * S.unit;
			}
			n++; frame++;
		}
		yield { from, frames: n, g: g.slice(0, n * GN), a: a.slice(0, n * MAX_PLAYERS * AN), flights, gathers, events, result };
	}
}
