# Gyre sport league simulator

A deterministic, headless match engine for **Gyre**: seven-a-side, hands-only, in a walled circle. Throw the ball through the rotating Window in the central drum; two points from outside the 8 m Cinder line, one from inside. The drum spits the ball out the back. Play on.

The sport is specified in `docs/gyre-technical-design-document.html` (Rev 1.0). This repository is the engine: a continuous positional simulation in which fourteen players and the Keep's heading move through real geometry, the laws are pure functions, every outcome is a seeded draw, and every statistic in the TDD's section 12 is folded from a typed event stream.

## Quick start

```
pnpm install
node --run test
node --run demo:match -- --seed gyre --highlights
node --run demo:live -- --seed gyre --highlights
node --run calibrate:match -- gyre 400
```

## Real-time matches

`demo:live` advances the engine as elapsed wall time arrives. At the default
1x, one elapsed stadium second takes one real second, regardless of event density.
Use Space to pause/resume, 1/2/4/8 to change speed, and q to quit.
`--speed 8` starts faster; `--turn-seconds 10` shortens regulation Turns for
quick trials. `--json` emits timestamped frames as newline-delimited JSON.

The live API produces the same seeded result as the current batch engine:

```ts
import { createRealtimeMatch, Rng } from "./src/index";

const match = createRealtimeMatch(request, new Rng("match-seed"));
function frame(nowMs: number) {
  const { snapshot, events, result } = match.update(nowMs);
  // Render current positions/score and consume newly resolved events.
  render(snapshot, events);
  if (!result) requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

`pause(nowMs)`, `resume(nowMs)`, and `setSpeed(rate, nowMs)` also return a frame;
consume its events so none are lost at control boundaries. Timestamps must be
finite, nonnegative, monotonic milliseconds from the same clock. Callback gaps
are preserved; paused time is excluded. To restart, create a new session with
the same request and seed. For server-controlled simulation time, use
`createLiveMatch(request, rng).advanceTo(seconds)` directly.

Frames contain independent player/ball snapshots, newly resolved events, and
a final `MatchResult` only at completion. `timeSec` is the playback clock;
`snapshot.elapsedSec` is the latest resolved physical time and may trail it by up
to one tick (0.02 s) during play; `alpha` is the fraction of the next tick already
elapsed, for interpolation. `snapshot.t` is running match time.
The engine is a fixed-timestep simulation at 50 Hz (`SIM_HZ`, `DT`): wall time
times the speed accumulates into whole ticks and the remainder carries over. The
runner never splits physics ticks or precomputes a finished match. Clock
stoppages, five-minute intervals, restart setup, and shootout throws take physical
time, even when the running clock is stopped.
`options.events: false` omits the final event array but still streams live events.

## Visual Playback

For an independently seekable visual replay, solve once and sample the film:

```ts
import { createMatchFilm, sampleMatchFilm, Rng } from "./src/index";

const film = createMatchFilm(request, new Rng("match-seed"));
const snapshot = sampleMatchFilm(film, elapsedSeconds);
```

Frames expose player positions, velocities, facing and action cues; ball position,
height, velocity, flight segments and contacts; Keep heading; phase and score.
The sampler interpolates players and evaluates ball trajectories without revealing
future scores or possession changes. Events include `elapsedSec` for playback
and `t` for the running clock. A complete film retains every simulation boundary
and can use substantial memory; use the live API when history is unnecessary.

The engine owns acceleration, braking, body spacing, routes around the central
apparatus, reachable catches/blocks, projectile motion, wall/Keep rebounds,
Window entry, gathering, and physical restart/gate procedures. `gyre3d`
supplies the arena, meshes, skeletal animation, hand placement, cameras,
lighting, and sound. The feed is not skeletal motion capture or a finished 3D
renderer; referee ball returns are an abstract timed transfer.

## Playing a league as a GM (agent quickstart)

Above the match engine sits a full league: seasons of matchdays, playoffs,
awards, a draft with a lottery, re-signing, a sealed-bid free-agent market,
CPU trades, injuries and suspensions carried between matches, development and
retirement, records and history, all in one versioned JSON save. An agent
drives it through one controller with two front ends: a one-shot CLI and a
REPL. The loop is observe, decide, act or advance, repeat.

```bash
node --run gm -- help                                            # every verb, action shape and advance mode, as JSON
node --run gm -- new league.json --seed dynasty --team t01       # 16 clubs; --teams n, --engine quick for instant seasons
node --run gm -- observe league.json --compact                   # clock, your club, pending decision, table, legal actions
node --run gm -- act league.json '{"type":"setTactics","tactics":{"tempo":"fast","shots":"twos"}}'
node --run gm -- advance league.json week                        # matchday | week | toDecision | toPlayoffs | season | nextPhase
node --run gm -- box league.json s1:m3:t01-t09                   # a box score; pbp for the play-by-play of your fixtures
node --run gm -- undo league.json                                # swap back to the save before the last mutating verb
```

Every mutating verb writes the save back atomically, so a sequence of
invocations is bit-for-bit identical to driving the controller in one process.
Pure reads (`observe`, `legal`, `inspect`, `box`, `pbp`, `standings`,
`schedule`, `leaders`, `history`, `news`, `trades`, `info`) leave the file
byte-identical.

When the calendar reaches one of your decisions, `advance` stops and the
observation's `pending` carries the choice set and the action that clears it:
`draftPick` (your pick is on the clock; `pending.board`), `resign` (one
expiring player at a time; `resignDecision`), `freeAgency` (one market round;
`submitFaOffers` or `skipFreeAgency`) and `rosterLimit` (your squad is outside
12..16; `waive` or `signFreeAgent`). `act {"type":"setAutoMode","on":true}`
lets CPU policy answer them so `advance season` never stops. Every legal action
ships with a hint and a worked example inside the observation.

Every club has two persistent identities. A **coach** (name, style, a
favoured formation, a playbook lean, adaptability and scouting) imprints on
the personnel profile and runs the match: the need curve, counter reads of the
opponent's opening plays, momentum, the closing seven by margin, and between-
Turn adjustments fed by a scouting report folded from the opponent's last six
box scores. A **front office** (ambition, risk, youth, loyalty, scouting,
spend) sets a window, contend, retool or rebuild, re-derived every offseason
with hysteresis, and the window sets the horizon every valuation looks down:
a rebuilder pays for growth and sells veterans for youth and picks, a
contender pays up for a starter at its weakest slot. Draft picks for the next
two seasons are tradeable (`sendPicks` / `receivePicks` on a trade), CPU clubs
make offers to your club that wait in `observe --sections offers` until you
`respondTradeOffer` or they expire, every trade evaluation carries each side's
rationale, coaches are judged against expectation and dismissed by impatient
owners (never yours), and `observe --sections coaches` lists the offseason
pool for `hireCoach`. `docs/design/06-ai.md` records the design.

Token economy: the default observation is about 10 KB; `--compact` halves it;
`--sections clock,pending,legal` is about 3 KB; `--fields roster=id+name+ovr`
and `--top leaders=10,freeAgents=5` trim tables. Deep detail is pull-only.

Engines and wall time: the positional engine is the default and costs roughly
five seconds of CPU a match, so `advance` shards a matchday across worker
threads (`--shards k`; a 16-club matchday is eight matches). Pass
`--engine quick` on `new` for an instant, conservation-clean stand-in with no
play-by-play. The save remembers its engine.

REPL: `node --run gm -- repl league.json` reads the same verbs one per line
(`act` takes raw JSON after the verb, no shell quoting), prints one JSON object
per command as `{"cmd","ok","result"|"error"}`, and writes the save after each
mutating command. `.help`, `.save`, `.undo`, `.quit`.

The layer is documented in `docs/design/05-league.md` and `docs/design/06-ai.md`.

## Architecture

- **Frozen seam** (`src/engine/types.ts`): `MatchRequest` in, `MatchResult` out, value-only. Consumers are handed a `MatchEngine`; nothing downstream names the concrete engine.
- **Positional loop** (`src/engine/positional/`): a fixed-timestep loop at 50 Hz (`DT = 0.02 s`), the same ticks headless at full speed or paced against wall time. The Keep advances at 6 deg/s and reverses each Turn; players carry Cartesian positions and move toward formation targets expressed as offsets from the heading; the carrier chooses actions by softmax over subjective expected value.
- **Physics-first ball** (`src/engine/physics/`, `src/engine/positional/flight.ts`): nothing about a shot or a pass is decided at release. Skill sets the spread of the throw, the ball is integrated, and the outcome is read off where the flight stops: hands race it to their crossing points, the rotating aperture of TDD section 8 is evaluated at the instant the ball reaches the drum face, and the venue does the rest. `src/engine/physics/` is RNG-free; the resolver draws only at a contact. `actions/shot.ts` and `actions/pass.ts` price that model in closed form for the decision layer, and `node --run probe:physics` is what keeps the price and the physics honest.
- **The catch** (`src/engine/physics/catch.ts`, `flight.ts`): a receiver is ruled where the ball comes closest to his body, not where it first touches his fingertips, and the instant is read as a posture -- how far out on the reach, which side, how far behind the eyes, one hand or two, how fast, in how much traffic -- that `catchQuality` prices on one logit and one draw grades clean, bobble or fumble. A bobble gathers longer, pops, and is a strip hazard while it lasts. A ball nobody threw -- a rebound, a knock-down, a bobble -- is anybody's who has read it, in the air. `node --run probe:catching` reads the rates off the stream.
- **The leap** (`src/engine/positional/flight.ts`, `movement.ts`): the engine carries one piece of vertical. A ball above the standing reach used to pass over every athlete under it -- sixteen per cent of all flight time -- and TDD 6.5, a law entirely about jumping, had nothing to rule on. An athlete now leaves the floor for a ball he cannot take standing and a leap does reach, on an arc whose height and airtime are one number under gravity. It costs him everything a leap costs: in the air he carries the velocity he took off with and steers nothing, he places worse at full stretch, he owes a beat on landing, and he comes down the instant the running clock stops. `commitLeaps` draws nothing -- the trajectory is analytic and his own velocity is what he will still be carrying. About 115 leaps a match (`probe:motion`).
- **Attribute pipeline** (`src/attributes/`): 27 raw ratings -> a frozen 17-key composite seam (the only engine input) -> a 35-key derived vocabulary the engine reads.
- **Tactics** (`src/tactics/`): a coaching profile derived from personnel, the named plays of section 10.3 as data, fatigue with the Warden's orbit load, substitutions and band switches as timed procedures, and presence-gated intelligence layers (in-match memory, night form, adaptive plans).
- **Events -> stats** (`src/engine/events.ts`, `src/stats/`): the engine emits typed events; `foldEvents` is the only producer of stat lines; `derived.ts` computes section 12.2.
- **Play-by-play** (`src/pbp/`): a pure renderer over the stream, in the TDD's clock-position language.
- **Calibration** (`src/calibrate/`): `targets.ts` holds every band from sections 9.1 and 14; `calibrate:match` measures them over generated leagues; `probe:attributes` checks each raw attribute is wired to the channel its name promises; `probe:physics` Monte Carlos the flight resolver on a grid of postures and prints it beside the estimator that prices them; `probe:motion` reads the two layers that never reach a box score -- which gait each athlete is in, and how often anybody leaves the floor.

## Determinism

One sfc32 generator per match, labelled non-consuming forks for every optional layer, replay from a captured state (`src/replay/`), and a golden fingerprint over twelve fixed matches (`tests/golden.test.ts`).

Every engine version intentionally changes seeded outcomes from the last.
`0.2.0` let physical contacts and setup time constrain previously abstract
outcomes; `0.3.0` stopped drawing the outcome at all, so a shot or a pass is
now whatever the integrated flight turns out to be. Batch, live, real-time and
film execution remain deterministic with each other within the same engine
version.

## Calibration

Every band comes from TDD sections 9.1 and 14 (or is a structural sanity check) and lives in `src/calibrate/targets.ts`. Regenerate the report after any physics or tactical change. The following was measured on engine `0.3.0`, golden `0374e3d7`, on 6 September 2026, after the physics-first rework of the ball:

```
node --run calibrate:match -- gyre 400 --shards=8

gyre match calibration  seed=gyre  n=400  => PASS
  PASS    scores per match                     22.52   [15, 25]  9.1
  PASS    total points per match               30.07   [24, 36]  9.1
  PASS    points per score                      1.34   [1.20, 1.60]  9.1
  PASS    two-point conversion                 16.8%   [15.0%, 40.0%]  14 throat depth
  PASS    one-point conversion                 35.8%   [25.0%, 100.0%]  14 cinder occupancy
  PASS    spout retention                      61.3%   [40.0%, 65.0%]  12.2, 14 spout speed
  PASS    steps/seconds turnover share         15.6%   [5.0%, 100.0%]  14 four-and-four
  PASS    balls over the coping per match       2.42   [0, 3]  14 coping height
  PASS    wall-pass completion                 33.3%   [0.0%, 90.0%]  14 coping height
  PASS    mean possession revolutions           0.19   [0, 1.50]  14 rotation speed
  PASS    warden orbit revs per Turn (max)     13.95   [0, 15]  14 match length
  PASS    two-point share of points            50.2%   [0.0%, 80.0%]  14 score value ratio
  PASS    warden-contact majors per match          0   [0, 1]  14 warden protection
  PASS    majors per match                      2.56   [0, 4]  sanity
  PASS    cone-open share                      38.8%   [15.0%, 45.0%]  8.5
  PASS    home win share                       52.8%   [42.0%, 58.0%]  1 no home end
  PASS    margin sd                             8.51   [4, 12]  measured
  PASS    stronger roster win share            91.7%   [60.0%, 95.0%]  talent respect
  PASS    sudden turn rate                      4.3%   [0.0%, 20.0%]  sanity
  PASS    turns per match (max)                    4   [3, 5]  termination
  PASS    passes                             1110.30   [400, 2200]  liveness: measured 1086
  PASS    possessions                         207.04   [60, 300]  liveness: measured 135.0
  PASS    turnovers                            76.54   [20, 130]  liveness: measured 59.7
  PASS    fouls                                23.55   [5, 45]  liveness: measured 19.6
  PASS    substitutions                        27.86   [8, 60]  liveness: measured 28.9
  PASS    band switches                        10.60   [2, 25]  liveness: measured 8.5; TDD 5.2 the Warden band
  PASS    intercepts                           50.04   [12, 90]  liveness: measured 37.9; TDD 12.2
  PASS    strips                                3.58   [0.60, 9]  liveness: measured 2.7; TDD 7.1 ball-only
  PASS    Warden blocks                        23.73   [4, 35]  liveness: measured 14.5; TDD 5.4
  PASS    one-point makes                      14.97   [4, 26]  liveness: measured 12.5; TDD 4.2 the Cinder shot
  PASS    two-point makes                       7.55   [2, 20]  liveness: measured 7.2; TDD 4.2 the Shelf shot
  PASS    Still Shot attempts                   2.44   [0.20, 6]  liveness: measured 1.3; TDD 9.4
  PASS    wall passes                           9.72   [8, 80]  liveness: measured 54.6 on the variable-dt loop and 55.3 at the fixed step, 400 matches, 2026-09-06 (an earlier 25.7 predates the AI 2 revision); TDD 3.3 the coping rebound
  note: warden-contact majors per match passes but sits on its lower bound (0 in [0, 1]); this gate is a coin flip at this sample size.
  note: wall passes passes but sits on its lower bound (9.72 in [8, 80]); this gate is a coin flip at this sample size.
  NOT ENFORCED Warden-contact majors             0 measured; the band it would be held to is [0.02, 1]
  note: Warden-contact majors never occurs, so its section 14 band passes vacuously: WARDEN_CONTACT_RANGE (0.6 m) is smaller than BODY_DIAMETER_M (0.68 m) and separateBodies runs before hazards, so the trigger radius is never reached. TDD 5.5.
  note: mean margin 0.68; strength-gapped pairs 60
```

All 400 matches terminated; twenty of twenty strict bands and every liveness
band pass, and Spout retention came in at 61.3%, the first run in a while to
clear its knife-edge bound with room. Stronger rosters won 55 of 60
strength-gapped pairings (91.7%), the same figure the drawn-outcome engine
reached: sampling the execution instead of the result did not cost the engine
its respect for talent. No target was relaxed.

Engine 0.3 moved the shape of scoring rather than its volume. One-point
conversion fell from 39.2% to 35.8% and two-point conversion held at 16.8%,
because a Warden with the shooter inside `WARDEN_SET_RANGE` is *set* -- his
arm is already out over the Collar, so he neither reacts nor is rushed, and a
close jab now has to beat a hand that is already there. Warden blocks rose
from 14.5 to 23.7 a match on that account. Wall passes are the one figure that
collapsed, from 55 attempts a match to 9.7: `solveWallAim` says most coping
rebounds arrive low, the estimator prices them honestly, and the AI stopped
taking them. That sits just above its liveness floor and is the first thing to
look at if the coping is meant to be busier.

`node --run probe:physics` reads the resolver directly on a grid of postures
and prints it beside the closed forms that price it. At the fixture
population, dead centre on the heading: a 9 m shelf shot makes 42.8% with an
empty Ring and 18.5% with the Warden on the shot line; a 4 m jab against him
makes 31.3%; a 14 m lob 6.5%. The probe also records where the price and the
physics disagree -- `shotProbabilities` subtracts the Warden's palm but not
his fingertip, so it prices a contested jab about twenty points high
(`src/calibrate/probePhysics.test.ts` asserts the size of that gap rather than
accepting it; closing it re-opens the calibration).

`node --run probe:attributes` is the wiring check: for each raw attribute it plays paired arms shifted by 1.5 sd on common random numbers and reports whether the attribute moves the channel its name promises (`src/attributes/claims.ts`). The previous `0.1.0` probe at 150 games per arm found 20 of 28 claims LIVE. The six claims engine 0.3 could plausibly have moved were re-run at 60 games per arm on 6 September 2026:

```
attribute         margin t  claim                       claim t  verdict
catching              4.86  dropRate                      14.86  LIVE
windowReading         4.36  edgeRatio                      6.26  LIVE
throwAccuracy         3.90  coneConversion                 0.27  OFF-CHANNEL
throwTouch            1.89  conversion1                    0.30  DEAD
anticipation          0.83  interceptRate                  1.10  DEAD
blocking             -0.16  wardenBlockRate                1.11  DEAD
```

`catching` and `windowReading` are wired hard: the physics-first ball put both
on the critical path, one in `catchQuality` at every reception and the other in
the lead compensation of every shot. `throwAccuracy` moves matches (margin t
3.90) without moving `coneConversion`, which is the shot-selection loop closing
over it -- a more accurate side shoots from further out rather than converting
more from the same place. `blocking` is the one that should be looked at: the
set-Warden model makes `HAND_SD_SWING` (0.08) the only channel `blockTiming`
has left against a base `HAND_SD` of 0.27, and at that ratio the attribute
cannot move the block rate out of the noise. The rest of the
attribute-by-attribute study has not been repeated at `0.3.0`, and the `0.1.0`
result must not be treated as current validation.

## Documents

- `docs/gyre-technical-design-document.html`: the sport.
- `docs/design/01-infrastructure.md`, `02-engine.md`, `03-attributes-tactics.md`: the engine design.
- `docs/design/04-visual-match-contract.md`: physical playback contract and verification scope.

## 3D web app

`gyre3d` is the 3D app: a televised match, and a season to play it in.

```
npm --prefix gyre3d install    # once
npm run web                           # http://localhost:5199
npm run web:build                     # static files in gyre3d/dist
```

It needs WebGL 2. `npm run web -- --port 5178` selects another port.

- **Watch a match.** Pick two clubs, a hall condition and a match code. A director cuts between the cameras, with replays, captions, commentary and full match statistics.
- **Cosmic night.** House lights off, blacklight on, with a band: under Lights on the front page, or press L during a match.
- **Run a club.** Starting seven, tactics, trades, draft, contracts and free agency, with your own fixtures played live by the full engine. Saves stay in the browser.

Verification: `npm test`, `npm run typecheck`, `npm --prefix gyre3d test`, `npm run web:build`.

Controls, how it works, and its tools are in `gyre3d/README.md`.
