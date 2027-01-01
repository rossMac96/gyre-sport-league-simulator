/**
 * The movement lab from the command line. It needs the dev server (npx vite), and reads its numbers
 * from the same page that draws: a match solved in Node parts company with the same seed in
 * Chrome after a few minutes, so a moment found by one could not be looked at in the other.
 *
 *   npx tsx tools/lab.mts survey [--save a.json] [--seed gyre]    posture over a whole match against its bands
 *   npx tsx tools/lab.mts diff a.json b.json                      two surveys side by side
 *   npx tsx tools/lab.mts worst round [stand]                     the moments furthest out, as row and time
 *   npx tsx tools/lab.mts snaps [joint]                           the hardest jerks, as row and time
 *   npx tsx tools/lab.mts find cut [n]                            moments of one engine action
 *   npx tsx tools/lab.mts pose out.png <row> <t> [--torso]        one moment from the left, front, back and above
 *   npx tsx tools/lab.mts strip out.png <row> <t0> <t1> [n] [--view front] [--graph round,kneeL]
 *   npx tsx tools/lab.mts at out.png 3:61.2 7:90 ...              several moments side by side
 *   npx tsx tools/lab.mts clip out.png Idle_Loop [n]              a library clip with none of our layers on it
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { Moment } from "../src/lab/lab"; import { BANDS, type Manner, type Metric } from "../src/lab/measure";

const argv = process.argv.slice(2), flags: Record<string, string> = {}, args: string[] = []; for (let i = 0; i < argv.length; i++) if (argv[i].startsWith("--")) flags[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") && argv[i] !== "--torso" && argv[i] !== "--bare" ? argv[++i] : "1"; else args.push(argv[i]);
const [cmd, ...rest] = args, seed = flags.seed ?? "gyre", q = (a: number[], p: number): number => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
type Survey = Record<string, Record<string, { p10: number; p50: number; p90: number; out: number; n: number }>>;

const lab = async <T>(job: (p: any) => Promise<T>): Promise<T> => {
	const { chromium } = await import("playwright-core"), b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
	try { const p = await b.newPage(); p.on("pageerror", (e) => console.log(e.stack)); await p.goto(`http://localhost:5199/lab.html?seed=${encodeURIComponent(seed)}`).catch(() => { throw new Error("The lab page is not being served: run `npx vite` in gyre3d first."); }); await p.waitForSelector("html[data-ready]", { timeout: 90000 }); return await job(p); } finally { await b.close(); }
};
const moments = (step: number): Promise<Moment[]> => lab((p) => p.evaluate((s: number) => (window as any).LAB.moments(s), step));
const table = (s: Survey, old?: Survey): void => { for (const [m, ms] of Object.entries(s)) { console.log(`\n${m} (${Object.values(ms)[0].n} samples)`); for (const [k, v] of Object.entries(ms)) { const b = BANDS[m as Manner][k as Metric], o = old?.[m]?.[k]; console.log(`  ${k.padEnd(10)} ${b ? `want ${b[0]}..${b[1]}`.padEnd(14) : "".padEnd(14)} ${o ? `was ${o.p50.toFixed(1).padStart(6)} (${(o.out * 100).toFixed(0).padStart(3)}% out)  now ` : ""}p10 ${v.p10.toFixed(1).padStart(6)}  p50 ${v.p50.toFixed(1).padStart(6)}  p90 ${v.p90.toFixed(1).padStart(6)}${b ? `  ${(v.out * 100).toFixed(0).padStart(3)}% out` : ""}`); } } };
const draw = (file: string, o: object): Promise<void> => lab(async (p) => {
	const r = await p.evaluate((o: any) => { const L = (window as any).LAB, out = L.sheet(o); return { out, url: L.canvas.toDataURL("image/png") as string }; }, o); writeFileSync(file, Buffer.from(r.url.split(",")[1], "base64"));
	for (const s of r.out) console.log(`${s.label} [${s.manner}] ${s.faults.length ? s.faults.map((f: any) => `${f.metric} ${f.value.toFixed(0)}`).join(", ") : "in band"}`);
});

const extra = { focus: flags.torso ? "torso" : "all", skeleton: !flags.bare };
if (cmd === "survey") {
	const by: Survey = {}, all = await moments(0.9); for (const m of Object.keys(BANDS) as Manner[]) { const mine = all.filter((x) => x.manner === m); if (mine.length < 20) continue; by[m] = {}; const keys = m === "stand" || m === "walk" || m === "jog" || m === "run" || m === "guard" ? (["pelvis", "chest", "head", "round", "lean", "poke", "shoulders", "shrug", "over", "kneeL", "elbowL", "handL", "width"] as Metric[]) : (["pelvis", "chest", "round", "lean"] as Metric[]);
		for (const k of keys) { const v = mine.map((x) => x.r[k]), b = BANDS[m][k]; by[m][k] = { p10: q(v, 0.1), p50: q(v, 0.5), p90: q(v, 0.9), out: b ? v.filter((x) => x < b[0] || x > b[1]).length / v.length : 0, n: v.length }; } }
	table(by, flags.against ? (JSON.parse(readFileSync(flags.against, "utf8")) as Survey) : undefined); if (flags.save) writeFileSync(flags.save, JSON.stringify(by));
} else if (cmd === "diff") table(JSON.parse(readFileSync(rest[1], "utf8")), JSON.parse(readFileSync(rest[0], "utf8")));
else if (cmd === "worst") { const k = rest[0] as Metric, off = (x: Moment): number => { const b = BANDS[x.manner][k]; return b ? Math.max(b[0] - x.r[k], x.r[k] - b[1]) : -1; }, seen = new Set<string>(); for (const x of (await moments(0.5)).filter((x) => off(x) > 0 && (!rest[1] || x.manner === rest[1])).sort((a, b) => off(b) - off(a))) { const id = `${x.row}:${Math.floor(x.t / 5)}`; if (seen.has(id)) continue; seen.add(id); console.log(`${x.row}:${x.t}  ${k} ${x.r[k].toFixed(1)}  ${x.manner} ${x.action}`); if (seen.size >= 15) break; } }
else if (cmd === "snaps") { const all = (await lab((p) => p.evaluate(() => (window as any).LAB.snaps()))) as { row: number; t: number; joint: string; a: number; action: string }[], mine = all.filter((x) => !rest[0] || x.joint.startsWith(rest[0])), seen = new Set<string>(); console.log(`${mine.length} windows: worst in half of them under ${q(mine.map((x) => x.a), 0.5).toFixed(0)}, 95% ${q(mine.map((x) => x.a), 0.95).toFixed(0)}, 99% ${q(mine.map((x) => x.a), 0.99).toFixed(0)}`); for (const x of mine) { const id = `${x.row}:${Math.floor(x.t / 2)}`; if (seen.has(id)) continue; seen.add(id); console.log(`${x.row}:${x.t}  ${x.joint} ${x.a.toFixed(0)}  ${x.action}`); if (seen.size >= 16) break; } }
else if (cmd === "find") { const last: Record<number, number> = {}; let n = +(rest[1] ?? 10); for (const x of await moments(0.5)) if (x.action === rest[0] || x.manner === rest[0]) { if (x.t - (last[x.row] ?? -99) < 20) continue; last[x.row] = x.t; console.log(`${x.row}:${x.t}  ${x.manner} ${x.action}  back ${x.r.round.toFixed(0)} chest ${x.r.chest.toFixed(0)}`); if (!--n) break; } }
else if (cmd === "pose") await draw(rest[0], { specs: [{ row: +rest[1], t: +rest[2] }], views: ["left", "front", "back", "top"], cell: [420, 440], ...extra });
else if (cmd === "strip") { const n = +(rest[4] ?? 8), a = +rest[2], z = +rest[3]; await draw(rest[0], { specs: Array.from({ length: n }, (_, i) => ({ row: +rest[1], t: a + ((z - a) * i) / (n - 1) })), views: (flags.view ?? "left").split(","), cell: [270, 420], graph: (flags.graph ?? "round,chest").split(","), ...extra }); }
else if (cmd === "at") await draw(rest[0], { specs: rest.slice(1).map((s) => { const [row, t] = s.split(":"); return { row: +row, t: +t }; }), views: (flags.view ?? "left").split(","), cell: [270, 420], ...extra });
else if (cmd === "clip") { const n = +(rest[2] ?? 6); await draw(rest[0], { specs: Array.from({ length: n }, (_, i) => ({ clip: rest[1], at: i / n })), views: (flags.view ?? "left").split(","), cell: [270, 420], ...extra }); }
else console.log(readFileSync(new URL(import.meta.url), "utf8").split("*/")[0]);
