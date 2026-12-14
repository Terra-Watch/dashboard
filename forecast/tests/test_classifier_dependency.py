"""classifier_v2.joblib is a pickled LightGBM Booster ({"model": booster}); refresh_fire.py and post_hotspot_quality.py load it, so lightgbm must be in forecast/requirements.txt.
This round-trips a tiny Booster through joblib and detection_quality.score. No network, no real data."""
import os, sys, tempfile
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
