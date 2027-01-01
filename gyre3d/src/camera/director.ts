/**
 * The vision mixer: turns the event stream into a cut list.
 *
 * Cuts are laid down once, as film is solved, and never depend on when they are asked
 * for. The gantry holds the shape of the play; the cable camera takes over while the
 * Window is pointed away from it; faces are for when the ball is dead.
 */
import { seek, type Film } from "../film/film";
import { G, MAX_PLAYERS, type FilmEvent, type Flight } from "../film/record";
import type { Cue } from "./lenses";

const GAP = 6.5;
export interface Replay { at: number; from: number; to: number; rate: number; cue: Cue; second: Cue; event: FilmEvent }
export class Director {
	readonly cues: Cue[] = [{ cam: "main", start: 0 }]; readonly replays: Replay[] = [];
	private cursor = 0; private hold = 0; private readonly index: Map<string, number>;
	constructor(private readonly film: Film) { this.index = new Map(film.players.map((p, i) => [p.id, i])); }
	row(id: string | undefined): number { return id === undefined ? -1 : this.index.get(id) ?? -1; }
	/** The throw a flight came from, back through its deflections. */
	private thrown(i: number): Flight | undefined { const L = this.film.flights; while (i > 0 && L[i].leg) i--; return L[i]; }
	private last(): Cue { return this.cues[this.cues.length - 1]; }
	private cut(c: Cue, hold = GAP): void { if (c.start < this.last().start + 0.6) { if (this.cues.length > 1) this.cues.pop(); } this.cues.push(c); this.hold = c.start + hold; }
	/** Which wide sees into the Window at t. */
	private wide(t: number): Cue["cam"] { const h = (this.film.num(t, G.heading) * Math.PI) / 180; return -Math.cos(h) > -0.42 ? "main" : "cable"; }
	/** Lay cuts for everything solved, stopping short of the end so a cut never needs revising. */
	extend(): void {
		const F = this.film, limit = F.done ? Infinity : F.length - 8;
		for (; this.cursor < F.events.length && F.events[this.cursor].film < limit; this.cursor++) {
			const e = F.events[this.cursor], t = e.film;
			if (e.kind === "score") {
				const who = this.row(e.player), next = F.events.slice(this.cursor + 1).find((x) => x.kind === "spout" || x.kind === "turnEnd")?.film ?? t + 6, fl = this.thrown(seek(F.flights, t + 0.05, (f) => f.start)), from = fl ? fl.start : t - 1; const n = this.replays.length, at = Math.min(t + 4.0, Math.max(t + 2.6, next - 0.3));
				if (who >= 0) this.cut({ cam: "iso", start: t + 1.05, subject: who }, 1);
				this.replays.push({ at, from: from - 1.9, to: t + 0.55, rate: 0.36, event: e, cue: { cam: "rail", start: from - 1.9, flight: fl, seed: n }, second: { cam: "keep", start: from - 0.9, flight: fl, seed: n } });
				this.cut({ cam: this.wide(at + 0.1), start: at + 0.02 }, 5);
			} else if (e.kind === "foul" && e.class === "major") { const who = this.row(e.offender); if (who >= 0) { this.cut({ cam: "iso", start: t + 0.9, subject: who }, 1); this.cut({ cam: this.wide(t + 4.4), start: t + 4.4 }, 4); } }
			else if (e.kind === "turnStart") this.cut({ cam: "main", start: t }, 9);
			else if (e.kind === "turnEnd") this.cut({ cam: "beauty", start: t + 0.4, seed: e.turn }, 99);
			else if (e.kind === "matchEnd") { const best = this.star(e.winner); this.cut({ cam: "iso", start: t + 0.5, subject: best }, 99); }
			else if (t > this.hold && (e.kind === "catch" || e.kind === "turnover" || e.kind === "shot") && F.step(t, G.phase) === 0) {
				const now = this.last().cam, want = this.wide(t); if (e.kind === "shot") continue;
				if (now !== want && now !== "tight") this.cut({ cam: want, start: t + 0.12 }, 9);
				else if (now === "tight") this.cut({ cam: want, start: t + 0.1 }, 9);
				else if (now === "main" && e.kind === "catch" && !e.loose && t - this.last().start > 16) { const soon = F.events.slice(this.cursor + 1, this.cursor + 30).find((x) => x.kind === "shot" || x.kind === "score" || x.kind === "turnover"); if (!soon || soon.film > t + 5.5) this.cut({ cam: "tight", start: t + 0.12 }, 4.2); }
			}
		}
	}
	private star(side: "home" | "away"): number { const n = new Map<string, number>(); for (const e of this.film.events) if (e.kind === "score" && e.side === side) n.set(e.player, (n.get(e.player) ?? 0) + e.points); const top = [...n].sort((a, b) => b[1] - a[1])[0]; return top ? this.row(top[0]) : side === "home" ? 0 : MAX_PLAYERS / 2; }
	at(t: number): Cue { return this.cues[Math.max(0, seek(this.cues, t, (c) => c.start))]; }
	/** The replay due in (a, b], if any. */
	due(a: number, b: number): Replay | null { return this.replays.find((r) => r.at > a && r.at <= b) ?? null; }
}
