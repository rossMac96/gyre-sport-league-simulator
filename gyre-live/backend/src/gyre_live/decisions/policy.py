"""Seeded carrier-action selection and commitment reuse.

Candidate legality lives in :mod:`gyre_live.decisions.candidates`; this module
contains only the small, uncalibrated policy and its explicit RNG boundary.
"""

from __future__ import annotations

import math
from typing import Protocol

from ..constants import RING_RADIUS_M
from ..models import (
    CarryAction,
    DecisionContext,
    HoldAction,
    PassAction,
    PlayerAction,
    PlayerState,
    ShotAction,
)
from .candidates import (
    NoLegalActionError,
    _can_carry,
    _can_hold,
    _can_release,
    _carry_target_is_legal,
    _distance,
    _is_window_open,
    _points_at,
    _require_carrier,
    _shot_is_legal,
    _valid_teammate,
    generate_player_candidates,
)


class RandomSource(Protocol):
    """The small explicit RNG surface needed by the selector."""

    def random(self) -> float: ...


# Prototype heuristic weights, not calibrated probabilities (TDD section 14 is
# intentionally outside this phase).
_DECISION_TEMPERATURE = 1.0
_PRESSURE_RANGE_M = RING_RADIUS_M
_PRESSURE_PENALTY = 0.1
_CLOSED_WINDOW_FACTOR = 0.05
_CLOSED_RECEIVER_FACTOR = 0.2


def _active_action_is_usable(context: DecisionContext, player: PlayerState, action: PlayerAction) -> bool:
    """Check rule-level invalidation without re-deciding a healthy commitment."""

    if isinstance(action, HoldAction):
        return _can_hold(context)
    if isinstance(action, CarryAction):
        return _can_carry(context, player) and _carry_target_is_legal(context, player, action.target)
    if isinstance(action, PassAction):
        # Movement after commitment does not cancel a pass. Roster/possession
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
    random draw. Otherwise candidates are scored with a small softmax policy.
    """

    _require_carrier(context, player)
    if context.active_action is not None and _active_action_is_usable(context, player, context.active_action):
        return context.active_action

    candidates = generate_player_candidates(context, player)
    if not candidates:
        raise NoLegalActionError(f"No lawful carrier action for {player.id}")
    scored = [(_score_action(context, player, action), action) for action in candidates]
    return _weighted_pick(scored, rng)


__all__ = ["RandomSource", "decide_player_action"]
