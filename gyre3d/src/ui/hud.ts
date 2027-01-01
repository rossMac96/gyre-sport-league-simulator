/** The on-air graphics. Everything here is read off film second t, and knows nothing later than it. */
import { luma } from "../athlete/look";
import type { Calls } from "../film/calls";
import { G, type FilmEvent } from "../film/record";
import { Tally, type Line } from "../film/tally";
import type { Broadcast } from "../play";
import { clockText, turnText, type Night } from "../world";
import { flag, h, put, sector, svg } from "./dom";

const on = (c: string): string => (luma(c) > 0.32 ? "#0b1c2c" : "#ffffff");
const FOUL: Record<string, string> = { footLift: "Foot lift", crowding: "Crowding the Warden", holding: "Holding", pushing: "Pushing", wardenContact: "Contact with the Warden", plugging: "Plugging the Window", deadBallInterference: "Dead-ball interference", highContact: "High contact", dissent: "Dissent", simulation: "Simulation", doubleRelease: "Double release", steps: "Four steps", seconds: "Four seconds" };
interface Third { key: string; side: 0 | 1; name: string; num: number; what: string; more: string }

export class Hud {
	readonly el = h("div.air"); readonly tally: Tally; captions = true; shown = true;
	private readonly sc: [HTMLElement, HTMLElement]; private readonly poss: [HTMLElement, HTMLElement]; private readonly down: [HTMLElement, HTMLElement]; private readonly clock = h("b"); private readonly turn = h("span"); private readonly cone: SVGElement; private readonly bug: HTMLElement;
	private readonly third = h("div.third"); private readonly cap = h("p.cap", { "aria-live": "off" }); private readonly tag = h("div.tag"); private readonly board = h("div.board"); private readonly wipe = h("div.wipe", { "aria-hidden": "true" }, h("i"), h("i"), h("i", null, h("em"))); private readonly wait = h("div.wait", null, h("i"), "Getting the next pictures");
	private readonly mark = h("div.mark", { "aria-hidden": "true" }, svg("svg", { viewBox: "-50 -50 100 100" }, svg("circle", { r: 34, class: "mk" }), svg("path", { d: sector(24, 50, 24, 96), class: "mc" })) as unknown as HTMLElement, "Gyre League"); private thirdKey = ""; private boardKey = "";
	constructor(readonly night: Night, private readonly calls: Calls) {
		this.tally = new Tally(night.film); const team = (s: 0 | 1) => { const c = s ? night.away : night.home, k = night.kits[s], score = h("b", null, "0"), ball = h("i.ball"), down = h("span.down"); const el = h(s ? "div.team.r" : "div.team", { style: `--c:${k.a};--on:${on(k.a)};--d:${k.b === k.a ? k.shorts : k.b}` }, h("span.ab", null, c.abbrev), score, ball, down); return { el, score, ball, down }; };
		const a = team(0), b = team(1); this.sc = [a.score, b.score]; this.poss = [a.ball, b.ball]; this.down = [a.down, b.down];
		const ticks = Array.from({ length: 12 }, (_, i) => svg("path", { d: i % 3 ? "M0 -45.5V-42" : "M0 -46V-40", transform: `rotate(${i * 30})`, class: i ? "tk" : "tk top" })); this.cone = svg("g", {}, svg("path", { d: sector(37.5, 47, -36, 36), class: "cone" }), svg("path", { d: "M0 -36.2l-3.4 5h6.8z", class: "pt" }));
		const dial = svg("svg", { viewBox: "-50 -50 100 100", class: "dial", "aria-hidden": "true" }, svg("circle", { r: 49, class: "rim" }), svg("circle", { r: 47, class: "face" }), this.cone, ...ticks);
		this.bug = h("div.bug", null, a.el, h("div.hub", null, dial as unknown as HTMLElement, h("div.time", null, this.clock, this.turn)), b.el); this.el.append(this.mark, this.board, this.tag, this.third, this.cap, this.bug, this.wait, this.wipe);
	}
	private player(id: string): { side: 0 | 1; name: string; num: number } { const p = this.night.players.find((q) => q.id === id); return p ? { side: p.side, name: p.name, num: p.number } : { side: 0, name: "", num: 0 }; }
	private lower(t: number): Third | null {
		const E = this.night.film.eventsBetween(t - 5.2, t);
		for (let i = E.length - 1; i >= 0; i--) { const e = E[i] as FilmEvent, u = t - e.film, k = `${e.index}`;
			if (e.kind === "score" && u > 1.2 && u < 4.2) { const l = this.tally.line(e.player), deg = Math.abs(e.offsetDeg), edge = deg < 6 ? "square to the Window" : e.offsetDeg > 0 ? "off the leading edge" : "off the trailing edge"; return { key: k, ...this.player(e.player), what: `${e.points === 2 ? "Two points" : "One point"} from ${e.radiusM.toFixed(1)} m, ${edge}`, more: `${l.pts} ${l.pts === 1 ? "point" : "points"} from ${l.shots} ${l.shots === 1 ? "shot" : "shots"} tonight${e.assist ? `. Assist: ${this.player(e.assist).name}` : ""}` }; }
			if (e.kind === "foul" && e.class === "major" && u > 0.9) return { key: k, ...this.player(e.offender), what: FOUL[e.type] ?? "Major foul", more: e.sanction === "dismissal" ? "Dismissed. Still Shot to follow" : e.sanction === "stillShotExclusion" ? "Off for two minutes. Still Shot to follow" : "Still Shot to follow" };
			if (e.kind === "band" && !e.botched && u < 4) return { key: k, ...this.player(e.incoming), what: "Takes the Warden's bands", more: `From ${this.player(e.outgoing).name}` };
			if (e.kind === "sub" && u < 4) return { key: k, ...this.player(e.in), what: "On", more: `For ${this.player(e.out).name}` };
			if (e.kind === "shot" && e.outcome === "blocked_warden" && e.blocker && u > 0.5 && u < 4) { const l = this.tally.line(e.blocker); if (l.blk > 1) return { key: k, ...this.player(e.blocker), what: `${l.blk} blocks tonight`, more: `Denies ${this.player(e.player).name} from ${e.radiusM.toFixed(1)} m` }; }
		} return null;
	}
	private compare(title: string, sub: string, t: number): HTMLElement {
		const N = this.night, [a, b] = this.tally.side, pc = (l: Line): number => (l.pass ? Math.round((100 * l.passOk) / l.pass) : 0), tot = this.tally.held[0] + this.tally.held[1] || 1, ph = Math.round((100 * this.tally.held[0]) / tot); void t;
		const rows: [string, number, number, string][] = [["Possession", ph, 100 - ph, "%"], ["Shots", a.shots, b.shots, ""], ["Scores", a.scores, b.scores, ""], ["Pass completion", pc(a), pc(b), "%"], ["Blocks", a.blk, b.blk, ""], ["Steals", a.stl, b.stl, ""], ["Turnovers", a.to, b.to, ""], ["Fouls", a.foul, b.foul, ""]];
		const s = [N.film.step(t, G.home), N.film.step(t, G.away)];
		return h("div.compare", { style: `--h:${N.kits[0].a};--a:${N.kits[1].a};--hon:${on(N.kits[0].a)};--aon:${on(N.kits[1].a)}` }, h("header", null, h("div.n", null, N.home.name), h("div.s", null, h("b", null, s[0]), h("b", null, s[1])), h("div.n.r", null, N.away.name)), h("div.sub", null, title, sub ? h("small", null, sub) : null),
			...rows.map(([n, x, y, u]) => h("div.row", null, h("b", null, x + u), h("div.bar", null, h("i", { style: `width:${(100 * x) / Math.max(1, x + y)}%` }), h("i", { style: `width:${(100 * y) / Math.max(1, x + y)}%` })), h("span", null, n), h("b", null, y + u))));
	}
	private lineup(s: 0 | 1): HTMLElement {
		const N = this.night, c = s ? N.away : N.home, k = N.kits[s], on7 = N.film.frames > 2 ? N.players.map((p, i) => ({ p, i })).filter((q) => q.p.side === s && N.film.visible(q.i, 0)) : [], bench = N.players.filter((p) => p.side === s && !on7.some((q) => q.p === p));
		return h("div.lineup", { style: `--c:${k.a};--on:${on(k.a)};--d:${k.b === k.a ? k.shorts : k.b}` }, h("header", null, h("h2", null, c.name), h("span", null, s ? "Visitors, from the six gate" : "Home, from the twelve gate")), h("ol", null, ...on7.map(({ p, i }) => h("li", null, h("b", null, p.number), p.name, N.film.flag(i, 0, 4) ? h("em", null, "Warden") : null))), h("p", null, "Bench: ", bench.map((p) => p.name.split(" ").slice(-1)[0]).join(", ")));
	}
	private setBoard(key: string, make: () => HTMLElement | null): void { if (key === this.boardKey) return; this.boardKey = key; const n = make(); this.board.replaceChildren(...(n ? [n] : [])); flag(this.board, "on", !!n); }
	update(B: Broadcast, forced: "stats" | null): void {
		const N = this.night, F = N.film, t = B.t; if (F.frames < 2) { flag(this.wait, "on", true); this.setBoard("title", () => this.title()); return; }
		this.tally.to(t); flag(this.el, "off", !this.shown); flag(this.wait, "on", B.waiting); const W = B.wipe; flag(this.wipe, "on", !!W); if (W) { this.wipe.style.setProperty("--w", String((W.u * 2 - 1) * 118)); this.wipe.style.setProperty("--w2", String(1 - Math.abs(W.u * 2 - 1))); put(this.wipe.querySelector("em")!, W.label || "Gyre"); }
		flag(this.mark, "on", B.phase === "live"); flag(this.tag, "on", !!B.replay); if (B.replay) put(this.tag, "Replay");
		flag(this.bug, "on", B.phase === "live" && !B.replay && !forced); flag(this.bug, "dead", F.step(t, G.phase) !== 0);
		const hs = F.step(t, G.home), as = F.step(t, G.away), ck = F.num(t, G.clock), o = this.owner(t); [hs, as].forEach((v, i) => { const e = this.sc[i as 0 | 1]; if (e.textContent !== String(v)) { e.textContent = String(v); e.classList.remove("pop"); void e.offsetWidth; e.classList.add("pop"); } flag(this.poss[i as 0 | 1], "on", o === i); const d = this.tally.down.filter((q) => q.side === i); flag(this.down[i as 0 | 1], "on", d.length > 0); if (d.length) put(this.down[i as 0 | 1], `${7 - d.length} players ${clockText(Math.max(0, d[0].until - F.num(t, G.t)))}`); });
		put(this.clock, clockText(ck)); flag(this.clock, "late", ck < 60 && F.step(t, G.phase) === 0); put(this.turn, turnText(F.step(t, G.turn))); this.cone.setAttribute("transform", `rotate(${(F.num(t, G.heading) % 360).toFixed(1)})`);
		const L = B.phase === "live" && !B.replay && !forced ? this.lower(t) : null; if ((L?.key ?? "") !== this.thirdKey) { this.thirdKey = L?.key ?? ""; if (L) { const k = N.kits[L.side]; this.third.replaceChildren(h("b", { style: `background:${k.a};color:${on(k.a)}` }, L.num), h("div", null, h("strong", null, L.name), h("span", null, L.what), h("small", null, L.more))); } flag(this.third, "on", !!L); }
		let line = ""; if (this.captions && B.phase === "live" && !B.replay && !forced && B.speed <= 2) { const C = this.calls.get(); let i = C.length - 1; while (i >= 0 && C[i].t > t - 0.35) i--; if (i >= 0 && t - C[i].t < 5) line = C[i].text; } if (line) put(this.cap, line); flag(this.cap, "on", !!line);
		if (B.phase === "intro") { const p = B.phaseT; this.setBoard(p < 4 ? "title" : p < 8.3 ? `h${F.frames > 2}` : `a${F.frames > 2}`, () => (p < 4 ? this.title() : this.lineup(p < 8.3 ? 0 : 1))); }
		else if (B.phase === "break") this.setBoard(`b${t}`, () => this.compare(`After ${turnText(this.tally.turns.length || F.step(t, G.turn)).replace("Turn", "Turn")}`, "The Keep turns the other way next", t));
		else if (B.phase === "end") this.setBoard("end", () => { const e = F.events[F.events.length - 1], m = e?.kind === "matchEnd" ? e.method : "regulation"; return this.compare("Full time", m === "suddenTurn" ? "Decided in the Sudden Turn" : m === "shootout" ? "Decided by shootout" : this.star(), t); });
		else if (forced) this.setBoard(`s${Math.floor(t / 2)}`, () => this.compare("So far tonight", "", t)); else this.setBoard("", () => null);
	}
	private star(): string { const top = [...this.tally.who].sort((a, b) => b[1].pts * 2 + b[1].ast + b[1].blk - (a[1].pts * 2 + a[1].ast + a[1].blk))[0]; if (!top) return ""; const p = this.player(top[0]), l = top[1]; return `Player of the match: ${p.name}, ${l.pts} points, ${l.ast} ${l.ast === 1 ? "assist" : "assists"}, ${l.blk} ${l.blk === 1 ? "block" : "blocks"}`; }
	private title(): HTMLElement { const N = this.night; return h("div.title", null, h("div", { style: `--c:${N.kits[0].a};--on:${on(N.kits[0].a)}` }, N.home.name), h("div", { style: `--c:${N.kits[1].a};--on:${on(N.kits[1].a)}` }, N.away.name), h("p", null, "Three Turns of fifteen minutes")); }
	private owner(t: number): 0 | 1 | -1 { const E = this.night.film.eventsBetween(t - 45, t); for (let i = E.length - 1; i >= 0; i--) { const e = E[i]; if (e.kind === "play" || e.kind === "catch") return e.side === "home" ? 0 : 1; if (e.kind === "score") return -1; } return -1; }
	card(row: number): HTMLElement { const N = this.night, p = N.players[row], l = this.tally.line(p.id), k = N.kits[p.side], cell = (n: string, v: string | number) => h("div", null, h("b", null, v), h("span", null, n)); return h("div.card", { style: `--c:${k.a};--on:${on(k.a)}` }, h("header", null, h("b", null, p.number), h("div", null, h("strong", null, p.name), h("span", null, `${(p.side ? N.away : N.home).name}, ${Math.round(N.setup.heights[p.id] ?? 178)} cm`))), h("div.nums", null, cell("Points", l.pts), cell("Shots", l.shots), cell("Assists", l.ast), cell("Passes", `${l.passOk}/${l.pass}`), cell("Blocks", l.blk), cell("Steals", l.stl), cell("Turnovers", l.to), cell("Fouls", l.foul))); }
}
