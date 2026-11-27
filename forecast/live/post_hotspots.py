"""Fetch recent NASA FIRMS VIIRS detections for India and post them to the dashboard."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from retry import retry  # noqa: E402

SOURCES = ("VIIRS_SNPP_NRT", "VIIRS_NOAA20_NRT")
BBOX = "68,6,98,36"
DAYS = 2


def _request(stage, fn, httpx):
    print(f"Starting {stage}", flush=True)
    try:
        return retry(
            fn,
            deadline_s=180,
            first_wait=3,
            ceiling=30,
            retry_on=(httpx.TransportError,),
            log=lambda message: print(f"{stage}: {message}", flush=True),
        )
    except httpx.TransportError as exc:
        # Do not print request URLs: the FIRMS URL contains its API key.
        raise RuntimeError(f"{stage} failed after retries ({type(exc).__name__})") from None


def main():
    import httpx

    key, token = os.environ["FIRMS_MAP_KEY"], os.environ["RISK_INGEST_TOKEN"]
    base = os.environ["RISK_INGEST_URL"].split("/api/")[0] + "/api/feeds/hotspots/csv"

    def transient(response):
        if response.status_code == 429 or response.status_code >= 500:
            raise httpx.TransportError(f"temporary HTTP {response.status_code}")
        return response

    with httpx.Client(timeout=60) as client:
        for source in SOURCES:
            response = _request(
                f"FIRMS fetch {source}",
                lambda: transient(client.get(
                    f"https://firms.modaps.eosdis.nasa.gov/api/area/csv/{key}/{source}/{BBOX}/{DAYS}"
                )),
                httpx,
            )
            if response.status_code != 200:
                raise RuntimeError(f"FIRMS fetch {source} failed: HTTP {response.status_code}")

            rows = max(0, len(response.text.strip().splitlines()) - 1)
            print(f"FIRMS fetch {source} returned {rows} detections", flush=True)
            posted = _request(
                f"Dashboard post {source}",
                lambda: transient(client.post(
                    base,
                    params={"satellite": source},
                    content=response.content,
                    headers={"X-Ingest-Token": token, "content-type": "text/csv"},
                )),
                httpx,
            )
            if posted.status_code != 200:
                raise RuntimeError(f"Dashboard post {source} failed: HTTP {posted.status_code}")
            print(f"Dashboard post {source} succeeded: {posted.json()}", flush=True)


if __name__ == "__main__":
    main()
