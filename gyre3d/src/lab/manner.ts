/** Which posture a moment of the match calls for, so a reach is not marked down as a slouch. */
import { A, ACTIONS, DT, G } from "../film/record";
import type { Film } from "../film/film";
import type { Tracks } from "../film/tracks";
import type { Manner } from "./measure";

const GUARD = new Set(["mark", "close", "press", "guard", "turned", "shield"]);
export const actionAt = (F: Film, row: number, t: number): string => (row < F.players.length ? ACTIONS[F.a(Math.round(t / DT), row, A.action)] : "official");
export const mannerAt = (F: Film, T: Tracks, row: number, t: number): Manner => {
	const K = T.all[row]; if (K.seated(t) > 0.5) return "sit"; const [x, z] = K.vel(t), v = Math.hypot(x, z), a = actionAt(F, row, t);
	const busy = F.gathers.some((g) => g.by === row && t > g.start - 0.5 && t < g.start + g.dur + 0.4) || F.flights.some((f) => (f.by === row && Math.abs(t - f.start) < 0.6) || (f.touch?.by === row && Math.abs(t - f.touch.at) < 0.5)) || F.events.some((e) => e.kind === "foul" && Math.abs(t - e.film) < 1.2);
	if (busy || K.height(t) > 0.02) return "work"; if (GUARD.has(a) && v < 4 && F.step(t, G.phase) === 0) return "guard";
	return v < 0.4 ? "stand" : v < 2 ? "walk" : v < 4 ? "jog" : "run";
};
