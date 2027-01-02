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

# TDD Rev 1.0, sections 4.1, 5.1 and 8.4: ball, hands and Window geometry.
BALL_DIAMETER_M: Final[float] = 0.18
BALL_RADIUS_M: Final[float] = BALL_DIAMETER_M / 2.0
BALL_GRAVITY_MPS2: Final[float] = 9.81
BALL_HELD_HEIGHT_M: Final[float] = 1.7
BALL_RELEASE_HEIGHT_M: Final[float] = 1.7
WINDOW_WIDTH_M: Final[float] = 0.45
WINDOW_HEIGHT_M: Final[float] = 0.60
WINDOW_SILL_M: Final[float] = 1.20
THROAT_DEPTH_M: Final[float] = 0.30
KEEP_ROOF_HEIGHT_M: Final[float] = 2.0
KEEP_HALO_HEIGHT_M: Final[float] = 2.2
COPING_HEIGHT_M: Final[float] = 0.90
SPOUT_SPEED_MPS: Final[float] = 1.5
SPOUT_TRANSIT_S: Final[float] = 1.5
BALL_COR: Final[float] = 0.58  # TDD Rev 1.0, section 5: 0.58 +/- 0.04
# Reference rolling decelerations from the positional engine. The Spout roll is
# deliberately lower so its 1.5 m/s ejection travels beyond the 3 m requirement.
GROUND_DECEL_MPS2: Final[float] = 1.5
SPOUT_DECEL_MPS2: Final[float] = 0.32

# Small, uncalibrated live-prototype movement/contact values. These are engine
# knobs, not TDD section 14 calibration targets.
OFFBALL_SPEED_MPS: Final[float] = 4.5
CATCH_REACH_M: Final[float] = 0.80
CATCH_MIN_HEIGHT_M: Final[float] = 0.20
CATCH_MAX_HEIGHT_M: Final[float] = 2.40
PASS_SPEED_MPS: Final[float] = 12.0
# TDD Rev 1.0, section 8.3: typical release speed by distance.
SHOT_SPEED_TABLE_M_MPS: Final[tuple[tuple[float, float], ...]] = (
    (4.0, 10.0),
    (8.0, 14.0),
    (12.0, 15.0),
    (16.0, 16.0),
)
PASS_EXECUTION_YAW_DEG: Final[float] = 0.35
PASS_EXECUTION_PITCH_DEG: Final[float] = 0.25
SHOT_EXECUTION_YAW_DEG: Final[float] = 0.45
SHOT_EXECUTION_PITCH_DEG: Final[float] = 0.35
SHOT_EXECUTION_SPEED_FRAC: Final[float] = 0.01
PICKUP_DELAY_S: Final[float] = 0.12

__all__ = [
    "BALL_COR",
    "BALL_DIAMETER_M",
    "BALL_GRAVITY_MPS2",
    "BALL_HELD_HEIGHT_M",
    "BALL_RADIUS_M",
    "BALL_RELEASE_HEIGHT_M",
    "CATCH_MAX_HEIGHT_M",
    "CATCH_MIN_HEIGHT_M",
    "CATCH_REACH_M",
    "COPING_HEIGHT_M",
    "GROUND_DECEL_MPS2",
    "KEEP_HALO_HEIGHT_M",
    "KEEP_ROOF_HEIGHT_M",
    "OFFBALL_SPEED_MPS",
    "PASS_EXECUTION_PITCH_DEG",
    "PASS_EXECUTION_YAW_DEG",
    "PASS_SPEED_MPS",
    "PICKUP_DELAY_S",
    "SHOT_EXECUTION_PITCH_DEG",
    "SHOT_EXECUTION_SPEED_FRAC",
    "SHOT_EXECUTION_YAW_DEG",
    "SHOT_SPEED_TABLE_M_MPS",
    "SPOUT_DECEL_MPS2",
    "SPOUT_SPEED_MPS",
    "SPOUT_TRANSIT_S",
    "THROAT_DEPTH_M",
    "WINDOW_HEIGHT_M",
    "WINDOW_SILL_M",
    "WINDOW_WIDTH_M",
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
