from app.routers_ext.imagery import _normalize_archive, _tile_url

from tests.test_auth import fresh_client, login, make_user


def test_normalize_archive_keeps_verified_scene_metadata_and_skyfi_urls():
    scene = _normalize_archive({
        'archiveId': 'scene-1',
        'provider': 'SENTINEL2_CREODIAS',
        'constellation': 'SENTINEL2',
        'productType': 'MULTISPECTRAL',
        'resolution': 'LOW',
        'captureTimestamp': '2026-11-18T10:41:09+05:30',
        'cloudCoveragePercent': 13.53,
        'openData': True,
        'tilesUrl': 'https://metadata-tiles.skyfi.com/rgb/item/{z}/{x}/{y}.png?r=r&g=g&b=b',
        'thumbnailUrls': {'300x300': 'https://thumbnails.skyfi.com/thumb.png'},
    })
    assert scene is not None
    assert scene['captured_at'] == '2026-11-18T10:41:09+05:30'
    assert scene['cloud_coverage_percent'] == 13.53
    assert scene['tiles_url'].startswith('https://metadata-tiles.skyfi.com/rgb/')
    assert scene['thumbnail_url'] == 'https://thumbnails.skyfi.com/thumb.png'


def test_normalize_archive_rejects_untrusted_tile_hosts_and_missing_timestamps():
    item = {
        'archiveId': 'scene-2',
        'captureTimestamp': '2026-11-18T10:41:09Z',
        'tilesUrl': 'https://example.invalid/rgb/item/{z}/{x}/{y}.png',
    }
    assert _normalize_archive(item) is None
    assert _tile_url('http://metadata-tiles.skyfi.com/rgb/item/{z}/{x}/{y}.png') is None
    assert _normalize_archive({**item, 'tilesUrl': 'https://metadata-tiles.skyfi.com/rgb/item/{z}/{x}/{y}.png', 'captureTimestamp': None}) is None


def test_archive_search_is_staff_only_open_data_and_uses_a_bounded_viewport(monkeypatch):
    monkeypatch.setenv('SKYFI_API_KEY', 'test-key')
    seen = {}

    class Response:
        status_code = 200

        @staticmethod
        def json():
            return {'archives': [{
                'archiveId': 'scene-1',
                'provider': 'SENTINEL2_CREODIAS',
                'constellation': 'SENTINEL2',
                'productType': 'MULTISPECTRAL',
                'resolution': 'LOW',
                'captureTimestamp': '2026-11-18T10:41:09Z',
                'cloudCoveragePercent': 13.53,
                'openData': True,
                'tilesUrl': 'https://metadata-tiles.skyfi.com/rgb/item/{z}/{x}/{y}.png?r=r&g=g&b=b',
            }]}

    def fake_post(url, json, headers, timeout):
        seen.update(url=url, payload=json, headers=headers, timeout=timeout)
        return Response()

    monkeypatch.setattr('app.routers_ext.imagery.httpx.post', fake_post)
    _user_id, email = make_user('control_room_operator', ['OD'])
    client = fresh_client()
    signed_in = login(client, email)
    assert signed_in.status_code == 200
    headers = {'Authorization': f"Bearer {signed_in.json()['access_token']}"}

    response = client.get('/api/ops/imagery/archives?west=78.3&south=17.2&east=78.4&north=17.3&days=7', headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert body['count'] == 1 and body['scenes'][0]['id'] == 'scene-1'
    assert body['scenes'][0]['open_data'] is True
    assert seen['headers']['X-Skyfi-Api-Key'] == 'test-key'
    assert seen['payload']['openData'] is True and seen['payload']['pageSize'] == 100
    assert seen['payload']['fromDate'].endswith('T00:00:00+00:00')
    assert client.get('/api/ops/imagery/archives?west=0&south=0&east=40&north=1', headers=headers).status_code == 422
    assert client.get('/api/ops/imagery/archives?west=78.3&south=17.2&east=78.4&north=17.3').status_code in (401, 403)
