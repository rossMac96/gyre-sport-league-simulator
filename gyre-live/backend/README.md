# Gyre live backend

This directory is the new Python prototype backend.  Sequence 1 contains only
the pure carrier decision layer; the fixed-step runtime, FastAPI transport and
`gyre-live` frontend are later phases.

## Decision API

```python
from random import Random

from gyre_live import DecisionContext, decide_player_action

action = decide_player_action(context, carrier, Random(seed=7))
```

`DecisionContext` contains resolved player, possession and Keep values.  It has
no renderer, camera, league object or future event.  `generate_player_candidates`
exposes the fresh legal candidates for inspection and testing.

The selector uses an injected `random.Random`; it never uses the module-level
random generator.  Candidate order is stable (teammates are sorted by player
id), and equal seeds with equal resolved inputs produce equal actions.

`DecisionContext.active_action` is the commitment slot.  While that action is
still usable, `decide_player_action` returns it without consuming RNG.  The
runtime owns completion and rule interruptions: it clears the slot on
completion and clears/replaces it on interruption.  A carry that has arrived,
a pass whose receiver is no longer legal, or a hold/carry that can no longer
be retained under the possession limits is not treated as committed.

The initial policy is intentionally small and uncalibrated.  A closed Window
is not an illegal shot: the acceptance cone lowers the shot's score instead.
Pass lanes may contain opponents (interception is a possible outcome), but a
lane through the Keep is not offered as a direct pass.

`gyre_live.config.num_players` is the single roster-size setting for the later
runtime.  The decision function consumes the resolved context and has no
separate 2v2 decision path.  Ring band hand-off, substitutions and the other
seven-a-side procedures are not implemented in this phase.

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
