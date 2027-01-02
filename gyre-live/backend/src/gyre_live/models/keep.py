"""Resolved Keep geometry and rotation values.

The Keep model previously shared a monolithic models.py; this module owns the
apparatus entity and its decision-relevant geometry.
"""

from pydantic import Field

from ..constants import DEFAULT_ROTATION_RPM, PRACTICAL_HALF_ANGLE_DEG
from .base import ValueModel
from .geometry import Vec2


class KeepState(ValueModel):
    """Resolved Keep geometry needed to price a shot or a carry."""

    position: Vec2 = Field(default_factory=lambda: Vec2(x=0.0, y=0.0))
    heading_deg: float
    # TDD section 8.1's practical cone is a decision aid, not a shooting law.
    window_half_angle_deg: float = Field(
        default=PRACTICAL_HALF_ANGLE_DEG,
        gt=0,
        le=180,
    )
    angular_velocity_deg_s: float = DEFAULT_ROTATION_RPM * 6.0


__all__ = ["KeepState"]
