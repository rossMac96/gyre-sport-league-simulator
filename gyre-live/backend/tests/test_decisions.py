from __future__ import annotations

import random

import pytest
from pydantic import TypeAdapter

from gyre_live.config import num_players
from gyre_live.decisions import (
    NoLegalActionError,
    decide_player_action,
    generate_player_candidates,
)
from gyre_live.models import (
    CarryAction,
    DecisionContext,
    HoldAction,
    KeepState,
    PassAction,
    PlayerAction,
    PlayerState,
    PossessionState,
    ShotAction,
    Vec2,
)


def player(player_id: str, team_id: str, x: float, y: float, *, on_pitch: bool = True) -> PlayerState:
    return PlayerState(
        id=player_id,
        team_id=team_id,
        position=Vec2(x=x, y=y),
        on_pitch=on_pitch,
    )


def context(
    carrier: PlayerState,
    *,
    teammates: tuple[PlayerState, ...] = (),
    opponents: tuple[PlayerState, ...] = (),
    seconds_remaining: float = 4.0,
    steps_remaining: float = 4.0,
    heading_deg: float = 0.0,
    active_action: PlayerAction | None = None,
    free_pass_pending: bool = False,
) -> DecisionContext:
    return DecisionContext(
        time_s=1.0,
        possession=PossessionState(
            player_id=carrier.id,
            seconds_remaining=seconds_remaining,
            steps_remaining=steps_remaining,
        ),
        keep=KeepState(heading_deg=heading_deg),
        teammates=teammates,
        opponents=opponents,
        active_action=active_action,
        free_pass_pending=free_pass_pending,
    )


def basic_context() -> tuple[DecisionContext, PlayerState]:
    carrier = player("home-1", "home", 0, 10)
    teammate = player("home-2", "home", 5, 10)
    opponent = player("away-1", "away", -5, 10)
    return context(carrier, teammates=(teammate,), opponents=(opponent,)), carrier


def test_generates_all_initial_carrier_action_kinds() -> None:
    ctx, carrier = basic_context()

    candidates = generate_player_candidates(ctx, carrier)

    assert [action.kind for action in candidates] == ["hold", "carry", "pass", "shot"]
    assert isinstance(candidates[0], HoldAction)
    assert isinstance(candidates[1], CarryAction)
    assert isinstance(candidates[2], PassAction)
    assert isinstance(candidates[3], ShotAction)
    assert candidates[2].target_player_id == "home-2"


def test_pass_candidates_are_on_pitch_teammates_with_clear_lanes() -> None:
    carrier = player("home-1", "home", 0, 10)
    valid = player("home-2", "home", 5, 10)
    wrong_team = player("away-2", "away", 5, 10)
    off_pitch = player("home-3", "home", 5, 10, on_pitch=False)
    too_far = player("home-4", "home", 0, -10)
    ctx = context(
        carrier,
        teammates=(carrier, valid, wrong_team, off_pitch, too_far),
    )

    passes = [a for a in generate_player_candidates(ctx, carrier) if isinstance(a, PassAction)]

    assert [a.target_player_id for a in passes] == ["home-2"]


def test_pass_lane_through_keep_is_not_offered() -> None:
    carrier = player("home-1", "home", 0, 5)
    teammate = player("home-2", "home", 0, -5)
    ctx = context(carrier, teammates=(teammate,))

    assert not [a for a in generate_player_candidates(ctx, carrier) if isinstance(a, PassAction)]


def test_closed_window_shot_remains_legal() -> None:
    ctx, carrier = basic_context()
    closed = ctx.model_copy(update={"keep": KeepState(heading_deg=180)})

    open_shots = [a for a in generate_player_candidates(ctx, carrier) if isinstance(a, ShotAction)]
    closed_shots = [a for a in generate_player_candidates(closed, carrier) if isinstance(a, ShotAction)]

    assert len(open_shots) == len(closed_shots) == 1
    assert open_shots[0].target.x == pytest.approx(0)
    assert open_shots[0].target.y == pytest.approx(0.8)
    assert closed_shots[0].target.x == pytest.approx(0)
    assert closed_shots[0].target.y == pytest.approx(-0.8)
    # A closed cone changes the policy score, not the lawfulness of a shot.
    assert decide_player_action(closed, carrier, random.Random(4)) is not None


def test_hold_and_carry_stop_before_forced_release() -> None:
    ctx, carrier = basic_context()
    near_deadline = ctx.model_copy(
        update={
            "possession": PossessionState(
                player_id=carrier.id,
                seconds_remaining=0.2,
                steps_remaining=4,
            )
        }
    )

    candidates = generate_player_candidates(near_deadline, carrier)

    assert not [a for a in candidates if isinstance(a, (HoldAction, CarryAction))]
    assert [a.kind for a in candidates if isinstance(a, (PassAction, ShotAction))] == ["pass", "shot"]


def test_no_carry_without_steps_and_no_actions_after_possession_expires() -> None:
    ctx, carrier = basic_context()
    no_steps = ctx.model_copy(
        update={
            "possession": PossessionState(
                player_id=carrier.id,
                seconds_remaining=4,
                steps_remaining=0,
            )
        }
    )
    assert not [a for a in generate_player_candidates(no_steps, carrier) if isinstance(a, CarryAction)]

    expired = ctx.model_copy(
        update={
            "possession": PossessionState(
                player_id=carrier.id,
                seconds_remaining=0,
                steps_remaining=0,
            )
        }
    )
    assert generate_player_candidates(expired, carrier) == []
    with pytest.raises(NoLegalActionError):
        decide_player_action(expired, carrier, random.Random(1))


def test_free_pass_disallows_shot_but_not_teammate_pass() -> None:
    ctx, carrier = basic_context()
    free_pass = ctx.model_copy(update={"free_pass_pending": True})

    candidates = generate_player_candidates(free_pass, carrier)

    assert not [action for action in candidates if isinstance(action, ShotAction)]
    assert [action.target_player_id for action in candidates if isinstance(action, PassAction)] == ["home-2"]


def test_non_carrier_cannot_decide() -> None:
    ctx, carrier = basic_context()
    other = player("home-2", "home", 5, 10)

    with pytest.raises(ValueError, match="carrier"):
        decide_player_action(ctx, other, random.Random(1))


def test_active_action_is_returned_without_consuming_rng() -> None:
    ctx, carrier = basic_context()
    committed = PassAction(target_player_id="home-2")
    committed_ctx = ctx.model_copy(update={"active_action": committed})
    rng = random.Random(99)
    state_before = rng.getstate()

    assert decide_player_action(committed_ctx, carrier, rng) == committed
    assert rng.getstate() == state_before

    # Completion/interruption is represented by clearing the runtime slot.
    cleared = committed_ctx.model_copy(update={"active_action": None})
    cleared_rng = random.Random(99)
    cleared_choice = decide_player_action(cleared, carrier, cleared_rng)
    assert cleared_choice in generate_player_candidates(cleared, carrier)
    assert cleared_rng.getstate() != state_before


def test_interrupted_pass_is_reconsidered_when_receiver_disappears() -> None:
    ctx, carrier = basic_context()
    committed = PassAction(target_player_id="home-2")
    interrupted = ctx.model_copy(
        update={
            "teammates": (),
            "active_action": committed,
        }
    )

    actions = generate_player_candidates(interrupted, carrier)
    assert not [a for a in actions if isinstance(a, PassAction)]
    # The decision layer does not resurrect an interrupted commitment.
    assert decide_player_action(interrupted, carrier, random.Random(2)) != committed


def test_expired_hold_is_interrupted_by_possession_rules() -> None:
    ctx, carrier = basic_context()
    committed = HoldAction(duration_s=0.8)
    near_deadline = ctx.model_copy(
        update={
            "possession": PossessionState(
                player_id=carrier.id,
                seconds_remaining=0.2,
                steps_remaining=4,
            ),
            "active_action": committed,
        }
    )

    choice = decide_player_action(near_deadline, carrier, random.Random(3))

    assert not isinstance(choice, HoldAction)
    assert isinstance(choice, (PassAction, ShotAction))


def test_seeded_selection_is_repeatable_and_varies_with_seed() -> None:
    ctx, carrier = basic_context()

    first = decide_player_action(ctx, carrier, random.Random(123))
    second = decide_player_action(ctx, carrier, random.Random(123))
    assert first == second

    choices = {
        decide_player_action(ctx, carrier, random.Random(seed)).model_dump_json()
        for seed in range(40)
    }
    assert len(choices) > 1


def test_candidate_order_does_not_depend_on_teammate_input_order() -> None:
    carrier = player("home-1", "home", 0, 10)
    first = player("home-2", "home", 5, 10)
    second = player("home-3", "home", -5, 10)
    ctx_a = context(carrier, teammates=(first, second))
    ctx_b = context(carrier, teammates=(second, first))

    assert decide_player_action(ctx_a, carrier, random.Random(8)) == decide_player_action(
        ctx_b, carrier, random.Random(8)
    )


def test_actions_round_trip_through_value_json() -> None:
    action = PassAction(target_player_id="home-2")
    adapter = TypeAdapter(PlayerAction)

    restored = adapter.validate_json(action.model_dump_json())

    assert restored == action


def test_roster_size_is_one_shared_test_setting() -> None:
    assert num_players == 2
