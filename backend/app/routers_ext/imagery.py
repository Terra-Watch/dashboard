"""Open-data satellite imagery search for the operations map."""
import os
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

from ..core.security import require_roles

router = APIRouter(prefix='/api/ops/imagery', tags=['imagery'])
STAFF_ROLES = ('control_room_operator', 'incident_commander', 'officer')
SKYFI_ARCHIVES = 'https://app.skyfi.com/platform-api/archives'
MAX_SCENES = 100


def _tile_url(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    url = urlsplit(value)
    if url.scheme != 'https' or url.hostname != 'metadata-tiles.skyfi.com' or not url.path.startswith('/rgb/'):
        return None
    return value


def _thumbnail_url(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    url = urlsplit(value)
    if url.scheme != 'https' or url.hostname != 'thumbnails.skyfi.com':
        return None
    return value


def _normalize_archive(item: dict) -> dict | None:
    tile_url = _tile_url(item.get('tilesUrl'))
    captured = item.get('captureTimestamp')
    if not tile_url or not isinstance(captured, str):
        return None
    return {
        'id': str(item.get('archiveId') or item.get('identifier') or captured),
        'provider': item.get('provider'),
        'constellation': item.get('constellation'),
        'product_type': item.get('productType'),
        'resolution': item.get('resolution'),
        'gsd_meters': item.get('gsd'),
        'captured_at': captured,
        'cloud_coverage_percent': item.get('cloudCoveragePercent'),
        'open_data': item.get('openData') is True,
        'footprint': item.get('footprint'),
        'tiles_url': tile_url,
        'thumbnail_url': _thumbnail_url((item.get('thumbnailUrls') or {}).get('300x300') or (item.get('thumbnailUrls') or {}).get('200x200')),
    }


@router.get('/archives')
def search_imagery_archives(
    west: float = Query(..., ge=-180, le=180),
    south: float = Query(..., ge=-85, le=85),
    east: float = Query(..., ge=-180, le=180),
    north: float = Query(..., ge=-85, le=85),
    days: int = Query(30, ge=1, le=90),
    user: dict = Depends(require_roles(*STAFF_ROLES)),  # noqa: B008
) -> dict:
    del user
    if east <= west or north <= south or east - west > 25 or north - south > 25:
        raise HTTPException(status_code=422, detail='Zoom in to an area no wider than 25 degrees to search imagery')
    api_key = os.getenv('SKYFI_API_KEY', '').strip()
    if not api_key:
        raise HTTPException(status_code=503, detail='SkyFi imagery is not configured on this server')
    now = datetime.now(UTC)
    aoi = f'POLYGON (({west} {north}, {west} {south}, {east} {south}, {east} {north}, {west} {north}))'
    from_date = now.date() - timedelta(days=days - 1)
    payload = {
        'aoi': aoi,
        'fromDate': f'{from_date.isoformat()}T00:00:00+00:00',
        'toDate': f'{now.date().isoformat()}T23:59:59+00:00',
        'maxCloudCoveragePercent': 100,
        'resolutions': ['LOW'],
        'productTypes': ['MULTISPECTRAL'],
        'openData': True,
        'minOverlapRatio': 0.05,
        'pageSize': MAX_SCENES,
    }
    try:
        response = httpx.post(SKYFI_ARCHIVES, json=payload, headers={'X-Skyfi-Api-Key': api_key, 'Accept': 'application/json'}, timeout=15.0)
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail='SkyFi imagery search timed out') from None
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail='SkyFi imagery search is unavailable') from None
    if response.status_code in (401, 403):
        raise HTTPException(status_code=503, detail='SkyFi imagery credentials or account access need attention')
    if response.status_code >= 500:
        raise HTTPException(status_code=502, detail='SkyFi imagery search is unavailable')
    if response.status_code == 422:
        raise HTTPException(status_code=422, detail='SkyFi rejected this area or date range. Zoom in or choose a shorter period.')
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail='SkyFi rejected the imagery search')
    try:
        body = response.json()
        archives = body.get('archives', [])
        items = [_normalize_archive(item) for item in archives if isinstance(item, dict) and item.get('openData') is True]
    except (ValueError, AttributeError, TypeError):
        raise HTTPException(status_code=502, detail='SkyFi returned an invalid imagery response') from None
    scenes = sorted((item for item in items if item), key=lambda item: item['captured_at'], reverse=True)
    return {'scenes': scenes, 'count': len(scenes), 'more_available': bool(body.get('nextPage')), 'searched_at': now.isoformat(), 'days': days, 'source': 'SkyFi open-data archive'}
