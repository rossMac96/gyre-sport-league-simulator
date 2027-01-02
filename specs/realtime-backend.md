# Minimal realtime Gyre visualizer

Status: Draft for discussion  
Date: 2027-01-01

## 1. Purpose

Build the smallest useful version of Gyre that can be watched as a live
simulation in a browser.

This is a new live prototype, not a migration of the existing league simulator.
The current TypeScript engine and `gyre3d` application are reference material.
The initial product is one local 2v2 test match with a Python simulation
backend and a lightweight Three.js visualizer in `gyre-live/`.

The first implementation milestone is the player decision layer. The visualizer
and transport should be thin enough to exercise that layer without waiting for
a complete match engine.

## 2. Terminology and fidelity

### Sporting behavior

“Sporting behavior” means the behavior that makes a simulation recognizably
Gyre rather than just moving athletes around:

- The laws in TDD section 7: possession, four seconds and four steps,
  hands-only play, contact and fouls, occupancy, restarts, and match structure.
- The scoring geometry in TDD section 8: the rotating Window, its acceptance
  cone, the Cinder line, and one- versus two-point shots.
- The Keep and Spout behavior, ball flight, player movement, and the quality of
  the players' decisions.

The rules and geometry are preserved. The simulation must implement them; AI
may be simple, but it must not violate them. Calibration is a separate question.

### Calibration

Calibration is the measurement of a completed engine over many seeded matches
against the bands in TDD section 14 and `src/calibrate/targets.ts`. Examples
include scores per match, total points, conversion rates, possession length,
and foul rates. It also includes regression checks that a change has not
unexpectedly altered those measurements.

Calibration is not necessary merely to display a live match. It becomes
necessary when the new engine is expected to reproduce the design's measured
behavior.

### Preserved scope

The initial live prototype preserves the TDD's sporting rules and scoring
geometry; it does not introduce new rules. It does not need to reproduce the
current TypeScript engine's implementation or pass its calibration suite.
Calibration is explicitly out of scope.

The 2v2 setup is a reduced test configuration, not a replacement rule set.
Seven-a-side-only procedures that are not included in that configuration must
be identified as unsupported rather than silently replaced with new rules.
Player AI may be simple, but it must obey the preserved laws.

## 3. Goals and non-goals

### Goals

- Run one authoritative match incrementally as wall time arrives.
- Use a fixed simulation step, independent of browser frame rate.
- Use Python with Pydantic models at the API and serialization boundaries.
- Start with a pure, testable player decision function and committed actions.
- Reuse selected rendering code and assets from `gyre3d`, without importing its
  film, league, or coaching paths.
- Provide a free-form camera by default: pan, orbit, and zoom with mouse and
  keyboard controls.
- Make an intelligent camera possible later without changing the simulation.

### Non-goals

- League fixtures, seasons, standings, saves, drafts, trades, contracts, or
  front offices.
- Coaches, tactics, scouting, player development, or adaptive league AI.
- Batch simulation, quick-engine compatibility, calibration runners, golden
  fingerprints, statistics folds, replay, recording, and result-level replay.
- Network multiplayer or a general-purpose public API.
- Human control of a player in the first milestone.
- Removing the old repository code as part of the first implementation. The old
  code can remain as reference until the new path is useful.

## 4. Architecture

```text
Browser / Three.js visualizer
  input -> free camera or later intelligent camera
  snapshot interpolation -> rendering
             |
             | WebSocket, value-only JSON messages
             v
Python local service
  session and wall-clock controls
  fixed-step match runtime
  player decision policies
  rules, movement, ball, and Keep simulation
  resolved snapshot and event stream
```

The Python service owns the match. The browser does not simulate or predict the
future. It renders resolved snapshots and may interpolate between the last two
snapshots.

The service can also serve the static visualizer files locally. WebSocket is the
initial transport; no league coordinator or remote match service is needed.

## 5. Time and determinism

- The initial simulation step is proposed as 50 Hz (`0.02` seconds), matching
  the old engine's fixed-step reference. The step belongs to the simulation,
  not to rendering.
- The backend owns the session clock. Pause, resume, and speed changes affect
  how many fixed steps are due; they do not change the step size.
- Each snapshot carries its simulation tick and simulation time. The browser
  can interpolate presentation time without changing simulation time.
- A seed and initial configuration determine the simulation random stream.
  Stochastic decisions take an explicit RNG; rendering and camera observation
  never draw from it.
- For a given initial configuration, seed, and number of completed ticks, the
  resolved state and event order must not depend on render frame rate or
  WebSocket delivery timing.
- Snapshots and events contain only resolved information. A shot's trajectory
  may be known when it is launched, but its outcome is not exposed early.

Recording and replay are not part of the first milestone. The live viewer only
needs the current snapshot and enough recent history for interpolation and the
later camera work.

## 6. Player decisions and action commitments

The first pure Python API should be conceptually equivalent to:

```python
decide_player_action(context, player, rng) -> PlayerAction
```

A decision context contains the resolved match state needed by that player.
It must not contain a renderer, camera, league object, or future event.

The initial carrier actions are:

- `hold`: keep the current possession state for a short duration.
- `carry`: move toward a target while retaining the ball.
- `pass`: release the ball to a selected teammate.
- `shot`: release a shot toward the Window.

Each candidate action describes its target and, where relevant, its duration or
target player. Candidate generation and scoring should be small and explicit.
The old `select.ts` policy is reference material, not a requirement to port its
coach, tactics, fatigue, clock, or calibration dependencies.

Once an action is selected, it remains committed across subsequent physics
ticks until it completes or the match rules interrupt it. The runtime does not
call the decision function again on every tick while that action is active.
This prevents rapid decision oscillation and keeps the decision layer separate
from continuous movement and physics.

Off-ball movement, marking, loose-ball collection, fouls, substitutions, and
other behaviors can be added incrementally. They are not prerequisites for
testing the carrier decision function.

## 7. Models and messages

Pydantic v2 models should describe the value-only boundary contracts, including:

- `Vec2`, `Vec3`
- `PlayerState`, `BallState`, `KeepState`
- `PlayerAction` and its action-specific variants
- `MatchSnapshot`, `MatchEvent`
- `MatchConfig`
- session control commands such as pause, resume, and speed

Internal mutable simulation state may use dataclasses or ordinary classes. It
should be converted to Pydantic models when crossing the WebSocket boundary;
Pydantic should not become a per-tick serialization requirement.

A snapshot should include at least:

- simulation tick and time
- session status and speed
- player positions, velocities, and relevant action cues
- ball position/state
- Keep heading and relevant match state
- score and current possession
- newly resolved events, with stable ordering

Messages must be JSON-serializable values. RNG objects, classes with methods,
and mutable internal state must not cross the boundary.

## 8. Visualizer reuse and cameras

Create the new frontend in `gyre-live/`. Copy only the rendering pieces needed
by the new application from `gyre3d/src`: likely candidates are the Stage
renderer, athlete rig/look/squad code, and the basic venue, ball, and Keep
rendering.

Do not copy the entire `gyre3d` tree. In particular, `gyre-live` must not depend
on `film`, `league`, `play.ts`, the old director, season UI, or the old match
worker. The old TypeScript engine and `gyre3d` remain reference material during
the prototype.

### Free camera

The free camera is presentation-only state. It has a target, orbit orientation,
and distance, with explicit mouse and keyboard input handling.

Approved controls:

- Middle-mouse drag: orbit.
- Shift + middle-mouse drag: pan.
- Mouse wheel: zoom/dolly.
- WASD: move the viewed area; Q/E: adjust elevation.
- `F`: focus the ball or selected player.
- `C`: switch between free and automatic camera modes.

Free mode is the default. Manual camera input selects free mode immediately.
Automatic mode must not fight the user's input.

### Intelligent camera later

The later automatic camera is a separate presentation component. It may use
resolved snapshots, recent history, and resolved events, but never future match
data. It must not consume simulation RNG. The old precomputed-film director can
supply ideas, but its ahead-of-time cut list is not directly reusable.

## 9. Implementation sequence

1. Implement the pure Python player decision models and unit tests, including
   action commitment and seeded selection.
2. Add the fixed-step runtime, Pydantic snapshot contract, and local FastAPI
   WebSocket session controls.
3. Connect a minimal `gyre-live` visualizer built from the selected Three.js
   pieces. Add the free camera and verify live rendering without a precomputed
   match.
4. Expand movement, physics, and rules only as needed for a watchable 2v2 test
   match, while preserving the TDD behavior.
5. Add the intelligent camera as a later, independent presentation phase.

## 10. Acceptance criteria

- A viewer can start a local session and see resolved snapshots without waiting
  for a finished match recording.
- Player decision tests cover legal candidate generation, committed actions,
  and deterministic seeded selection.
- Rule and scoring tests cover the preserved TDD behavior used by the 2v2 test
  configuration; no calibration gate is required.
- A 2v2 session can exercise passing between teammates and scoring through the
  rotating Window.
- Fixed-tick results are independent of browser frame rate and message timing.
- Pause, resume, and speed changes do not alter the sequence of simulation
  ticks or random draws.
- The free camera supports pan, orbit, and zoom and is the default mode.
- The new visualizer has no runtime dependency on the old film or league paths.
- Intelligent-camera behavior is not required until its separate later phase.

## 11. Scope decisions

- Sporting behavior: preserve the TDD rules and scoring geometry; no new rules.
- Calibration: out of scope for this prototype.
- Frontend: `gyre-live/`, with selected code copied from `gyre3d`; the old
  TypeScript engine and `gyre3d` remain reference material during the prototype.
- Match configuration: 2v2, intended to make mechanics such as passing easy to
  test. This is a test roster size, not a new rule set. Seven-a-side-only match
  structure and substitution procedures are outside the initial configuration
  and must not be silently redefined. Control the roster size with a single
  `num_players` constant, set before running (currently `2` per team). Do not
  build separate 2v2-specific rules or decision paths; the same simulation
  should consume that value.
- Backend: FastAPI, Pydantic v2, and WebSockets. Use uv for dependency and
  project-local `.venv` management from `gyre-live/backend/`; commit `uv.lock`.
- Camera: free mode by default; the proposed mouse and keyboard bindings are
  approved. Manual input selects free mode; `C` switches to automatic mode when
  that later phase exists.
