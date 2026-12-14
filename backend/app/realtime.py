"""Gerenciador de WebSockets: canal administrativo e canais públicos por ticket."""
import asyncio
import json
import logging
from collections import defaultdict

from fastapi import WebSocket

log = logging.getLogger("helpia.ws")


class ConnectionManager:
    def __init__(self) -> None:
        self.admin: set[WebSocket] = set()
        self.public: dict[int, set[WebSocket]] = defaultdict(set)

    async def connect_admin(self, ws: WebSocket) -> None:
        # a conexão já foi aceita e autenticada no endpoint
        self.admin.add(ws)

    async def connect_public(self, ws: WebSocket, ticket_id: int) -> None:
        # a conexão já foi aceita e autenticada no endpoint
        self.public[ticket_id].add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self.admin.discard(ws)
        for conns in self.public.values():
            conns.discard(ws)

    async def _send(self, targets: set[WebSocket], payload: dict) -> None:
        if not targets:
            return
        text = json.dumps(payload, default=str)
        dead = []
        results = await asyncio.gather(*(ws.send_text(text) for ws in list(targets)), return_exceptions=True)
        for ws, res in zip(list(targets), results):
            if isinstance(res, Exception):
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)

    async def to_admin(self, payload: dict) -> None:
        await self._send(self.admin, payload)

    async def to_ticket_public(self, ticket_id: int, payload: dict) -> None:
        await self._send(self.public.get(ticket_id, set()), payload)


manager = ConnectionManager()
