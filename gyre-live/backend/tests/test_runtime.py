from __future__ import annotations

import random

import pytest

from gyre_live.models import (
    HoldAction,
    MatchConfig,
    PassAction,
)
from gyre_live.runtime import MatchRuntime


def test_initial_snapshot_is_a_value_only_resolved_state() -> None:
    runtime = MatchRuntime(MatchConfig(seed=7))

    snapshot = runtime.snapshot()

    assert snapshot.tick == 0
    assert snapshot.time_s == 0
    assert snapshot.status == "running"
    assert snapshot.speed == 1
    assert len(snapshot.players) == 4
    assert snapshot.ball.state == "held"
    assert snapshot.ball.carrier_id == "home-1"
    assert snapshot.possession is not None
    assert snapshot.possession.player_id == "home-1"
    assert snapshot.score.home == snapshot.score.away == 0
    assert snapshot.events == ()
    # JSON contains values, not the runtime, RNG, or internal mutable objects.
    assert '"tick":0' in snapshot.model_dump_json()


def test_fixed_ticks_derive_time_and_keep_heading_without_drift() -> None:
    runtime = MatchRuntime(MatchConfig(seed=1, fixed_step_s=0.02, rotation_rpm=1))

    snapshot = runtime.advance_ticks(50)

    assert snapshot.tick == 50
    assert snapshot.time_s == pytest.approx(1.0)
    assert snapshot.keep.heading_deg == pytest.approx(6.0)
    assert snapshot.keep.angular_velocity_deg_s == pytest.approx(6.0)


def test_same_seed_and_tick_count_have_identical_resolved_snapshots() -> None:
    config = MatchConfig(seed=123, num_players=2)
    first = MatchRuntime(config)
    second = MatchRuntime(config)

    assert first.advance_ticks(12) == second.advance_ticks(12)


def test_batching_does_not_change_state_or_event_order() -> None:
    config = MatchConfig(seed=99)
    batched = MatchRuntime(config)
    incremental = MatchRuntime(config)

    batched_snapshot = batched.advance_ticks(8)
    for _ in range(3):
        incremental.advance_ticks(1)
    incremental_snapshot = incremental.advance_ticks(5)

    assert batched_snapshot.tick == incremental_snapshot.tick == 8
    assert batched_snapshot.players == incremental_snapshot.players
    assert batched_snapshot.ball == incremental_snapshot.ball
    assert batched_snapshot.keep == incremental_snapshot.keep
    # The first three action/lifecycle events were drained by the incremental
    # caller; the remaining stream is still in tick order.
    assert [event.tick for event in incremental_snapshot.events] == sorted(
        event.tick for event in incremental_snapshot.events
    )


def test_runtime_does_not_redecide_while_action_is_committed() -> None:
    calls: list[float] = []

    def policy(context, player, rng):
        calls.append(context.time_s)
        return HoldAction(duration_s=0.8)

    runtime = MatchRuntime(MatchConfig(seed=4), decision_policy=policy, rng=random.Random(4))
    runtime.tick()
    runtime.tick()
    runtime.tick()

    assert calls == [pytest.approx(0.02)]
    snapshot = runtime.snapshot()
    carrier = next(player for player in snapshot.players if player.id == "home-1")
    assert carrier.active_action == HoldAction(duration_s=0.8)
    assert [event.kind for event in snapshot.events] == ["action_selected"]

    assert runtime.complete_action("home-1")
    runtime.tick()
    assert calls == [pytest.approx(0.02), pytest.approx(0.08)]
    assert [event.kind for event in runtime.pending_events] == [
        "action_selected",
        "action_completed",
        "action_selected",
    ]


def test_hold_commitment_expires_on_the_fixed_tick_clock() -> None:
    calls: list[int] = []

    def policy(context, player, rng):
        calls.append(context.time_s)
        return HoldAction(duration_s=0.04)

    runtime = MatchRuntime(
        MatchConfig(fixed_step_s=0.02),
        decision_policy=policy,
    )
    runtime.tick()  # select at tick 1
    runtime.tick()  # 0.02 seconds elapsed
    assert len(calls) == 1
    runtime.tick()  # 0.04 seconds elapsed: complete and select again

    assert len(calls) == 2
    assert [event.kind for event in runtime.pending_events] == [
        "action_selected",
        "action_completed",
        "action_selected",
    ]
    assert [event.tick for event in runtime.pending_events] == [1, 3, 3]


def test_completion_and_interruption_are_explicit_not_fabricated_outcomes() -> None:
    runtime = MatchRuntime(MatchConfig(seed=2))
    runtime.tick()
    carrier = next(player for player in runtime.snapshot().players if player.id == "home-1")
    assert carrier.active_action is not None

    # Sequence 2 exposes commitment lifecycle only.  A selected pass/shot does
    # not prematurely become a catch, a score, or a future trajectory.
    assert runtime.snapshot().ball.state == "held"
    assert runtime.snapshot().score.home == 0
    assert runtime.interrupt_action("home-1", "test interruption")
    assert not runtime.interrupt_action("home-1", "already clear")
    assert [event.kind for event in runtime.pending_events] == [
        "action_selected",
        "action_interrupted",
    ]


def test_roster_size_is_shared_and_drives_roster_construction() -> None:
    runtime = MatchRuntime(MatchConfig(num_players=3))

    snapshot = runtime.snapshot()

    assert len(snapshot.players) == 6
    assert {player.team_id for player in snapshot.players} == {"home", "away"}
    assert len([player for player in snapshot.players if player.team_id == "home"]) == 3


def test_take_snapshot_drains_events_but_snapshot_does_not() -> None:
    runtime = MatchRuntime(MatchConfig(seed=1))
    runtime.tick()

    assert len(runtime.snapshot().events) == 1
    assert len(runtime.snapshot().events) == 1
    assert len(runtime.take_snapshot().events) == 1
    assert runtime.take_snapshot().events == ()


def test_negative_tick_batch_is_rejected() -> None:
    with pytest.raises(ValueError, match="non-negative"):
        MatchRuntime().advance_ticks(-1)


def test_explicit_rng_is_used_for_seeded_policy() -> None:
    # This also guards against accidentally replacing the injected stream with
    # module-level randomness in the runtime.
    first = MatchRuntime(MatchConfig(seed=1), rng=random.Random(44))
    second = MatchRuntime(MatchConfig(seed=999), rng=random.Random(44))

    assert first.advance_ticks(1) == second.advance_ticks(1)


def test_pass_action_remains_a_commitment_cue() -> None:
    def policy(context, player, rng):
        return PassAction(target_player_id="home-2")

    runtime = MatchRuntime(decision_policy=policy)
    runtime.tick()

    carrier = next(player for player in runtime.snapshot().players if player.id == "home-1")
    assert carrier.active_action == PassAction(target_player_id="home-2")
