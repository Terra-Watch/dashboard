"""The fire spread route serves the files of the scoring job read-only, only for fires the person may see, and rejects anything that is not a plain run or event name."""
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app.core import security
from app.routers import fire_spread

UK = (30.3, 78.0)          # tag_state: UK
OD = (20.3, 85.8)          # tag_state: OD


class FireSpreadTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.TemporaryDirectory()
        root = Path(cls.tmp.name)
        run = root / "replay-20250312T1200"
        run.mkdir()
        fires = [{"event": "a1", "lat": UK[0], "lon": UK[1]}, {"event": "b2", "lat": OD[0], "lon": OD[1]}]
        json.dump({"run": run.name, "mode": "replay", "fires": fires, "note": "ranking"}, open(run / "events.json", "w"))
        json.dump({"validated": True}, open(root / "skill.json", "w"))
        for e in ("a1", "b2"):
            json.dump({"type": "FeatureCollection", "features": [], "event": e}, open(run / f"{e}_48h.geojson", "w"))
            json.dump({"type": "FeatureCollection", "features": []}, open(run / f"{e}_pixels.geojson", "w"))
            json.dump({"type": "FeatureCollection", "features": [], "burned": True}, open(run / f"{e}_burned_48h.geojson", "w"))
            json.dump({"type": "FeatureCollection", "features": []}, open(run / f"{e}_places_48h.geojson", "w"))
            json.dump({"coordinates": [[0, 1], [1, 1], [1, 0], [0, 0]], "heat": "data:image/webp;base64,AA==", "terrain": "data:image/webp;base64,AA=="}, open(run / f"{e}_overlay.json", "w"))
        json.dump({"own": True}, open(run / "skill.json", "w"))
        cls._env = patch.dict(os.environ, {"FIRE_SPREAD_DIR": str(root)})
        cls._env.start()
        cls._secret = patch.object(security, "RESQ_SECRET_KEY", "test-only-secret-with-more-than-32-bytes")
        cls._secret.start()
        cls._active = patch.object(security, "_confirm_active", side_effect=lambda identity: identity)
        cls._active.start()
        app = FastAPI()
        app.include_router(fire_spread.router)
        cls.app = app

    @classmethod
    def tearDownClass(cls) -> None:
        for p in (cls._active, cls._secret, cls._env):
            p.stop()
        cls.tmp.cleanup()

    def client(self, role="admin"):
        return TestClient(self.app, headers={"Authorization": f"Bearer {security.make_access_token(1, role)}"})

    def test_admin_sees_every_fire_and_the_skill_numbers(self):
        body = self.client().get("/api/fire-spread/runs/latest").json()
        self.assertEqual({f["event"] for f in body["fires"]}, {"a1", "b2"})
        self.assertEqual(body["skill"], {"own": True})           # the run carries its own skill file

    def test_a_person_scoped_to_one_state_sees_only_that_fire(self):
        with patch.object(fire_spread, "ranger_communities", return_value=None), patch.object(fire_spread, "user_scopes", return_value={"UK"}):
            c = self.client("range_officer")
            self.assertEqual([f["event"] for f in c.get("/api/fire-spread/runs/latest").json()["fires"]], ["a1"])
            self.assertEqual(c.get("/api/fire-spread/replay-20250312T1200/a1/48").status_code, 200)
            self.assertEqual(c.get("/api/fire-spread/replay-20250312T1200/b2/48").status_code, 404)      # another state's fire is not shown by guessing its name

    def test_horizon_and_names_are_checked(self):
        c = self.client()
        self.assertEqual(c.get("/api/fire-spread/replay-20250312T1200/a1/72").status_code, 404)
        self.assertEqual(c.get("/api/fire-spread/replay-20250312T1200/a1/24").status_code, 404)      # no such file written
        self.assertEqual(c.get("/api/fire-spread/replay-20250312T1200/a1/pixels").status_code, 200)
        self.assertEqual(c.get("/api/fire-spread/..%2F..%2Fetc/a1/48").status_code, 404)
        self.assertEqual(c.get("/api/fire-spread/replay-20250312T1200/..%2Fa1/48").status_code, 404)

    def test_the_burned_overlay_and_a_run_specific_skill(self):
        c = self.client()
        self.assertEqual(c.get("/api/fire-spread/replay-20250312T1200/a1/burned/48").json()["burned"], True)
        self.assertEqual(c.get("/api/fire-spread/replay-20250312T1200/a1/burned/24").status_code, 404)      # no such file written
        self.assertEqual(c.get("/api/fire-spread/replay-20250312T1200/b2/burned/48").status_code, 200)
        own = Path(self.tmp.name) / "replay-20250312T1200" / "skill.json"; own.rename(own.with_suffix(".off"))
        try: self.assertEqual(c.get("/api/fire-spread/runs/latest").json()["skill"], {"validated": True})      # without one, the folder's skill file is used
        finally: own.with_suffix(".off").rename(own)

    def test_places_layer_is_served_and_checked(self):
        c = self.client()
        self.assertEqual(c.get("/api/fire-spread/replay-20250312T1200/a1/layer/places/48").status_code, 200)
        self.assertEqual(c.get("/api/fire-spread/replay-20250312T1200/a1/layer/roads/48").status_code, 404)       # no such file written
        self.assertEqual(c.get("/api/fire-spread/replay-20250312T1200/a1/layer/secrets/48").status_code, 404)      # only places and roads

    def test_the_overlay_pictures_are_served_only_for_a_visible_fire(self):
        body = self.client().get("/api/fire-spread/replay-20250312T1200/a1/overlay").json()
        self.assertEqual(len(body["coordinates"]), 4)
        self.assertTrue(body["heat"].startswith("data:image/"))
        self.assertEqual(self.client().get("/api/fire-spread/replay-20250312T1200/zz/overlay").status_code, 404)

    def test_a_role_without_risk_access_is_refused(self):
        self.assertEqual(self.client("citizen").get("/api/fire-spread/runs/latest").status_code, 403)

    def test_the_latest_run_is_the_one_with_the_latest_moment_whatever_its_name(self):
        with tempfile.TemporaryDirectory() as root:
            for name, at in (("replay-2025", "2025-03-12 12:00:00+00:00"), ("live-2026", "2026-11-04 08:17:00+00:00"), ("a-old", "2020-01-01 00:00:00+00:00")):
                (Path(root) / name).mkdir()
                json.dump({"run": name, "mode": "x", "fires": [], "at": at, "note": ""}, open(Path(root) / name / "events.json", "w"))
            with patch.dict(os.environ, {"FIRE_SPREAD_DIR": root}):
                self.assertEqual(self.client().get("/api/fire-spread/runs/latest").json()["run"], "live-2026")

    def test_the_archived_runs_shipped_with_the_code_are_the_default(self):
        with patch.dict(os.environ, {"FIRE_SPREAD_DIR": ""}):
            self.assertTrue(any(fire_spread._root().glob("*/events.json")))                       # a deployment without runtime_data still has a run to show

    def test_no_run_gives_a_plain_404(self):
        with tempfile.TemporaryDirectory() as empty, patch.dict(os.environ, {"FIRE_SPREAD_DIR": empty}):
            self.assertEqual(self.client().get("/api/fire-spread/runs/latest").status_code, 404)

    def test_the_live_job_posts_files_then_events_and_the_run_is_served(self):
        with tempfile.TemporaryDirectory() as root, patch.dict(os.environ, {"FIRE_SPREAD_DIR": root, "SPREAD_INGEST_TOKEN": "t0ken"}):
            c, run, h = self.client(), "live-outlook-20270210T1030", {"X-Ingest-Token": "t0ken"}
            empty = {"type": "FeatureCollection", "features": []}
            events = {"run": run, "mode": "live", "at": "2026-02-10 10:30:00+00:00", "skill": {"own": 1}, "note": "ranking",
                      "fires": [{"event": "live-1", "lat": UK[0], "lon": UK[1], "horizons": {"48": {}}, "n_detections": 4, "first_detection": "2027-02-10 08:00:00+00:00"}]}
            self.assertEqual(c.post("/api/fire-spread/runs", json=events).status_code, 403)                          # no token
            self.assertEqual(c.post("/api/fire-spread/runs", json=events, headers=h).status_code, 422)               # files not there yet
            files = f"/api/fire-spread/runs/{run}/files"
            self.assertEqual(c.post(files, json={"../x.geojson": empty}, headers=h).status_code, 422)
            self.assertEqual(c.post(files, json={"live-1_48h.geojson": {"features": [{"properties": {"score": 0.4}}]}}, headers=h).status_code, 422)
            self.assertEqual(c.post("/api/fire-spread/runs/replay-20250312T1200/files", json={"a1_48h.geojson": empty}, headers=h).status_code, 422)      # archived runs cannot be written
            self.assertEqual(c.post(files, json={"live-1_48h.geojson": empty, "live-1_pixels.geojson": empty}, headers=h).status_code, 200)
            fire = events["fires"][0]
            for wrong in ({"at": "2999-01-01 00:00:00+00:00"}, {"at": "soon"}, {"fires": [{**fire, "lat": "north"}]}, {"unranked": [{"lat": 91, "lon": 0}]}):
                self.assertEqual(c.post("/api/fire-spread/runs", json={**events, **wrong}, headers=h).status_code, 422, wrong)
            events.update(skipped=[{"event": "x"}], unranked=[{"lat": UK[0], "lon": UK[1]}, {"lat": OD[0], "lon": OD[1]}], not_ranked=2)
            self.assertEqual(c.post("/api/fire-spread/runs", json=events, headers=h).status_code, 200)
            with patch.object(fire_spread, "ranger_communities", return_value=None), patch.object(fire_spread, "user_scopes", return_value={"UK"}):
                scoped = self.client("range_officer").get("/api/fire-spread/runs/latest").json()
            self.assertEqual((scoped["not_ranked"], "skipped" in scoped, "unranked" in scoped), (1, False, False))     # only the person's own area is counted
            body = c.get("/api/fire-spread/runs/latest").json()
            self.assertEqual((body["mode"], body["skill"]), ("live", {"own": 1}))
            self.assertEqual(c.get(f"/api/fire-spread/{run}/live-1/48").status_code, 200)
            self.assertEqual(c.get(f"/api/fire-spread/{run}/live-1/burned/48").status_code, 404)
            self.assertEqual(c.get("/api/fire-spread/runs/latest?mode=replay").status_code, 404)

    def test_a_live_run_is_kept_in_the_database_when_there_is_no_run_folder(self):
        from sqlalchemy import text
        from app.database.session import engine, init_db
        try:
            init_db()
        except Exception as e:
            self.skipTest(f"no database: {type(e).__name__}")
        run, h = "live-outlook-20000101T0000", {"X-Ingest-Token": "t0ken"}
        events = {"run": run, "mode": "live", "at": str(datetime.now(timezone.utc)), "skill": {"own": 1}, "note": "ranking", "fires": []}
        with patch.dict(os.environ, {"FIRE_SPREAD_DIR": "", "SPREAD_INGEST_TOKEN": "t0ken"}):
            try:
                c = self.client()
                self.assertEqual(c.post("/api/fire-spread/runs", json=events, headers=h).status_code, 200)
                self.assertEqual(c.get("/api/fire-spread/runs/latest").json()["run"], run)
                with patch.object(fire_spread, "_db", side_effect=AssertionError("the examples need no database")):
                    self.assertEqual(c.get("/api/fire-spread/runs/latest?mode=replay").json()["mode"], "replay")
            finally:
                with engine.begin() as db:
                    db.execute(text("DELETE FROM resq_spread_files WHERE run = :r"), {"r": run})

    def test_without_a_token_the_ingest_route_does_not_exist(self):
        with patch.dict(os.environ, {"SPREAD_INGEST_TOKEN": ""}):
            self.assertEqual(self.client().post("/api/fire-spread/runs", json={}, headers={"X-Ingest-Token": "x"}).status_code, 404)


if __name__ == "__main__":
    unittest.main()
