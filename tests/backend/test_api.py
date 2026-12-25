import struct
import time

import pytest
from fastapi.testclient import TestClient

from emb_api.main import create_app
from emb_api.settings import Settings

ADMIN = {"X-Admin-Token": "test-admin"}


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    db = tmp_path_factory.mktemp("db") / "t.db"
    s = Settings(database_url=f"sqlite:///{db}", admin_token="test-admin", ticks_per_second=200,
                 checkpoint_interval=100, trial_min_view_ms=0, research_population=150, snapshot_hz=20,
                 trials_per_session_per_hour=50, sessions_per_ip_per_hour=50)
    app = create_app(s)
    with TestClient(app) as c:
        time.sleep(1.5)
        yield c


def test_health_and_universes(client):
    assert client.get("/api/health").json()["ok"]
    hosts = {h["name"]: h for h in client.get("/api/universes").json()["hosts"]}
    assert set(hosts) == {"sandbox", "research"}
    assert [u["name"] for u in hosts["research"]["universes"]] == list("ABCDE")
    assert client.get("/api/brand").json()["organization"] == "EMBER"


def test_websocket_stream(client):
    with client.websocket_connect("/ws/universe/sandbox.S") as ws:
        hello = ws.receive_json()
        assert hello["type"] == "hello"
        appear = ws.receive_json()
        assert appear["type"] == "appear" and len(appear["organisms"]) > 10
        assert "primary_rgb" in appear["organisms"][0]
        frame = ws.receive_bytes()
        magic, tick, n, nf, w, h = struct.unpack("<IIIIff", frame[:24])
        assert magic == 0x31424D45 and n > 0
        assert len(frame) == 24 + n * 4 + n * 20 + nf * 8


def test_participation_requires_consent_for_research(client):
    tok = client.post("/api/participation/session", json={"research_consent": False}).json()["token"]
    r = client.post("/api/participation/trials", json={"context": "research"}, headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 403
    r = client.post("/api/participation/trials", json={"context": "sandbox"}, headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 200


def test_research_trial_allocates_with_matched_control(client):
    tok = client.post("/api/participation/session", json={"research_consent": True}).json()["token"]
    H = {"Authorization": f"Bearer {tok}"}
    for _ in range(4):
        t = client.post("/api/participation/trials", json={"context": "research"}, headers=H).json()
        assert len(t["candidates"]) == 4
        assert all("id" not in c["phenotype"] and "energy" not in c["phenotype"] for c in t["candidates"])
        r = client.post(f"/api/participation/trials/{t['trial_id']}/decision", json={"slot": 0, "decision_ms": 1500}, headers=H)
        assert r.status_code == 200 and r.json()["status"] in ("recorded",)
        r2 = client.post(f"/api/participation/trials/{t['trial_id']}/decision", json={"slot": 0}, headers=H)
        assert r2.status_code == 404  # one decision per trial
    time.sleep(1.0)
    client.post("/api/admin/hosts/research/checkpoint", headers=ADMIN)
    allocs = client.get("/api/research/export/allocations.json").json()["rows"]
    by_u = {}
    for a in allocs:
        by_u.setdefault(a["universe"], 0)
        by_u[a["universe"]] += 1
    assert by_u.get("research.B", 0) + by_u.get("research.D", 0) >= 3
    assert by_u.get("research.B", 0) == by_u.get("research.C", 0)
    assert by_u.get("research.D", 0) == by_u.get("research.E", 0)
    trials = client.get("/api/research/export/trials.json").json()["rows"]
    assert all(len(t["genomes"]) == len(t["candidates"]) for t in trials)
    ov = client.get("/api/research/overview").json()
    assert ov["human"]["trials"] >= 4


def test_admin_requires_token(client):
    assert client.get("/api/admin/hosts").status_code == 401
    assert client.get("/api/admin/hosts", headers=ADMIN).status_code == 200


def test_inspection_lineage_and_export(client):
    time.sleep(1.0)
    living = client.get("/api/universes/sandbox.S/living?limit=5").json()["organisms"]
    oid = living[0]["id"]
    client.post("/api/admin/hosts/sandbox/checkpoint", headers=ADMIN)
    r = client.get(f"/api/universes/sandbox.S/organisms/{oid}")
    assert r.status_code == 200
    d = r.json()
    assert d["state"]["alive"] and len(d["brain_weights"]["W1"]) == 8
    anc = client.get(f"/api/universes/sandbox.S/organisms/{oid}/ancestors").json()["ancestors"]
    assert anc[0]["id"] == oid and len(anc) == living[0]["generation"] + 1
    csv = client.get("/api/research/export/metrics.csv?universe=sandbox.S")
    assert csv.status_code == 200 and "population" in csv.text.splitlines()[0]


def test_checkpoint_replay_verification(client):
    a = client.post("/api/admin/hosts/research/checkpoint", headers=ADMIN).json()["tick"]
    tok = client.post("/api/participation/session", json={"research_consent": True}).json()["token"]
    H = {"Authorization": f"Bearer {tok}"}
    t = client.post("/api/participation/trials", json={"context": "research"}, headers=H).json()
    client.post(f"/api/participation/trials/{t['trial_id']}/decision", json={"slot": 1}, headers=H)
    time.sleep(0.5)
    b = client.post("/api/admin/hosts/research/checkpoint", headers=ADMIN).json()["tick"]
    assert b > a
    for u in "BC":
        r = client.post("/api/admin/replay-verify", json={"universe": f"research.{u}", "from_tick": a, "to_tick": b}, headers=ADMIN).json()
        assert r["match"], r


def _replay_status(ws, tick):
    for _ in range(500):
        m = ws.receive()
        if m.get("text"):
            import json
            msg = json.loads(m["text"])
            if msg["type"] == "replay" and msg["tick"] == tick:
                return msg
    raise AssertionError(f"no replay status for tick {tick}")


def test_tick_level_replay_reproduces_recorded_interval(client):
    a = client.post("/api/admin/hosts/research/checkpoint", headers=ADMIN).json()["tick"]
    tok = client.post("/api/participation/session", json={"research_consent": True}).json()["token"]
    H = {"Authorization": f"Bearer {tok}"}
    t = client.post("/api/participation/trials", json={"context": "research"}, headers=H).json()
    client.post(f"/api/participation/trials/{t['trial_id']}/decision", json={"slot": 0}, headers=H)
    time.sleep(0.4)
    client.post("/api/admin/hosts/research/checkpoint", headers=ADMIN)
    with client.websocket_connect(f"/ws/replay/research.B?tick={a}") as ws:
        hello = ws.receive_json()
        assert hello["type"] == "hello" and hello["start"] == a and hello["end"] > a and hello["verifiable"]
        ws.send_json({"cmd": "seek", "tick": hello["end"]})
        assert _replay_status(ws, hello["end"])["verified"] is True
        mid = a + (hello["end"] - a) // 2
        ws.send_json({"cmd": "seek", "tick": mid})          # backwards seek via keyframes
        _replay_status(ws, mid)
        ws.send_json({"cmd": "speed", "value": 50})
        ws.send_json({"cmd": "play"})
        assert _replay_status(ws, hello["end"])["verified"] is True


def test_replay_unknown_universe(client):
    with client.websocket_connect("/ws/replay/nope.X?tick=0") as ws:
        assert ws.receive_json()["type"] == "error"


def test_history_and_restore(client):
    idx = client.get("/api/universes/sandbox.S/history").json()["checkpoints"]
    assert idx
    snap = client.get(f"/api/universes/sandbox.S/history/{idx[0]['tick']}").json()
    assert snap["population"] > 0
    ticks = client.get("/api/admin/hosts/sandbox/checkpoints", headers=ADMIN).json()["checkpoints"]
    r = client.post("/api/admin/hosts/sandbox/restore", json={"tick": ticks[0]["tick"]}, headers=ADMIN)
    assert r.status_code == 200
    assert r.json()["tick"] < ticks[0]["tick"] + 100


def test_sandbox_controls(client):
    r = client.post("/api/universes/sandbox.S/control", json={"action": "speed", "speed": 2})
    assert r.status_code == 200 and r.json()["speed"] == 2
    assert client.post("/api/universes/research.A/control", json={"action": "pause"}).status_code == 403


def test_inherited_mutations_use_live_parent_and_never_claim_false_identity(client):
    living = client.get("/api/universes/sandbox.S/living?limit=500").json()["organisms"]
    ids = {o["id"] for o in living}
    for o in living:
        d = client.get(f"/api/universes/sandbox.S/organisms/{o['id']}").json()
        if d["state"]["parent"] in ids:  # parent still alive: its genome comes from the live world
            assert isinstance(d["inherited_mutations"], list)
            return
        if d["state"]["parent"]:
            assert d["inherited_mutations"] is None or isinstance(d["inherited_mutations"], list)
