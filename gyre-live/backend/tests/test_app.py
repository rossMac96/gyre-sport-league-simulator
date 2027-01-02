from __future__ import annotations

from fastapi.testclient import TestClient

from gyre_live.app import create_app
from gyre_live.session import MatchSession


class FakeClock:
    def __init__(self) -> None:
        self.now_s = 0.0

    def __call__(self) -> float:
        return self.now_s


def test_websocket_sends_initial_snapshot_and_applies_session_controls() -> None:
    clock = FakeClock()
    session = MatchSession(clock=clock)

    with TestClient(create_app(session=session)) as client:
        with client.websocket_connect("/ws") as socket:
            initial = socket.receive_json()
            assert initial["tick"] == 0
            assert initial["status"] == "running"
            assert initial["players"]

            socket.send_json({"kind": "pause"})
            paused = socket.receive_json()
            assert paused["status"] == "paused"

            # The transport accepts the documented kind form and the small
            # console aliases, while all responses remain value-only JSON.
            socket.send_json({"type": "speed", "speed": 2})
            sped_up = socket.receive_json()
            assert sped_up["speed"] == 2
            assert sped_up["status"] == "paused"

            socket.send_json({"command": "resume"})
            resumed = socket.receive_json()
            assert resumed["status"] == "running"

            socket.send_json({"kind": "not-a-command"})
            error = socket.receive_json()
            assert error["kind"] == "error"

            socket.send_text("{not json")
            malformed = socket.receive_json()
            assert malformed["kind"] == "error"


def test_http_snapshot_uses_the_same_fixed_step_scheduler() -> None:
    clock = FakeClock()
    session = MatchSession(clock=clock)

    with TestClient(create_app(session=session)) as client:
        assert client.get("/").json()["websocket"] == "/ws"
        clock.now_s = 0.04
        response = client.get("/snapshot")

        assert response.status_code == 200
        snapshot = response.json()
        assert snapshot["tick"] == 2
        assert snapshot["time_s"] == 0.04
        assert snapshot["status"] == "running"


def test_websocket_emits_ticks_as_wall_time_advances() -> None:
    clock = FakeClock()
    session = MatchSession(clock=clock)

    with TestClient(create_app(session=session)) as client:
        with client.websocket_connect("/ws") as socket:
            assert socket.receive_json()["tick"] == 0
            clock.now_s = 0.04
            snapshot = socket.receive_json()
            assert snapshot["tick"] == 2
            assert snapshot["time_s"] == 0.04


def test_app_factory_uses_an_isolated_session() -> None:
    first = create_app()
    second = create_app()

    assert first.state.session is not second.state.session
    assert first.state.session.runtime is not second.state.session.runtime
