"""Fire spread: where the next cells of an active fire are most likely to burn, ranked. Serves the archived runs written by fire-spread/scripts/62_outlook_run.py
and the live runs that fire-spread's job posts here (mode "live", kept in resq_spread_files because a read-only deployment has no disk).
Files of a run (runtime_data/fire_spread/<run>/events.json, <event>_<H>h.geojson, <event>_pixels.geojson, <event>_overlay.json, and skill.json with the measured validation numbers).
It is a ranking of cells within 8 km of the fire, not a calibrated probability, not a timing and not wind-driven; every response carries that note.
A run lists the look-ahead it holds per fire (`horizons`). Current runs hold one outlook, stored under 48: the 24 h and 48 h models rank the cells almost
identically, so one map is served; the 24 key is still accepted for older runs."""
import hmac
import json
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import APIRouter, Body, Depends, Header, HTTPException

from .. import risk_settings

from ..core.permissions import in_communities, ranger_communities, user_scopes
from ..core.security import require_risk_roles
from ..services.ingest import tag_state

router = APIRouter(prefix="/api/fire-spread", tags=["fire-spread"])

ROLES = ("range_officer", "control_room_operator", "incident_commander")
HORIZONS = (24, 48)
_SAFE = re.compile(r"^[A-Za-z0-9T_-]{1,60}$")
_LIVE = re.compile(r"^live-outlook-\d{8}T\d{4}$")
_LIVE_FILE = re.compile(r"^[A-Za-z0-9T_-]{1,60}_(48h\.geojson|pixels\.geojson|places_48h\.geojson|roads_48h\.geojson|overlay\.json)$")
MAX_FILES_BYTES = 2_000_000      # one fire's files; the hosting limit for a request body is 4.5 MB
KEEP_DAYS = 14


def _root() -> Path:
    """FIRE_SPREAD_DIR if set; else runtime_data/fire_spread when it holds a run; else the archived runs shipped with the code (app/fire_spread_data), which is what a read-only
    serverless deployment sees, because runtime_data is not part of the repository."""
    if os.environ.get("FIRE_SPREAD_DIR"):
        return Path(os.environ["FIRE_SPREAD_DIR"])
    local = Path(__file__).resolve().parents[2] / "runtime_data" / "fire_spread"
    return local if local.is_dir() and any(local.glob("*/events.json")) else Path(__file__).resolve().parents[1] / "fire_spread_data"


def _json(path: Path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        raise HTTPException(status_code=404, detail="Not available") from None


def _db(sql: str, **params) -> list:
    """Rows of the posted live runs; none when FIRE_SPREAD_DIR is used instead. A database error is raised, so an outage does not read as "no outlook"."""
    if os.environ.get("FIRE_SPREAD_DIR"):
        return []
    from sqlalchemy import text
    from ..database.session import engine
    with engine.begin() as db:
        result = db.execute(text(sql), params)
        return result.all() if result.returns_rows else []


def _read(run: str, name: str) -> dict:
    """One file of a run: a posted live run from the database, anything else from the run folder. A live run exists once its events.json is stored (posted last)."""
    if _LIVE.match(run):
        rows = _db("SELECT body FROM resq_spread_files WHERE run = :r AND name = :n", r=run, n=name)
        if rows:
            return rows[0][0]
    return _json(_root() / run / name)


def _latest(mode: str | None) -> tuple[str, dict]:
    """(run, events) of the run with the latest moment; `mode` keeps only that kind (the page asks for "replay" to show the examples beside a live run)."""
    runs = [(p.name, _json(p / "events.json")) for p in _root().glob("*") if (p / "events.json").is_file()] if _root().is_dir() else []
    if mode != "replay":                       # the examples are files: a database outage must not take them down
        runs += [(r[0], r[1]) for r in _db("SELECT run, body FROM resq_spread_files WHERE name = 'events.json' ORDER BY body->>'at' DESC LIMIT 1")]
    runs = [x for x in runs if mode is None or x[1].get("mode") == mode]
    if not runs:
        raise HTTPException(status_code=404, detail="No fire spread run is available yet")
    return max(runs, key=lambda x: str(x[1].get("at", "")))       # by the moment the run describes, not by its folder name


def _visible(fires: list[dict], user: dict) -> list[dict]:
    """The fires this person may see: all for an admin, inside the community for a ranger, inside their states otherwise (same rule as the risk map)."""
    if user["role"] == "admin":
        return fires
    circles = ranger_communities(user)
    if circles:
        return [f for f in fires if in_communities(circles, f["lat"], f["lon"])]
    scopes = user_scopes(user["id"])
    return [f for f in fires if tag_state(f["lat"], f["lon"]) in scopes]


def _event_file(run: str, event: str, suffix: str, user: dict) -> dict:
    if not _SAFE.match(run) or not _SAFE.match(event) or event not in {f["event"] for f in _visible(_read(run, "events.json")["fires"], user)}:
        raise HTTPException(status_code=404, detail="Not available")
    return _read(run, f"{event}_{suffix}")


def _ingest_guard(token: str | None) -> None:
    expected = risk_settings.spread_ingest_token()
    if not expected:
        raise HTTPException(status_code=404, detail="Not found")
    if not token or not hmac.compare_digest(token.encode(), expected.encode()):
        raise HTTPException(status_code=403, detail="Not allowed")


def _put(run: str, name: str, body: dict) -> None:
    payload = json.dumps(body, separators=(",", ":"))
    if os.environ.get("FIRE_SPREAD_DIR"):
        d = Path(os.environ["FIRE_SPREAD_DIR"]) / run; d.mkdir(parents=True, exist_ok=True)
        tmp = d / f"{name}.tmp"; tmp.write_text(payload); tmp.replace(d / name)
        return
    _db("""INSERT INTO resq_spread_files (run, name, body) VALUES (:r, :n, CAST(:b AS JSONB))
        ON CONFLICT (run, name) DO UPDATE SET body = excluded.body, received_at = now()""", r=run, n=name, b=payload)


def _position(x) -> bool:
    return isinstance(x, dict) and all(type(x.get(k)) in (int, float) and abs(x[k]) <= limit for k, limit in (("lat", 90), ("lon", 180)))


def _past(at) -> bool:
    """A time with a zone that is not ahead of now: a run dated in the future would stay "latest" for good."""
    try:
        return datetime.fromisoformat(str(at)) <= datetime.now(timezone.utc) + timedelta(hours=1)
    except (ValueError, TypeError):
        return False


def _scored(body: dict) -> bool:
    """Model numbers must never arrive: only bands (a rank) are accepted."""
    return any({"score", "prob", "probability"} & set((f or {}).get("properties") or {}) for f in body.get("features") or [] if isinstance(f, dict))


@router.post("/runs/{run}/files")
def ingest_files(run: str, files: dict = Body(...), x_ingest_token: str | None = Header(None)):
    """The live job posts one fire's files here ({file name: JSON object}), before the run's events."""
    _ingest_guard(x_ingest_token)
    if not _LIVE.match(run) or not files or any(not _LIVE_FILE.match(n) or not isinstance(v, dict) or _scored(v) for n, v in files.items()) or len(json.dumps(files)) > MAX_FILES_BYTES:
        raise HTTPException(status_code=422, detail="Not live spread files")
    for name, body in files.items():
        _put(run, name, body)
    return {"stored": len(files)}


@router.post("/runs")
def ingest(body: dict = Body(...), x_ingest_token: str | None = Header(None)):
    """The live job posts the run's events (with its skill numbers) last; the run is served from then on. A run with no active fire has an empty list."""
    _ingest_guard(x_ingest_token)
    run, fires = str(body.get("run", "")), body.get("fires")
    unranked = body.get("unranked", [])
    if (not _LIVE.match(run) or body.get("mode") != "live" or not _past(body.get("at")) or not isinstance(fires, list) or len(fires) > 50
            or not isinstance(unranked, list) or len(unranked) > 1000 or not all(map(_position, unranked))):
        raise HTTPException(status_code=422, detail="Not a live spread run")
    for f in fires:
        if not _position(f) or not {"event", "lat", "lon", "horizons", "n_detections", "first_detection"} <= f.keys() or not _SAFE.match(str(f["event"])):
            raise HTTPException(status_code=422, detail="Not a live spread run")
        for suffix in ("48h.geojson", "pixels.geojson"):
            try:
                _read(run, f"{f['event']}_{suffix}")
            except HTTPException:
                raise HTTPException(status_code=422, detail=f"Files of {f['event']} are missing") from None
    _put(run, "events.json", body)
    _db(f"DELETE FROM resq_spread_files WHERE received_at < now() - interval '{KEEP_DAYS} days'")
    return {"stored": run, "fires": len(fires)}


@router.get("/runs/latest")
def latest(mode: str | None = None, user: dict = Depends(require_risk_roles(*ROLES))):
    run, body = _latest(mode)
    body = dict(body)
    body["fires"] = _visible(body["fires"], user)
    body.pop("skipped", None)                                       # the job's own record; it would count fires outside the person's area
    if "unranked" in body:
        body["not_ranked"] = len(_visible(body.pop("unranked"), user))
    if not body.get("skill"):                                       # a live run carries it; a run folder has skill.json beside or above it
        own = _root() / run / "skill.json"
        skill = own if own.is_file() else _root() / "skill.json"
        body["skill"] = _json(skill) if skill.is_file() else None
    return body


@router.get("/{run}/{event}/pixels")
def pixels(run: str, event: str, user: dict = Depends(require_risk_roles(*ROLES))):
    return _event_file(run, event, "pixels.geojson", user)


@router.get("/{run}/{event}/overlay")
def overlay(run: str, event: str, user: dict = Depends(require_risk_roles(*ROLES))):
    """The ranking as a heat picture and a hillshade picture (data URLs) with the four corner coordinates they are placed at. Absent in older runs."""
    return _event_file(run, event, "overlay.json", user)


@router.get("/{run}/{event}/burned/{horizon}")
def burned(run: str, event: str, horizon: int, user: dict = Depends(require_risk_roles(*ROLES))):
    """What MODIS later showed burned, for archived (replay) fires only; the file is absent for a live fire."""
    if horizon not in HORIZONS:
        raise HTTPException(status_code=404, detail="Horizon must be 24 or 48 hours")
    return _event_file(run, event, f"burned_{horizon}h.geojson", user)


@router.get("/{run}/{event}/layer/{name}/{horizon}")
def layer(run: str, event: str, name: str, horizon: int, user: dict = Depends(require_risk_roles(*ROLES))):
    """What the bands run over: named places and public buildings (name = places) or roads and tracks (name = roads), from OpenStreetMap."""
    if horizon not in HORIZONS or name not in ("places", "roads"):
        raise HTTPException(status_code=404, detail="Not available")
    return _event_file(run, event, f"{name}_{horizon}h.geojson", user)


@router.get("/{run}/{event}/{horizon}")
def bands(run: str, event: str, horizon: int, user: dict = Depends(require_risk_roles(*ROLES))):
    if horizon not in HORIZONS:
        raise HTTPException(status_code=404, detail="Horizon must be 24 or 48 hours")
    return _event_file(run, event, f"{horizon}h.geojson", user)
