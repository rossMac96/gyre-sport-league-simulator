/** Everything a night at the hall needs: the request the engine solves, and what the engine has no use for. */
import type { MatchRequest } from "../../../src/engine/types";
import type { GyreRuleset } from "../../../src/engine/ruleset";
import type { RngState } from "../../../src/rng/Rng";
import { Rng } from "../../../src/rng/Rng";
import { labels } from "../../../src/rng/labels";
import { generateTeam } from "../../../src/team/generate";
import { buildRequest } from "../../../src/demo/request";
import { CLUBS } from "../league/clubs";

export interface MatchSetup { request: MatchRequest; rngState: RngState; heights: Record<string, number>; gravity: number }

export const exhibition = (seed: string, home: number, away: number, ruleset: GyreRuleset = {}): MatchSetup => {
	const rng = new Rng(seed), make = (i: number, id: string) => generateTeam(rng.fork(labels.genTeam(id)), { id, name: CLUBS[i].name, abbrev: CLUBS[i].abbrev });
	const h = make(home, `h${home}`), a = make(away, `a${away}`), id = `exhibition:${seed}`, used = Object.keys(ruleset).length ? ruleset : undefined;
	const request = buildRequest(id, h, a, used ? { ruleset: used } : {}); number(request);
	return { request, rngState: rng.fork(labels.match(id)).getState(), heights: Object.fromEntries([...h.players, ...a.players].map((p) => [p.id, p.anthro.heightCm])), gravity: ruleset.gravityMps2 ?? 9.81 };
};
/** Shirt numbers: the engine carries them for display only, so they are settled here. */
export const number = (r: MatchRequest): void => { for (const t of [r.home, r.away]) { const used = new Set<number>(); for (const p of t.roster) { let n = p.number ?? 0; if (!n || used.has(n)) { let h = 7; for (const c of p.playerId) h = (h * 31 + c.charCodeAt(0)) >>> 0; n = 1 + (h % 39); while (used.has(n)) n = (n % 99) + 1; } used.add(n); p.number = n; } } };
