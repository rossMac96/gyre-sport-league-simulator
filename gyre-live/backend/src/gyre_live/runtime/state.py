"""Internal mutable records used by the fixed-step match runtime.

The runtime previously mixed mutable records with match logic in runtime.py.
These records stay outside the Pydantic boundary graph and are converted to
value models only when a decision or snapshot crosses that boundary.
"""

from dataclasses import dataclass
from typing import Literal

from ..constants import POSSESSION_SECONDS, POSSESSION_STEPS
from ..models import PlayerAction, Vec2, Vec3


@dataclass
class PlayerRecord:
    id: str
    team_id: str
    position: Vec2
    velocity: Vec2
    on_pitch: bool = True
    active_action: PlayerAction | None = None


@dataclass
class KeepRecord:
    heading_deg: float
    angular_velocity_deg_s: float


@dataclass
class BallRecord:
    position: Vec3
    velocity: Vec3
    state: Literal["held", "loose", "flight"] = "held"
    carrier_id: str | None = None


@dataclass
class PossessionRecord:
    player_id: str
    seconds_remaining: float = POSSESSION_SECONDS
    steps_remaining: float = POSSESSION_STEPS


__all__ = ["BallRecord", "KeepRecord", "PlayerRecord", "PossessionRecord"]
