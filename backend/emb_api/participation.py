"""Human aesthetic-selection trials.

Presentation conditions are standardised client-side (scale, background,
lighting, duration); this module guarantees the data side: uniform candidate
sampling, randomised screen order, no fitness/popularity information returned,
minimum viewing time, one decision per trial, rate limits, and minimal
pseudonymous records.
"""
from __future__ import annotations

import hashlib
import secrets
import threading
import time
from collections import defaultdict, deque

from sqlalchemy import func, select

from emb_sim.phenotype import phenotype

from .db import ParticipantSession, TrialRow
from .manager import Manager
from .settings import Settings

OBSERVE_MS = 4000  # standard observation duration shown to every participant
N_GROUPS = 4  # anonymous random buckets for between-group comparisons


class RateLimiter:
    def __init__(self):
        self.hits: dict[str, deque] = defaultdict(deque)
        self.lock = threading.Lock()

    def allow(self, key: str, limit: int, window_s: float = 3600) -> bool:
        now = time.monotonic()
        with self.lock:
            q = self.hits[key]
            while q and now - q[0] > window_s:
                q.popleft()
            if len(q) >= limit:
                return False
            q.append(now)
            return True


class ParticipationError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status, self.detail = status, detail


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Participation:
    def __init__(self, settings: Settings, Session, manager: Manager):
        self.settings, self.Session, self.manager = settings, Session, manager
        self.limiter = RateLimiter()
        self.open: dict[int, dict] = {}
        self.lock = threading.Lock()
        self.rand = secrets.SystemRandom()

    # ------------------------------------------------------------------ sessions
    def create_session(self, research_consent: bool, client_ip: str) -> dict:
        ip_key = "ip:" + hashlib.sha256(client_ip.encode()).hexdigest()[:16]  # held in memory only
        if not self.limiter.allow(ip_key, self.settings.sessions_per_ip_per_hour):
            raise ParticipationError(429, "Too many sessions from this network. Please try again later.")
        token = secrets.token_urlsafe(32)
        row = ParticipantSession(id=hash_token(token), consent_version=self.settings.consent_version if research_consent else None,
                                 research_consent=research_consent, group=secrets.randbelow(N_GROUPS))
        with self.Session() as s:
            s.add(row)
            s.commit()
        return {"token": token, "research_consent": research_consent, "consent_version": row.consent_version}

    def session(self, token: str | None) -> ParticipantSession:
        if not token:
            raise ParticipationError(401, "Missing participation token.")
        with self.Session() as s:
            row = s.get(ParticipantSession, hash_token(token))
        if row is None:
            raise ParticipationError(401, "Unknown participation session.")
        return row

    def withdraw_consent(self, token: str) -> None:
        sess = self.session(token)
        with self.Session() as s:
            row = s.get(ParticipantSession, sess.id)
            row.research_consent = False
            s.commit()

    # ------------------------------------------------------------------ trials
    def _pick_universe(self, context: str) -> tuple[str, str]:
        if context == "sandbox":
            return "sandbox", "S"
        host = self.manager.hosts.get("research")
        if host is None:
            raise ParticipationError(503, "The research ecosystem is not running.")
        names = [n for n, u in host.exp.universes.items() if u.spec.allocation == "human" and u.world.population > 0]
        if not names:
            raise ParticipationError(503, "No research population is currently available.")
        with self.Session() as s:
            counts = {n: s.scalar(select(func.count()).select_from(TrialRow).where(TrialRow.universe == host.key(n))) or 0 for n in names}
        low = min(counts.values())
        return "research", self.rand.choice([n for n in names if counts[n] == low])  # balance treatments

    def create_trial(self, token: str, context: str) -> dict:
        sess = self.session(token)
        if context == "research" and not sess.research_consent:
            raise ParticipationError(403, "Research participation requires opt-in consent.")
        if not self.limiter.allow("s:" + sess.id, self.settings.trials_per_session_per_hour):
            raise ParticipationError(429, "Selection limit reached for now. Thank you for participating.")
        host_name, uname = self._pick_universe(context)
        host = self.manager.hosts.get(host_name)
        if host is None:
            raise ParticipationError(503, "Ecosystem not running.")
        with host.lock:
            w = host.world(uname)
            cands = w.sample_candidates(w.cfg.selection.n_candidates, w.cfg.selection.min_candidate_age)
            if len(cands) < 2:
                raise ParticipationError(503, "Not enough living organisms for a trial.")
            genomes = [w.genome[w.slot_of[c]].copy() for c in cands]
            tick = w.tick
        order = list(range(len(cands)))
        self.rand.shuffle(order)  # randomised screen positions
        shown = [cands[i] for i in order]
        shown_g = [genomes[i] for i in order]
        phen = [phenotype(g) for g in shown_g]
        with self.Session() as s:
            row = TrialRow(context=context, source="human", universe=host.key(uname), session_id=sess.id, tick_created=tick,
                           candidates=shown, display_order=list(range(len(shown))), genomes=[g.tolist() for g in shown_g],
                           phenotypes=phen)
            s.add(row)
            s.commit()
            tid = row.id
        with self.lock:
            self.open[tid] = {"t0": time.monotonic(), "session": sess.id, "host": host_name, "universe": uname,
                              "candidates": shown, "context": context}
        # organism ids, energy, age, popularity and history are deliberately withheld
        return {"trial_id": tid, "observe_ms": OBSERVE_MS, "question": self.settings.brand["selectionQuestion"],
                "candidates": [{"slot": i, "phenotype": {k: v for k, v in p.items()}} for i, p in enumerate(phen)]}

    def decide(self, token: str, trial_id: int, slot: int | None, decision_ms: int | None) -> dict:
        sess = self.session(token)
        with self.lock:
            t = self.open.get(trial_id)
            if t is None or t["session"] != sess.id:
                raise ParticipationError(404, "Trial not found or already completed.")
            elapsed = (time.monotonic() - t["t0"]) * 1000
            if elapsed < self.settings.trial_min_view_ms:
                raise ParticipationError(425, "Please observe the organisms a little longer.")
            del self.open[trial_id]
        if elapsed > self.settings.trial_ttl_s * 1000:
            self._close(trial_id, "expired", None, decision_ms, None, 0.0)
            raise ParticipationError(410, "This trial expired. A new one is ready.")
        host = self.manager.hosts[t["host"]]
        if slot is None:
            with host.lock:
                tick = host.world(t["universe"]).tick
            self._close(trial_id, "skipped", None, decision_ms, tick, 0.0)
            return {"status": "skipped"}
        if not (0 <= slot < len(t["candidates"])):
            raise ParticipationError(400, "Invalid selection.")
        oid = t["candidates"][slot]
        with host.lock:
            w = host.world(t["universe"])
            tick = w.tick
            if oid not in w.slot_of:
                status, energy = "void", 0.0  # the organism died while being observed
            else:
                host.exp.apply_choice(t["universe"], t["candidates"], oid, "human" if t["context"] == "research" else "sandbox",
                                      alloc_meta={"trial_db_id": trial_id})
                status, energy = "chosen", w.cfg.selection.allocation_energy
        self._close(trial_id, status, oid, decision_ms, tick, energy)
        return {"status": "recorded"}  # outcome deliberately not revealed

    def _close(self, trial_id: int, status: str, selected: int | None, decision_ms, tick, energy: float) -> None:
        with self.Session() as s:
            row = s.get(TrialRow, trial_id)
            row.status, row.selected_id, row.tick_decided, row.energy = status, selected, tick, energy
            row.decision_ms = int(decision_ms) if decision_ms is not None else None
            s.commit()

    def expire_stale(self) -> None:
        now = time.monotonic()
        with self.lock:
            stale = [k for k, v in self.open.items() if now - v["t0"] > self.settings.trial_ttl_s]
            for k in stale:
                del self.open[k]
        for k in stale:
            self._close(k, "expired", None, None, None, 0.0)
