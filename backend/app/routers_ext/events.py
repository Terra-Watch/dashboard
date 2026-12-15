"""Outside context for the operations map: current India disaster alerts (GDACS) and the dates a Sentinel-2 satellite passed over a point.

Read-only and public data, so there is no state scope. Nothing here creates, verifies or assigns anything. Both answers come from other services and are treated as untrusted."""
import math
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

from ..core.regions import state_at, state_names
from ..core.security import require_roles

router = APIRouter(prefix='/api/ops/events', tags=['events'])
ROLES = ('control_room_operator', 'incident_commander', 'officer', 'field_crew', 'range_officer')
GDACS = 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH'
STAC = 'https://earth-search.aws.element84.com/v1/search'
TYPES = {'WF': 'fire', 'DR': 'drought', 'FL': 'flood', 'TC': 'cyclone'}
LEVELS = ('Green', 'Orange', 'Red')
DAYS = 60
CACHE_S = 15 * 60
_cache: dict = {'at': 0.0, 'body': None}


def _event(feature: dict) -> dict | None:
    """One GDACS feature as our record, or None when it is not an India event or does not look right."""
    try:
        p = feature['properties']
        lon, lat = (float(v) for v in feature['geometry']['coordinates'])
        kind = TYPES[p['eventtype']]
        url = p['url']['report']
        parts = urlsplit(url)
        if parts.scheme != 'https' or parts.hostname != 'www.gdacs.org':
            return None
        if not (math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
            return None
        countries = p.get('affectedcountries') or []
        if not any(c.get('iso3') == 'IND' for c in countries) and p.get('iso3') != 'IND':
            return None
        state = state_at(lat, lon)
        if state is None and len(countries) > 1:  # a regional alert centred outside India; a cyclone off the coast has India alone
            return None
        title = str(p['name'])
        if state and title.endswith(' in India'):  # many alerts share one name, so say where
            title = f'{title[:-len("India")]}{state_names()[state]}'
        return {'id': f"{p['eventtype']}{int(p['eventid'])}", 'type': kind, 'title': title[:200], 'level': p['alertlevel'] if p['alertlevel'] in LEVELS else 'Green',
                'started': str(p['fromdate'])[:10], 'updated': str(p.get('datemodified') or p['todate'])[:19] + 'Z', 'lat': lat, 'lon': lon, 'url': url}
    except (KeyError, TypeError, ValueError, AttributeError):
        return None


def _fetch_type(code: str, today) -> list[dict] | None:
    """India events of one type, or None when GDACS could not be read (204 means there are none)."""
    params = {'eventlist': code, 'country': 'India', 'fromdate': (today - timedelta(days=DAYS)).isoformat(), 'todate': today.isoformat(), 'alertlevel': ';'.join(LEVELS)}
    try:
        response = httpx.get(GDACS, params=params, timeout=20.0)
        if response.status_code == 204:
            return []
        response.raise_for_status()
        return [e for e in (_event(f) for f in response.json()['features']) if e]
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return None


@router.get('/news')
def news(user: dict = Depends(require_roles(*ROLES, 'citizen'))) -> dict:  # noqa: B008  official public alerts, so citizens read them too
    del user
    if _cache['body'] and time.time() - _cache['at'] < CACHE_S:
        return _cache['body']
    now = datetime.now(UTC)
    with ThreadPoolExecutor(max_workers=len(TYPES)) as pool:
        results = list(pool.map(lambda code: _fetch_type(code, now.date()), TYPES))
    if all(r is None for r in results):
        raise HTTPException(status_code=502, detail='Disaster alerts are not available right now')
    items = sorted({e['id']: e for r in results if r for e in r}.values(), key=lambda e: e['updated'], reverse=True)
    body = {'items': items, 'fetched_at': now.isoformat(), 'partial': any(r is None for r in results), 'source': 'GDACS'}
    # a half answer is asked for again after a minute, not on every page view while the source is struggling
    _cache.update(at=time.time() - (CACHE_S - 60 if body['partial'] else 0), body=body)
    return body


@router.get('/scenes')
def scenes(lat: float = Query(..., ge=6, le=38), lon: float = Query(..., ge=68, le=98), user: dict = Depends(require_roles(*ROLES))) -> dict:  # noqa: B008
    """Days a Sentinel-2 satellite passed over the point (India only), newest first, with the cloud share of the whole scene."""
    del user
    since = datetime.now(UTC) - timedelta(days=90)
    params = {'collections': 'sentinel-2-l2a', 'bbox': f'{lon - 0.01},{lat - 0.01},{lon + 0.01},{lat + 0.01}', 'datetime': f"{since:%Y-%m-%dT00:00:00Z}/..", 'limit': 60, 'sortby': '-properties.datetime'}
    try:
        response = httpx.get(STAC, params=params, timeout=15.0)
        response.raise_for_status()
        features = response.json()['features']
        days: dict[str, int] = {}
        for feature in features:
            p = feature['properties']
            day = datetime.fromisoformat(str(p['datetime'])).date().isoformat()
            cloud = round(float(p['eo:cloud_cover']))
            days[day] = min(cloud, days.get(day, 100))  # two tiles on one day: keep the clearer one
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        raise HTTPException(status_code=502, detail='The satellite catalogue is not available right now') from None
    return {'items': [{'date': d, 'cloud': c} for d, c in sorted(days.items(), reverse=True)][:20]}
