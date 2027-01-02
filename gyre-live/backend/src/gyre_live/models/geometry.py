"""Pitch and height vectors used by the live boundary contracts.

The vectors previously shared a monolithic models.py; they now have a focused
geometry module without changing their public import path.
"""

from .base import ValueModel


class Vec2(ValueModel):
    """Cartesian pitch coordinates; 12 o'clock is +y and 3 o'clock is +x."""

    x: float
    y: float


class Vec3(ValueModel):
    """A pitch-space vector with height on the z axis."""

    x: float
    y: float
    z: float = 0.0


__all__ = ["Vec2", "Vec3"]
