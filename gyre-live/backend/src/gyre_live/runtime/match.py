"""Deterministic fixed-step match state and carrier commitment runtime.

There was no Python match runtime before this module. Sequence 2 advances the
simulation clock and Keep, selects a carrier action only when its commitment
slot is empty, and exposes resolved value snapshots. It deliberately does not
execute movement, ball flight, possession rules, or scoring yet: those are
sequence 4 work. In particular, selecting a pass or shot does not claim that
the pass arrived or that a shot scored.
"""

from __future__ import annotations

import math
import random
from typing import Callable

from ..constants import BALL_HELD_HEIGHT_M, PITCH_RADIUS_M
from ..decisions import NoLegalActionError, RandomSource, decide_player_action
from ..models import (
    BallState,
    DecisionContext,
    HoldAction,
    KeepState,
    MatchConfig,
    MatchEvent,
    MatchEventKind,
    MatchSnapshot,
    PlayerAction,
    PlayerState,
    PossessionState,
    ScoreState,
    Vec2,
    Vec3,
)
from .state import BallRecord, KeepRecord, PlayerRecord, PossessionRecord

DecisionPolicy = Callable[[DecisionContext, PlayerState, RandomSource], PlayerAction]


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
        self._possession = PossessionRecord(player_id=initial_carrier.id)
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
        )
        self._score = ScoreState()
        self._pending_events: list[MatchEvent] = []
        self._commitment_started_tick: dict[str, int] = {}

    def _make_players(self) -> list[PlayerRecord]:
        """Build a stable roster without a separate 2v2 decision path."""

        players: list[PlayerRecord] = []
        count = self.config.num_players
        radius = PITCH_RADIUS_M / 2.0
        # Each team occupies a half of the circular pitch. The angular
        # spacing is derived from num_players, rather than special-casing 2v2.
        for team_id, base_angle in (("home", 0.0), ("away", 180.0)):
            for index in range(count):
                angle_deg = base_angle + (index + 0.5) * 180.0 / count
                angle = math.radians(angle_deg)
                players.append(
                    PlayerRecord(
                        id=f"{team_id}-{index + 1}",
                        team_id=team_id,
                        position=Vec2(
                            x=radius * math.sin(angle),
                            y=radius * math.cos(angle),
                        ),
                        velocity=Vec2(x=0.0, y=0.0),
                    )
                )
        return sorted(players, key=lambda item: item.id)

    def _carrier(self) -> PlayerRecord | None:
        return next(
            (player for player in self._players if player.id == self._possession.player_id),
            None,
        )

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

    def _possession_state(self) -> PossessionState:
        return PossessionState(
            player_id=self._possession.player_id,
            seconds_remaining=self._possession.seconds_remaining,
            steps_remaining=self._possession.steps_remaining,
        )

    def _ball_state(self) -> BallState:
        return BallState(
            position=self._ball.position,
            velocity=self._ball.velocity,
            state=self._ball.state,
            carrier_id=self._ball.carrier_id,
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
        )

    def _emit(
        self,
        kind: MatchEventKind,
        player: PlayerRecord,
        action: PlayerAction | None = None,
        detail: str | None = None,
    ) -> None:
        # Keeping event construction here makes ordering explicit: calls append
        # in tick order.
        self._pending_events.append(
            MatchEvent(
                kind=kind,
                tick=self.tick_count,
                time_s=self.time_s,
                player_id=player.id,
                action=action,
                detail=detail,
            )
        )

    def _select_carrier_action(self) -> None:
        carrier = self._carrier()
        if carrier is None or carrier.active_action is not None:
            return
        context = self._decision_context(carrier)
        try:
            action = self._decision_policy(context, self._player_state(carrier), self._rng)
        except NoLegalActionError as exc:
            # A future rules layer can interrupt possession instead. Until
            # then, report the unresolved decision without crashing the socket.
            self._emit("decision_unavailable", carrier, detail=str(exc))
            return
        carrier.active_action = action
        self._commitment_started_tick[carrier.id] = self.tick_count
        self._emit("action_selected", carrier, action=action)

    def _advance_commitment(self) -> None:
        """Expire duration-based holds using integer-tick elapsed time.

        Carry arrival, pass/catch, and shot resolution remain sequence 4 work.
        """

        carrier = self._carrier()
        if carrier is None or not isinstance(carrier.active_action, HoldAction):
            return
        started_tick = self._commitment_started_tick.get(carrier.id, self.tick_count)
        elapsed_s = (self.tick_count - started_tick) * self.fixed_step_s
        if elapsed_s + 1e-12 >= carrier.active_action.duration_s:
            self.complete_action(carrier.id)

    def tick(self) -> None:
        """Resolve exactly one simulation step, with no wall-clock input."""

        self.tick_count += 1
        # Derive time and heading from the integer tick, avoiding accumulated
        # floating-point drift and making batching irrelevant.
        self.time_s = self.tick_count * self.fixed_step_s
        self._keep.heading_deg = (
            self.config.initial_heading_deg
            + self._keep.angular_velocity_deg_s * self.time_s
        ) % 360.0

        self._advance_commitment()
        carrier = self._carrier()
        if carrier is not None and self._ball.state == "held" and self._ball.carrier_id == carrier.id:
            self._ball.position = Vec3(
                x=carrier.position.x,
                y=carrier.position.y,
                z=BALL_HELD_HEIGHT_M,
            )
        # Do not call the decision policy while a commitment is active.
        # Duration holds expire above; sequence 4 physics/rules will complete
        # or interrupt the other action kinds.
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
        """Return resolved values without advancing or drawing randomness.

        Events remain pending until :meth:`take_snapshot` is called. This lets
        a transport drain each resolved event exactly once while tests can
        inspect the current state non-destructively.
        """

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
        """Clear a completed commitment and emit its resolved completion event.

        This is a lifecycle hook, not a pass/catch or scoring implementation.
        Sequence 4 will call it from the relevant physics/rules resolution.
        """

        player = next((item for item in self._players if item.id == player_id), None)
        if player is None or player.active_action is None:
            return False
        action = player.active_action
        player.active_action = None
        self._commitment_started_tick.pop(player_id, None)
        self._emit("action_completed", player, action=action)
        return True

    def interrupt_action(self, player_id: str, reason: str) -> bool:
        """Clear a rule-interrupted commitment without selecting a replacement."""

        player = next((item for item in self._players if item.id == player_id), None)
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
