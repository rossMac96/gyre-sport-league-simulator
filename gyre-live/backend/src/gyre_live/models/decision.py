"""Resolved, carrier-local input to the pure decision policy.

The decision context previously shared a monolithic models.py; this module
owns that input contract separately from player and action entities.
"""

from pydantic import Field

from .actions import PlayerAction
from .base import ValueModel
from .keep import KeepState
from .player import PlayerState
from .possession import PossessionState


class DecisionContext(ValueModel):
    """Resolved inputs; no renderer, camera, league object, or future event.

    ``active_action`` is the commitment slot. The pure selector returns it
    unchanged while it is still usable. The runtime owns completion and rule
    interruptions.
    """

    time_s: float = Field(ge=0)
    possession: PossessionState | None
    keep: KeepState
    teammates: tuple[PlayerState, ...] = ()
    opponents: tuple[PlayerState, ...] = ()
    active_action: PlayerAction | None = None
    free_pass_pending: bool = False


__all__ = ["DecisionContext"]
