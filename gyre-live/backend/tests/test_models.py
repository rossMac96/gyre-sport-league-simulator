from __future__ import annotations

import pytest
from pydantic import TypeAdapter, ValidationError

from gyre_live.models import (
    BallState,
    KeepState,
    MatchConfig,
    MatchSnapshot,
    PauseCommand,
    ResumeCommand,
    SessionCommand,
    SpeedCommand,
    Vec3,
)


def test_snapshot_and_nested_vectors_round_trip_through_json() -> None:
    snapshot = MatchSnapshot(
        tick=3,
        time_s=0.06,
        ball=BallState(position=Vec3(x=1, y=2, z=3)),
        keep=KeepState(heading_deg=0),
    )

    restored = MatchSnapshot.model_validate_json(snapshot.model_dump_json())

    assert restored == snapshot
    assert restored.ball.position.z == 3


@pytest.mark.parametrize(
    "command",
    [
        PauseCommand(),
        ResumeCommand(),
        SpeedCommand(speed=2.5),
        SpeedCommand(kind="set_speed", speed=0.5),
    ],
)
def test_session_commands_round_trip_as_discriminated_values(command) -> None:
    adapter = TypeAdapter(SessionCommand)

    assert adapter.validate_json(command.model_dump_json()) == command


def test_snapshot_rejects_non_finite_boundary_values() -> None:
    with pytest.raises(ValidationError):
        MatchSnapshot(
            tick=0,
            time_s=0,
            speed=float("nan"),
            ball=BallState(position=Vec3(x=0, y=0)),
            keep=KeepState(heading_deg=0),
        )


def test_match_config_has_one_roster_setting_and_fixed_step_default() -> None:
    config = MatchConfig()

    assert config.num_players == 2
    assert config.fixed_step_s == pytest.approx(0.02)
    with pytest.raises(ValidationError):
        MatchConfig(num_players=0)
    with pytest.raises(ValidationError):
        MatchConfig(fixed_step_s=0)
