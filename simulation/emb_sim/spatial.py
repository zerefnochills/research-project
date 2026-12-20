"""Uniform spatial grid on a torus, fully vectorised with NumPy.

``query_pairs`` returns every (query, target) pair closer than a per-query
radius. Cell size must be >= the largest radius queried so the 3x3 cell
neighbourhood is sufficient. Pairs are returned sorted by query index.
"""
from __future__ import annotations

import numpy as np


def torus_delta(a: np.ndarray, b: np.ndarray, w: float, h: float) -> np.ndarray:
    """Shortest displacement from a to b on a w x h torus."""
    d = b - a
    d[..., 0] = (d[..., 0] + w / 2) % w - w / 2
    d[..., 1] = (d[..., 1] + h / 2) % h - h / 2
    return d


class UniformGrid:
    """Grid rebuilt per query batch with cell size >= the largest query radius."""

    def __init__(self, width: float, height: float):
        self.w, self.h = width, height
        self.pos = np.zeros((0, 2))
        self.targets = np.zeros(0, dtype=np.int64)

    def build(self, pos: np.ndarray, target_ids: np.ndarray, cell_size: float) -> None:
        """Index targets. ``target_ids`` are the ids returned in pairs (e.g. slot indices)."""
        self.nx = max(1, int(self.w // max(cell_size, 1e-6)))
        self.ny = max(1, int(self.h // max(cell_size, 1e-6)))
        self.brute = self.nx < 3 or self.ny < 3
        self.cw, self.ch = self.w / self.nx, self.h / self.ny
        self.cell_size = cell_size
        self.px = np.ascontiguousarray(pos[:, 0])
        self.py = np.ascontiguousarray(pos[:, 1])
        self.pos = pos
        self.targets = target_ids
        if self.brute:
            return
        cell = self._cell(self.px, self.py)
        self.order = np.argsort(cell, kind="stable")
        self.counts = np.bincount(cell, minlength=self.nx * self.ny)
        self.starts = np.cumsum(self.counts) - self.counts

    def _cell(self, x: np.ndarray, y: np.ndarray) -> np.ndarray:
        cx = (x // self.cw).astype(np.int64) % self.nx
        cy = (y // self.ch).astype(np.int64) % self.ny
        return cy * self.nx + cx

    def query_pairs(self, qpos: np.ndarray, radius: np.ndarray):
        """Return (qi, tj, delta(k,2), dist2) for pairs with dist < radius[qi].
        qi indexes rows of qpos (ascending); tj are target ids given to build()."""
        nq = qpos.shape[0]
        e = np.zeros(0, dtype=np.int64)
        if nq == 0 or self.pos.shape[0] == 0:
            return e, e, np.zeros((0, 2)), np.zeros(0)
        assert radius.max() <= self.cell_size + 1e-9 or self.brute, "query radius exceeds grid cell size"
        if self.brute:
            nt = self.pos.shape[0]
            qi = np.repeat(np.arange(nq), nt)
            ti = np.tile(np.arange(nt), nq)
        else:
            cx = (qpos[:, 0] // self.cw).astype(np.int64) % self.nx
            cy = (qpos[:, 1] // self.ch).astype(np.int64) % self.ny
            ox = np.array([-1, 0, 1, -1, 0, 1, -1, 0, 1])
            oy = np.array([-1, -1, -1, 0, 0, 0, 1, 1, 1])
            cells = (((cy[:, None] + oy) % self.ny) * self.nx + (cx[:, None] + ox) % self.nx).ravel()
            counts = self.counts[cells]
            total = int(counts.sum())
            if total == 0:
                return e, e, np.zeros((0, 2)), np.zeros(0)
            qi = np.repeat(np.arange(nq).repeat(9), counts)
            base = np.repeat(self.starts[cells] - (np.cumsum(counts) - counts), counts)
            ti = self.order[base + np.arange(total)]
        w, h = self.w, self.h
        dx = self.px[ti] - qpos[qi, 0]
        dy = self.py[ti] - qpos[qi, 1]
        dx -= w * np.round(dx / w)
        dy -= h * np.round(dy / h)
        d2 = dx * dx + dy * dy
        keep = d2 < radius[qi] ** 2
        qi, ti = qi[keep], ti[keep]
        return qi, self.targets[ti], np.stack([dx[keep], dy[keep]], axis=1), d2[keep]
