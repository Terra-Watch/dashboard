import os
import sys
import unittest
from unittest.mock import patch

import httpx

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "live"))
import post_hotspots  # noqa: E402


class HotspotRequestTests(unittest.TestCase):
    def test_retry_failure_names_stage_without_leaking_request_url(self):
        with patch.object(post_hotspots, "retry", side_effect=httpx.ConnectError("https://example.test/key-secret")):
            with self.assertRaisesRegex(RuntimeError, "FIRMS fetch VIIRS_NOAA20_NRT failed") as error:
                post_hotspots._request("FIRMS fetch VIIRS_NOAA20_NRT", lambda: None, httpx)
        self.assertNotIn("key-secret", str(error.exception))


if __name__ == "__main__":
    unittest.main()
