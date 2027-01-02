"""Value-only models for player decisions.

The live service did not have a Python boundary contract yet.  These frozen
Pydantic models keep decisions and their inputs serializable without making
the later mutable match runtime a Pydantic object graph.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from .constants import POSSESSION_SECONDS, POSSESSION_STEPS, PRACTICAL_HALF_ANGLE_DEG


class ValueModel(BaseModel):
    """Immutable, finite values suitable for JSON boundaries."""

    model_config = ConfigDict(frozen=True, allow_inf_nan=False)


class Vec2(ValueModel):
    """Cartesian pitch coordinates; 12 o'clock is +y and 3 o'clock is +x."""

    x: float
    y: float


class PlayerState(ValueModel):
    """The resolved state a carrier decision needs about one athlete."""

    id: str = Field(min_length=1)
    team_id: str = Field(min_length=1)
    position: Vec2
    velocity: Vec2 = Field(default_factory=lambda: Vec2(x=0.0, y=0.0))
    on_pitch: bool = True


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


class PossessionState(ValueModel):
    """Remaining carrier resources under TDD section 3.3."""

    player_id: str = Field(min_length=1)
    seconds_remaining: float = Field(default=POSSESSION_SECONDS, ge=0)
    steps_remaining: float = Field(default=POSSESSION_STEPS, ge=0)


class HoldAction(ValueModel):
    kind: Literal["hold"] = "hold"
    duration_s: float = Field(gt=0)


class CarryAction(ValueModel):
    kind: Literal["carry"] = "carry"
    target: Vec2


class PassAction(ValueModel):
    kind: Literal["pass"] = "pass"
    target_player_id: str = Field(min_length=1)


class ShotAction(ValueModel):
    kind: Literal["shot"] = "shot"
    # The aim point is resolved geometry, never a predicted shot outcome.
    target: Vec2


PlayerAction = Annotated[
    HoldAction | CarryAction | PassAction | ShotAction,
    Field(discriminator="kind"),
]


class DecisionContext(ValueModel):
    """Resolved, carrier-local inputs; no renderer or future event data.

    ``active_action`` is the commitment slot.  The pure selector returns it
    unchanged while it is still usable.  The runtime clears it when an action
    completes and clears or replaces it when match rules interrupt it.
    """

    time_s: float = Field(ge=0)
    possession: PossessionState | None
    keep: KeepState
    teammates: tuple[PlayerState, ...] = ()
    opponents: tuple[PlayerState, ...] = ()
    active_action: PlayerAction | None = None
    free_pass_pending: bool = False


__all__ = [
    "CarryAction",
    "DecisionContext",
    "HoldAction",
    "KeepState",
    "PassAction",
    "PlayerAction",
    "PlayerState",
    "PossessionState",
    "ShotAction",
    "ValueModel",
    "Vec2",
]
