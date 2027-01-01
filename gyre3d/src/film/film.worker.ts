import type { MatchRequest } from "../../../src/engine/types";
import type { RngState } from "../../../src/rng/Rng";
import { record } from "./record";

self.onmessage = (e: MessageEvent<{ request: MatchRequest; rngState: RngState }>) => {
	try {
		for (const c of record(e.data.request, e.data.rngState)) (self as unknown as Worker).postMessage(c, [c.g.buffer, c.a.buffer]);
	} catch (err) { (self as unknown as Worker).postMessage({ error: err instanceof Error ? err.message : String(err) }); }
};
