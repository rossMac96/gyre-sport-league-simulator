import type { MatchSetup } from "../film/setup";
import type { ObsClock } from "../../../src/league/control/types";
import LeagueWorker from "./league.worker?worker";
import type { Ops } from "./league.worker";

export class League {
	private readonly w = new LeagueWorker(); private n = 0; private readonly open = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
	onWatch: ((s: MatchSetup) => void) | null = null; onProgress: ((days: number, clock: ObsClock) => void) | null = null;
	constructor() {
		this.w.onmessage = (e) => { const d = e.data; if (d.watch) this.onWatch?.(d.watch); else if (d.progress) this.onProgress?.(d.progress, d.phase); else { const p = this.open.get(d.n); this.open.delete(d.n); if (d.error) p?.no(new Error(d.error)); else p?.ok(d.value); } };
		this.w.onerror = (e) => { for (const p of this.open.values()) p.no(new Error(e.message || "The league stopped responding.")); this.open.clear(); };
	}
	call<K extends keyof Ops>(op: K, ...args: Parameters<Ops[K]>): Promise<Awaited<ReturnType<Ops[K]>>> { return new Promise((ok, no) => { const n = ++this.n; this.open.set(n, { ok, no }); this.w.postMessage({ n, op, args }); }); }
}
