# Gyre live backend

This directory is the new Python prototype backend. Sequence 1 contains the
pure carrier decision layer. Sequence 2 adds the deterministic fixed-step
runtime, value-only snapshot contracts, and a local FastAPI WebSocket session.
The `gyre-live` frontend is a presentation/transport client; the
movement/physics/rules expansion remains a later phase.

## Package layout

The package is split by responsibility while preserving the existing public
imports:

```text
gyre_live/
├── app/          # ASGI factory and WebSocket transport
├── decisions/    # Candidate legality and seeded policy selection
├── models/       # Per-entity value models and public re-exports
├── runtime/      # Fixed-step match state and runtime
├── session/      # Wall-clock scheduling and session controls
├── config.py     # Shared roster setting
└── constants.py  # Law and reference values
```

`gyre_live.models`, `gyre_live.decisions`, `gyre_live.runtime`,
`gyre_live.session`, and `gyre_live.app` remain the supported import paths.

## Decision API

```python
from random import Random

from gyre_live import DecisionContext, decide_player_action

action = decide_player_action(context, carrier, Random(seed=7))
```

`DecisionContext` contains resolved player, possession and Keep values. It has
no renderer, camera, league object or future event. `generate_player_candidates`
exposes the fresh legal candidates for inspection and testing.

The selector uses an injected `random.Random`; it never uses the module-level
random generator. Candidate order is stable (teammates are sorted by player
id), and equal seeds with equal resolved inputs produce equal actions.

`DecisionContext.active_action` is the commitment slot. While that action is
still usable, `decide_player_action` returns it without consuming RNG. The
runtime owns completion and rule interruptions: it clears the slot on
completion and clears/replaces it on interruption. A carry that has arrived,
a pass whose receiver is no longer legal, or a hold/carry that can no longer
be retained under the possession limits is not treated as committed.

The initial policy is intentionally small and uncalibrated. A closed Window
is not an illegal shot: the acceptance cone lowers the shot's score instead.
Pass lanes may contain opponents (interception is a possible outcome), but a
lane through the Keep is not offered as a direct pass.

## Fixed-step runtime

```python
from gyre_live import MatchConfig, MatchRuntime

runtime = MatchRuntime(MatchConfig(seed=7, num_players=2))
initial = runtime.snapshot()
resolved = runtime.advance_ticks(50)  # one second at the default 50 Hz
```

`MatchRuntime.tick()` advances exactly one simulation step and never reads a
wall clock. Time and Keep heading are derived from the integer tick. The RNG is
created from `MatchConfig.seed`, or can be injected explicitly for a test. A
carrier decision is made only when its commitment slot is empty; subsequent
ticks do not call the policy again while that action is active. Duration-based
`hold` commitments expire from the integer tick clock; other action execution
is left to the later physics/rules layer.

Sequence 2 deliberately stops at resolved state and commitment lifecycle. It
does **not** execute player movement, ball flight, four-second/four-step
possession enforcement, pass/catch resolution, fouls, substitutions, or
scoring. `complete_action` and `interrupt_action` are lifecycle hooks for the
later physics/rules layer; selecting a pass or shot does not assert an outcome.
The initial roster is a reduced test configuration, not a replacement rule
set. Seven-a-side-only procedures remain unsupported rather than being silently
redefined.

`gyre_live.config.num_players` is the single roster-size setting. The runtime
uses it for both teams and has no separate 2v2 decision path.

## Local service

From this directory, install dependencies and start the service with uv:

```sh
uv sync --extra test
uv run uvicorn gyre_live.app:app --host 127.0.0.1 --port 8000
```

The project dependencies include `websockets`, which Uvicorn needs for the `/ws`
endpoint.

The service exposes:

- `GET /` — service and WebSocket locations.
- `GET /snapshot` — the current resolved `MatchSnapshot`.
- `WS /ws` — the initial snapshot followed by resolved snapshots as fixed ticks
  become due.

WebSocket commands are JSON objects with a discriminated `kind`:

```json
{"kind": "pause"}
{"kind": "resume"}
{"kind": "speed", "speed": 2.0}
```

The input aliases `type` and `command` are also accepted for a small local
console. Responses are value-only JSON; invalid commands receive an `error`
message and do not alter the simulation.

`MatchSession` owns the monotonic wall clock and converts elapsed time into
fixed steps. The ASGI app starts that clock on first observation, so importing
the service does not advance a match before a viewer connects. Pause, resume,
and speed changes preserve fractional step credit
and never tick or draw simulation randomness while paused. Browser frame rate
and WebSocket delivery timing therefore do not affect the resolved tick
sequence.

## Boundary models

`gyre_live.models` contains frozen Pydantic v2 models for `Vec2`, `Vec3`,
`PlayerState`, `BallState`, `KeepState`, all `PlayerAction` variants,
`MatchConfig`, `MatchSnapshot`, `MatchEvent`, and session commands. Internal
mutable runtime state uses dataclasses; Pydantic values are constructed at the
decision and JSON boundaries rather than making the runtime a Pydantic object
graph.

## Environment and tests

Use [uv](https://docs.astral.sh/uv/) for dependency and virtual-environment
management. From this directory:

```sh
uv sync --extra test
uv run pytest
```

`uv sync` creates the project-local `.venv` when it is missing, installs the
project and test dependencies, and maintains `uv.lock`. No manual `pip` install
or virtual-environment activation is needed.
