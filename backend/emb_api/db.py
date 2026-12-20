"""SQLAlchemy schema. Portable between SQLite (development) and PostgreSQL."""
from __future__ import annotations

import datetime as dt
from pathlib import Path

from sqlalchemy import (JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, LargeBinary, String, Text,
                        create_engine, event)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker


def now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


class Base(DeclarativeBase):
    pass


class UniverseRow(Base):
    __tablename__ = "universes"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)  # "<host>.<name>"
    host: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(32))
    label: Mapped[str] = mapped_column(String(128), default="")
    allocation: Mapped[str] = mapped_column(String(32))
    aesthetic_costs: Mapped[bool] = mapped_column(Boolean, default=True)
    context: Mapped[str] = mapped_column(String(16))  # sandbox | research | lab
    parent_key: Mapped[str | None] = mapped_column(String(64), nullable=True)
    fork_tick: Mapped[int | None] = mapped_column(Integer, nullable=True)
    config: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)


class OrganismRow(Base):
    __tablename__ = "organisms"
    universe: Mapped[str] = mapped_column(String(64), primary_key=True)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    parent: Mapped[int] = mapped_column(Integer, index=True)
    founder: Mapped[int] = mapped_column(Integer)
    generation: Mapped[int] = mapped_column(Integer)
    birth_tick: Mapped[int] = mapped_column(Integer)
    mutations: Mapped[int] = mapped_column(Integer, default=0)
    genome: Mapped[bytes] = mapped_column(LargeBinary)  # float64 little-endian
    death_tick: Mapped[int | None] = mapped_column(Integer, nullable=True)
    cause: Mapped[str | None] = mapped_column(String(16), nullable=True)
    age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    offspring: Mapped[int | None] = mapped_column(Integer, nullable=True)
    food_energy: Mapped[float | None] = mapped_column(Float, nullable=True)
    allocated_energy: Mapped[float | None] = mapped_column(Float, nullable=True)
    distance: Mapped[float | None] = mapped_column(Float, nullable=True)
    times_selected: Mapped[int | None] = mapped_column(Integer, nullable=True)
    energy_history: Mapped[list | None] = mapped_column(JSON, nullable=True)


Index("ix_organisms_universe_parent", OrganismRow.universe, OrganismRow.parent)


class MetricRow(Base):
    __tablename__ = "metrics"
    universe: Mapped[str] = mapped_column(String(64), primary_key=True)
    tick: Mapped[int] = mapped_column(Integer, primary_key=True)
    data: Mapped[dict] = mapped_column(JSON)


class EventRow(Base):
    __tablename__ = "events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    universe: Mapped[str] = mapped_column(String(64), index=True)
    tick: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(32))
    title: Mapped[str] = mapped_column(String(128))
    detail: Mapped[str] = mapped_column(Text)
    data: Mapped[dict] = mapped_column(JSON)


class CheckpointRow(Base):
    __tablename__ = "checkpoints"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    universe: Mapped[str] = mapped_column(String(64), index=True)
    tick: Mapped[int] = mapped_column(Integer)
    label: Mapped[str] = mapped_column(String(64), default="periodic")
    state_hash: Mapped[str] = mapped_column(String(64))
    blob: Mapped[bytes] = mapped_column(LargeBinary)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)


class AllocationRow(Base):
    """Every external energy allocation (the complete record of external interactions)."""
    __tablename__ = "allocations"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    universe: Mapped[str] = mapped_column(String(64), index=True)
    tick: Mapped[int] = mapped_column(Integer)
    organism_id: Mapped[int] = mapped_column(Integer)
    amount: Mapped[float] = mapped_column(Float)
    absorbed: Mapped[float] = mapped_column(Float)
    applied: Mapped[bool] = mapped_column(Boolean)
    source: Mapped[str] = mapped_column(String(48))
    trial_id: Mapped[int | None] = mapped_column(Integer, nullable=True)


class ParticipantSession(Base):
    __tablename__ = "participant_sessions"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # sha256 of the bearer token
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)
    consent_version: Mapped[str | None] = mapped_column(String(32), nullable=True)
    research_consent: Mapped[bool] = mapped_column(Boolean, default=False)
    group: Mapped[int] = mapped_column(Integer, default=0)  # anonymous random bucket for between-group analysis


class TrialRow(Base):
    __tablename__ = "trials"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    context: Mapped[str] = mapped_column(String(16))  # research | sandbox
    source: Mapped[str] = mapped_column(String(48))  # human | synthetic:<model>
    universe: Mapped[str] = mapped_column(String(64), index=True)
    session_id: Mapped[str | None] = mapped_column(ForeignKey("participant_sessions.id"), nullable=True)
    tick_created: Mapped[int] = mapped_column(Integer)
    tick_decided: Mapped[int | None] = mapped_column(Integer, nullable=True)
    candidates: Mapped[list] = mapped_column(JSON)  # organism ids, in display order
    display_order: Mapped[list] = mapped_column(JSON)  # screen slot of each candidate
    genomes: Mapped[list] = mapped_column(JSON)
    phenotypes: Mapped[list] = mapped_column(JSON)
    selected_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    decision_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    energy: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(16), default="open")  # open | chosen | skipped | expired | void
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), default=now)


def make_engine(url: str):
    if url.startswith("sqlite:///"):
        Path(url[len("sqlite:///"):]).parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(url, connect_args={"check_same_thread": False} if url.startswith("sqlite") else {}, pool_pre_ping=True)
    if url.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def _pragma(conn, _):  # pragma: no cover - sqlite tuning
            cur = conn.cursor()
            cur.execute("PRAGMA journal_mode=WAL")
            cur.execute("PRAGMA synchronous=NORMAL")
            cur.close()
    Base.metadata.create_all(engine)
    return engine


def make_sessionmaker(engine):
    return sessionmaker(engine, expire_on_commit=False)
