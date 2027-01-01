/** The match's numbers as they stood at film second t, so no graphic ever knows more than the viewer has seen. */
import { seek, type Film } from "./film";
import type { FilmEvent } from "./record";

export interface Line { pts: number; shots: number; scores: number; ast: number; pass: number; passOk: number; blk: number; stl: number; to: number; foul: number; out: number }
const blank = (): Line => ({ pts: 0, shots: 0, scores: 0, ast: 0, pass: 0, passOk: 0, blk: 0, stl: 0, to: 0, foul: 0, out: 0 });
export class Tally {
	readonly side: [Line, Line] = [blank(), blank()]; readonly who = new Map<string, Line>(); readonly held: [number, number] = [0, 0]; readonly turns: [number, number][] = []; readonly down: { side: 0 | 1; player: string; until: number }[] = [];
	private n = 0; private owner: 0 | 1 | -1 = -1; private since = 0;
	constructor(private readonly film: Film) {}
	line(id: string): Line { let l = this.who.get(id); if (!l) this.who.set(id, (l = blank())); return l; }
	private reset(): void { this.n = 0; this.owner = -1; this.since = 0; Object.assign(this.side[0], blank()); Object.assign(this.side[1], blank()); this.who.clear(); this.held[0] = this.held[1] = 0; this.turns.length = 0; this.down.length = 0; }
	to(t: number): this { const E = this.film.events; if (this.n > 0 && E[this.n - 1].film > t) this.reset(); const end = seek(E, t, (e) => e.film) + 1; for (; this.n < end; this.n++) this.add(E[this.n]); return this; }
	private add(e: FilmEvent): void {
		const s = (x: "home" | "away"): 0 | 1 => (x === "home" ? 0 : 1), both = (side: "home" | "away", id: string | undefined, f: (l: Line) => void): void => { f(this.side[s(side)]); if (id) f(this.line(id)); };
		const own = (o: 0 | 1 | -1): void => { if (this.owner >= 0) this.held[this.owner as 0 | 1] += Math.max(0, e.t - this.since); this.owner = o; this.since = e.t; };
		switch (e.kind) {
			case "play": own(s(e.side)); break;
			case "pass": case "wallPass": both(e.side, e.from, (l) => { l.pass++; if (e.complete) l.passOk++; }); break;
			case "shot": both(e.side, e.player, (l) => { l.shots++; }); if (e.blocker) both(e.side === "home" ? "away" : "home", e.blocker, (l) => { l.blk++; }); break;
			case "score": both(e.side, e.player, (l) => { l.shots++; l.scores++; l.pts += e.points; }); if (e.assist) both(e.side, e.assist, (l) => { l.ast++; }); own(-1); break;
			case "stillShot": if (!e.made) both(e.side, e.shooter, (l) => { l.shots++; }); break;
			case "turnover": both(e.side, e.player, (l) => { l.to++; }); if (e.by) both(e.side === "home" ? "away" : "home", e.by, (l) => { l.stl++; }); break;
			case "foul": both(e.side, e.offender, (l) => { l.foul++; }); break;
			case "exclusionStart": this.down.push({ side: s(e.side), player: e.player, until: e.untilT }); break;
			case "exclusionEnd": { const i = this.down.findIndex((d) => d.player === e.player); if (i >= 0) this.down.splice(i, 1); break; }
			case "turnEnd": own(-1); this.turns.push([e.score[0], e.score[1]]); break;
		}
	}
}
