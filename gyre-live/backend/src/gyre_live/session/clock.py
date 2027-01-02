"""Wall-clock scheduling and pause/resume/speed controls for one match.

The session clock is separate from :mod:`gyre_live.runtime`. It converts
elapsed wall time into a number of fixed simulation steps; it never changes
the step size, ticks the match while paused, or consumes simulation RNG.
"""

from __future__ import annotations

import math
import time
from typing import Callable

from ..models import (
    MatchConfig,
    MatchSnapshot,
    PauseCommand,
    ResumeCommand,
    SessionCommand,
    SessionStatus,
    SpeedCommand,
)
from ..runtime import MatchRuntime


class MatchSession:
    """Schedule deterministic runtime ticks against a monotonic wall clock."""

    def __init__(
        self,
        config: MatchConfig | None = None,
        *,
        runtime: MatchRuntime | None = None,
        clock: Callable[[], float] = time.monotonic,
        autostart: bool = True,
    ) -> None:
        if runtime is not None and config is not None:
            raise ValueError("pass either config or an existing runtime, not both")
        self.runtime = runtime or MatchRuntime(config)
        self._clock = clock
        # The app uses lazy startup so importing the ASGI module does not
        # advance a match before its first viewer arrives. Tests and embedded
        # callers can retain the usual constructor-time clock by default.
        self._last_wall_s = self._clock() if autostart else None
        self._step_credit_s = 0.0
        self.status: SessionStatus = "running"
        self.speed = 1.0

    def _ensure_started(self) -> None:
        if self._last_wall_s is None:
            self._last_wall_s = self._clock()

    def _with_session_fields(self, snapshot: MatchSnapshot) -> MatchSnapshot:
        return snapshot.model_copy(update={"status": self.status, "speed": self.speed})

    def snapshot(self) -> MatchSnapshot:
        """Observe current state and drain each pending event exactly once.

        This is the session/transport boundary. The runtime's own
        ``snapshot`` remains non-destructive for deterministic tests and
        internal inspection.
        """

        self._ensure_started()
        return self._with_session_fields(self.runtime.take_snapshot())

    def sync(self, now_s: float | None = None) -> MatchSnapshot | None:
        """Advance all steps due at ``now_s`` and return one drained snapshot.

        Fractional step credit is retained across pause and speed changes.
        Thus a control message can change future wall-time pacing, but cannot
        insert, remove, or reorder simulation ticks or random draws.
        """

        now = self._clock() if now_s is None else now_s
        if not math.isfinite(now):
            raise ValueError("wall-clock time must be finite")
        last_wall_s = self._last_wall_s
        if last_wall_s is None:
            self._last_wall_s = now
            return None
        if now < last_wall_s:
            # monotonic clocks should not go backwards. Treat a bad injected
            # clock as a new epoch rather than creating negative elapsed time.
            self._last_wall_s = now
            return None

        elapsed = now - last_wall_s
        self._last_wall_s = now
        if self.status == "running":
            self._step_credit_s += elapsed * self.speed

        step_s = self.runtime.fixed_step_s
        # The small tolerance only removes floating-point floor errors at an
        # exact step boundary; it is far below one simulation tick.
        due = math.floor((self._step_credit_s + 1e-12) / step_s)
        if due <= 0:
            return None
        self._step_credit_s = max(0.0, self._step_credit_s - due * step_s)
        for _ in range(due):
            self.runtime.tick()
        return self._with_session_fields(self.runtime.take_snapshot())

    def pause(self, now_s: float | None = None) -> MatchSnapshot:
        due_snapshot = self.sync(now_s)
        self.status = "paused"
        if due_snapshot is not None:
            return self._with_session_fields(due_snapshot)
        return self.snapshot()

    def resume(self, now_s: float | None = None) -> MatchSnapshot:
        due_snapshot = self.sync(now_s)
        self.status = "running"
        if due_snapshot is not None:
            return self._with_session_fields(due_snapshot)
        return self.snapshot()

    def set_speed(self, speed: float, now_s: float | None = None) -> MatchSnapshot:
        if not math.isfinite(speed) or speed <= 0:
            raise ValueError("speed must be finite and greater than zero")
        due_snapshot = self.sync(now_s)
        self.speed = speed
        if due_snapshot is not None:
            return self._with_session_fields(due_snapshot)
        return self.snapshot()

    def apply_command(self, command: SessionCommand, now_s: float | None = None) -> MatchSnapshot:
        """Apply one validated value-only session command."""

        if isinstance(command, PauseCommand):
            return self.pause(now_s)
        if isinstance(command, ResumeCommand):
            return self.resume(now_s)
        if isinstance(command, SpeedCommand):
            return self.set_speed(command.speed, now_s)
        raise TypeError(f"Unsupported session command: {command!r}")


# A short alias is convenient for local embedders and tests.
Session = MatchSession


__all__ = ["MatchSession", "Session"]
