"""Pure geometry and ballistic helpers for the authoritative live runtime.

The repository's TypeScript engine contains the full match physics. This module
ports only the small formulas needed by the Python fixed-step prototype: a
launch solve, a rotating Window intersection, and the Cinder shot value. It has
no RNG, wall-clock, renderer, league, or film dependency.

Times passed to :func:`window_crossing` are absolute match times. Heights are
integrated from the start of the *current fixed-step segment*, so a shot released
late in a match does not acquire a fictitious elapsed flight time.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Callable, Literal

from ..constants import (
    BALL_GRAVITY_MPS2,
    BALL_RADIUS_M,
    CINDER_RADIUS_M,
    KEEP_RADIUS_M,
    SHOT_SPEED_TABLE_M_MPS,
    THROAT_DEPTH_M,
    WINDOW_HEIGHT_M,
    WINDOW_SILL_M,
    WINDOW_WIDTH_M,
)
from ..models import Vec2, Vec3

EPS = 1e-9


def radius(point: Vec2) -> float:
    return math.hypot(point.x, point.y)


def distance(a: Vec2, b: Vec2) -> float:
    return math.hypot(a.x - b.x, a.y - b.y)


def bearing_deg(point: Vec2, center: Vec2 | None = None) -> float | None:
    """Clock bearing: zero is +y and positive angles turn toward +x."""

    c = center or Vec2(x=0.0, y=0.0)
    dx = point.x - c.x
    dy = point.y - c.y
    if math.hypot(dx, dy) <= EPS:
        return None
    return math.degrees(math.atan2(dx, dy)) % 360.0


def point_at_bearing(
    radius_m: float,
    heading_deg: float,
    center: Vec2 | None = None,
) -> Vec2:
    c = center or Vec2(x=0.0, y=0.0)
    angle = math.radians(heading_deg)
    return Vec2(
        x=c.x + radius_m * math.sin(angle),
        y=c.y + radius_m * math.cos(angle),
    )


def angular_distance(a: float, b: float) -> float:
    return abs((a - b + 180.0) % 360.0 - 180.0)


def shot_value(release_radius_m: float) -> int:
    """TDD 4.2: entirely outside the Cinder is two points, otherwise one.

    The live prototype has no foot/body mesh; its resolved ground-contact point
    is the player centre. The boundary itself remains the TDD Cinder radius.
    """

    return 2 if release_radius_m > CINDER_RADIUS_M else 1


def shot_speed_for_distance(distance_m: float) -> float:
    """Interpolate the TDD 8.3 release-speed table without a calibration draw."""

    table = SHOT_SPEED_TABLE_M_MPS
    first_distance, first_speed = table[0]
    last_distance, last_speed = table[-1]
    if distance_m <= first_distance:
        return first_speed
    if distance_m >= last_distance:
        return last_speed
    for index in range(1, len(table)):
        d1, s1 = table[index]
        d0, s0 = table[index - 1]
        if distance_m <= d1:
            return s0 + (distance_m - d0) / (d1 - d0) * (s1 - s0)
    return last_speed


def solve_launch(
    start: Vec3,
    target: Vec2,
    target_z: float,
    speed: float,
    gravity: float = BALL_GRAVITY_MPS2,
) -> Vec3:
    """Return a gravity-only velocity through a resolved target.

    The lower ballistic solution is preferred. If the requested speed cannot
    reach the target, a direct-time solve is used instead of choosing an
    outcome at release; the subsequent geometry still decides the flight.
    """

    dx = target.x - start.x
    dy = target.y - start.y
    horizontal_distance = math.hypot(dx, dy)
    if horizontal_distance <= EPS or speed <= 0:
        return Vec3(x=0.0, y=0.0, z=0.0)
    dz = target_z - start.z
    speed_squared = speed * speed
    discriminant = speed_squared * speed_squared - gravity * (
        gravity * horizontal_distance * horizontal_distance + 2.0 * dz * speed_squared
    )
    if discriminant >= 0.0:
        tangent = (speed_squared - math.sqrt(discriminant)) / (gravity * horizontal_distance)
        angle = math.atan(tangent)
        flat_speed = speed * math.cos(angle)
        return Vec3(
            x=dx / horizontal_distance * flat_speed,
            y=dy / horizontal_distance * flat_speed,
            z=speed * math.sin(angle),
        )

    # A direct-time arc is a valid launch even for an unusually close target.
    # It may be high, but it does not fabricate a score or a miss.
    flight_time = max(horizontal_distance / speed, 0.05)
    return Vec3(
        x=dx / flight_time,
        y=dy / flight_time,
        z=(dz + 0.5 * gravity * flight_time * flight_time) / flight_time,
    )


def perturb_launch(
    velocity: Vec3,
    *,
    yaw_rad: float = 0.0,
    pitch_rad: float = 0.0,
    speed_fraction: float = 0.0,
) -> Vec3:
    """Apply execution error to a launch without selecting its outcome."""

    horizontal = math.hypot(velocity.x, velocity.y)
    speed = math.hypot(horizontal, velocity.z)
    if speed <= EPS:
        return velocity
    heading = math.atan2(velocity.x, velocity.y) + yaw_rad
    elevation = math.atan2(velocity.z, horizontal) + pitch_rad
    scaled = speed * (1.0 + speed_fraction)
    flat = scaled * math.cos(elevation)
    return Vec3(
        x=math.sin(heading) * flat,
        y=math.cos(heading) * flat,
        z=math.sin(elevation) * scaled,
    )


@dataclass(frozen=True)
class CircleHit:
    fraction: float
    point: Vec2


def inward_circle_hit(start: Vec2, end: Vec2, circle_radius: float) -> CircleHit | None:
    """First inward intersection of a plan segment with a circle."""

    dx = end.x - start.x
    dy = end.y - start.y
    a = dx * dx + dy * dy
    if a <= EPS:
        return None
    b = 2.0 * (start.x * dx + start.y * dy)
    c = start.x * start.x + start.y * start.y - circle_radius * circle_radius
    discriminant = b * b - 4.0 * a * c
    if discriminant < 0.0:
        return None
    root = math.sqrt(discriminant)
    candidates = sorted(((-b - root) / (2.0 * a), (-b + root) / (2.0 * a)))
    for fraction in candidates:
        if fraction < -EPS or fraction > 1.0 + EPS:
            continue
        fraction = max(0.0, min(1.0, fraction))
        point = Vec2(x=start.x + fraction * dx, y=start.y + fraction * dy)
        # The smaller root is the entry when starting outside. If a segment
        # starts on/inside the circle, only an inward exit is a new contact.
        if point.x * dx + point.y * dy < -EPS:
            if fraction <= 1e-8 and math.hypot(start.x, start.y) < circle_radius - EPS:
                continue
            return CircleHit(fraction=fraction, point=point)
    return None


@dataclass(frozen=True)
class WindowCrossing:
    """The drum-face result at the actual (possibly rotating) heading."""

    kind: Literal["score", "throat", "drum"]
    fraction: float
    time_s: float
    position: Vec2
    heading_deg: float
    lateral_m: float
    height_m: float


def window_crossing(
    start: Vec3,
    end: Vec3,
    *,
    start_time_s: float,
    end_time_s: float,
    heading_at: Callable[[float], float],
    start_velocity: Vec3 | None = None,
) -> WindowCrossing | None:
    """Resolve the first inward arrival at the Keep's outer face.

    ``score`` means the aperture accepts the ball at the drum face. The runtime
    separately waits for the whole ball to pass the plane before registering
    the score, as required by TDD 4.1. Vertical acceptance is checked at both
    the outer face and the back of the Throat (TDD 8.4).
    """

    dt = end_time_s - start_time_s
    if dt <= EPS:
        return None
    start_plan = Vec2(x=start.x, y=start.y)
    end_plan = Vec2(x=end.x, y=end.y)
    hit = inward_circle_hit(start_plan, end_plan, KEEP_RADIUS_M + BALL_RADIUS_M)
    if hit is None:
        return None
    elapsed = hit.fraction * dt
    if start_velocity is None:
        velocity = Vec3(
            x=(end.x - start.x) / dt,
            y=(end.y - start.y) / dt,
            z=(end.z - start.z) / dt + 0.5 * BALL_GRAVITY_MPS2 * dt,
        )
    else:
        velocity = start_velocity

    heading = heading_at(start_time_s + elapsed) % 360.0
    angle = math.radians(heading)
    normal = Vec2(x=math.sin(angle), y=math.cos(angle))
    tangent = Vec2(x=normal.y, y=-normal.x)
    normal_speed = velocity.x * normal.x + velocity.y * normal.y
    lateral = hit.point.x * tangent.x + hit.point.y * tangent.y

    def height_at(local_time_s: float) -> float:
        t = max(0.0, local_time_s)
        return start.z + velocity.z * t - 0.5 * BALL_GRAVITY_MPS2 * t * t

    height = height_at(elapsed)

    def drum_result() -> WindowCrossing:
        return WindowCrossing(
            kind="drum",
            fraction=hit.fraction,
            time_s=start_time_s + elapsed,
            position=hit.point,
            heading_deg=heading,
            lateral_m=lateral,
            height_m=height,
        )

    # A face contact that is not travelling through the open Window is still a
    # resolved drum contact, not a missed collision.
    if normal_speed >= -EPS:
        return drum_result()

    # Check the whole ball at the sill/head at the face and throat exit. Use
    # local segment time here; start_time_s is an absolute match timestamp.
    from_normal = start.x * normal.x + start.y * normal.y
    # A segment which is already at/inside the drum face at the resolved
    # heading is a contact, not a new outside-to-inside Window arrival.
    if from_normal <= KEEP_RADIUS_M + BALL_RADIUS_M:
        return drum_result()
    for depth in (0.0, THROAT_DEPTH_M):
        depth_time = (KEEP_RADIUS_M - depth - from_normal) / normal_speed
        if depth_time < -EPS:
            return drum_result()
        depth_height = height_at(depth_time)
        if (
            depth_height - BALL_RADIUS_M < WINDOW_SILL_M - EPS
            or depth_height + BALL_RADIUS_M > WINDOW_SILL_M + WINDOW_HEIGHT_M + EPS
        ):
            return drum_result()

    horizontal_speed = math.hypot(velocity.x, velocity.y)
    if horizontal_speed <= EPS:
        return drum_result()
    ux = velocity.x / horizontal_speed
    uy = velocity.y / horizontal_speed
    cos_angle = max(-1.0, min(1.0, -(ux * normal.x + uy * normal.y)))
    if cos_angle <= 0.0:
        return drum_result()
    sin_angle = math.sqrt(max(0.0, 1.0 - cos_angle * cos_angle))
    clear_width = WINDOW_WIDTH_M * cos_angle - THROAT_DEPTH_M * sin_angle
    if clear_width <= 0.0:
        return drum_result()
    throat_center = point_at_bearing(KEEP_RADIUS_M - THROAT_DEPTH_M / 2.0, heading)
    off_axis = abs(
        (hit.point.x - throat_center.x) * uy
        - (hit.point.y - throat_center.y) * ux
    )
    if off_axis + BALL_RADIUS_M <= clear_width / 2.0 + EPS:
        kind: Literal["score", "throat", "drum"] = "score"
    elif off_axis - clear_width / 2.0 < BALL_RADIUS_M:
        kind = "throat"
    else:
        kind = "drum"
    return WindowCrossing(
        kind=kind,
        fraction=hit.fraction,
        time_s=start_time_s + elapsed,
        position=hit.point,
        heading_deg=heading,
        lateral_m=lateral,
        height_m=height,
    )


def whole_ball_crossed(
    start: Vec3,
    end: Vec3,
    heading_deg: float | None = None,
) -> bool:
    """Whether the whole ball has passed the outer Window plane inward.

    With a heading, projection onto that Window normal gives the planar test.
    The radial fallback is useful for small pure-geometry callers and tests.
    """

    if heading_deg is not None:
        angle = math.radians(heading_deg)
        nx, ny = math.sin(angle), math.cos(angle)
        start_projection = start.x * nx + start.y * ny
        end_projection = end.x * nx + end.y * ny
        inner_plane = KEEP_RADIUS_M - BALL_RADIUS_M
        if start_projection <= inner_plane + EPS or end_projection > inner_plane + EPS:
            return False
        return end_projection < start_projection - EPS

    inner_radius = KEEP_RADIUS_M - BALL_RADIUS_M
    start_radius = math.hypot(start.x, start.y)
    end_radius = math.hypot(end.x, end.y)
    if start_radius <= inner_radius or end_radius > inner_radius:
        return False
    return (end.x - start.x) * end.x + (end.y - start.y) * end.y < 0.0


__all__ = [
    "CircleHit",
    "WindowCrossing",
    "angular_distance",
    "bearing_deg",
    "distance",
    "inward_circle_hit",
    "perturb_launch",
    "point_at_bearing",
    "radius",
    "shot_speed_for_distance",
    "shot_value",
    "solve_launch",
    "whole_ball_crossed",
    "window_crossing",
]
