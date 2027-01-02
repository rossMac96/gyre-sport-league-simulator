"""Match configuration, resolved events, scores, and snapshot envelopes.

The match envelope previously shared a monolithic models.py; this module keeps
related match-boundary values together while entity models remain separate.
"""

from typing import Literal

from pydantic import Field

from ..config import num_players
from ..constants import (
    DEFAULT_ROTATION_RPM,
    FIXED_STEP_S,
    MAX_PLAYERS_PER_TEAM,
)
from .actions import PlayerAction
from .ball import BallState
from .base import ValueModel
from .keep import KeepState
from .player import PlayerState
from .possession import PossessionState
from .session import SessionStatus


class MatchConfig(ValueModel):
    """Initial configuration for one authoritative local match.

    ``fixed_step_s`` is a simulation setting, not a browser or network timing
    setting. Session speed changes only the number of steps due in wall time.
    """

    seed: int = 0
    num_players: int = Field(default=num_players, ge=1, le=MAX_PLAYERS_PER_TEAM)
    fixed_step_s: float = Field(default=FIXED_STEP_S, gt=0)
    rotation_rpm: float = Field(default=DEFAULT_ROTATION_RPM, ge=0)
    initial_heading_deg: float = 0.0


class ScoreState(ValueModel):
    """The two test teams' resolved scores."""

    home: int = Field(default=0, ge=0)
    away: int = Field(default=0, ge=0)


MatchEventKind = Literal[
    "action_selected",
    "action_completed",
    "action_interrupted",
    "decision_unavailable",
    "pass",
    "catch",
    "shot",
    "shot_miss",
    "turnover",
    "score",
    "spout",
    "foul",
    "possession",
    "ball_loose",
]


class MatchEvent(ValueModel):
    """A resolved, stably ordered event in the live event stream."""

    kind: MatchEventKind
    tick: int = Field(ge=0)
    time_s: float = Field(ge=0)
    player_id: str = Field(min_length=1)
    action: PlayerAction | None = None
    detail: str | None = None
    # Optional resolved outcome metadata keeps the original event shape valid
    # for Sequence 2/3 clients while giving the Sequence 4 HUD enough context.
    team_id: str | None = Field(default=None, min_length=1)
    points: int | None = Field(default=None, ge=1, le=2)
    outcome: str | None = None
    target_player_id: str | None = Field(default=None, min_length=1)
    cause: str | None = None


class MatchSnapshot(ValueModel):
    """A value-only observation of the authoritative match."""

    tick: int = Field(ge=0)
    time_s: float = Field(ge=0)
    status: SessionStatus = "running"
    speed: float = Field(default=1.0, gt=0)
    players: tuple[PlayerState, ...] = ()
    ball: BallState
    keep: KeepState
    score: ScoreState = Field(default_factory=ScoreState)
    possession: PossessionState | None = None
    events: tuple[MatchEvent, ...] = ()


__all__ = [
    "MatchConfig",
    "MatchEvent",
    "MatchEventKind",
    "MatchSnapshot",
    "ScoreState",
]
