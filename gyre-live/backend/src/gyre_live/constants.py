"""Law, geometry, and fixed-step reference values for the live prototype.

The TypeScript engine has no Python decision module yet.  Keep the numbers
beside their source here instead of hiding them in candidate-generation code.
The prototype scoring weights live in decisions.py and are not calibration
values.
"""

from typing import Final

# The simulation clock is independent of rendering and wall-clock speed.
FIXED_STEP_S: Final[float] = 0.02  # 50 Hz
DEFAULT_ROTATION_RPM: Final[float] = 1.0  # TDD Rev 1.0, section 1: one turn/minute
MAX_PLAYERS_PER_TEAM: Final[int] = 7  # TDD Rev 1.0: seven-a-side roster bound

# TDD Rev 1.0, section 3.3: four seconds and four steps, whichever comes first.
POSSESSION_SECONDS: Final[float] = 4.0
POSSESSION_STEPS: Final[float] = 4.0

# TDD Rev 1.0, sections 3.1, 4.1, 5.1 and 6.1-6.3: apparatus, zones and occupancy.
KEEP_RADIUS_M: Final[float] = 0.8
COLLAR_RADIUS_M: Final[float] = 1.5
RING_RADIUS_M: Final[float] = 3.0
CINDER_RADIUS_M: Final[float] = 8.0
PITCH_RADIUS_M: Final[float] = 18.0
RING_OCCUPANCY_LIMIT: Final[int] = 1
CINDER_OCCUPANCY_LIMIT: Final[int] = 3

# TDD Rev 1.0, section 8.1: practical shooting cone.
PRACTICAL_HALF_ANGLE_DEG: Final[float] = 30.0

# Reference policy values from src/engine/positional/constants.ts.  They are
# starting points for the new selector, not TDD calibration targets.
HOLD_DURATION_S: Final[float] = 0.8
FORCED_RELEASE_S: Final[float] = 0.35
STEP_LENGTH_M: Final[float] = 0.9
CARRY_SPEED_MPS: Final[float] = 3.0
MAX_PASS_DISTANCE_M: Final[float] = 16.0
KEEP_LANE_CLEARANCE_M: Final[float] = 1.1
COLLAR_CLEARANCE_M: Final[float] = 0.08
PITCH_CLEARANCE_M: Final[float] = 0.2

# Prototype starting presentation value, not a calibration target.
BALL_HELD_HEIGHT_M: Final[float] = 1.0

__all__ = [
    "BALL_HELD_HEIGHT_M",
    "CARRY_SPEED_MPS",
    "DEFAULT_ROTATION_RPM",
    "FIXED_STEP_S",
    "CINDER_RADIUS_M",
    "CINDER_OCCUPANCY_LIMIT",
    "COLLAR_CLEARANCE_M",
    "COLLAR_RADIUS_M",
    "FORCED_RELEASE_S",
    "HOLD_DURATION_S",
    "KEEP_LANE_CLEARANCE_M",
    "KEEP_RADIUS_M",
    "MAX_PASS_DISTANCE_M",
    "MAX_PLAYERS_PER_TEAM",
    "PITCH_CLEARANCE_M",
    "PITCH_RADIUS_M",
    "POSSESSION_SECONDS",
    "POSSESSION_STEPS",
    "PRACTICAL_HALF_ANGLE_DEG",
    "RING_OCCUPANCY_LIMIT",
    "RING_RADIUS_M",
    "STEP_LENGTH_M",
]
