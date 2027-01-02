"""Remaining carrier resources under the preserved possession limits.

The possession model previously shared a monolithic models.py; this module
owns the carrier-resource entity without adding rule resolution.
"""

from pydantic import Field

from ..constants import POSSESSION_SECONDS, POSSESSION_STEPS
from .base import ValueModel


class PossessionState(ValueModel):
    """Remaining carrier resources under TDD section 3.3."""

    player_id: str = Field(min_length=1)
    seconds_remaining: float = Field(default=POSSESSION_SECONDS, ge=0)
    steps_remaining: float = Field(default=POSSESSION_STEPS, ge=0)
    seconds_elapsed: float = Field(default=0.0, ge=0)
    steps_taken: int = Field(default=0, ge=0)


__all__ = ["PossessionState"]
