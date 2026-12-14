"""classifier_v2.joblib is a pickled LightGBM Booster ({"model": booster}); refresh_fire.py and post_hotspot_quality.py load it, so lightgbm must be in forecast/requirements.txt.
This round-trips a tiny Booster through joblib and detection_quality.score. No network, no real data.
The daily job once failed on a missing shapely (imported lazily in detection_quality), so every third-party import under forecast/live must also be importable,
and the industrial-feature functions that need shapely are run on a tiny polygon."""
import ast, importlib, importlib.util, json, os, sys, tempfile
import numpy as np, pandas as pd
import joblib, lightgbm as lgb

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "live"))
import detection_quality as Q  # noqa: E402


def test_a_pickled_booster_loads_and_scores_in_zero_to_one():
    rng = np.random.default_rng(0)
    x = pd.DataFrame(rng.random((200, len(Q.FEATURES))), columns=Q.FEATURES); y = (x[Q.FEATURES[0]] > 0.5).astype(int)
    booster = lgb.train({"objective": "binary", "num_threads": 1, "verbosity": -1, "seed": 0}, lgb.Dataset(x, y), num_boost_round=5)
    with tempfile.TemporaryDirectory() as t:
        joblib.dump({"model": booster}, f"{t}/classifier_v2.joblib")
        model = joblib.load(f"{t}/classifier_v2.joblib")["model"]
    p = Q.score(model, x.head(7))
    assert len(p) == 7 and np.isfinite(p).all() and ((p >= 0) & (p <= 1)).all()


def test_every_third_party_import_in_live_is_installed():
    live = os.path.join(os.path.dirname(__file__), "..", "live")
    local = {os.path.splitext(f)[0] for _, _, fs in os.walk(live) for f in fs if f.endswith(".py")}  # incl. vendor/
    mods = set()
    for root, _, fs in os.walk(live):
        for f in fs:
            if not f.endswith(".py"): continue
            for n in ast.walk(ast.parse(open(os.path.join(root, f)).read())):  # walks imports inside functions too
                if isinstance(n, ast.Import): mods |= {a.name.split(".")[0] for a in n.names}
                elif isinstance(n, ast.ImportFrom) and n.level == 0 and n.module: mods.add(n.module.split(".")[0])
    failed = []
    for m in sorted(mods - local - set(sys.stdlib_module_names)):
        try:
            # eccodes raises RuntimeError without the system library, which CI does not install: only prove the package is there
            if m != "eccodes": importlib.import_module(m)
            elif not importlib.util.find_spec(m): raise ImportError("package not installed")
        except ImportError as e: failed.append(f"{m}: {e}")
    assert not failed, "not installable from forecast/requirements.txt: " + "; ".join(failed)


def test_industrial_flags_on_a_tiny_polygon():
    sq = [[[80.0, 20.0], [80.001, 20.0], [80.001, 20.001], [80.0, 20.001], [80.0, 20.0]]]
    with tempfile.TemporaryDirectory() as t:
        with open(f"{t}/ind.geojsonseq", "w") as f:
            f.write("\x1e" + json.dumps({"type": "Feature", "properties": {"landuse": "industrial"}, "geometry": {"type": "Polygon", "coordinates": sq}}) + "\n")
        tree = Q.industrial_tree(f"{t}/ind.geojsonseq")
    flags = Q.industrial_flags([20.0005, 20.0005], [80.0005, 80.5], tree)  # inside; about 50 km east
    assert set(flags) == {"ind_0.5km", "ind_1km", "ind_2km"}
    for k, v in flags.items(): assert v.tolist() == [True, False], k
