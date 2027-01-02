"""Resolved athlete state at the decision and snapshot boundaries.

The player model previously shared a monolithic models.py; this module owns
only the athlete entity and its commitment cue.
"""

from pydantic import Field

from .actions import PlayerAction
from .base import ValueModel
from .geometry import Vec2


class PlayerState(ValueModel):
    """The resolved state a carrier decision needs about one athlete.

    ``active_action`` is a commitment cue, not a request from the browser. It
    is populated by the authoritative runtime and is also supplied separately
    in ``DecisionContext`` while a decision is being made.
    """

    id: str = Field(min_length=1)
    team_id: str = Field(min_length=1)
    position: Vec2
    velocity: Vec2 = Field(default_factory=lambda: Vec2(x=0.0, y=0.0))
    on_pitch: bool = True
    active_action: PlayerAction | None = None


__all__ = ["PlayerState"]
