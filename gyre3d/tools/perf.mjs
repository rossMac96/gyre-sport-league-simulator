// Frame cost at a Retina window: node tools/perf.mjs
import { chromium } from "playwright-core";
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-frame-rate-limit", "--disable-gpu-vsync"] });
for (const q of ["high", "medium", "low"]) {
	const c = await b.newContext({ viewport: { width: 1728, height: 1000 }, deviceScaleFactor: 2 }), p = await c.newPage(); p.on("pageerror", (e) => console.log(e.stack)); await p.goto(`http://localhost:5199/?still&seed=gyre&q=${q}`); await p.waitForFunction("window.G?.night?.film.done", null, { timeout: 90000 });
	console.log(q, JSON.stringify(await p.evaluate(async () => { const gl = G.stage.renderer.getContext(), px = new Uint8Array(4), out = {}; const run = (name, f) => { for (let i = 0; i < 8; i++) f(i); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const a = performance.now(); let cpu = 0; for (let i = 0; i < 40; i++) { const s = performance.now(); f(i); cpu += performance.now() - s; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } out[name] = [+((performance.now() - a) / 40).toFixed(1), +(cpu / 40).toFixed(1)]; }; for (const cam of ["main", "cable", "keep", "beauty", "follow"]) run(cam, (i) => G.go(200 + i / 60, cam, 3)); const w = performance.now(); for (let i = 0; i < 100; i++) G.world.show(300 + i / 60, 1); out.showOnly = +((performance.now() - w) / 100).toFixed(2); out.px = [gl.drawingBufferWidth, gl.drawingBufferHeight]; return out; }))); await c.close();
}
await b.close();
