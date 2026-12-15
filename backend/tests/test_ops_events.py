import unittest
from unittest.mock import patch

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.security import current_redesign_user
from app.routers_ext import events

app = FastAPI()
app.include_router(events.router)


def feature(eventid=1, country='IND', url='https://www.gdacs.org/report.aspx?eventid=1', kind='DR', coordinates=(76.7, 17.4)):
    return {'geometry': {'type': 'Point', 'coordinates': list(coordinates)}, 'properties': {'eventtype': kind, 'eventid': eventid, 'name': 'Drought in India', 'alertlevel': 'Orange',
            'fromdate': '2026-06-21T00:00:00', 'todate': '2026-12-12T00:00:00', 'datemodified': '2026-12-14T05:57:51', 'iso3': country,
            'affectedcountries': [{'iso3': country}], 'url': {'report': url}}}


def answer(status=200, body=None):
    return httpx.Response(status, json=body, request=httpx.Request('GET', 'https://example.test'))


class OpsEventsTests(unittest.TestCase):
    def setUp(self):
        app.dependency_overrides[current_redesign_user] = lambda: {'id': 1, 'role': 'control_room_operator'}
        events._cache.update(at=0.0, body=None)
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()

    def test_keeps_only_india_events_with_a_gdacs_link(self):
        bodies = {'DR': answer(body={'features': [feature(1), feature(2, country='BRA'), feature(3, url='https://evil.test/x'), feature(4, coordinates=('x', 'y'))]})}
        with patch.object(events.httpx, 'get', side_effect=lambda url, params, timeout: bodies.get(params['eventlist'], httpx.Response(204, request=httpx.Request('GET', url)))):
            body = self.client.get('/api/ops/events/news').json()
        self.assertEqual([e['id'] for e in body['items']], ['DR1'])
        self.assertEqual(body['items'][0]['title'], 'Drought in Karnataka')   # the point's state, not just "India"
        self.assertFalse(body['partial'])

    def test_a_failed_type_is_reported_and_all_failed_is_502(self):
        def one_fails(url, params, timeout):
            if params['eventlist'] == 'FL':
                raise httpx.ConnectTimeout('slow')
            return httpx.Response(204, request=httpx.Request('GET', url))
        with patch.object(events.httpx, 'get', side_effect=one_fails):
            self.assertTrue(self.client.get('/api/ops/events/news').json()['partial'])
        events._cache.update(at=0.0, body=None)   # a half answer is now kept for a minute; this part is about no answer at all
        with patch.object(events.httpx, 'get', side_effect=httpx.ConnectTimeout('down')):
            self.assertEqual(self.client.get('/api/ops/events/news').status_code, 502)

    def test_scenes_keep_the_clearest_tile_of_a_day_and_refuse_points_outside_india(self):
        rows = [{'properties': {'datetime': f'2026-12-11T05:3{i}:00Z', 'eo:cloud_cover': c}} for i, c in enumerate((40.2, 5.6))]
        with patch.object(events.httpx, 'get', return_value=answer(body={'features': rows})):
            self.assertEqual(self.client.get('/api/ops/events/scenes?lat=17.4&lon=76.7').json(), {'items': [{'date': '2026-12-11', 'cloud': 6}]})
        self.assertEqual(self.client.get('/api/ops/events/scenes?lat=51&lon=0').status_code, 422)

    def test_citizens_read_official_alerts_but_not_satellite_dates(self):
        app.dependency_overrides[current_redesign_user] = lambda: {'id': 2, 'role': 'citizen'}
        with patch.object(events.httpx, 'get', return_value=httpx.Response(204, request=httpx.Request('GET', 'https://example.test'))):
            self.assertEqual(self.client.get('/api/ops/events/news').status_code, 200)
        self.assertEqual(self.client.get('/api/ops/events/scenes?lat=17.4&lon=76.7').status_code, 403)


if __name__ == '__main__':
    unittest.main()
