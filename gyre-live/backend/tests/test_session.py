from __future__ import annotations

import random

import pytest

from gyre_live.models import MatchConfig
from gyre_live.runtime import MatchRuntime
from gyre_live.session import MatchSession


class FakeClock:
    def __init__(self) -> None:
        self.now_s = 0.0

    def __call__(self) -> float:
        return self.now_s

    def advance(self, seconds: float) -> None:
        self.now_s += seconds


def test_lazy_session_does_not_accrue_time_before_first_observation() -> None:
    clock = FakeClock()
    clock.now_s = 100.0
    session = MatchSession(MatchConfig(fixed_step_s=0.02), clock=clock, autostart=False)

    assert session.sync() is None
    assert session.snapshot().tick == 0
    clock.advance(0.02)
    assert session.sync() is not None
    assert session.snapshot().tick == 1


def test_fixed_step_credit_is_independent_of_sync_batching() -> None:
    clock = FakeClock()
    session = MatchSession(MatchConfig(fixed_step_s=0.02), clock=clock)

    assert session.sync(0.01) is None
    first = session.sync(0.02)
    assert first is not None
    assert first.tick == 1
    assert session.sync(0.10).tick == 5  # type: ignore[union-attr]


def test_pause_preserves_fractional_credit_and_does_not_tick() -> None:
    clock = FakeClock()
    session = MatchSession(MatchConfig(fixed_step_s=0.02), clock=clock)

    assert session.sync(0.01) is None
    paused = session.pause(0.01)
    assert paused.status == "paused"
    assert paused.tick == 0

    clock.advance(10)
    assert session.sync() is None
    assert session.snapshot().tick == 0

    resumed = session.resume()
    assert resumed.status == "running"
    assert resumed.tick == 0
    clock.advance(0.01)
    tick = session.sync()
    assert tick is not None
    assert tick.tick == 1


def test_speed_changes_only_wall_time_pacing() -> None:
    clock = FakeClock()
    session = MatchSession(MatchConfig(fixed_step_s=0.02), clock=clock)

    changed = session.set_speed(2.0, 0.0)
    assert changed.speed == 2.0
    assert session.sync(0.01) is not None  # 0.01 wall seconds * 2 = one step
    assert session.snapshot().tick == 1

    session.set_speed(0.5, 0.01)
    assert session.sync(0.03) is None
    assert session.snapshot().tick == 1
    assert session.sync(0.05) is not None
    assert session.snapshot().tick == 2


def test_controls_preserve_tick_and_event_sequence() -> None:
    config = MatchConfig(seed=81, fixed_step_s=0.02)
    reference = MatchRuntime(config)
    reference_snapshot = reference.advance_ticks(4)

    clock = FakeClock()
    controlled = MatchSession(config, clock=clock)
    first = controlled.sync(0.02)
    assert first is not None
    controlled.pause(0.02)
    clock.advance(5)
    controlled.resume()
    last = controlled.sync(5.06)
    assert last is not None

    assert last.tick == reference_snapshot.tick == 4
    assert last.players == reference_snapshot.players
    assert last.ball == reference_snapshot.ball
    assert last.keep == reference_snapshot.keep
    controlled_events = [*first.events, *last.events]
    assert controlled_events == list(reference_snapshot.events)


def test_paused_time_does_not_consume_simulation_rng() -> None:
    rng = random.Random(17)
    runtime = MatchRuntime(MatchConfig(seed=17), rng=rng)
    clock = FakeClock()
    session = MatchSession(runtime=runtime, clock=clock)
    session.pause(0)
    before = rng.getstate()

    clock.advance(100)
    assert session.sync() is None
    session.set_speed(4, clock.now_s)
    session.resume()

    assert rng.getstate() == before
    assert session.snapshot().tick == 0


def test_speed_must_be_finite_and_positive() -> None:
    session = MatchSession(clock=FakeClock())

    with pytest.raises(ValueError, match="speed"):
        session.set_speed(0)
    with pytest.raises(ValueError, match="speed"):
        session.set_speed(float("inf"))


def test_snapshot_carries_session_status_and_speed() -> None:
    session = MatchSession(clock=FakeClock())

    session.pause(0)
    session.set_speed(3, 0)
    snapshot = session.snapshot()

    assert snapshot.status == "paused"
    assert snapshot.speed == 3


def test_session_observations_do_not_repeat_pending_events() -> None:
    session = MatchSession(MatchConfig(seed=5), clock=FakeClock())
    session.runtime.tick()

    first = session.snapshot()
    second = session.snapshot()

    assert len(first.events) == 1
    assert second.events == ()
