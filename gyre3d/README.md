# gyre3d

Gyre as televised sport: a 3D match broadcast and a season to play it in, over the headless engine in `../src`. It changes nothing in the engine.

## Run

```
npm install
npm run dev        # http://localhost:5199
npm test
npm run build && npm run preview
```

It needs WebGL 2. `?seed=gyre&home=0&away=1` opens a match directly; `&q=high|medium|low` fixes the picture quality, which otherwise adapts to the frame rate. `?reel` opens the tour of the LED boards. `&cosmic` turns the house lights off, and `?reel=cosmic` opens the cosmic tour.

## What is here

- **A match.** Pick two clubs, a hall condition (standard, lunar gravity, double-speed Keep, raised Spout) and a match code. The same code and clubs always play the same match. Watch all of it, or only the key moments.
- **A broadcast.** A director cuts between a gantry, a cable camera, a tight lens and player close-ups, and shows scores again in slow motion from the coping and from inside the Keep. Score bug with the Window's heading on its dial, line-ups, captions, player lower thirds, Turn-break and full-time stats.
- **LED boards.** The coping, the fascia, the crown over the Keep and 24 blades between the ribs are one canvas, a texel to a lamp. "See the boards" on the front page is a tour of them that runs itself (arrows to move on, Esc to leave).
- **Cosmic night.** House lights off, blacklight on, and a band. Choose it under Lights on the front page, or press L in the middle of a match; it changes how a match looks and nothing about how it goes.
- **A season.** Run a club: starting seven, tactics, trades, draft, contracts, free agency. Watch your own fixtures live. Saves stay in the browser.

Your watched fixture is solved by the full engine. Every other fixture uses the engine's quick model, so a round takes seconds.

## Controls

| Key | |
|---|---|
| Space | Play, pause |
| Left, Right | Ten seconds; with Shift, a minute |
| Up, Down | Speed |
| R | Show that again |
| 1 to 8 | Cameras |
| [ ] | Follow the previous or next player |
| S, C, G | Stats, captions, graphics |
| M, V | Sound, spoken commentary |
| L, B | Cosmic night, its music |
| F | Full screen |
| Esc | Leave |

Click a player for their card.

## How it works

`src/film/record.ts` runs the engine in a worker and records the whole match in about ten seconds. Everything after that is a function of film time: `World.show(t)` draws second `t` with no memory of the frame before, which is why scrubbing, slow motion and replays are exact.

| Folder | |
|---|---|
| `film` | The recording, foot planning, running stats, captions |
| `athlete` | Baked body, skeleton, motion, instanced drawing |
| `venue`, `render` | Hall, Keep, floor, crowd, ball; the picture chain |
| `led` | The boards: where they hang, what is on them at second `t`, the shaders, the tour |
| `cosmic` | Cosmic night: inks, lighting desk, lasers and mirror ball, the floor that remembers, the band, its tour |
| `camera`, `play.ts` | Lenses, director, transport |
| `league`, `ui`, `audio` | Season worker and saves, graphics and screens, synthesised sound |

### The boards

`led/layout.ts` places every board by bearing, and `led/show.ts` says what they are doing at film second `t`, so a replay finds the hall lit the way it was and a board never knows a score early.

- **The Window's time.** At every hour except the two gates the coping counts the seconds until the Window opens there, or until it closes, at the speed the Keep is turning. The live cone runs round the coping in amber with arrows ahead of it.
- **Moments** spread round the hall at 34 m/s from the bearing they happened on: scores, two-pointers, Warden blocks, major fouls, Turns, the win. A shot dims the boards, and a light runs from the thrower to the Window.
- **Light.** A 256 by 3 strip of what the boards are showing, by bearing, lights the floor, the athletes and the crowd. The house lights go down for the walk-out and the win.
- **The crown** shows live pictures from its own camera. Low quality drops those, and the solid lettering.

The lettering, sponsor studios, travelling objects, fire and confetti are the LED kit from `sports-league-kit`, copied byte for byte into `led/kit` and `public/led`. Do not edit those copies: change the kit, commit it, then run `node tools/pin-ledkit.mjs`. A test checks the copies against `led/kit/PIN.json`.

### Cosmic night

The hall's own two lamps turn violet and every surface says what it gives back under them (`uvPaint` in `cosmic/glsl.ts`), so what glows is still shaded and still in shadow where it should be. In daylight all of it is one skipped branch.

- **The desk** (`cosmic/desk.ts`) reads the same show as the boards, so lasers, spots, light sticks and band share a clock: 120 to the minute, sixteen seconds to a phrase. A shot brings the floor's lasers to the ball. A test holds every laser off the seats.
- **The floor** (`cosmic/phosphor.ts`) keeps footprints for five seconds. They are the film's planned steps, drawn afresh each frame, so they are right after a scrub and in a replay.
- **Inks** (`cosmic/palette.ts`) give each pairing two colours that stay apart in the dark. Amber is still only the Window.
- **The band** (`cosmic/band.ts`) is synthesised. In a replay or at another speed the drums drop out and the chords go on.
- With "reduce motion" set on the machine, the lights hold still.

Tools, against a running dev server: `tools/shots.mjs` (contact set), `tools/strip.mjs` (motion strips), `tools/framing.mjs` (how often the ball is in shot), `tools/perf.mjs` (frame cost). Without a server: `npx tsx tools/motion.mts` prints joint speeds, knee bend and the worst snaps. `tools/bake.sh <folder>` rebuilds `public/athlete.bin` with Blender from the two sources below.

## Credits

Bodies from Blender Studio's Human Base Meshes and movement from Quaternius' Universal Animation Library, both CC0. Type is Archivo, and on the boards the sixteen faces in `public/led`, all SIL OFL. Clubs, sponsors and players are invented.

## The movement lab

`lab.html` on the dev server puts one athlete on a plain ruled stage with the skeleton, a plumb line, the centre of mass and the joint readings laid over them, using the match's own body code. `npx tsx tools/lab.mts` drives it: `survey` reads posture over a whole match against the bands in `src/lab/measure.ts` (`--save a.json`, then `--against a.json`), `worst round stand` and `snaps` rank the moments furthest wrong as `row:time`, and `pose`, `strip`, `at` and `clip` draw them. Change something, survey, look at the worst, repeat.
