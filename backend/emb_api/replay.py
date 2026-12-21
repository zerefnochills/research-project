"""Tick-level replay of a recorded interval.

A replay restores the checkpoint at (or before) the requested tick into a private
World, re-applies the external allocations recorded for that interval, and steps
the engine forward. Because the engine is deterministic, the replayed ecosystem
is the recorded one, tick for tick; when the interval ends on a later checkpoint,
the replayed state hash is compared with the stored one.

Seeking backwards restores the nearest in-memory keyframe (taken every
KEYFRAME_EVERY ticks during the replay) and steps forward from there.
"""
from __future__ import annotations

from sqlalchemy import select

from emb_sim.world import World

from .db import AllocationRow, CheckpointRow

KEYFRAME_EVERY = 250


class Replay:
    def __init__(self, Session, key: str, tick: int, max_ticks: int, limit_tick: int | None = None):
        with Session() as s:
            a = s.execute(select(CheckpointRow).where(CheckpointRow.universe == key, CheckpointRow.tick <= tick)
                          .order_by(CheckpointRow.tick.desc()).limit(1)).scalar_one_or_none()
            if a is None:
                raise LookupError("no checkpoint at or before that tick")
            b = s.execute(select(CheckpointRow).where(CheckpointRow.universe == key, CheckpointRow.tick > a.tick)
                          .order_by(CheckpointRow.tick).limit(1)).scalar_one_or_none()
            end = b.tick if b is not None else a.tick + max_ticks
            end = min(end, a.tick + max_ticks)
            if limit_tick is not None:
                end = min(end, max(limit_tick, a.tick))
            allocs = s.execute(select(AllocationRow).where(AllocationRow.universe == key, AllocationRow.tick >= a.tick,
                                                           AllocationRow.tick < end).order_by(AllocationRow.id)).scalars().all()
            self.expected_hash = b.state_hash if b is not None and b.tick == end else None
        self.key, self.start, self.end = key, a.tick, end
        self.by_tick: dict[int, list[tuple[int, float, str]]] = {}
        for r in allocs:
            self.by_tick.setdefault(r.tick, []).append((r.organism_id, r.amount, r.source))
        self.world = World.from_checkpoint(a.blob)
        # Allocations already pending inside the checkpoint were recorded at its tick too.
        self.keyframes: dict[int, tuple[bytes, int]] = {a.tick: (a.blob, len(self.world.pending_alloc))}
        self._skip = len(self.world.pending_alloc)
        self.verified: bool | None = None

    @property
    def tick(self) -> int:
        return self.world.tick

    def _step(self) -> None:
        w = self.world
        for oid, amount, source in self.by_tick.get(w.tick, [])[self._skip:]:
            w.queue_allocation(oid, amount, source)
        self._skip = 0
        w.step()
        if w.tick % KEYFRAME_EVERY == 0 and w.tick not in self.keyframes:
            self.keyframes[w.tick] = (w.to_checkpoint(), 0)
        if w.tick == self.end and self.expected_hash is not None:
            self.verified = w.state_hash() == self.expected_hash

    def advance(self, n: int) -> None:
        for _ in range(max(0, min(n, self.end - self.world.tick))):
            self._step()

    def seek(self, target: int) -> None:
        target = max(self.start, min(self.end, int(target)))
        if target < self.world.tick:
            k = max(t for t in self.keyframes if t <= target)
            blob, skip = self.keyframes[k]
            self.world = World.from_checkpoint(blob)
            self._skip = skip
            self.verified = None
        self.advance(target - self.world.tick)
