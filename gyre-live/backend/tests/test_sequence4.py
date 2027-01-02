from __future__ import annotations

import math

import pytest

from gyre_live.models import (
    CarryAction,
    HoldAction,
    MatchConfig,
    PassAction,
    ShotAction,
    Vec2,
    Vec3,
)
from gyre_live.runtime import MatchRuntime
from gyre_live.runtime.physics import shot_value, window_crossing, whole_ball_crossed
from gyre_live.runtime.rules import occupancy_violation, possession_violation


def passing_policy(context, player, rng):
    teammate = next(item for item in context.teammates if item.team_id == player.team_id)
    return PassAction(target_player_id=teammate.id)


def run_until(runtime: MatchRuntime, predicate, limit: int = 300):
    for _ in range(limit):
        snapshot = runtime.advance_ticks(1)
        if predicate(snapshot):
            return snapshot
    raise AssertionError("condition was not resolved within the fixed-step limit")


def test_pure_rules_use_cinder_and_possession_boundaries() -> None:
    assert shot_value(8.0) == 1
    assert shot_value(8.001) == 2
    assert possession_violation(4.0, 4) is None
    assert possession_violation(4.02, 4) == "seconds"
    assert possession_violation(1.0, 5) == "steps"

    occupants = [("home-1", "home", Vec2(x=2.0, y=0.0))]
    assert occupancy_violation(
        "home", Vec2(x=0.0, y=2.0), occupants
    ) == "ring"
    assert occupancy_violation(
        "away", Vec2(x=0.0, y=2.0), occupants
    ) is None


def test_window_uses_heading_at_crossing_and_whole_ball_plane() -> None:
    start = Vec3(x=3.0, y=0.0, z=1.5)
    end = Vec3(x=0.5, y=0.0, z=1.5)
    velocity = Vec3(x=-100.0, y=0.0, z=0.0)
    crossing = window_crossing(
        start,
        end,
        start_time_s=10.0,
        end_time_s=10.02,
        heading_at=lambda _time: 90.0,
        start_velocity=velocity,
    )
    assert crossing is not None
    assert crossing.kind == "score"

    # The face is reached after 10.01 s in this segment. A heading change at
    # that instant must be judged at the crossing, not at release.
    rotating = window_crossing(
        start,
        end,
        start_time_s=10.0,
        end_time_s=10.02,
        heading_at=lambda time_s: 0.0 if time_s < 10.01 else 90.0,
        start_velocity=velocity,
    )
    assert rotating is not None
    assert rotating.kind == "score"
    assert rotating.time_s > 10.01
    assert whole_ball_crossed(
        Vec3(x=0.9, y=0.0, z=1.5),
        Vec3(x=0.6, y=0.0, z=1.5),
        heading_deg=90.0,
    )


def test_full_tick_batching_preserves_state_and_event_order() -> None:
    config = MatchConfig(seed=123, num_players=2)
    batched = MatchRuntime(config)
    incremental = MatchRuntime(config)

    batched_snapshot = batched.advance_ticks(100)
    incremental_events = []
    incremental_snapshot = None
    for _ in range(100):
        incremental_snapshot = incremental.advance_ticks(1)
        incremental_events.extend(incremental_snapshot.events)

    assert incremental_snapshot is not None
    assert batched_snapshot.players == incremental_snapshot.players
    assert batched_snapshot.ball == incremental_snapshot.ball
    assert batched_snapshot.keep == incremental_snapshot.keep
    assert batched_snapshot.score == incremental_snapshot.score
    assert batched_snapshot.possession == incremental_snapshot.possession
    assert batched_snapshot.events == tuple(incremental_events)


def test_offball_players_move_without_leaving_pitch_bounds() -> None:
    runtime = MatchRuntime(
        MatchConfig(seed=4),
        decision_policy=lambda context, player, rng: HoldAction(duration_s=10.0),
    )
    initial = runtime.snapshot()
    snapshot = runtime.advance_ticks(1)

    initial_positions = {player.id: player.position for player in initial.players}
    assert any(
        player.id != "home-1" and player.position != initial_positions[player.id]
        for player in snapshot.players
    )
    for player in snapshot.players:
        player_radius = math.hypot(player.position.x, player.position.y)
        assert 1.5 <= player_radius <= 17.8


def test_pass_is_released_then_completed_by_teammate(monkeypatch) -> None:
    monkeypatch.setattr("gyre_live.runtime.match.OFFBALL_SPEED_MPS", 0.0)
    runtime = MatchRuntime(MatchConfig(seed=0), decision_policy=passing_policy)

    snapshot = run_until(
        runtime,
        lambda current: any(event.kind == "catch" for event in current.events),
    )

    kinds = [event.kind for event in snapshot.events]
    assert kinds == ["catch", "possession", "action_selected"]
    catch = snapshot.events[0]
    assert catch.outcome == "complete"
    assert catch.player_id == "home-2"
    assert snapshot.possession is not None
    assert snapshot.possession.player_id == "home-2"
    assert snapshot.score.home == snapshot.score.away == 0

    # The release was resolved on an earlier tick, before the catch.
    release_snapshot = run_until(
        MatchRuntime(MatchConfig(seed=0), decision_policy=passing_policy),
        lambda current: any(event.kind == "pass" for event in current.events),
    )
    assert [event.kind for event in release_snapshot.events] == [
        "action_completed",
        "pass",
    ]


def test_opponent_can_intercept_pass(monkeypatch) -> None:
    monkeypatch.setattr("gyre_live.runtime.match.OFFBALL_SPEED_MPS", 0.0)
    runtime = MatchRuntime(MatchConfig(seed=0), decision_policy=passing_policy)
    # Stationary defender in the passing lane, before the intended receiver.
    runtime._player("away-1").position = Vec2(x=6.36, y=-4.5)

    snapshot = run_until(
        runtime,
        lambda current: any(
            event.kind == "catch" and event.outcome == "intercept"
            for event in current.events
        ),
    )

    assert [event.kind for event in snapshot.events[:3]] == [
        "catch",
        "turnover",
        "possession",
    ]
    assert snapshot.events[0].player_id == "away-1"
    assert snapshot.events[1].player_id == "home-1"
    assert snapshot.events[1].cause == "intercept"
    assert snapshot.possession is not None
    assert snapshot.possession.player_id == "away-1"


def test_four_second_possession_limit_emits_foul_and_turnover() -> None:
    runtime = MatchRuntime(
        MatchConfig(seed=0),
        decision_policy=lambda context, player, rng: HoldAction(duration_s=10.0),
    )
    snapshot = run_until(
        runtime,
        lambda current: any(event.cause == "seconds" for event in current.events),
        limit=210,
    )

    assert snapshot.tick == 201
    assert [event.kind for event in snapshot.events] == [
        "foul",
        "action_interrupted",
        "turnover",
    ]
    assert snapshot.events[-1].outcome == "seconds"
    assert snapshot.ball.state == "loose"
    assert snapshot.possession is None


def test_fifth_attempted_step_is_a_turnover() -> None:
    runtime = MatchRuntime(
        MatchConfig(seed=0),
        decision_policy=lambda context, player, rng: CarryAction(
            target=Vec2(x=17.5, y=0.0)
        ),
    )
    snapshot = run_until(
        runtime,
        lambda current: any(event.cause == "steps" for event in current.events),
        limit=150,
    )

    assert [event.kind for event in snapshot.events] == [
        "foul",
        "action_interrupted",
        "turnover",
    ]
    assert snapshot.events[-1].outcome == "steps"
    assert snapshot.possession is None


def test_rotating_window_score_value_and_spout_transit() -> None:
    runtime = MatchRuntime(
        MatchConfig(num_players=1, rotation_rpm=1, initial_heading_deg=90),
        decision_policy=lambda context, player, rng: ShotAction(
            target=Vec2(x=0.8, y=0.0)
        ),
    )
    score_snapshot = run_until(
        runtime,
        lambda current: any(event.kind == "score" for event in current.events),
        limit=150,
    )

    score = next(event for event in score_snapshot.events if event.kind == "score")
    assert score.team_id == "home"
    assert score.points == 2  # initial ground contact is at radius 9 m
    assert score_snapshot.score.home == 2
    assert score_snapshot.ball.dead
    assert not score_snapshot.ball.visible
    assert score_snapshot.possession is None

    spout_snapshot = run_until(
        runtime,
        lambda current: any(event.kind == "spout" for event in current.events),
        limit=120,
    )
    assert spout_snapshot.ball.state == "loose"
    assert not spout_snapshot.ball.dead
    assert spout_snapshot.ball.visible
    assert spout_snapshot.score.home == 2
    spout = next(event for event in spout_snapshot.events if event.kind == "spout")
    expected_spout_heading = (spout_snapshot.keep.heading_deg + 180.0) % 360.0
    ball_bearing = math.degrees(
        math.atan2(spout_snapshot.ball.position.x, spout_snapshot.ball.position.y)
    ) % 360.0
    assert abs((ball_bearing - expected_spout_heading + 180.0) % 360.0 - 180.0) < 1e-6
    assert spout.tick - score.tick <= 80


def test_inside_cinder_shot_is_one_point() -> None:
    runtime = MatchRuntime(
        MatchConfig(num_players=1, rotation_rpm=0, initial_heading_deg=90),
        decision_policy=lambda context, player, rng: ShotAction(
            target=Vec2(x=0.8, y=0.0)
        ),
    )
    runtime._player("home-1").position = Vec2(x=5.0, y=0.0)

    snapshot = run_until(
        runtime,
        lambda current: any(event.kind == "score" for event in current.events),
        limit=150,
    )

    score = next(event for event in snapshot.events if event.kind == "score")
    assert score.points == 1
    assert snapshot.score.home == 1
