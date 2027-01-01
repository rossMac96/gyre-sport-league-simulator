// Pins the LED kit of ~/misc-repos/sports-league-kit into this app: node tools/pin-ledkit.mjs [path to sports-league-kit]
//
// The kit belongs to that repo. What lands in src/led/kit is a copy byte for byte, with the commit it came from and
// every file's hash in PIN.json, so a fix is made there and pinned again, never edited here (tests/led.test.ts looks).
import { execFileSync } from "node:child_process"; import { createHash } from "node:crypto"; import { mkdirSync, readFileSync, writeFileSync } from "node:fs"; import { fileURLToPath } from "node:url"; import path from "node:path";
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), src = path.resolve(process.argv[2] ?? path.join(app, "../../sports-league-kit")), web = path.join(src, "clients/web");
const faces = ["kanit", "orbitron", "doto", "teko", "bungee", "glitch", "monoton", "audiowide", "michroma", "cinzel", "righteous", "racing", "stencil", "rubikmono", "syncopate", "pacifico"];
const files = [...["art.js", "fonts.js", "glsl.js"].map((f) => [`src/ledkit/${f}`, `src/led/kit/${f}`]), ...faces.map((f) => [`public/football/led_${f}.woff2`, `public/led/led_${f}.woff2`])];
const git = (...a) => execFileSync("git", ["-C", src, ...a], { encoding: "utf8" }).trim(), from = files.map(([f]) => `clients/web/${f}`);
const dirty = git("status", "--porcelain", "--", ...from); if (dirty) { console.error(`The kit has uncommitted work, which no commit would name:\n${dirty}`); process.exit(1); }
// Read everything first, so a missing file leaves the last pin whole.
const bodies = files.map(([f]) => readFileSync(path.join(web, f))), sha = {};
files.forEach(([, to], i) => { mkdirSync(path.dirname(path.join(app, to)), { recursive: true }); writeFileSync(path.join(app, to), bodies[i]); sha[to] = createHash("sha256").update(bodies[i]).digest("hex"); });
const pin = { from: "sports-league-kit/clients/web", commit: git("log", "-1", "--format=%H", "--", ...from), files: sha }; writeFileSync(path.join(app, "src/led/kit/PIN.json"), `${JSON.stringify(pin, null, "\t")}\n`); console.log(`${files.length} files at ${pin.commit.slice(0, 9)}`);
