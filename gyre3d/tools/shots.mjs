// A contact set from a running server: node tools/shots.mjs [folder] [url]
import { chromium } from "playwright-core"; import { mkdirSync } from "node:fs";
const [out = "shots", url = "http://localhost:5199/"] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); let bad = 0; p.on("pageerror", (e) => { bad++; console.log(e.stack); }); p.on("console", (m) => { if (m.type() === "error") { bad++; console.log(m.text()); } });
const snap = async (n) => { await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${n}.png` }); };
await p.goto(url); await p.waitForFunction("window.G"); await snap("home"); await p.goto(`${url}?seed=gyre&q=high`); await p.waitForFunction("window.G?.night?.film.done", null, { timeout: 120000 });
await p.evaluate(() => { G.B.paused = true; G.B.phaseT = 2; }); await snap("title"); await p.evaluate(() => { G.B.phaseT = 6; }); await snap("lineup");
const s = await p.evaluate(() => { document.querySelector(".dock").style.display = "none"; G.B.phase = "live"; const r = G.B.director.replays.filter((r) => r.event.kind === "score"), k = r[Math.min(2, r.length - 1)]; return { shot: k.cue.flight.start, score: k.event.film, i: G.B.director.replays.indexOf(k) }; });
for (const [n, t, cam] of [["gantry", s.shot - 1, "main"], ["cable", s.shot - 0.4, "cable"], ["tight", s.shot, "tight"], ["celebration", s.score + 1.7, "auto"]]) { await p.evaluate(([t, cam]) => { G.B.setCam(cam); G.B.seek(t); }, [t, cam]); await snap(n); }
for (const [n, second] of [["replay-rail", false], ["replay-keep", true]]) { await p.evaluate(([i, second, t]) => { G.B.setCam("auto"); G.B.replay = { r: G.B.director.replays[i], u: t, second }; }, [s.i, second, s.shot + 0.12]); await snap(n); }
await p.evaluate(() => { G.B.replay = null; G.B.seek(G.night.film.length - 3); G.B.phase = "end"; }); await snap("full-time"); await b.close(); console.log(bad ? `${bad} errors` : "clean"); process.exit(bad ? 1 : 0);
