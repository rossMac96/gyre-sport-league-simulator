"""Pure law checks used by the live fixed-step runtime (TDD sections 7 and 8).

These functions deliberately return facts rather than mutating a match. The
runtime decides how a fact becomes an event or a restart.
"""

from __future__ import annotations

import math
from typing import Iterable, Literal

from ..constants import (
    CINDER_OCCUPANCY_LIMIT,
    CINDER_RADIUS_M,
    COLLAR_CLEARANCE_M,
    COLLAR_RADIUS_M,
    PITCH_CLEARANCE_M,
    PITCH_RADIUS_M,
    POSSESSION_SECONDS,
    POSSESSION_STEPS,
    RING_OCCUPANCY_LIMIT,
    RING_RADIUS_M,
)
from ..models import KeepState, Vec2

Zone = Literal["collar", "ring", "cinder", "field", "verge"]
# (player id, team id, plan position), used to keep this module independent of
# the mutable runtime records.
Occupant = tuple[str, str, Vec2]


def zone_of(radius_m: float) -> Zone:
    if radius_m <= COLLAR_RADIUS_M:
        return "collar"
    if radius_m <= RING_RADIUS_M:
        return "ring"
    if radius_m <= CINDER_RADIUS_M:
        return "cinder"
    if radius_m <= PITCH_RADIUS_M:
        return "field"
    return "verge"


def possession_violation(
    held_seconds: float,
    steps: int,
    limit_seconds: float = POSSESSION_SECONDS,
    limit_steps: int = POSSESSION_STEPS,
) -> Literal["seconds", "steps"] | None:
    """TDD 3.3: exceeding either limit is a violation, not merely reaching it."""

    if steps > limit_steps:
        return "steps"
    if held_seconds > limit_seconds + 1e-12:
        return "seconds"
    return None


def occupancy_violation(
    team_id: str,
    position: Vec2,
    occupants: Iterable[Occupant],
    *,
    current_position: Vec2 | None = None,
) -> Literal["collar", "ring", "cinder"] | None:
    """Return the first occupancy law broken by a proposed player position.

    The caller excludes the moving player from ``occupants``. When the current
    position is supplied, movement wholly within a zone is not repeatedly
    fined; entering a different Ring/Cinder zone is checked. This preserves the
    law's entry/transition convention without freezing an already placed athlete.
    """

    r = math.hypot(position.x, position.y)
    if r <= COLLAR_RADIUS_M:
        return "collar"
    if current_position is not None:
        current_r = math.hypot(current_position.x, current_position.y)
        if zone_of(current_r) == zone_of(r):
            return None
    others = tuple(occupants)
    if COLLAR_RADIUS_M < r <= RING_RADIUS_M:
        ring_count = sum(
            1
            for _, other_team, other_position in others
            if other_team == team_id
            and COLLAR_RADIUS_M < math.hypot(other_position.x, other_position.y) <= RING_RADIUS_M
        )
        if ring_count >= RING_OCCUPANCY_LIMIT:
            return "ring"
    if r <= CINDER_RADIUS_M:
        cinder_count = sum(
            1
            for _, other_team, other_position in others
            if other_team == team_id and math.hypot(other_position.x, other_position.y) <= CINDER_RADIUS_M
        )
        if cinder_count >= CINDER_OCCUPANCY_LIMIT:
            return "cinder"
    return None


def clamp_player_position(position: Vec2) -> Vec2:
    """Keep a player outside the Collar and inside the padded pitch wall."""

    r = math.hypot(position.x, position.y)
    minimum = COLLAR_RADIUS_M + COLLAR_CLEARANCE_M
    maximum = PITCH_RADIUS_M - PITCH_CLEARANCE_M
    if r <= 1e-9:
        return Vec2(x=minimum, y=0.0)
    if r < minimum:
        scale = minimum / r
        return Vec2(x=position.x * scale, y=position.y * scale)
    if r > maximum:
        scale = maximum / r
        return Vec2(x=position.x * scale, y=position.y * scale)
    return position


def window_is_open(position: Vec2, keep: KeepState) -> bool:
    bearing = math.degrees(math.atan2(position.x - keep.position.x, position.y - keep.position.y)) % 360.0
    return abs((bearing - keep.heading_deg + 180.0) % 360.0 - 180.0) <= keep.window_half_angle_deg


__all__ = [
    "Occupant",
    "Zone",
    "clamp_player_position",
    "occupancy_violation",
    "possession_violation",
    "window_is_open",
    "zone_of",
]
