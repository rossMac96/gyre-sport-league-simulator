"""WebSocket command parsing and the single-sender live transport loop.

The transport previously shared app.py with the ASGI factory; this module owns
only socket messages and their resolved snapshot delivery.
"""

from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect
from pydantic import TypeAdapter, ValidationError

from ..models import MatchSnapshot, ServiceError, SessionCommand
from ..session import MatchSession

_COMMAND_ADAPTER = TypeAdapter(SessionCommand)
_POLL_S = 0.005


def _command_from_json(message: Any) -> SessionCommand:
    """Validate a command, accepting ``type``/``command`` as input aliases.

    The canonical serialized form uses ``kind``; the aliases make the tiny
    local console convenient without weakening the outgoing value contract.
    """

    if not isinstance(message, dict):
        raise ValueError("session command must be a JSON object")
    payload = dict(message)
    if "kind" not in payload:
        for alias in ("type", "command"):
            if alias in payload:
                payload["kind"] = payload[alias]
                break
    return _COMMAND_ADAPTER.validate_python(payload)


async def handle_match_socket(websocket: WebSocket, match_session: MatchSession) -> None:
    """Serve one local viewer without concurrent WebSocket writes."""

    await websocket.accept()

    async def send(snapshot: MatchSnapshot | ServiceError) -> None:
        await websocket.send_json(snapshot.model_dump(mode="json"))

    await send(match_session.snapshot())
    incoming = asyncio.create_task(websocket.receive_text())
    try:
        while True:
            # Keep one receive operation alive across timeout iterations;
            # cancelling it could otherwise race with a control message.
            done, _ = await asyncio.wait({incoming}, timeout=_POLL_S)
            due_snapshot = match_session.sync()
            if due_snapshot is not None:
                await send(due_snapshot)
            if not done:
                continue

            message = incoming.result()
            incoming = asyncio.create_task(websocket.receive_text())
            try:
                command = _command_from_json(json.loads(message))
            except (json.JSONDecodeError, ValidationError, ValueError, TypeError):
                await send(ServiceError(message="Invalid session command"))
                continue
            # apply_command also syncs at the current monotonic time. Any due
            # snapshot was already sent above, so this is only an ack/current
            # resolved observation with stable event draining.
            await send(match_session.apply_command(command))
    except (WebSocketDisconnect, RuntimeError):
        # A disconnected local viewer is the normal end of a session socket.
        pass
    finally:
        incoming.cancel()
        try:
            await incoming
        except (asyncio.CancelledError, WebSocketDisconnect, RuntimeError):
            pass


__all__ = ["handle_match_socket"]
