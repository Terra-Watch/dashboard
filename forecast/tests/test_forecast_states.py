import os, sys

import pandas as pd
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../live"))
from bundle import selected_cells  # noqa: E402


def test_forecast_states_cuts_cells_and_keeps_bundle_rows(tmp_path, monkeypatch):
    path = tmp_path / "cells.parquet"
    pd.DataFrame({"cell_id": [1, 2, 3], "state": ["MP", "TN", "KA"]}).to_parquet(path)
    monkeypatch.delenv("FORECAST_STATES", raising=False)
    assert len(selected_cells(path)) == 3
    monkeypatch.setenv("FORECAST_STATES", "TN, KA")
    assert list(selected_cells(path).index) == [1, 2]   # bundle rows, used to read per-cell bundle arrays
    monkeypatch.setenv("FORECAST_STATES", "XX")
    with pytest.raises(ValueError):
        selected_cells(path)
