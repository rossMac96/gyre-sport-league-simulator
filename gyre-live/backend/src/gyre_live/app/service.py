"""FastAPI application factory and HTTP routes for the local service.

The service previously lived in app.py; HTTP routing is now separate from the
WebSocket transport loop so each transport concern has a focused module.
"""

from fastapi import FastAPI, WebSocket

from ..models import MatchConfig, MatchSnapshot
from ..session import MatchSession
from .websocket import handle_match_socket


def create_app(
    *,
    config: MatchConfig | None = None,
    session: MatchSession | None = None,
) -> FastAPI:
    """Create an isolated local application, optionally with an injected session."""

    if config is not None and session is not None:
        raise ValueError("pass either config or session, not both")
    match_session = session or MatchSession(config, autostart=False)
    application = FastAPI(title="Gyre live prototype", docs_url=None, redoc_url=None)
    application.state.session = match_session

    @application.get("/")
    def index() -> dict[str, str]:
        return {"service": "gyre-live", "websocket": "/ws"}

    @application.get("/snapshot", response_model=MatchSnapshot)
    def current_snapshot() -> MatchSnapshot:
        # An HTTP observation uses the same wall-clock scheduler as WebSocket.
        due_snapshot = match_session.sync()
        return due_snapshot or match_session.snapshot()

    @application.websocket("/ws")
    async def match_socket(websocket: WebSocket) -> None:
        await handle_match_socket(websocket, match_session)

    return application


__all__ = ["create_app"]
