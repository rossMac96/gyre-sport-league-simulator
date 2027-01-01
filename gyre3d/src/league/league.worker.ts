/**
 * The league, off the main thread.
 *
 * A watched fixture is solved twice from the same request and rng state: once as film in
 * the film worker, once here by the same engine for the record. Neither waits for the
 * other, so leaving the hall early never loses a result.
 */
import { gyreEngine } from "../../../src/engine/engine";
import { quickEngine } from "../../../src/engine/quick";
import type { MatchEngine, MatchResult } from "../../../src/engine/types";
import { GameController } from "../../../src/league/control/controller";
import type { AdvanceMode, GameAction } from "../../../src/league/control/types";
import { simulatePrepared } from "../../../src/league/matchday";
import type { PreparedMatch } from "../../../src/league/types";
import { number, type MatchSetup } from "../film/setup";
import { drop, listSaves, readSave, writeSave, type SaveRow } from "./saves";

let c: GameController | null = null, id = "", engine: MatchEngine = quickEngine;
const post = (m: unknown): void => (self as unknown as Worker).postMessage(m), need = (): GameController => { if (!c) throw new Error("No season is open."); return c; };
const teams = (): Record<string, { name: string; abbrev: string }> => Object.fromEntries(need().state().teamIds.map((t) => { const x = need().state().teams[t]; return [t, { name: x.name, abbrev: x.abbrev }]; }));
const store = async (): Promise<void> => { const k = need(), me = k.humanTeamId() ?? "", o = k.observe({ sections: ["clock", "you"] }); const row: SaveRow = { id, club: teams()[me]?.name ?? "", season: o.clock!.season, phase: o.clock!.phaseLabel, record: o.you ? `${o.you.record.wins} won, ${o.you.record.losses} lost` : "", at: Date.now() }; await writeSave(row, k.save()); };
const snapshot = () => { const k = need(); return { teams: teams(), obs: k.observe({ top: { roster: 16, leaders: 6, freeAgents: 30, prospects: 14, recent: 8, upcoming: 6, news: 14 } }) }; };
export type Snapshot = ReturnType<typeof snapshot>;
const ops = {
	list: () => listSaves(), remove: async (s: string) => { await drop(s); return listSaves(); },
	create: async (seed: string, club: number) => { id = `${seed}-${Date.now().toString(36)}`; c = GameController.newLeague({ seed, humanTeamId: `t${String(club + 1).padStart(2, "0")}` }, engine); await store(); return snapshot(); },
	open: async (s: string) => { id = s; c = GameController.load(await readSave(s), engine).controller; return snapshot(); },
	snapshot, act: async (a: GameAction) => { const r = need().act(a); if (r.ok && a.type !== "evalTrade") await store(); return { result: r, snap: snapshot() }; },
	roster: (t: string) => need().observe({ teamId: t, sections: ["you"], top: { roster: 16 } }).you, player: (p: string) => need().inspectPlayer(p), box: (f: string) => need().boxScore(f), ideas: () => need().tradeIdeas({ top: 5 }), history: () => need().history(),
	advance: async (mode: AdvanceMode, watch: boolean) => {
		const k = need(), me = k.humanTeamId(); let days = 0, shown = false;
		const runner = async (jobs: PreparedMatch[]): Promise<MatchResult[]> => {
			const mine = watch && !shown ? jobs.find((j) => j.request.home.teamId === me || j.request.away.teamId === me) : undefined;
			if (mine) { shown = true; const request = structuredClone(mine.request); number(request); const setup: MatchSetup = { request, rngState: mine.rngState, heights: Object.fromEntries([...request.home.roster, ...request.away.roster].map((p) => [p.playerId, k.state().players[p.playerId]?.anthro.heightCm ?? 178])), gravity: request.ruleset?.gravityMps2 ?? 9.81 }; post({ watch: setup }); }
			const out = jobs.map((j) => simulatePrepared(j === mine ? gyreEngine : engine, j)); days++; post({ progress: days, phase: k.observe({ sections: ["clock"] }).clock }); await new Promise((r) => setTimeout(r)); return out;
		};
		const report = await k.advanceAsync(mode, runner); await store(); return { report, snap: snapshot() };
	},
};
export type Ops = typeof ops;
let queue: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<{ n: number; op: keyof Ops; args: unknown[] }>) => { const { n, op, args } = e.data; queue = queue.then(async () => { try { post({ n, value: await (ops[op] as (...a: unknown[]) => unknown)(...args) }); } catch (x) { post({ n, error: x instanceof Error ? x.message : String(x) }); } }); };
