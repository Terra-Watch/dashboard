"""Build the area forecast of one run: python area_forecast_job.py RUN_DIR --cells CELLS.parquet --fire FIRE_STORE.parquet --levels LEVELS.json [--places PLACES.parquet] [--runs RUNS_DIR]
Reads RUN_DIR/scores.parquet and run.json (score_daily.py) and writes RUN_DIR/area_forecast.json. A record of the last complete day is added (key "yesterday") when the fire store holds its detections."""
import argparse, json, os, sys
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import area_forecast as AF  # noqa: E402


def make(run_dir, cells_path, fire_path, levels_path, places_path=None, runs_dir=None):
    info = json.load(open(f"{run_dir}/run.json")); scores = pd.read_parquet(f"{run_dir}/scores.parquet"); levels = AF.load_levels(levels_path)
    places = pd.read_parquet(places_path) if places_path and os.path.exists(places_path) else None
    names_path = os.path.join(os.path.dirname(__file__), "..", "data", "cell_names.json")       # protected area or forest each cell lies in (forecast/build_cell_names.py)
    cell_names = json.load(open(names_path)) if os.path.exists(names_path) else None
    fd = pd.Timestamp(info["forecast_date"]); root = runs_dir or os.path.dirname(run_dir)
    def issued(days_before):
        path = f"{root}/{(fd - pd.Timedelta(days=days_before)).date()}/area_forecast.json"
        return json.load(open(path)) if os.path.exists(path) else None
    prev = issued(2)              # the run issued the day before this one: what the change is measured against
    done = issued(3); record = None   # its forecast day is over; the issue day itself is only part seen when this runs
    if done:
        fire = pd.read_parquet(fire_path); cells = pd.read_parquet(cells_path, columns=["cell_id", "lat", "lon"])
        d = fire[pd.to_datetime(fire.date).dt.normalize() == pd.Timestamp(done["date"])]
        if "forest" in d: d = d[d.forest.astype(bool)]
        if len(d): record = {"date": done["date"], **AF.outcome_of(done, cells, d.cell_id.values, levels["block_deg"])}
    degraded = info.get("degraded") or []
    out = AF.build(fd, scores, levels, places=places, cell_names=cell_names, previous=prev, mode=info.get("mode", "live"), model={"id": info["model_id"], "version": info["model_version"], "degraded": degraded}, issued_at=info["issued_at"])
    out["status"] = info.get("status"); out["coverage"] = info.get("coverage")
    if record: out["yesterday"] = record
    json.dump(out, open(f"{run_dir}/area_forecast.json", "w"), separators=(",", ":")); return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("run_dir"); [ap.add_argument(f"--{k}", required=(k in ("cells", "fire", "levels"))) for k in ("cells", "fire", "levels", "places", "runs")]; a = ap.parse_args()
    o = make(a.run_dir, a.cells, a.fire, a.levels, a.places, a.runs); print(json.dumps({"date": o["date"], "summary": o["summary"], "yesterday": o.get("yesterday")}))
