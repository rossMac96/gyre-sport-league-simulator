"""Resolved ball state; future trajectories and outcomes stay internal.

The ball model previously shared a monolithic models.py; this module keeps the
resolved ball contract separate from match envelope models.
"""

from typing import Literal

from pydantic import Field

from .base import ValueModel
from .geometry import Vec3


class BallState(ValueModel):
    """Resolved ball state; no future trajectory or outcome is serialized."""

    position: Vec3
    velocity: Vec3 = Field(default_factory=lambda: Vec3(x=0.0, y=0.0, z=0.0))
    state: Literal["held", "loose", "flight"] = "held"
    carrier_id: str | None = Field(default=None, min_length=1)


__all__ = ["BallState"]
