/**
 * The transport: what film second is on air, through which camera.
 *
 * A replay does not rewind the match. It holds it, runs another stretch of the same film
 * slowly through other lenses, and gives the match back where it stopped.
 */
import { Director, type Replay } from "./camera/director";
import { Lenses, type CamId, type Cue, type Lens } from "./camera/lenses";
import type { Night } from "./world";

export type Show = "full" | "key";
export type Phase = "intro" | "live" | "break" | "end";
const INTRO = 13, BREAK = 11;
export class Broadcast {
	readonly lenses: Lenses; readonly director: Director;
	t = 0; speed = 1; paused = false; show: Show = "full"; cam: CamId | "auto" = "auto"; subject = 0; phase: Phase = "intro"; phaseT = 0; replays = true; seen = 0;
	replay: { r: Replay; u: number; second: boolean } | null = null; wipe: { u: number; mid: (() => void) | null; label: string } | null = null; waiting = false;
	/** Fired once for each film second crossed forward at an audible speed. */
	onCross: ((a: number, b: number) => void) | null = null;
	private breaks = new Set<number>(); private manual: { cam: CamId; start: number; subject: number } | null = null;
	constructor(readonly night: Night) { this.lenses = new Lenses(night.film, night.tracks); this.director = new Director(night.film); }
	grow(): void { this.director.extend(); }
	/** As far as may be shown: every lens looks up to 2.4 s ahead, and film still arriving inside that window would nudge it. */
	get limit(): number { const F = this.night.film; return F.done ? F.length : Math.max(0, Math.min(this.night.tracks.ready, F.length) - 2.6); }
	/** The film second on screen. */
	get air(): number { return this.replay ? this.replay.u : this.t; }
	private cutTo(label: string, mid: () => void): void { if (this.wipe) return; this.wipe = { u: 0, mid, label }; }
	skip(): void { if (this.replay) this.cutTo("", () => { this.replay = null; }); else if (this.phase === "intro" || this.phase === "break") this.phaseT = 99; }
	seek(t: number): void { this.replay = null; this.wipe = null; this.t = Math.max(0, Math.min(t, this.limit)); if (this.phase !== "live") this.phase = "live"; for (const b of [...this.breaks]) if (b > this.t) this.breaks.delete(b); this.manual = null; }
	setCam(c: CamId | "auto", subject = this.subject): void { this.cam = c; this.subject = subject; this.manual = null; }
	playReplay(r: Replay): void { this.cutTo("Replay", () => { this.replay = { r, u: r.from, second: false }; }); }
	/** Show again the last thing worth showing. */
	again(): void { const R = this.director.replays.filter((r) => r.event.film <= this.t); if (R.length && !this.replay) { this.paused = false; this.playReplay(R[R.length - 1]); } }
	/** The stretches worth keeping when time is short: ten seconds into anything that ended at the Window. */
	private segment(t: number): [number, number] | null {
		const E = this.night.film.events; for (const e of E) { if (e.kind !== "score" && !(e.kind === "shot" && (e.outcome === "rim" || e.outcome === "blocked_warden")) && !(e.kind === "foul" && e.class === "major") && e.kind !== "matchEnd") continue; const a = e.film - (e.kind === "matchEnd" ? 6 : 9), b = e.film + (e.kind === "score" ? 5 : e.kind === "matchEnd" ? 99 : 2.2); if (b > t) return [a, b]; } return null;
	}
	tick(dt: number): void {
		dt = Math.min(dt, 0.1); const F = this.night.film;
		if (this.wipe) { this.wipe.u += dt / 1.0; if (this.wipe.u >= 0.5 && this.wipe.mid) { const m = this.wipe.mid; this.wipe.mid = null; m(); } if (this.wipe.u >= 1) this.wipe = null; }
		if (this.paused) return; this.phaseT += dt; this.waiting = false;
		if (this.phase === "intro") { if (this.phaseT > INTRO && this.limit > 4 && !this.wipe) this.cutTo("", () => { this.phase = "live"; }); else if (this.phaseT > INTRO) this.waiting = this.limit <= 4; return; }
		if (this.phase === "break") { if (this.phaseT > BREAK && !this.wipe) this.cutTo("", () => { this.phase = "live"; this.t += 0.2; }); return; }
		if (this.phase === "end") return;
		if (this.replay) { const R = this.replay, r = R.r, slow = R.u < r.from + 0.9 ? 0.8 : r.rate; R.u += dt * slow; if (R.u > r.to && !this.wipe) { if (!R.second) { R.second = true; R.u = Math.max(r.from, (r.cue.flight?.start ?? r.to - 1.4) - 0.7); } else this.cutTo("", () => { this.replay = null; }); } R.u = Math.min(R.u, r.to + 0.5); return; }
		const from = this.t; let to = from + dt * this.speed;
		if (this.show === "key" && !this.wipe) { const s = this.segment(from); if (s && s[0] > from + 1.5) { if (s[0] > this.limit) { this.waiting = true; return; } this.cutTo("", () => { this.t = s[0]; }); } }
		if (to > this.limit) { to = Math.max(from, this.limit); if (!F.done) this.waiting = true; }
		const due = this.replays && this.speed <= 1.01 && !this.wipe ? this.director.due(from, to) : null; if (due) { this.t = to; this.playReplay(due); return; }
		for (const c of F.cuts) { const b = c / 25 - 0.35; if (b > from && b <= to && !this.breaks.has(b)) { this.breaks.add(b); this.t = b; if (this.speed <= 2 && this.show === "full") { this.phase = "break"; this.phaseT = 0; return; } } }
		this.t = to; this.seen = Math.max(this.seen, to); if (this.speed <= 2) this.onCross?.(from, to); if (F.done && this.t >= F.length - 0.05) { this.phase = "end"; this.phaseT = 0; }
	}
	lens(): { lens: Lens; cue: Cue } {
		const t = this.air; let cue: Cue;
		if (this.phase === "intro") { const c: Cue = { cam: "beauty", start: 0, seed: 1 }; const l = this.lenses.at(c, this.phaseT); return { lens: l, cue: c }; }
		if (this.phase === "break") { const c: Cue = { cam: "beauty", start: 0, seed: 3 }; return { lens: this.lenses.at(c, this.phaseT), cue: c }; }
		if (this.replay) cue = this.replay.second ? this.replay.r.second : this.replay.r.cue;
		else if (this.cam === "auto") cue = this.director.at(t);
		else { if (!this.manual || this.manual.cam !== this.cam || this.manual.subject !== this.subject) this.manual = { cam: this.cam, start: t, subject: this.subject }; cue = this.manual; }
		return { lens: this.lenses.at(cue, t), cue };
	}
}
