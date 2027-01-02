"""Pure, committed carrier decisions for the live prototype.

There was no Python player decision API here before this module.  It deliberately
stops at candidate generation and selection: movement, ball flight and
match-rule resolution belong to the later fixed-step runtime.
"""

from __future__ import annotations

import math
from typing import Protocol

from .constants import (
    CARRY_SPEED_MPS,
    CINDER_RADIUS_M,
    CINDER_OCCUPANCY_LIMIT,
    COLLAR_CLEARANCE_M,
    COLLAR_RADIUS_M,
    FORCED_RELEASE_S,
    HOLD_DURATION_S,
    KEEP_LANE_CLEARANCE_M,
    KEEP_RADIUS_M,
    MAX_PASS_DISTANCE_M,
    PITCH_CLEARANCE_M,
    PITCH_RADIUS_M,
    RING_OCCUPANCY_LIMIT,
    RING_RADIUS_M,
    STEP_LENGTH_M,
)
from .models import (
    CarryAction,
    DecisionContext,
    HoldAction,
    KeepState,
    PassAction,
    PlayerAction,
    PlayerState,
    ShotAction,
    Vec2,
)


class RandomSource(Protocol):
    """The small explicit RNG surface needed by the selector."""

    def random(self) -> float: ...


class NoLegalActionError(RuntimeError):
    """Raised when a carrier must act but no lawful candidate remains."""


# Prototype heuristic weights, not calibrated probabilities (TDD section 14 is
# intentionally outside this phase).
_DECISION_TEMPERATURE = 1.0
_PRESSURE_RANGE_M = RING_RADIUS_M
_PRESSURE_PENALTY = 0.1
_CLOSED_WINDOW_FACTOR = 0.05
_CLOSED_RECEIVER_FACTOR = 0.2


def _distance(a: Vec2, b: Vec2) -> float:
    return math.hypot(a.x - b.x, a.y - b.y)


def _radius(point: Vec2, center: Vec2) -> float:
    return math.hypot(point.x - center.x, point.y - center.y)


def _bearing(point: Vec2, center: Vec2) -> float | None:
    dx = point.x - center.x
    dy = point.y - center.y
    if math.hypot(dx, dy) <= 1e-9:
        return None
    # TDD clock bearings: zero is +y and positive angles turn toward +x.
    return math.degrees(math.atan2(dx, dy)) % 360.0


def _angular_distance(a: float, b: float) -> float:
    return abs((a - b + 180.0) % 360.0 - 180.0)


def _window_target(keep: KeepState) -> Vec2:
    angle = math.radians(keep.heading_deg)
    return Vec2(
        x=keep.position.x + KEEP_RADIUS_M * math.sin(angle),
        y=keep.position.y + KEEP_RADIUS_M * math.cos(angle),
    )


def _is_window_open(position: Vec2, keep: KeepState) -> bool:
    bearing = _bearing(position, keep.position)
    return bearing is not None and _angular_distance(bearing, keep.heading_deg) <= keep.window_half_angle_deg


def _points_at(position: Vec2, keep: KeepState) -> int:
    # TDD section 4.2: outside the Cinder is two points, otherwise one.
    return 2 if _radius(position, keep.position) > CINDER_RADIUS_M else 1


def _require_carrier(context: DecisionContext, player: PlayerState) -> None:
    possession = context.possession
    if not player.on_pitch or possession is None or possession.player_id != player.id:
        raise ValueError("decide_player_action requires the resolved carrier")


def _can_release(context: DecisionContext) -> bool:
    possession = context.possession
    return possession is not None and possession.seconds_remaining > 0


def _can_hold(context: DecisionContext) -> bool:
    possession = context.possession
    return possession is not None and possession.seconds_remaining > FORCED_RELEASE_S


def _can_carry(context: DecisionContext, player: PlayerState) -> bool:
    possession = context.possession
    return (
        possession is not None
        and possession.seconds_remaining > FORCED_RELEASE_S
        and possession.steps_remaining > 0
        and _radius(player.position, context.keep.position) > COLLAR_RADIUS_M
    )


def _valid_teammate(player: PlayerState, teammate: PlayerState) -> bool:
    return (
        teammate.on_pitch
        and teammate.id != player.id
        and teammate.team_id == player.team_id
    )


def _point_segment_distance(point: Vec2, start: Vec2, end: Vec2) -> float:
    dx = end.x - start.x
    dy = end.y - start.y
    length_squared = dx * dx + dy * dy
    if length_squared <= 1e-9:
        return _distance(point, start)
    t = ((point.x - start.x) * dx + (point.y - start.y) * dy) / length_squared
    t = max(0.0, min(1.0, t))
    closest = Vec2(x=start.x + t * dx, y=start.y + t * dy)
    return _distance(point, closest)


def _pass_is_legal(context: DecisionContext, player: PlayerState, teammate: PlayerState) -> bool:
    if not _can_release(context) or not _valid_teammate(player, teammate):
        return False
    distance = _distance(player.position, teammate.position)
    if distance <= 1e-9 or distance > MAX_PASS_DISTANCE_M:
        return False
    # A direct lane through the solid Keep is not a pass candidate.  Opponents
    # in the lane remain legal: interception is an outcome, not a new rule.
    return _point_segment_distance(context.keep.position, player.position, teammate.position) >= KEEP_LANE_CLEARANCE_M


def _shot_is_legal(context: DecisionContext, player: PlayerState) -> bool:
    return (
        _can_release(context)
        and not context.free_pass_pending
        and _radius(player.position, context.keep.position) > COLLAR_RADIUS_M
    )


def _team_players(context: DecisionContext, player: PlayerState) -> tuple[PlayerState, ...]:
    return (
        player,
        *(
            teammate
            for teammate in context.teammates
            if _valid_teammate(player, teammate)
        ),
    )


def _carry_target_is_legal(context: DecisionContext, player: PlayerState, target: Vec2) -> bool:
    keep = context.keep
    current_radius = _radius(player.position, keep.position)
    target_radius = _radius(target, keep.position)
    if target_radius <= COLLAR_RADIUS_M or target_radius > PITCH_RADIUS_M:
        return False
    team = _team_players(context, player)

    # Entering an occupied Ring or Cinder is not offered as a carry.  Band
    # hand-off itself is a later roster procedure, not a new 2v2 rule.
    if target_radius <= RING_RADIUS_M and current_radius > RING_RADIUS_M:
        ring_occupants = [
            teammate
            for teammate in team
            if COLLAR_RADIUS_M < _radius(teammate.position, keep.position) <= RING_RADIUS_M
        ]
        if len(ring_occupants) >= RING_OCCUPANCY_LIMIT:
            return False
    if target_radius <= CINDER_RADIUS_M and current_radius > CINDER_RADIUS_M:
        cinder_occupants = [
            teammate
            for teammate in team
            if _radius(teammate.position, keep.position) <= CINDER_RADIUS_M
        ]
        if len(cinder_occupants) >= CINDER_OCCUPANCY_LIMIT:
            return False
    return True


def _carry_candidate(context: DecisionContext, player: PlayerState) -> CarryAction | None:
    if not _can_carry(context, player):
        return None
    possession = context.possession
    assert possession is not None  # established by _can_carry
    keep = context.keep
    reach = min(
        possession.steps_remaining * STEP_LENGTH_M,
        (possession.seconds_remaining - FORCED_RELEASE_S) * CARRY_SPEED_MPS,
    )
    if reach <= 0:
        return None

    toward_keep = Vec2(
        x=keep.position.x - player.position.x,
        y=keep.position.y - player.position.y,
    )
    distance_to_keep = math.hypot(toward_keep.x, toward_keep.y)
    if distance_to_keep <= 1e-9:
        return None
    direction = Vec2(
        x=toward_keep.x / distance_to_keep,
        y=toward_keep.y / distance_to_keep,
    )
    target = Vec2(
        x=player.position.x + direction.x * reach,
        y=player.position.y + direction.y * reach,
    )

    # Keep the proposed carry out of the Collar and inside the coping.  The
    # actual movement integrator will enforce these zones again in sequence 4.
    relative = Vec2(x=target.x - keep.position.x, y=target.y - keep.position.y)
    target_radius = math.hypot(relative.x, relative.y)
    max_radius = PITCH_RADIUS_M - PITCH_CLEARANCE_M
    if target_radius > max_radius:
        scale = max_radius / target_radius
        target = Vec2(x=keep.position.x + relative.x * scale, y=keep.position.y + relative.y * scale)
    min_radius = COLLAR_RADIUS_M + COLLAR_CLEARANCE_M
    target_radius = _radius(target, keep.position)
    if target_radius < min_radius:
        radial = Vec2(
            x=player.position.x - keep.position.x,
            y=player.position.y - keep.position.y,
        )
        radial_length = math.hypot(radial.x, radial.y)
        if radial_length <= 1e-9:
            return None
        target = Vec2(
            x=keep.position.x + radial.x / radial_length * min_radius,
            y=keep.position.y + radial.y / radial_length * min_radius,
        )
    if _distance(player.position, target) <= 1e-9:
        return None
    if not _carry_target_is_legal(context, player, target):
        return None
    return CarryAction(target=target)


def generate_player_candidates(context: DecisionContext, player: PlayerState) -> list[PlayerAction]:
    """Return fresh lawful carrier candidates in a stable order.

    This function does not inspect or consume ``active_action``; commitment is
    handled by :func:`decide_player_action`.  An empty list means the runtime
    must resolve a rules interruption before asking for another decision.
    """

    _require_carrier(context, player)
    candidates: list[PlayerAction] = []

    if _can_hold(context):
        possession = context.possession
        assert possession is not None  # established by _can_hold
        duration = min(HOLD_DURATION_S, possession.seconds_remaining - FORCED_RELEASE_S)
        if duration > 0:
            candidates.append(HoldAction(duration_s=duration))

    carry = _carry_candidate(context, player)
    if carry is not None:
        candidates.append(carry)

    if _can_release(context):
        for teammate in sorted(context.teammates, key=lambda item: item.id):
            if _pass_is_legal(context, player, teammate):
                candidates.append(PassAction(target_player_id=teammate.id))
        if _shot_is_legal(context, player):
            candidates.append(ShotAction(target=_window_target(context.keep)))

    return candidates


def _active_action_is_usable(context: DecisionContext, player: PlayerState, action: PlayerAction) -> bool:
    """Check rule-level invalidation without re-deciding a healthy commitment."""

    if isinstance(action, HoldAction):
        return _can_hold(context)
    if isinstance(action, CarryAction):
        return _can_carry(context, player) and _carry_target_is_legal(context, player, action.target)
    if isinstance(action, PassAction):
        # Movement after commitment does not cancel a pass.  Roster/possession
        # changes do; the runtime clears the slot when the release completes.
        return _can_release(context) and any(
            _valid_teammate(player, teammate) and teammate.id == action.target_player_id
            for teammate in context.teammates
        )
    if isinstance(action, ShotAction):
        return _shot_is_legal(context, player)
    return False


def _pressure(context: DecisionContext, player: PlayerState) -> float:
    distances = [
        _distance(player.position, opponent.position)
        for opponent in context.opponents
        if opponent.on_pitch and opponent.team_id != player.team_id
    ]
    if not distances:
        return 0.0
    return max(0.0, 1.0 - min(distances) / _PRESSURE_RANGE_M)


def _score_action(context: DecisionContext, player: PlayerState, action: PlayerAction) -> float:
    pressure = _pressure(context, player)
    keep = context.keep
    if isinstance(action, HoldAction):
        openness = 1.0 if _is_window_open(player.position, keep) else 0.0
        return 0.25 + 0.15 * openness - _PRESSURE_PENALTY * pressure
    if isinstance(action, CarryAction):
        openness = 1.0 if _is_window_open(action.target, keep) else 0.0
        return 0.35 + 0.15 * openness - _PRESSURE_PENALTY * pressure
    if isinstance(action, PassAction):
        receiver = next(
            teammate
            for teammate in context.teammates
            if teammate.id == action.target_player_id and _valid_teammate(player, teammate)
        )
        openness = 1.0 if _is_window_open(receiver.position, keep) else _CLOSED_RECEIVER_FACTOR
        distance = _distance(player.position, receiver.position)
        return 0.65 * _points_at(receiver.position, keep) * openness - 0.01 * distance - _PRESSURE_PENALTY * pressure
    if isinstance(action, ShotAction):
        openness = 1.0 if _is_window_open(player.position, keep) else _CLOSED_WINDOW_FACTOR
        return _points_at(player.position, keep) * openness - 0.05 * pressure
    raise TypeError(f"Unsupported player action: {action!r}")


def _weighted_pick(scored: list[tuple[float, PlayerAction]], rng: RandomSource) -> PlayerAction:
    if len(scored) == 1:
        return scored[0][1]
    highest = max(score for score, _ in scored)
    weights = [math.exp((score - highest) / _DECISION_TEMPERATURE) for score, _ in scored]
    total = sum(weights)
    draw = rng.random() * total
    cumulative = 0.0
    for weight, (_, action) in zip(weights, scored):
        cumulative += weight
        if draw <= cumulative:
            return action
    # Protect against a custom RNG returning exactly 1.0 or round-off at the end.
    return scored[-1][1]


def decide_player_action(context: DecisionContext, player: PlayerState, rng: RandomSource) -> PlayerAction:
    """Choose one committed action using only resolved state and explicit RNG.

    A usable ``active_action`` is returned before candidate generation or any
    random draw.  Otherwise candidates are scored with a small softmax policy.
    """

    _require_carrier(context, player)
    if context.active_action is not None and _active_action_is_usable(context, player, context.active_action):
        return context.active_action

    candidates = generate_player_candidates(context, player)
    if not candidates:
        raise NoLegalActionError(f"No lawful carrier action for {player.id}")
    scored = [(_score_action(context, player, action), action) for action in candidates]
    return _weighted_pick(scored, rng)


__all__ = [
    "NoLegalActionError",
    "RandomSource",
    "decide_player_action",
    "generate_player_candidates",
]
