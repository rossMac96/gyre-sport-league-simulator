"""Deterministic fixed-step match state and resolved 2v2 play.

There was no Python match runtime before this module. Sequence 2 advanced the
clock and carrier commitments only. Sequence 4 adds the authoritative movement,
ball flight, hands, possession, Window, and Spout resolver while preserving the
same value-only boundary and explicit RNG. The browser never supplies a future
state or outcome.
"""

from __future__ import annotations

import math
import random
from typing import Callable

from ..constants import (
    BALL_COR,
    BALL_GRAVITY_MPS2,
    BALL_HELD_HEIGHT_M,
    BALL_RADIUS_M,
    BALL_RELEASE_HEIGHT_M,
    CARRY_SPEED_MPS,
    CATCH_MAX_HEIGHT_M,
    CATCH_MIN_HEIGHT_M,
    CATCH_REACH_M,
    COPING_HEIGHT_M,
    KEEP_HALO_HEIGHT_M,
    KEEP_RADIUS_M,
    KEEP_ROOF_HEIGHT_M,
    OFFBALL_SPEED_MPS,
    PITCH_RADIUS_M,
    PICKUP_DELAY_S,
    PASS_EXECUTION_PITCH_DEG,
    PASS_EXECUTION_YAW_DEG,
    PASS_SPEED_MPS,
    POSSESSION_STEPS,
    SHOT_EXECUTION_PITCH_DEG,
    SHOT_EXECUTION_SPEED_FRAC,
    SHOT_EXECUTION_YAW_DEG,
    SPOUT_DECEL_MPS2,
    SPOUT_SPEED_MPS,
    SPOUT_TRANSIT_S,
    STEP_LENGTH_M,
)
from ..decisions import NoLegalActionError, RandomSource, decide_player_action
from ..models import (
    BallState,
    CarryAction,
    DecisionContext,
    HoldAction,
    KeepState,
    MatchConfig,
    MatchEvent,
    MatchEventKind,
    MatchSnapshot,
    PassAction,
    PlayerAction,
    PlayerState,
    PossessionState,
    ScoreState,
    ShotAction,
    Vec2,
    Vec3,
)
from .physics import (
    bearing_deg,
    distance,
    inward_circle_hit,
    perturb_launch,
    point_at_bearing,
    radius,
    shot_speed_for_distance,
    shot_value,
    solve_launch,
    whole_ball_crossed,
    window_crossing,
)
from .rules import clamp_player_position, occupancy_violation, possession_violation
from .state import BallRecord, KeepRecord, PlayerRecord, PossessionRecord

DecisionPolicy = Callable[[DecisionContext, PlayerState, RandomSource], PlayerAction]

_EPS = 1e-9


class MatchRuntime:
    """Own mutable match state and advance it in explicit fixed steps.

    The RNG is created from ``MatchConfig.seed`` unless an explicit ``random``
    instance is injected for a test. ``tick`` never reads a wall clock. A
    caller can therefore advance any number of ticks without changing the
    random stream or depending on WebSocket delivery timing.
    """

    def __init__(
        self,
        config: MatchConfig | None = None,
        *,
        decision_policy: DecisionPolicy = decide_player_action,
        rng: random.Random | None = None,
    ) -> None:
        self.config = config or MatchConfig()
        self.fixed_step_s = self.config.fixed_step_s
        self._rng = rng if rng is not None else random.Random(self.config.seed)
        self._decision_policy = decision_policy
        self.tick_count = 0
        self.time_s = 0.0
        self._players = self._make_players()
        initial_carrier = next(player for player in self._players if player.team_id == "home")
        self._possession: PossessionRecord | None = PossessionRecord(player_id=initial_carrier.id)
        self._keep = KeepRecord(
            heading_deg=self.config.initial_heading_deg % 360.0,
            angular_velocity_deg_s=self.config.rotation_rpm * 6.0,
        )
        carrier = self._carrier()
        assert carrier is not None  # num_players is constrained to at least one
        self._ball = BallRecord(
            position=Vec3(
                x=carrier.position.x,
                y=carrier.position.y,
                z=BALL_HELD_HEIGHT_M,
            ),
            velocity=Vec3(x=0.0, y=0.0, z=0.0),
            state="held",
            carrier_id=carrier.id,
            last_touch_player_id=carrier.id,
        )
        self._score = ScoreState()
        self._pending_events: list[MatchEvent] = []
        self._commitment_started_tick: dict[str, int] = {}
        self._foul_cooldowns: dict[str, int] = {}
        self._free_pass_pending = False

    def _make_players(self) -> list[PlayerRecord]:
        """Build a stable roster without a separate 2v2 decision path."""

        players: list[PlayerRecord] = []
        count = self.config.num_players
        pitch_radius = PITCH_RADIUS_M / 2.0
        # Each team occupies a half of the circular pitch. Angular spacing is
        # derived from num_players rather than special-casing 2v2.
        for team_id, base_angle in (("home", 0.0), ("away", 180.0)):
            for index in range(count):
                angle_deg = base_angle + (index + 0.5) * 180.0 / count
                angle = math.radians(angle_deg)
                players.append(
                    PlayerRecord(
                        id=f"{team_id}-{index + 1}",
                        team_id=team_id,
                        position=Vec2(
                            x=pitch_radius * math.sin(angle),
                            y=pitch_radius * math.cos(angle),
                        ),
                        velocity=Vec2(x=0.0, y=0.0),
                    )
                )
        return sorted(players, key=lambda item: item.id)

    def _player(self, player_id: str) -> PlayerRecord | None:
        return next((player for player in self._players if player.id == player_id), None)

    def _carrier(self) -> PlayerRecord | None:
        if self._possession is None:
            return None
        return self._player(self._possession.player_id)

    def _player_state(self, player: PlayerRecord) -> PlayerState:
        return PlayerState(
            id=player.id,
            team_id=player.team_id,
            position=player.position,
            velocity=player.velocity,
            on_pitch=player.on_pitch,
            active_action=player.active_action,
        )

    def _keep_state(self) -> KeepState:
        return KeepState(
            position=Vec2(x=0.0, y=0.0),
            heading_deg=self._keep.heading_deg,
            angular_velocity_deg_s=self._keep.angular_velocity_deg_s,
        )

    def _possession_state(self) -> PossessionState | None:
        if self._possession is None:
            return None
        return PossessionState(
            player_id=self._possession.player_id,
            seconds_remaining=self._possession.seconds_remaining,
            steps_remaining=self._possession.steps_remaining,
            seconds_elapsed=self._possession.seconds_elapsed,
            steps_taken=self._possession.steps_taken,
        )

    def _ball_state(self) -> BallState:
        return BallState(
            position=self._ball.position,
            velocity=self._ball.velocity,
            state=self._ball.state,
            carrier_id=self._ball.carrier_id,
            dead=self._ball.dead,
            visible=self._ball.visible,
            last_touch_player_id=self._ball.last_touch_player_id,
            flight_kind=self._ball.flight_kind,
        )

    def _decision_context(self, carrier: PlayerRecord) -> DecisionContext:
        player_state = self._player_state(carrier)
        teammates = tuple(
            self._player_state(player)
            for player in self._players
            if player.id != carrier.id and player.team_id == carrier.team_id
        )
        opponents = tuple(
            self._player_state(player)
            for player in self._players
            if player.team_id != carrier.team_id
        )
        return DecisionContext(
            time_s=self.time_s,
            possession=self._possession_state(),
            keep=self._keep_state(),
            teammates=teammates,
            opponents=opponents,
            active_action=carrier.active_action,
            free_pass_pending=self._free_pass_pending,
        )

    def _emit(
        self,
        kind: MatchEventKind,
        player: PlayerRecord | str,
        action: PlayerAction | None = None,
        detail: str | None = None,
        *,
        team_id: str | None = None,
        points: int | None = None,
        outcome: str | None = None,
        target_player_id: str | None = None,
        cause: str | None = None,
    ) -> None:
        record = self._player(player) if isinstance(player, str) else player
        if record is None:
            # Rosters are non-empty by configuration. This fallback keeps an
            # event total even if a future roster procedure removes a player.
            record = self._players[0]
        # Calls append in tick/resolution order; no event construction draws.
        self._pending_events.append(
            MatchEvent(
                kind=kind,
                tick=self.tick_count,
                time_s=self.time_s,
                player_id=record.id,
                action=action,
                detail=detail,
                team_id=team_id,
                points=points,
                outcome=outcome,
                target_player_id=target_player_id,
                cause=cause,
            )
        )

    def _select_carrier_action(self) -> None:
        carrier = self._carrier()
        if (
            carrier is None
            or carrier.active_action is not None
            or self._ball.state != "held"
            or self._ball.carrier_id != carrier.id
        ):
            return
        context = self._decision_context(carrier)
        try:
            action = self._decision_policy(context, self._player_state(carrier), self._rng)
        except NoLegalActionError as exc:
            self._emit("decision_unavailable", carrier, detail=str(exc))
            return
        carrier.active_action = action
        self._commitment_started_tick[carrier.id] = self.tick_count
        self._emit("action_selected", carrier, action=action)

    def _advance_commitment(self) -> None:
        """Expire duration-based holds using integer-tick elapsed time."""

        carrier = self._carrier()
        if carrier is None or not isinstance(carrier.active_action, HoldAction):
            return
        started_tick = self._commitment_started_tick.get(carrier.id, self.tick_count)
        elapsed_s = (self.tick_count - started_tick) * self.fixed_step_s
        if elapsed_s + 1e-12 >= carrier.active_action.duration_s:
            self.complete_action(carrier.id)

    def _advance_possession_clock(self) -> None:
        if self._possession is None or self._ball.state != "held":
            return
        if self._carrier() is None:
            return
        self._possession.seconds_elapsed += self.fixed_step_s
        self._possession.seconds_remaining = max(
            0.0, self._possession.seconds_remaining - self.fixed_step_s
        )

    def _offball_target(self, player: PlayerRecord) -> Vec2:
        """A small deterministic formation/marking/loose-ball target."""

        ball_plan = Vec2(x=self._ball.position.x, y=self._ball.position.y)
        if not self._ball.dead and self._ball.state in {"loose", "flight"}:
            # The intended receiver and the nearest player on each team contest
            # a live ball. Other athletes retain their formation assignment.
            chasers: set[str] = set()
            if self._ball.state == "loose" or self._ball.flight_kind == "pass":
                for team_id in ("home", "away"):
                    team = [p for p in self._players if p.team_id == team_id and p.on_pitch]
                    if team:
                        chasers.add(min(team, key=lambda p: (distance(p.position, ball_plan), p.id)).id)
                if self._ball.flight_kind == "pass" and self._ball.target_player_id is not None:
                    chasers.add(self._ball.target_player_id)
            if player.id in chasers:
                return ball_plan

        carrier = self._carrier()
        team = sorted(
            (p for p in self._players if p.team_id == player.team_id),
            key=lambda p: p.id,
        )
        if not team:
            return player.position
        # One non-carrier per team is the Ring Warden. If the first player is
        # carrying, the next one takes that role; this is roster-driven, not a
        # separate 2v2 rules path.
        warden = next((p for p in team if p.id != (carrier.id if carrier else "")), team[0])
        if player.id == warden.id:
            if carrier is not None and carrier.team_id != player.team_id:
                bearing = bearing_deg(carrier.position) or self._keep.heading_deg
            else:
                bearing = self._keep.heading_deg
            return point_at_bearing(2.2, bearing)

        slot = max(0, team.index(player) - 1)
        slot_radius = 6.5 + (slot % 3) * 2.5
        team_offset = 0.0 if player.team_id == "home" else 180.0
        bearing = self._keep.heading_deg + 180.0 + team_offset + (slot - 0.5) * 40.0
        return point_at_bearing(slot_radius, bearing)

    def _report_foul(self, player: PlayerRecord, outcome: str, detail: str) -> None:
        previous = self._foul_cooldowns.get(player.id, -1000)
        if self.tick_count - previous < 50:
            return
        self._foul_cooldowns[player.id] = self.tick_count
        self._emit("foul", player, outcome=outcome, detail=detail, cause=outcome, team_id=player.team_id)

    def _move_player(
        self,
        player: PlayerRecord,
        target: Vec2,
        speed: float,
    ) -> tuple[float, str | None]:
        """Integrate one resolved movement step and enforce player zones."""

        dx = target.x - player.position.x
        dy = target.y - player.position.y
        length = math.hypot(dx, dy)
        if length <= 0.04 or speed <= 0.0:
            player.velocity = Vec2(x=0.0, y=0.0)
            return 0.0, None
        step = min(length, speed * self.fixed_step_s)
        candidate = Vec2(
            x=player.position.x + dx / length * step,
            y=player.position.y + dy / length * step,
        )
        candidate = clamp_player_position(candidate)
        others = [
            (other.id, other.team_id, other.position)
            for other in self._players
            if other.id != player.id and other.on_pitch
        ]
        violation = occupancy_violation(
            player.team_id,
            candidate,
            others,
            current_position=player.position,
        )
        if violation is not None:
            player.velocity = Vec2(x=0.0, y=0.0)
            self._report_foul(player, "crowding", violation)
            return 0.0, violation
        old = player.position
        player.position = candidate
        player.velocity = Vec2(
            x=(candidate.x - old.x) / self.fixed_step_s,
            y=(candidate.y - old.y) / self.fixed_step_s,
        )
        return distance(old, candidate), None

    def _advance_players(self) -> None:
        carrier = self._carrier()
        carrier_moved = 0.0
        for player in self._players:
            if not player.on_pitch:
                player.velocity = Vec2(x=0.0, y=0.0)
                continue
            if carrier is not None and player.id == carrier.id:
                if isinstance(player.active_action, CarryAction):
                    target = player.active_action.target
                    speed = CARRY_SPEED_MPS
                else:
                    target = player.position
                    speed = 0.0
            else:
                target = self._offball_target(player)
                speed = OFFBALL_SPEED_MPS
            moved, violation = self._move_player(player, target, speed)
            if carrier is not None and player.id == carrier.id:
                carrier_moved = moved
                if violation is not None and isinstance(player.active_action, CarryAction):
                    # A blocked carry is interrupted, not retried forever with
                    # the same commitment.
                    self.interrupt_action(player.id, f"carry blocked by {violation}")

        carrier = self._carrier()
        if carrier is None or self._possession is None or self._ball.state != "held":
            return
        if carrier_moved > 0.0:
            self._possession.step_distance += carrier_moved
            while self._possession.step_distance + 1e-12 >= STEP_LENGTH_M:
                if self._possession.steps_taken >= POSSESSION_STEPS:
                    self._report_foul(carrier, "steps", "possession steps limit")
                    self._turnover(carrier, "steps")
                    return
                self._possession.steps_taken += 1
                self._possession.steps_remaining = max(
                    0.0, POSSESSION_STEPS - self._possession.steps_taken
                )
                self._possession.step_distance -= STEP_LENGTH_M
        if (
            isinstance(carrier.active_action, CarryAction)
            and distance(carrier.position, carrier.active_action.target) <= 0.04
        ):
            self.complete_action(carrier.id)

    def _release_action(self, carrier: PlayerRecord) -> None:
        action = carrier.active_action
        if not isinstance(action, (PassAction, ShotAction)) or self._possession is None:
            return
        if self._possession.seconds_remaining <= 0.0:
            # A pass/shot selected just before the clock expired still resolves
            # as a seconds violation; do not silently turn it into a loose ball
            # without the foul event used by the hold/carry path.
            self._report_foul(carrier, "seconds", "possession seconds limit")
            self._turnover(carrier, "seconds")
            return
        start = Vec3(
            x=carrier.position.x,
            y=carrier.position.y,
            z=BALL_RELEASE_HEIGHT_M,
        )
        if isinstance(action, PassAction):
            receiver = self._player(action.target_player_id)
            if (
                receiver is None
                or not receiver.on_pitch
                or receiver.team_id != carrier.team_id
                or receiver.id == carrier.id
            ):
                self.interrupt_action(carrier.id, "receiver unavailable")
                self._turnover(carrier, "incomplete")
                return
            flight_time = max(distance(carrier.position, receiver.position) / PASS_SPEED_MPS, 0.05)
            target = Vec2(
                x=receiver.position.x + receiver.velocity.x * flight_time * 0.6,
                y=receiver.position.y + receiver.velocity.y * flight_time * 0.6,
            )
            velocity = solve_launch(start, target, BALL_RELEASE_HEIGHT_M, PASS_SPEED_MPS)
            velocity = perturb_launch(
                velocity,
                yaw_rad=math.radians((self._rng.random() * 2.0 - 1.0) * PASS_EXECUTION_YAW_DEG),
                pitch_rad=math.radians((self._rng.random() * 2.0 - 1.0) * PASS_EXECUTION_PITCH_DEG),
            )
            self._ball = BallRecord(
                position=start,
                velocity=velocity,
                state="flight",
                carrier_id=None,
                last_touch_player_id=carrier.id,
                flight_kind="pass",
                action=action,
                thrower_id=carrier.id,
                target_player_id=receiver.id,
            )
            self._possession = None
            self.complete_action(carrier.id)
            self._emit(
                "pass",
                carrier,
                action=action,
                outcome="released",
                target_player_id=receiver.id,
                team_id=carrier.team_id,
            )
            return

        # A shot is aimed with a small deterministic lead for the rotating
        # Window. The actual crossing still uses the heading at impact.
        release_radius = radius(carrier.position)
        points = shot_value(release_radius)
        speed = shot_speed_for_distance(distance(carrier.position, Vec2(x=0.0, y=0.0)))
        target = action.target
        target_bearing = bearing_deg(target) or self._keep.heading_deg
        target_radius = max(radius(target), KEEP_RADIUS_M)
        for _ in range(2):
            flight_time = max(distance(carrier.position, target) / speed, 0.05)
            predicted_heading = (
                target_bearing + self._keep.angular_velocity_deg_s * flight_time
            ) % 360.0
            target = point_at_bearing(target_radius, predicted_heading)
        velocity = solve_launch(start, target, BALL_RELEASE_HEIGHT_M - 0.2, speed)
        velocity = perturb_launch(
            velocity,
            yaw_rad=math.radians((self._rng.random() * 2.0 - 1.0) * SHOT_EXECUTION_YAW_DEG),
            pitch_rad=math.radians((self._rng.random() * 2.0 - 1.0) * SHOT_EXECUTION_PITCH_DEG),
            speed_fraction=(self._rng.random() * 2.0 - 1.0) * SHOT_EXECUTION_SPEED_FRAC,
        )
        self._ball = BallRecord(
            position=start,
            velocity=velocity,
            state="flight",
            carrier_id=None,
            last_touch_player_id=carrier.id,
            flight_kind="shot",
            action=action,
            thrower_id=carrier.id,
            shot_team_id=carrier.team_id,
            shot_points=points,
            release_radius_m=release_radius,
        )
        self._possession = None
        self.complete_action(carrier.id)
        self._emit(
            "shot",
            carrier,
            action=action,
            outcome="released",
            points=points,
            team_id=carrier.team_id,
            detail=f"{points}-point shot",
        )

    def _advance_held_ball(self) -> None:
        carrier = self._carrier()
        if carrier is None or self._ball.carrier_id != carrier.id:
            return
        self._ball.position = Vec3(
            x=carrier.position.x,
            y=carrier.position.y,
            z=BALL_HELD_HEIGHT_M,
        )
        self._ball.velocity = Vec3(x=carrier.velocity.x, y=carrier.velocity.y, z=0.0)

    def _contact_candidate(
        self,
        start: Vec3,
        end: Vec3,
        start_velocity: Vec3,
    ) -> tuple[float, PlayerRecord] | None:
        dx = end.x - start.x
        dy = end.y - start.y
        length_squared = dx * dx + dy * dy
        if length_squared <= _EPS:
            return None
        dt = self.fixed_step_s
        candidates: list[tuple[float, int, str, PlayerRecord]] = []
        for player in self._players:
            if not player.on_pitch or self._ball.dead:
                continue
            if self._ball.flight_kind == "shot":
                thrower = self._player(self._ball.thrower_id or "")
                if thrower is not None and player.team_id == thrower.team_id:
                    continue
            elif self._ball.flight_kind == "pass" and player.id == self._ball.thrower_id:
                continue
            elif self._ball.flight_kind == "loose" and player.id == self._ball.last_touch_player_id:
                if self._ball.flight_time_s < 0.20:
                    continue
            fraction = max(
                0.0,
                min(
                    1.0,
                    ((player.position.x - start.x) * dx + (player.position.y - start.y) * dy)
                    / length_squared,
                ),
            )
            closest = Vec2(x=start.x + fraction * dx, y=start.y + fraction * dy)
            if distance(player.position, closest) > CATCH_REACH_M:
                continue
            elapsed = fraction * dt
            height = (
                start.z
                + start_velocity.z * elapsed
                - 0.5 * BALL_GRAVITY_MPS2 * elapsed * elapsed
            )
            if not CATCH_MIN_HEIGHT_M <= height <= CATCH_MAX_HEIGHT_M:
                continue
            intended = self._ball.flight_kind == "pass" and player.id == self._ball.target_player_id
            candidates.append((fraction, 0 if intended else 1, player.id, player))
        if not candidates:
            return None
        fraction, _, _, player = min(candidates, key=lambda item: (item[0], item[1], item[2]))
        return fraction, player

    def _report_incomplete_pass(self) -> None:
        """Emit one turnover when a pass becomes a live loose ball."""

        if self._ball.flight_kind != "pass" or self._ball.thrower_id is None:
            return
        thrower = self._player(self._ball.thrower_id)
        if thrower is None:
            return
        self._emit(
            "turnover",
            thrower,
            action=self._ball.action,
            outcome="incomplete",
            cause="incomplete",
            team_id=thrower.team_id,
            detail="pass became loose",
        )
        # The pass is over; a later recovery is not another interception or a
        # second incomplete-pass event.
        self._ball.thrower_id = None
        self._ball.target_player_id = None

    def _catch_ball(self, player: PlayerRecord, outcome: str) -> None:
        old_ball = self._ball
        thrower = self._player(old_ball.thrower_id or "")
        old_team = thrower.team_id if thrower is not None else None
        action = old_ball.action
        target = old_ball.target_player_id
        self._ball = BallRecord(
            position=Vec3(x=player.position.x, y=player.position.y, z=BALL_HELD_HEIGHT_M),
            velocity=Vec3(x=0.0, y=0.0, z=0.0),
            state="held",
            carrier_id=player.id,
            last_touch_player_id=player.id,
        )
        self._possession = PossessionRecord(player_id=player.id)
        self._free_pass_pending = False
        if player.active_action is not None:
            self.interrupt_action(player.id, "ball recovered")
        self._emit(
            "catch",
            player,
            action=action,
            outcome=outcome,
            target_player_id=target,
            team_id=player.team_id,
        )
        if outcome == "intercept" and thrower is not None:
            self._emit(
                "turnover",
                thrower,
                action=action,
                outcome="intercept",
                cause="intercept",
                team_id=old_team,
                detail=f"intercepted by {player.id}",
            )
        self._emit("possession", player, outcome="caught", team_id=player.team_id)

    def _block_shot(self, player: PlayerRecord, at: Vec3) -> None:
        old_ball = self._ball
        original_thrower = self._player(old_ball.thrower_id or "")
        action = old_ball.action
        if original_thrower is not None and not old_ball.shot_reported:
            self._emit(
                "shot_miss",
                original_thrower,
                action=action,
                outcome="blocked",
                detail=f"blocked by {player.id}",
                team_id=original_thrower.team_id,
            )
            old_ball.shot_reported = True
        # A deliberate palm is a new propulsion: a subsequent Window score is
        # for the blocker's team and is worth one point (TDD 4.4).
        normal_length = math.hypot(at.x - player.position.x, at.y - player.position.y)
        if normal_length <= _EPS:
            normal_length = max(radius(Vec2(x=at.x, y=at.y)), _EPS)
            nx, ny = at.x / normal_length, at.y / normal_length
        else:
            nx = (at.x - player.position.x) / normal_length
            ny = (at.y - player.position.y) / normal_length
        vx, vy, vz = old_ball.velocity.x, old_ball.velocity.y, old_ball.velocity.z
        dot = vx * nx + vy * ny
        if dot < 0.0:
            vx -= 2.0 * dot * nx
            vy -= 2.0 * dot * ny
        self._ball = BallRecord(
            position=at,
            velocity=Vec3(x=vx * BALL_COR, y=vy * BALL_COR, z=max(0.5, abs(vz) * 0.4)),
            state="flight",
            last_touch_player_id=player.id,
            flight_kind="loose",
            action=action,
            thrower_id=player.id,
            shot_team_id=player.team_id,
            shot_points=1,
            release_radius_m=radius(player.position),
        )
        self._possession = None

    def _reflect_at(self, point: Vec2, velocity: Vec3) -> Vec3:
        r = max(radius(point), _EPS)
        nx, ny = point.x / r, point.y / r
        dot = velocity.x * nx + velocity.y * ny
        if dot < 0.0:
            velocity = Vec3(
                x=(velocity.x - (1.0 + BALL_COR) * dot * nx) * 0.82,
                y=(velocity.y - (1.0 + BALL_COR) * dot * ny) * 0.82,
                z=abs(velocity.z) * 0.35,
            )
        return velocity

    def _miss_flight(self, point: Vec2, outcome: str) -> None:
        old_ball = self._ball
        thrower = self._player(old_ball.thrower_id or "")
        if old_ball.shot_team_id is not None and not old_ball.shot_reported:
            self._emit(
                "shot_miss",
                thrower or old_ball.last_touch_player_id or self._players[0].id,
                action=old_ball.action,
                outcome=outcome,
                team_id=old_ball.shot_team_id,
                detail=outcome,
            )
            old_ball.shot_reported = True
        at = Vec3(x=point.x, y=point.y, z=old_ball.position.z)
        velocity = self._reflect_at(point, old_ball.velocity)
        self._ball = BallRecord(
            position=at,
            velocity=velocity,
            state="flight",
            last_touch_player_id=old_ball.last_touch_player_id,
            flight_kind="loose",
            pickup_delay_s=0.08,
        )
        self._possession = None
        self._emit(
            "ball_loose",
            thrower or old_ball.last_touch_player_id or self._players[0].id,
            outcome="loose",
            team_id=thrower.team_id if thrower is not None else None,
        )

    def _register_score(self) -> None:
        old_ball = self._ball
        team_id = old_ball.shot_team_id
        if team_id is None:
            last_touch = self._player(old_ball.last_touch_player_id or "")
            team_id = last_touch.team_id if last_touch is not None else "home"
        points = old_ball.shot_points or 1
        scorer = self._player(old_ball.thrower_id or "") or self._player(
            old_ball.last_touch_player_id or ""
        ) or self._players[0]
        self._score = self._score.model_copy(
            update={team_id: getattr(self._score, team_id) + points}
        )
        self._emit(
            "score",
            scorer,
            action=old_ball.action,
            outcome="score",
            team_id=team_id,
            points=points,
            detail=f"{points} point{'s' if points != 1 else ''}",
        )
        self._ball.score_pending = False
        self._ball.dead = True
        self._ball.visible = False
        # Transit starts at Window entry, not after the score event. The entry
        # resolver initializes this countdown; registering a score must not
        # extend the dead-ball interval.
        self._possession = None

    def _eject_spout(self, *, restart: bool = False) -> None:
        old_ball = self._ball
        heading = (self._keep.heading_deg + 180.0) % 360.0
        lip = point_at_bearing(KEEP_RADIUS_M + 0.4, heading)
        angle = math.radians(heading)
        player = self._player(old_ball.last_touch_player_id or "") or self._players[0]
        self._ball = BallRecord(
            position=Vec3(x=lip.x, y=lip.y, z=BALL_RADIUS_M),
            velocity=Vec3(
                x=math.sin(angle) * SPOUT_SPEED_MPS,
                y=math.cos(angle) * SPOUT_SPEED_MPS,
                z=0.0,
            ),
            state="loose",
            last_touch_player_id=old_ball.last_touch_player_id,
            pickup_delay_s=PICKUP_DELAY_S,
            rolling_decel_mps2=SPOUT_DECEL_MPS2,
        )
        self._possession = None
        self._emit(
            "spout",
            player,
            outcome="restart" if restart else "ejected",
            detail=f"live at Spout bearing {heading:.1f} degrees",
        )

    def _advance_dead_ball(self) -> None:
        dt = self.fixed_step_s
        start = self._ball.position
        velocity = self._ball.velocity
        end = Vec3(
            x=start.x + velocity.x * dt,
            y=start.y + velocity.y * dt,
            z=start.z + velocity.z * dt - 0.5 * BALL_GRAVITY_MPS2 * dt * dt,
        )
        end_velocity = Vec3(
            x=velocity.x,
            y=velocity.y,
            z=velocity.z - BALL_GRAVITY_MPS2 * dt,
        )
        # While the whole-ball sensor is pending, integrate the resolved
        # trajectory. Once the score is registered the ball is an abstract dead
        # ball inside the Keep: it is invisible and must not become a live
        # trajectory through the floor or pitch before the Spout restart.
        if self._ball.score_pending:
            self._ball.position = end
            self._ball.velocity = end_velocity
            if whole_ball_crossed(start, end, self._ball.entry_heading_deg):
                self._register_score()
        # The countdown belongs to the dead ball from Window entry through the
        # Spout lip. It is not restarted by _register_score().
        self._ball.transit_remaining_s = max(0.0, self._ball.transit_remaining_s - dt)
        if self._ball.transit_remaining_s <= 0.0:
            if self._ball.score_pending:
                # The aperture accepted a trajectory, but law 4.1 still requires
                # the whole-ball plane crossing. Never turn a sensor-only hit
                # into a score merely because the transit timer expired.
                thrower = self._player(self._ball.thrower_id or "")
                self._emit(
                    "shot_miss",
                    thrower or self._ball.last_touch_player_id or self._players[0].id,
                    action=self._ball.action,
                    outcome="transit_incomplete",
                    team_id=self._ball.shot_team_id,
                )
                self._ball.score_pending = False
            self._eject_spout()

    def _advance_flight(self) -> None:
        dt = self.fixed_step_s
        start = self._ball.position
        start_velocity = self._ball.velocity
        start_time = self.time_s - dt
        end = Vec3(
            x=start.x + start_velocity.x * dt,
            y=start.y + start_velocity.y * dt,
            z=start.z + start_velocity.z * dt - 0.5 * BALL_GRAVITY_MPS2 * dt * dt,
        )
        end_velocity = Vec3(
            x=start_velocity.x,
            y=start_velocity.y,
            z=start_velocity.z - BALL_GRAVITY_MPS2 * dt,
        )
        self._ball.flight_time_s += dt
        self._ball.pickup_delay_s = max(0.0, self._ball.pickup_delay_s - dt)
        self._ball.position = end
        self._ball.velocity = end_velocity

        contact = self._contact_candidate(start, end, start_velocity)
        crossing = None
        if self._ball.shot_team_id is not None:
            crossing = window_crossing(
                start,
                end,
                start_time_s=start_time,
                end_time_s=self.time_s,
                heading_at=self._heading_at,
                start_velocity=start_velocity,
            )
        if contact is not None and (crossing is None or contact[0] < crossing.fraction):
            fraction, player = contact
            elapsed = fraction * dt
            at = Vec3(
                x=start.x + (end.x - start.x) * fraction,
                y=start.y + (end.y - start.y) * fraction,
                z=start.z
                + start_velocity.z * elapsed
                - 0.5 * BALL_GRAVITY_MPS2 * elapsed * elapsed,
            )
            self._ball.position = at
            if self._ball.flight_kind == "pass":
                thrower = self._player(self._ball.thrower_id or "")
                outcome = (
                    "complete"
                    if thrower is not None and player.team_id == thrower.team_id
                    else "intercept"
                )
                self._catch_ball(player, outcome)
            elif self._ball.flight_kind == "shot":
                self._block_shot(player, at)
            else:
                self._catch_ball(player, "recovery")
            return

        if crossing is not None:
            elapsed = crossing.fraction * dt
            at = Vec3(
                x=start.x + (end.x - start.x) * crossing.fraction,
                y=start.y + (end.y - start.y) * crossing.fraction,
                z=start.z
                + start_velocity.z * elapsed
                - 0.5 * BALL_GRAVITY_MPS2 * elapsed * elapsed,
            )
            self._ball.position = at
            if crossing.kind == "score":
                # The aperture accepted the ball, but law 4.1 registers the
                # score only when the whole ball has crossed the plane.
                self._ball.dead = True
                self._ball.visible = False
                self._ball.score_pending = True
                self._ball.entry_heading_deg = crossing.heading_deg
                self._ball.entry_time_s = crossing.time_s
                self._ball.transit_remaining_s = SPOUT_TRANSIT_S
                self._ball.velocity = Vec3(
                    x=start_velocity.x,
                    y=start_velocity.y,
                    z=start_velocity.z - BALL_GRAVITY_MPS2 * elapsed,
                )
                self._possession = None
            else:
                self._miss_flight(crossing.position, "rim" if crossing.kind == "throat" else "miss_wide")
            return

        # A pass or loose ball still collides with the solid drum even though
        # only shots use the scoring aperture resolver.
        plan_start = Vec2(x=start.x, y=start.y)
        plan_end = Vec2(x=end.x, y=end.y)
        drum_hit = inward_circle_hit(plan_start, plan_end, KEEP_RADIUS_M + BALL_RADIUS_M)
        if drum_hit is not None and end.z <= KEEP_HALO_HEIGHT_M + BALL_RADIUS_M:
            self._report_incomplete_pass()
            point = drum_hit.point
            self._ball.position = Vec3(x=point.x, y=point.y, z=end.z)
            self._ball.velocity = self._reflect_at(point, end_velocity)
            self._ball.state = "flight"
            self._ball.flight_kind = "loose"
            self._ball.pickup_delay_s = 0.08
            return

        # Floor contact resolves a miss/incomplete pass into a live loose ball.
        if end.z <= BALL_RADIUS_M:
            self._report_incomplete_pass()
            if self._ball.shot_team_id is not None and not self._ball.shot_reported:
                thrower = self._player(self._ball.thrower_id or "")
                self._emit(
                    "shot_miss",
                    thrower or self._players[0],
                    action=self._ball.action,
                    outcome="miss_short",
                    team_id=self._ball.shot_team_id,
                )
                self._ball.shot_reported = True
            self._ball.position = Vec3(x=end.x, y=end.y, z=BALL_RADIUS_M)
            self._ball.velocity = Vec3(x=end_velocity.x * 0.72, y=end_velocity.y * 0.72, z=0.0)
            self._ball.state = "loose"
            self._ball.flight_kind = None
            self._ball.action = None
            self._ball.thrower_id = None
            self._ball.target_player_id = None
            self._ball.shot_team_id = None
            self._ball.shot_points = None
            self._ball.pickup_delay_s = PICKUP_DELAY_S
            self._emit("ball_loose", self._ball.last_touch_player_id or self._players[0].id, outcome="floor")
            return

        # The padded coping keeps low balls in play; a ball over it is a
        # resolved coping-out restart rather than an invisible out-of-bounds state.
        end_radius = math.hypot(end.x, end.y)
        if end_radius > PITCH_RADIUS_M - BALL_RADIUS_M:
            outward = end.x * end_velocity.x + end.y * end_velocity.y > 0.0
            if outward and end.z - BALL_RADIUS_M > COPING_HEIGHT_M:
                player = self._player(self._ball.last_touch_player_id or "") or self._players[0]
                self._emit(
                    "turnover",
                    player,
                    outcome="coping_out",
                    cause="coping_out",
                    team_id=player.team_id,
                )
                self._eject_spout(restart=True)
                return
            if outward:
                point = Vec2(x=end.x / end_radius * (PITCH_RADIUS_M - BALL_RADIUS_M), y=end.y / end_radius * (PITCH_RADIUS_M - BALL_RADIUS_M))
                self._ball.position = Vec3(x=point.x, y=point.y, z=end.z)
                self._ball.velocity = self._reflect_at(point, end_velocity)
                self._ball.state = "loose"
                self._ball.flight_kind = None
                self._ball.shot_team_id = None

        # Roof contact is a non-scoring solid surface. Keep the ball physical
        # rather than allowing it to disappear through the top of the Keep.
        if (
            math.hypot(end.x, end.y) <= KEEP_RADIUS_M + BALL_RADIUS_M
            and end.z >= KEEP_ROOF_HEIGHT_M + BALL_RADIUS_M
            and end_velocity.z < 0.0
        ):
            self._ball.position = Vec3(x=end.x, y=end.y, z=KEEP_ROOF_HEIGHT_M + BALL_RADIUS_M)
            self._ball.velocity = Vec3(x=end_velocity.x, y=end_velocity.y, z=abs(end_velocity.z) * BALL_COR)

    def _advance_loose(self) -> None:
        dt = self.fixed_step_s
        self._ball.pickup_delay_s = max(0.0, self._ball.pickup_delay_s - dt)
        speed = math.hypot(self._ball.velocity.x, self._ball.velocity.y)
        if speed > _EPS:
            new_speed = max(0.0, speed - self._ball.rolling_decel_mps2 * dt)
            scale = new_speed / speed
            self._ball.velocity = Vec3(
                x=self._ball.velocity.x * scale,
                y=self._ball.velocity.y * scale,
                z=0.0,
            )
        self._ball.position = Vec3(
            x=self._ball.position.x + self._ball.velocity.x * dt,
            y=self._ball.position.y + self._ball.velocity.y * dt,
            z=BALL_RADIUS_M,
        )
        self._ball.velocity = Vec3(x=self._ball.velocity.x, y=self._ball.velocity.y, z=0.0)
        r = math.hypot(self._ball.position.x, self._ball.position.y)
        if r > PITCH_RADIUS_M - BALL_RADIUS_M:
            point = Vec2(
                x=self._ball.position.x / r * (PITCH_RADIUS_M - BALL_RADIUS_M),
                y=self._ball.position.y / r * (PITCH_RADIUS_M - BALL_RADIUS_M),
            )
            self._ball.position = Vec3(x=point.x, y=point.y, z=BALL_RADIUS_M)
            self._ball.velocity = self._reflect_at(point, self._ball.velocity)
        elif r < KEEP_RADIUS_M + BALL_RADIUS_M:
            point = Vec2(x=self._ball.position.x, y=self._ball.position.y)
            if radius(point) <= _EPS:
                point = Vec2(x=KEEP_RADIUS_M + BALL_RADIUS_M, y=0.0)
            self._ball.position = Vec3(
                x=point.x / max(radius(point), _EPS) * (KEEP_RADIUS_M + BALL_RADIUS_M),
                y=point.y / max(radius(point), _EPS) * (KEEP_RADIUS_M + BALL_RADIUS_M),
                z=BALL_RADIUS_M,
            )
            self._ball.velocity = self._reflect_at(point, self._ball.velocity)

        if self._ball.pickup_delay_s <= 0.0:
            candidates = [
                player
                for player in self._players
                if player.on_pitch
                and distance(player.position, Vec2(x=self._ball.position.x, y=self._ball.position.y)) <= CATCH_REACH_M
            ]
            if candidates:
                player = min(candidates, key=lambda p: (distance(p.position, Vec2(x=self._ball.position.x, y=self._ball.position.y)), p.id))
                self._catch_ball(player, "recovery")

    def _heading_at(self, time_s: float) -> float:
        return (self.config.initial_heading_deg + self._keep.angular_velocity_deg_s * time_s) % 360.0

    def _turnover(self, player: PlayerRecord, cause: str) -> None:
        """Resolve a possession violation/interruption into a live loose ball."""

        action = player.active_action
        if action is not None:
            self.interrupt_action(player.id, cause)
        if self._possession is not None and self._possession.player_id == player.id:
            self._possession = None
        self._ball = BallRecord(
            position=Vec3(x=player.position.x, y=player.position.y, z=BALL_RADIUS_M),
            velocity=Vec3(x=0.0, y=0.0, z=0.0),
            state="loose",
            last_touch_player_id=player.id,
            pickup_delay_s=PICKUP_DELAY_S,
        )
        self._free_pass_pending = False
        self._emit(
            "turnover",
            player,
            action=action,
            outcome=cause,
            cause=cause,
            team_id=player.team_id,
            detail=cause,
        )

    def _check_possession_limit(self) -> None:
        if self._possession is None:
            return
        carrier = self._carrier()
        if carrier is None:
            return
        violation = possession_violation(
            self._possession.seconds_elapsed,
            self._possession.steps_taken,
        )
        if violation is not None:
            self._report_foul(carrier, violation, f"possession {violation} limit")
            self._turnover(carrier, violation)

    def tick(self) -> None:
        """Resolve exactly one simulation step, with no wall-clock input."""

        self.tick_count += 1
        # Derive time and heading from the integer tick, avoiding accumulated
        # floating-point drift and making batching irrelevant.
        self.time_s = self.tick_count * self.fixed_step_s
        self._keep.heading_deg = self._heading_at(self.time_s)

        self._advance_commitment()
        self._advance_possession_clock()
        self._advance_players()
        self._check_possession_limit()

        carrier = self._carrier()
        if (
            carrier is not None
            and self._ball.state == "held"
            and isinstance(carrier.active_action, (PassAction, ShotAction))
        ):
            self._release_action(carrier)
        elif self._ball.dead:
            self._advance_dead_ball()
        elif self._ball.state == "held":
            self._advance_held_ball()
        elif self._ball.state == "flight":
            self._advance_flight()
        else:
            self._advance_loose()

        # Do not call the decision policy while a commitment is active. A
        # release/catch/turnover may have cleared the carrier slot this tick.
        self._select_carrier_action()

    def step(self) -> None:
        """Alias for callers that use step/tick terminology."""

        self.tick()

    def advance_ticks(self, count: int) -> MatchSnapshot:
        """Advance ``count`` steps and take one snapshot of their events."""

        if count < 0:
            raise ValueError("count must be non-negative")
        for _ in range(count):
            self.tick()
        return self.take_snapshot()

    def snapshot(self) -> MatchSnapshot:
        """Return resolved values without advancing or drawing randomness."""

        carrier = self._carrier()
        return MatchSnapshot(
            tick=self.tick_count,
            time_s=self.time_s,
            players=tuple(self._player_state(player) for player in self._players),
            ball=self._ball_state(),
            keep=self._keep_state(),
            score=self._score,
            possession=self._possession_state() if carrier is not None else None,
            events=tuple(self._pending_events),
        )

    def take_snapshot(self) -> MatchSnapshot:
        """Take a snapshot and drain newly resolved events in stable order."""

        snapshot = self.snapshot()
        self._pending_events.clear()
        return snapshot

    def complete_action(self, player_id: str) -> bool:
        """Clear a completed commitment and emit its resolved completion event."""

        player = self._player(player_id)
        if player is None or player.active_action is None:
            return False
        action = player.active_action
        player.active_action = None
        self._commitment_started_tick.pop(player_id, None)
        self._emit("action_completed", player, action=action)
        return True

    def interrupt_action(self, player_id: str, reason: str) -> bool:
        """Clear a rule-interrupted commitment without selecting a replacement."""

        player = self._player(player_id)
        if player is None or player.active_action is None:
            return False
        action = player.active_action
        player.active_action = None
        self._commitment_started_tick.pop(player_id, None)
        self._emit("action_interrupted", player, action=action, detail=reason)
        return True

    @property
    def pending_events(self) -> tuple[MatchEvent, ...]:
        return tuple(self._pending_events)


__all__ = ["DecisionPolicy", "MatchRuntime"]
