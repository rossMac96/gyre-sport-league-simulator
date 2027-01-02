# Realtime viewer integration — implementation sequence 4

Status: Implementation plan  
Date: 2027-01-01  
Parent specification: `specs/realtime-backend.md`

## Purpose and boundaries

Sequence 4 turns the Sequence 2 fixed-step skeleton into a watchable local 2v2
match. Python remains the sole owner of match state, the fixed step, the RNG,
and resolved events. The browser remains a renderer/transport client: it does
not move players, integrate the ball, predict a catch or shot, or invent a score.
The existing Sequence 3 scene, camera, session controls, and transport stay in
place and consume additive resolved data.

The roster still comes only from `MatchConfig.num_players` (2 per team in the
local match). This is a reduced test roster, not a second set of Gyre laws.
Seven-a-side substitutions, league/coach/tactics/scouting, cameras, replay,
workers, precomputed data, and calibration remain out of scope.

## Implementation chunks

### 1. Pure deterministic simulation helpers

Add focused Python modules under `gyre_live/runtime/` for pitch geometry,
ballistic flight, possession limits, occupancy, and Window crossings. Port the
small useful formulas from the repository's TypeScript geometry/physics code,
not its league, film, coach, or worker paths. Keep TDD Rev 1.0 sections 7, 8,
12, and 14 values cited in `gyre_live/constants.py`.

The helpers use pitch coordinates (`+y` is 12 o'clock, height is `z`) and the
resolved Keep heading at the actual crossing time. A shot is launched toward a
resolved target with a ballistic velocity and seeded execution error; its
outcome is not selected at release. Whole-ball Window crossing, vertical
sill/head limits, the acceptance cone, the Cinder shot value, floor/Keep/coping
contacts, and the dead-ball transit to the opposite Spout are resolved by the
runtime.

### 2. Authoritative runtime expansion

Extend the existing mutable records and `MatchRuntime.tick()` rather than adding
a parallel match engine. The tick order is explicit and deterministic:

1. advance the integer tick and derive time/Keep heading;
2. advance committed player movement and the possession clock;
3. resolve ball flight, hands, contacts, Window/Spout, and rules interruptions;
4. select a new carrier action only when its commitment slot is empty.

A selected pass or shot remains a commitment cue until the next simulation
step releases it. Carry/hold commitments still expire on the fixed clock.
Off-ball players use small deterministic formation/marking/loose-ball targets;
the carrier uses the existing action policy. Movement is clamped outside the
Collar and inside the pitch, with Ring/Cinder occupancy checked rather than
redefined for 2v2.

Possession tracks elapsed time and completed steps. Four seconds or four steps
is the TDD limit; an attempted excess step or expired clock produces a resolved
turnover, not a browser-side inference. A catch starts a fresh possession.
Passes can be completed by the intended receiver or intercepted by an opponent;
uncaught balls become loose and any player may collect them. A score is emitted
only after the resolved Window crossing, and the ball is dead and invisible
from Window entry until the Spout lip. The Spout then ejects a live rolling
ball opposite the current Window heading.

### 3. Additive value contracts and events

Keep existing fields and action variants. Add optional/defaulted resolved data
where needed for presentation (for example ball visibility/last touch and
possession elapsed/taken counters), and extend `MatchEvent` with optional
team/points/outcome/cause metadata. Add resolved event kinds for pass release,
catch/interception, shot release/miss, turnover, score, Spout, and foul while
retaining the existing action lifecycle events. No future trajectory or
predicted outcome crosses the WebSocket boundary.

The frontend mirrors the new optional fields and event kinds in its wire types
and guards. Existing snapshots without the new optional fields remain valid.

### 4. Resolved viewer presentation

Update the existing snapshot scene/HUD, not the simulation. Render resolved
player positions/velocities, ball height and flight/loose/dead visibility,
Keep heading, possession resources, score, and the latest resolved outcome.
Use the existing coordinate conversion and never advance motion or the Keep
from wall time. Reuse dependency-clean `gyre3d` athlete asset/rig/look pieces
locally where practical; do not import or copy `motion.ts`, film, league,
LED, cosmic, director, or worker paths. If the full skeletal asset cannot be
kept dependency-clean, retain the already reviewed lightweight proxies rather
than pulling in prohibited transitive dependencies.

### 5. Verification and documentation

Add focused backend tests for deterministic ticks, movement constraints,
passing/catching/interception, four-second/four-step limits, rotating-Window
scores and shot values, dead-ball/Spout behavior, and event ordering. Add
frontend guard/scene/HUD tests for additive events and resolved-only rendering.
Run the requested backend pytest, frontend typecheck/test/build, audit frontend
imports, and attempt a real-browser smoke test if browser tooling is available
(otherwise report that it was not performed). Update `gyre-live/README.md` and
the backend README to describe the implemented behavior and remaining limits.

## Acceptance

- The same seed/configuration and completed tick count produce identical state
  and event order regardless of batching or transport timing.
- A 2v2 session moves athletes, completes or intercepts passes, resolves loose
  balls, and can score through the rotating Window with correct 1/2-point value.
- Pause/resume/speed affect only subsequent backend scheduling.
- The viewer displays only resolved snapshots/events and has no old film/league
  runtime dependency.
- Sequence 5 and the other excluded systems remain untouched.
