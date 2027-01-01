// How often the picture has the ball in it: node tools/framing.mjs [seed]
import { chromium } from "playwright-core";
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] }), p = await b.newPage({ viewport: { width: 1600, height: 900 } });
await p.goto(`http://localhost:5199/?still&seed=${process.argv[2] ?? "gyre"}&q=low`); await p.waitForFunction("window.G?.night?.film.done", null, { timeout: 120000 });
console.log(JSON.stringify(await p.evaluate(() => {
	const B = G.B, F = G.night.film, by = {}, lost = []; B.phase = "live"; B.cam = "auto";
	const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
	for (let t = 1; t < F.length; t += 0.2) { if (F.step(t, 4) !== 0) continue; B.t = t; const { lens: L, cue } = B.lens(), k = F.ball(t), f = unit(sub(L.at, L.pos)), r = unit(cross(f, L.up ?? [0, 1, 0])), u = cross(r, f), d = sub([k.x, k.h, -k.y], L.pos), z = dot(d, f), h = Math.tan((L.fov * Math.PI) / 360), sx = dot(d, r) / (z * h * (16 / 9)), sy = dot(d, u) / (z * h), c = (by[cue.cam] ??= { n: 0, out: 0, low: 0 }); c.n++; if (z < 0 || Math.abs(sx) > 1 || Math.abs(sy) > 1) { c.out++; if (cue.cam !== "iso" && lost.length < 12) lost.push([+t.toFixed(1), cue.cam, +sx.toFixed(2), +sy.toFixed(2), +k.h.toFixed(1), F.step(t, 8)]); } else if (sy < -0.72 && Math.abs(sx) < 0.36) c.low++; }
	return { by, lost };
}), null, 1)); await b.close();
