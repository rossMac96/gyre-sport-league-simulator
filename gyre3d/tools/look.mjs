// Photograph the running dev server: node tools/look.mjs out.png "js expression run before the picture" [width height]
import { chromium } from "playwright-core";
const [out, js = "0", w = "1600", h = "900", url = "http://localhost:5199/"] = process.argv.slice(2);
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: +w, height: +h } }); p.on("console", (m) => { if (["error", "warning"].includes(m.type())) console.log(m.type(), m.text().slice(0, 1500)); }); p.on("pageerror", (e) => console.log("PAGEERROR", e.stack?.slice(0, 900)));
await p.goto(url); await p.waitForFunction("window.G", null, { timeout: 60000 });
const shots = js.split("|||"); for (let i = 0; i < shots.length; i++) { const r = await p.evaluate(`(async()=>{${shots[i]}})()`); if (r !== undefined) console.log(JSON.stringify(r)); await p.screenshot({ path: shots.length > 1 ? out.replace(".png", `-${i}.png`) : out }); }
await b.close();
