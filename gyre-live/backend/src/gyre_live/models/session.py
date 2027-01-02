"""Value-only session status, commands, and transport errors.

Session commands previously shared a monolithic models.py; this module owns
transport values without depending on the mutable session scheduler.
"""

from typing import Annotated, Literal

from pydantic import Field

from .base import ValueModel


SessionStatus = Literal["running", "paused"]


class ServiceError(ValueModel):
    """A non-fatal transport error, kept separate from match events."""

    kind: Literal["error"] = "error"
    message: str = Field(min_length=1)


class PauseCommand(ValueModel):
    kind: Literal["pause"] = "pause"


class ResumeCommand(ValueModel):
    kind: Literal["resume"] = "resume"


class SpeedCommand(ValueModel):
    kind: Literal["speed", "set_speed"] = "speed"
    speed: float = Field(gt=0)


# Descriptive aliases for callers that prefer explicit command names.
SetSpeedCommand = SpeedCommand
SessionControlCommand = Annotated[
    PauseCommand | ResumeCommand | SpeedCommand,
    Field(discriminator="kind"),
]
SessionCommand = SessionControlCommand


__all__ = [
    "PauseCommand",
    "ResumeCommand",
    "ServiceError",
    "SessionCommand",
    "SessionControlCommand",
    "SessionStatus",
    "SetSpeedCommand",
    "SpeedCommand",
]
