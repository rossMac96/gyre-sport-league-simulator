"""Internal mutable records used by the fixed-step match runtime.

The runtime previously mixed mutable records with match logic in runtime.py.
These records stay outside the Pydantic boundary graph and are converted to
value models only when a decision or snapshot crosses that boundary. Sequence 4
keeps flight metadata here: it is resolved simulation state, never a future
outcome sent to the browser.
"""

from dataclasses import dataclass
from typing import Literal

from ..constants import GROUND_DECEL_MPS2, POSSESSION_SECONDS, POSSESSION_STEPS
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
    dead: bool = False
    visible: bool = True
    last_touch_player_id: str | None = None
    flight_kind: Literal["pass", "shot", "loose"] | None = None
    # Internal release/contact context. ``action`` is an immutable value model,
    # not a renderer object or a prediction of what the flight will do.
    action: PlayerAction | None = None
    thrower_id: str | None = None
    target_player_id: str | None = None
    shot_team_id: str | None = None
    shot_points: int | None = None
    release_radius_m: float | None = None
    flight_time_s: float = 0.0
    pickup_delay_s: float = 0.0
    rolling_decel_mps2: float = GROUND_DECEL_MPS2
    score_pending: bool = False
    transit_remaining_s: float = 0.0
    entry_heading_deg: float | None = None
    entry_time_s: float | None = None
    shot_reported: bool = False


@dataclass
class PossessionRecord:
    player_id: str
    seconds_remaining: float = POSSESSION_SECONDS
    steps_remaining: float = POSSESSION_STEPS
    seconds_elapsed: float = 0.0
    steps_taken: int = 0
    # Distance toward the next weight transfer. This is internal because the
    # public contract exposes the resolved remaining/taken counters instead.
    step_distance: float = 0.0


__all__ = ["BallRecord", "KeepRecord", "PlayerRecord", "PossessionRecord"]
