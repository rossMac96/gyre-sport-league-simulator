# Realtime viewer integration — implementation sequence 3

Status: Draft for review  
Date: 2027-01-01  
Parent specification: `specs/realtime-backend.md`

## Purpose

Create and connect the new `gyre-live` browser visualizer to the existing Python realtime
backend. This is presentation and transport work only: the Python service remains
the sole owner of the match, fixed-step simulation, random stream, and resolved
events.

This document breaks sequence 3 into reviewable chunks. No implementation is
approved by this draft until the choices marked **Review** are confirmed.

## Current-state findings

- `gyre-live/backend` already implements sequences 1 and 2. It exposes
  `GET /snapshot` and `WS /ws`, with value-only `MatchSnapshot` JSON and pause,
  resume, and speed commands.
- The backend currently advances the integer tick, simulation time, Keep heading,
  and carrier-action commitment lifecycle. It deliberately does **not** yet move
  players, resolve ball flight, complete passes/shots, enforce possession laws,
  or score. Sequence 3 must not add browser-side simulation or fake those outcomes.
- `gyre-live/frontend/src` contains empty `athlete`, `camera`, `render`, and
  `venue` directories. There is no complete `gyre-live` viewer to reconnect yet.
- The repository-root `npm run web` currently runs `gyre3d` (`vite` on port 5199),
  the old precomputed-film application. It is not the new Python-backed viewer.
- The old `gyre3d` rendering code is useful reference material, but its full
  `World`, `Stage`, athlete squad, floor, and hall paths have transitive imports
  into film, league, LED, cosmic, and other non-goal code. Copying a whole module
  without auditing its imports would violate the parent specification.

## Scope

### In scope

- A minimal TypeScript/Vite/Three.js application under `gyre-live/frontend`.
- A typed WebSocket client for the existing `/ws` contract.
- Rendering of resolved player, ball, Keep, score, possession, and event data.
- A default free camera with the approved pan, orbit, zoom, and keyboard input.
- Local development commands and documentation for running both processes.
- Focused unit tests, typechecking, build checks, and a manual browser smoke test.

### Out of scope

- Player movement, physics, passing/catching, fouls, restarts, possession
  enforcement, scoring, substitutions, and match-structure implementation.
- League, season, coach, tactics, scouting, film recording, replay, workers, and
  precomputed match data.
- Browser prediction or simulation of future shots, passes, scores, or events.
- The intelligent/automatic camera in sequence 5.
- Calibration or changes to the TypeScript engine.

## Proposed architecture

```text
Browser / gyre-live/frontend
  WebSocket client -> resolved MatchSnapshot values
  snapshot renderer -> Three.js scene (no simulation)
  FreeCamera -> presentation-only camera state
  session HUD -> pause/resume/speed commands
             |
             | same-origin /ws through Vite development proxy
             v
Python / gyre-live/backend
  MatchSession -> MatchRuntime fixed ticks
  FastAPI /ws -> resolved JSON snapshots and events
```

The browser will initially render the latest resolved snapshot directly. Snapshot
interpolation can be added later using only resolved history; it is not required
for this milestone and must never invent a future state.

### Coordinate conversion

The Python models use pitch coordinates: `Vec2(x, y)` on the floor and `Vec3(x,
y, z)` with height on `z`; 12 o'clock is `+y`. The renderer will use one explicit
conversion function, matching the old viewer's presentation convention:

```text
pitch (x, y, z) -> Three.js (x, z, -y)
```

Keep heading remains degrees clockwise from 12 o'clock. The Keep renderer must
use the same heading convention as the old geometry rather than independently
reinterpreting the snapshot value.

## Chunks

### Chunk 1 — Frontend scaffold and wire contracts

**Deliverables**

- Add `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, and
  `index.html` under `gyre-live/frontend`.
- Add only the frontend dependencies needed for Three.js, Vite, TypeScript, and
  Vitest; commit the appropriate lockfile.
- Add TypeScript value types matching the Python JSON models, including vectors,
  player/ball/Keep state, actions, events, snapshots, session status, commands,
  and transport errors.
- Add small parsing/guards at the WebSocket boundary so malformed or unrelated
  messages are reported rather than crashing the viewer.
- Add unit tests for the wire types and coordinate conversion.

**Acceptance**

- `npm run typecheck` and `npm test` pass in `gyre-live/frontend`.
- The TypeScript contract covers every field currently emitted by
  `MatchSnapshot` and every documented session command.
- No import from the old TypeScript engine or `gyre3d` film/league paths exists.

**Review**

- Should the repository-root `npm run web` be switched to this new viewer, or
  should the old command remain unchanged and a new `npm run web:live` command be
  added? The recommended compatibility choice is to keep `web` as the old film
  app and add `web:live`.

### Chunk 2 — WebSocket transport and session controls

**Deliverables**

- Add a small snapshot client that connects to same-origin `/ws`, receives the
  initial snapshot, and emits subsequent resolved snapshots in arrival order.
- Configure the Vite development server to proxy `/ws` to the Python server on
  `127.0.0.1:8000` with WebSocket support. Allow an explicit backend URL for local
  debugging without changing simulation behavior.
- Add a minimal HUD showing connection state, tick/simulation time, score,
  possession, speed, and the latest resolved event/action cue.
- Wire pause, resume, and speed controls using the canonical JSON commands:
  `{"kind":"pause"}`, `{"kind":"resume"}`, and `{"kind":"speed","speed":...}`.
- Handle `{"kind":"error", ...}` as a transport error, not as a match snapshot.

**Acceptance**

- With the backend running, the viewer receives tick 0 and then increasing ticks
  without a precomputed match or browser simulation.
- Pause stops the displayed simulation tick; resume and speed changes affect only
  subsequent backend scheduling.
- Reordering network delivery cannot cause the browser to draw random numbers or
  alter the authoritative tick sequence.
- Transport and command tests use mocked sockets; no live backend is needed for
  unit tests.

### Chunk 3 — Minimal resolved-snapshot Three.js scene

**Deliverables**

- Add a lightweight local Stage/renderer and a snapshot-driven scene under
  `gyre-live/frontend/src`.
- Reuse only dependency-clean rendering pieces from `gyre3d` where practical,
  especially the basic ball and Keep geometry. Keep any copied support constants
  or shaders local to `gyre-live`; do not import old film, league, LED, cosmic,
  director, or worker modules.
- Render players as clearly identifiable team-colored athlete proxies for this
  milestone. Full skeletal rig/asset reuse is optional only if it can be copied
  without pulling non-goal paths; it is not a prerequisite for transport testing.
- Render the pitch boundary/zones as simple presentation geometry, the ball at
  its resolved position, and the Keep at its resolved heading.
- Update player/ball/Keep objects from snapshots without adding movement or
  physics. Display action cues/events without asserting unexecuted outcomes.

**Acceptance**

- A browser can render the initial resolved roster, ball, and rotating Keep.
- Snapshot changes update the scene without a match worker or recording.
- The frontend dependency audit finds no old film/league/coaching path imports.
- The scene remains a renderer only: there is no browser-side match engine.

**Review**

- The recommended minimal choice is lightweight athlete proxies plus selected
  venue/ball/Keep code. Confirm this instead of copying the full `gyre3d` skeletal
  athlete pipeline in sequence 3.

### Chunk 4 — Free camera and approved input

**Deliverables**

- Add presentation-only free-camera state: viewed target, orbit orientation, and
  distance.
- Implement middle-mouse drag to orbit, Shift + middle-mouse drag to pan, and
  mouse wheel to zoom/dolly.
- Implement WASD movement of the viewed area and Q/E elevation adjustment.
- Implement `F` focus behavior using resolved ball/player positions.
- Ensure any manual camera input selects free mode immediately and does not get remains degrees clockwise from 12 o'clock. The Keep renderer must
use the same heading convention as the old geometry rather than independently
reinterpreting the snapshot value.
  overwritten by a future automatic-camera component.
- Keep camera observation separate from the snapshot client and simulation RNG.

**Acceptance**

- Free mode is the default and supports pan, orbit, and zoom with mouse and
  keyboard controls.
- Camera tests cover target/distance changes and input-to-free-mode behavior
  without requiring WebGL.
- Manual input is not fought by automatic camera logic.

**Review**

- Sequence 5 owns the intelligent camera. Confirm whether `C` should be a
  documented no-op/status in sequence 3, or whether a simple resolved-ball follow
  mode is acceptable as an automatic-mode placeholder. Do not silently implement
  the later intelligent-camera phase here.
- The parent text mentions focusing a selected player but does not define player
  selection. Confirm whether `F` focuses the ball only for now, or whether a
  minimal click-to-select player interaction is desired.

### Chunk 5 — Local run path, documentation, and verification

**Deliverables**

- Add root/frontend scripts for the recommended local workflow and document both
  processes:

  ```sh
  cd gyre-live/backend
  uv run uvicorn gyre_live.app:app --host 127.0.0.1 --port 8000

  cd ../frontend
  npm install
  npm run dev -- --host 127.0.0.1 --port 5173
  ```

- Add a short `gyre-live/frontend/README.md` or `gyre-live/README.md` describing
  the WebSocket proxy, controls, current backend limitations, and verification
  commands.
- Run the existing backend tests with `uv run pytest`, frontend typecheck/tests,
  and a production frontend build.
- Perform a manual smoke test against the real backend: initial snapshot, live
  ticks, Keep rotation, pause/resume/speed, and free-camera controls.
- Audit the final frontend dependency graph for forbidden old film/league paths.

**Acceptance**

- A developer can start the local session with the documented commands and see
  resolved snapshots without waiting for a finished recording.
- Existing Python tests remain green; frontend checks and build pass.
- The final diff contains only sequence 3 presentation/transport work and docs,
  apart from explicitly approved run-script changes.

## Suggested execution order

1. Review this spec and resolve the marked choices.
2. Implement chunk 1 and its tests.
3. Implement chunk 2 and verify against the real `/ws` service.
4. Implement chunk 3 and verify the resolved scene in a browser.
5. Implement chunk 4 and verify camera input.
6. Complete chunk 5 documentation, dependency audit, and full verification.

Each chunk should be reviewed before starting the next one. Sequence 4 can then
expand the Python movement/physics/rules layer; this viewer should consume those
future resolved snapshots without needing a simulation rewrite.
