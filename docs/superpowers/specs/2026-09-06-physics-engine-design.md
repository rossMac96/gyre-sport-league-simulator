# Gyre engine 0.3: physics-first ball

Date: 6 September 2026. Branch `engine-physics`. Builds on the fixed 50 Hz step.

## 1. What is wrong

The positional engine decides every ball outcome at release and then builds a
trajectory to match. `sampleShot` draws block, tip, lateral, rim, vertical and
over-coping from logits; `samplePass` draws intercept, completion and coping-out;
the flight is constructed afterwards to land where the drawn outcome says, and
the physical layer (`constrainFlight`, `canEnterWindow`, `canContactBall`) is
only ever allowed to veto a drawn success, never to produce one. Consequences:

- A block is a number, not a hand. The Warden's reach, reaction and the ball's
  speed enter a logit; the ball never passes a hand in space.
- A catch is decided before the ball leaves the thrower. Receivers run to a
  point the engine already knows will succeed; interceptors are chosen, then
  the flight is bent to end at them.
- The miss landing is sampled with three RNG draws and never read
  (`loop.ts:855-860`): a live cost on the stream with dead output.
- The aperture is read from module constants in `ballMotion.ts` while the shot
  model reads the ruleset, so a ruleset that changes the Window prices shots
  with one aperture and vetoes with another.
- The estimator the AI prices with (`shotProbabilities`, `passProbabilities`)
  and the resolver are the same formula, so the AI is always perfectly
  calibrated to a model that is not the physics.

## 2. Principle

Invert the order: **sample the execution, integrate the ball, read the
outcome.** Randomness remains only where a human executes: the release
(aim, elevation, speed) and the quality of a hand on a ball (catch, block,
pickup). Everything between release and hand is geometry on the fixed step:
gravity, the drum, the roof, the coping, the rotating aperture, reach
envelopes, reaction races.

The decision layer keeps a fast analytic estimator, but the estimator is now
derived from the same execution-noise constants the physics samples from, and
a probe checks it against Monte Carlo of the physical model.

Out of scope (kept as is): player locomotion (already acceleration-limited
with body separation), strips and fouls (contact hazards owned by
`engine-laws`), the ground roll (already integrated at 120 Hz), the Spout,
procedures and restarts except the Still Shot's throw.

Aerodynamic drag is deliberately omitted: the TDD 8.3 speed table already
absorbs it, and gravity-only segments stay analytic, which keeps flights
sampleable for the film and the renderer without new draws.

## 3. Architecture

New pure directory `src/engine/physics/` (RNG-free, on the gates allowlist):

| Module | Owns |
|---|---|
| `launch.ts` | `solveLaunch(from, target, speed)`: the initial 3D velocity through a target point at a given speed (the flat solution); `perturbLaunch(v, err)`: apply yaw, pitch and speed errors to a velocity; `flightSegments(from, v, tEnd)`: the gravity-only segment. |
| `aperture.ts` | `windowCrossing(segment, heading, omega, rs)`: does this segment carry the whole ball through the Window and the Throat, given the heading at the crossing instant? Returns `{ t, entryHeading }`, `"throat"` (clipped the throat wall) or `null`. Reads every dimension from the resolved ruleset. |
| `surfaces.ts` | The drum, roof, halo, coping and floor intersections now in `constrainFlight`, as a pure `firstSurfaceHit(segment, rs)`; `bounce(velocity, normal, cor)`. |
| `reach.ts` | Reach envelopes: `reachOf(attrs)` (radius, height); `closestApproach(segment, point)` in time; `contactWindow(segment, player)`: the interval in which the ball is inside the envelope; `interceptPoint(segment, player, reactAt, vmax)`: the earliest point on the flight the player can reach before the ball, or null. |
| `execution.ts` | The execution-noise model: `shotError(attrs, fx, distance, context)` and `passError(...)` returning `{ yawSd, pitchSd, speedSd }` in radians and m/s; `handPlacementSd(attrs, lateness)`; reaction delays. Every lever is mean-zero at the measured centre (invariant 8). |
| `estimate.ts` | The analytic surrogate: `pWindow(yawSd, pitchSd, speedSd, distance, arrivalOffset, rs)` (lateral and vertical integrals), `pHandRace(...)` (probability a hand reaches the crossing point first, from the reaction-race geometry), `pReachInTime(...)`. `actions/shot.ts` and `actions/pass.ts` become thin adapters that assemble these into the existing `ShotProbabilities` / `PassProbabilities` shapes so `select.ts` and `values.ts` do not change. |

Engine changes in `src/engine/positional/`:

- `state.ts`: the `flight` state keeps `trajectory` (authoritative, analytic),
  loses the pre-decided `resolution` in favour of a live `FlightPlan`:
  `{ kind: "shot", attempt, outcome: null | ..., blocker, deflected, tipped }`,
  `{ kind: "pass", intended, wall }`, `{ kind: "loose", origin }`,
  `{ kind: "stillShot", ... }`, `{ kind: "recover" }`. Outcome fields start
  null and are written by contacts. A `contacts: PlayerContact[]` list on the
  flight records who has already had a hand on it (no double attempts).
- `ballMotion.ts`: `constrainFlight` delegates to `surfaces.ts`;
  `canEnterWindow` delegates to `aperture.ts` and reads `rs`.
- New `flight.ts` (the per-tick resolver, replaces the `touch` check and the
  arrival switch for shots and passes): for the sub-segment of this tick,
  in order: (1) player contacts whose window opens this tick, earliest first;
  (2) Window crossing; (3) surface hit; (4) floor. Each contact draws its
  quality on the main stream *at the contact instant*, in id order when two
  open on the same tick.
- `actions/shot.ts`, `actions/pass.ts`: `sampleShot` and `samplePass` are
  deleted. `releaseShot` and `releasePass` sample a release, build the flight,
  and emit nothing until the ball lands somewhere.
- `restarts.ts`: the Still Shot throws through the same release model with
  the set-shot noise; `made` is read from the aperture, not drawn.
- `movement.ts`: receivers and reacting defenders target the point
  `reach.interceptPoint` gives them (replacing the pre-chosen `ball.to` /
  intercept targets); the Warden targets the predicted crossing point.

## 4. Models

### 4.1 Release

A thrower chooses an aim point and a speed, then executes with error.

Shot: aim at the Window centre (height `sill + h/2`) at the heading
predicted for the arrival, compensated by the shooter's lead skill
(`LEAD_COMP` swing on `windowTiming`, mean-zero at centre); speed from
`ballSpeedForDistance`; elevation from `solveLaunch` (the flat solution, a
jab under 6 m, a lob beyond). Errors: yaw sd as today
(`AIM_SIGMA_RAD − AIM_SIGMA_SWING·z50(shotAccuracy)`, distance growth beyond
the comfortable range, `/outputMult`, night form and clutch); pitch sd from
`jabShot` (≤ 6 m) or `lobShot`; speed sd from `lobShot` with a range penalty.
Draw order: yaw, pitch, speed (three `gauss`; the spare is consumed by the
next flight, deterministic either way).

Pass: aim at the receiver's predicted position at hand height, speed
`PASS_SPEED`; yaw from `passAccuracy`, pitch and speed from `throwTouch`
(currently dead; this is its channel); a moving receiver adds lead error
proportional to his speed. Wall pass: aim at the reflection point on the
coping at `WALL_AIM_HEIGHT`; the bounce is a real reflection (normal
component × COR, tangential × `WALL_TANGENT`); landing error is emergent.

### 4.2 Flight and surfaces

Gravity-only segments, as today. A segment ends at the first of: a Window
crossing, a surface, the floor. Surfaces: drum exterior (matte,
`DRUM_REBOUND`), roof and halo (COR), coping face below 0.9 m (COR), over the
coping (dead: free pass), throat wall (a clip: the ball is a rim and rebounds
dead). Over-coping and rim are no longer drawn.

### 4.3 The aperture

Per tick, `windowCrossing` tests the tick's sub-segment against the drum
cylinder; at the crossing time it evaluates the heading (`heading + omega·dt`)
and checks lateral offset and height at the Window plane and at the Throat
depth, whole ball, inward normal velocity (the existing `canEnterWindow`
logic, made incremental and ruleset-driven). A crossing that fails laterally
by less than the ball radius is a throat clip (rim); wider is a drum hit.

### 4.4 Hands

Reach envelope: a cylinder of radius `BALL_CONTACT_REACH_*` and height
`BALL_CONTACT_HEIGHT_*` about the body, as today.

Receiver (intended): runs to the earliest reachable point of the flight. At
first entry into his envelope a **catch quality** draw:
`p = sigmoid(CATCH_BASE + CATCH_SKILL·(catching − c) − CATCH_SPEED·relSpeed −
CATCH_HEIGHT·|height − 1.4| − CATCH_MOVING·moving − marked pressure)`.
Success: `catch`, gather, hold. Failure: the ball comes off the hands
(velocity × `FUMBLE_COR`, small random deflection) and is loose: `drop`.

Interceptor: any defender may react to a release after
`REACT_LANE·(1 − z50(laneReading))` seconds; if `interceptPoint` exists for
him he targets it (movement); when the ball enters his envelope an
**intercept quality** draw on `interception`: clean (possession, `turnover
intercept`), deflection (loose, `intercept` not credited: the ball is
knocked down), or a miss (the ball passes). Interceptions therefore need a
body in the lane in time; `LANE_HALF_WIDTH` and `INT_*` logits go.

Warden: on release, reacts after `REACT_BLOCK·(1 − z50(blockTiming))` s
(doubled while reacquiring), then moves a hand at `HAND_SPEED` from the body
toward the predicted crossing point of the flight with his reach cylinder,
never across the Collar plane of the Window (law 5.4). If the hand arrives
before the ball, a placement draw `gauss(0, handPlacementSd)` picks palm
(`< PALM_R`: block, velocity reflected off the hand and damped: the ball is
loose, or scores `deflected` if the redirected segment crosses the Window),
fingertip (`< FINGER_R`: tip, a small random deflection added, flight
continues: may still score `tipped`) or a miss. Plugging stays a discipline
draw on a reach-block. Other defenders within reach of the line get the same
race with `BLOCK_OTHER_*` reaction and no hand travel beyond their envelope.

Ground: unchanged (pickup radius, beat, weighted contest).

### 4.5 Estimator

`estimate.ts` gives closed forms that the adapters compose into the existing
shapes. Lateral: erf of the projected width against `d·yawSd`. Vertical:
arrival-height sd from pitch and speed sd through the ballistic partials,
against the sill/head band. Block: the race margin (ball time to the hand's
crossing point minus reaction and hand travel) through a logistic with the
placement sd, so `pBlockWarden` falls as the shot is quicker or the gap
wider. Pass: completion = P(receiver reaches in time) × catch quality;
intercept = per defender P(reaches in time) × clean quality. A probe
(`probe:physics`) samples cells (distance, offset, Warden gap; pass distance,
lane defender offset) and prints estimator vs Monte Carlo; a test pins a few
cells within ±0.08.

## 5. Events, seam, consumers

Events are unchanged in kind and payload; only their production moves from
release time to contact time. `shot.outcome` values, `score.deflected/tipped`,
`catch`, `drop`, `turnover` causes, `wallPass.copingBearing`, `stillShot` all
survive. `engineVersion` becomes `0.3.0`. The seam file changes only there.

Snapshots keep `pos/height/velocity/visible/carrier/gather/flight.trajectory`;
`flight.touch` remains as the contact marker the renderer poses on (now set
by real contacts). `film.ts` is unchanged.

## 6. Determinism and gates

One main stream; draws only at release and at contacts, in tick order and id
order. No draw in `physics/` (added to the RNG-free allowlist). Telemetry
still observes after all draws. Absent optional keys remain byte-identical
(nothing here is presence-gated). The golden fingerprint moves once, with the
new engine version, and the commit explains it.

## 7. Testing

- `src/engine/physics/*.test.ts`: launch solve hits its target; a 1.8 m drop
  bounces to 0.6 m; the 36.5° table from `aperture`; a rotating heading is
  evaluated at the crossing instant; reach windows and intercept points on
  known segments; surface hits agree with the old `constrainFlight` cases.
- `tests/ballRealism.test.ts` is rewritten around the new resolver (it spied
  on `samplePass`); `ai.test.ts` keeps its `pBlockWarden` reacquiring case
  through the adapter.
- A physics scenario file: a straight 9 m shot with zero error scores; the
  same with 40° offset is a rim or drum hit; a Warden hand in the line with a
  long reaction misses a quick release; a receiver who cannot reach the point
  in time never catches; a pass at 1.2 m over the coping is dead.
- `calibrate:match gyre 400 --shards=8` passes every strict and liveness band;
  `probe:fingerprint` regenerated; `probe:attributes --only` for
  throwAccuracy, throwTouch, catching, blocking, anticipation, windowReading
  reports them LIVE.

## 8. Delivery

1. `physics/` modules with tests (no engine change; suite green).
2. Shots: release model, per-tick resolver, Warden and other-blocker races,
   aperture-driven score/rim/miss/over-coping; estimator adapter; calibrate.
3. Passes and wall passes: release, receivers, interceptors, catch quality;
   estimator adapter; calibrate.
4. Still Shot and release-and-recover through the same model; dead draws
   removed; version bump; golden; docs (`02-engine.md` 12.5, `04`, README).
