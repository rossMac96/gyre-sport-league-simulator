"""Committed player-action values and their discriminated union.

The action variants previously shared a monolithic models.py; keeping them
together preserves their discriminator and avoids entity-specific duplication.
"""

from typing import Annotated, Literal

from pydantic import Field

from .base import ValueModel
from .geometry import Vec2


class HoldAction(ValueModel):
    kind: Literal["hold"] = "hold"
    duration_s: float = Field(gt=0)


class CarryAction(ValueModel):
    kind: Literal["carry"] = "carry"
    target: Vec2


class PassAction(ValueModel):
    kind: Literal["pass"] = "pass"
    target_player_id: str = Field(min_length=1)


class ShotAction(ValueModel):
    kind: Literal["shot"] = "shot"
    # The aim point is resolved geometry, never a predicted shot outcome.
    target: Vec2


PlayerAction = Annotated[
    HoldAction | CarryAction | PassAction | ShotAction,
    Field(discriminator="kind"),
]


__all__ = [
    "CarryAction",
    "HoldAction",
    "PassAction",
    "PlayerAction",
    "ShotAction",
]
