"""WebSocket endpoint for live snapshot + alert streaming."""
from __future__ import annotations

import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core.state import store
from app.logging_config import get_logger
from app.services.broadcaster import broadcaster

router = APIRouter(tags=["websocket"])
log = get_logger("ws")


@router.websocket("/ws/stream")
async def stream(ws: WebSocket) -> None:
    await broadcaster.connect(ws)
    try:
        # Send current snapshots immediately so a new client isn't blank.
        for snap in store.all_snapshots():
            await ws.send_json({"type": "snapshot", "payload": snap.model_dump()})

        # Keep the connection alive; respond to client pings.
        while True:
            try:
                msg = await asyncio.wait_for(ws.receive_text(), timeout=30)
                if msg == "ping":
                    await ws.send_json({"type": "pong", "payload": {}})
            except asyncio.TimeoutError:
                await ws.send_json({"type": "ping", "payload": {}})
    except WebSocketDisconnect:
        await broadcaster.disconnect(ws)
    except Exception as exc:  # pragma: no cover
        log.debug("ws error: %s", exc)
        await broadcaster.disconnect(ws)
