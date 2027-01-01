/** The engine's own play-by-play, lined back up with the events it describes. */
import { renderPlayByPlay } from "../../../src/pbp/render";
import type { Film } from "./film";
import type { FilmEvent } from "./record";

const silent = (e: FilmEvent): boolean => (e.kind === "catch" && !e.loose) || e.kind === "drop" || e.kind === "play" || e.kind === "exclusionStart" || (e.kind === "foul" && (e.type === "steps" || e.type === "seconds")) || (e.kind === "advantage" && !e.lapsed) || (e.kind === "clockStop" && e.reason === "majorFoul") || (e.kind === "plan" && !e.notes.length);
const TELL = new Set(["score", "shot", "turnover", "foul", "stillShot", "spout", "band", "dismissal", "injury", "turnStart", "turnEnd", "matchEnd", "exclusionEnd"]);
export class Calls {
	private n = -1; lines: { t: number; text: string; e: FilmEvent }[] = [];
	constructor(private readonly film: Film, private readonly home: string, private readonly away: string) {}
	get(): Calls["lines"] {
		const E = this.film.events; if (E.length === this.n) return this.lines; this.n = E.length;
		const names = new Map(this.film.players.map((p) => [p.id, p.name.split(" ").slice(-1)[0]])), raw = renderPlayByPlay(E, { homeName: this.home, awayName: this.away, nameOf: (id) => names.get(id) ?? id, mode: "full" }); let k = 0, leader = 0, last = 0; this.lines = [];
		for (const e of E) { if (silent(e)) continue; const text = (raw[k++] ?? "").replace(/ -- /g, ", ").replace(/^\S+ \d+:\d+(?: \[W@\d+\])?\s+\d+-\d+\s+/, ""); if (TELL.has(e.kind) && text) this.lines.push({ t: e.film, text, e });
			const sum = e.score[0] * 1000 + e.score[1]; if (sum !== last) { const now = Math.sign(e.score[0] - e.score[1]); if (now && leader && now !== leader) k++; else if (!now && leader && last) k++; if (now) leader = now; last = sum; } }
		return this.lines;
	}
}
