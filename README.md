![TerraWatch. One screen from forecast to field: the forecast page beside the spread outlook on a phone](docs/readme/banner.jpg)

**The web app of [TerraWatch](https://github.com/Terra-Watch).** A ranger or a control room opens it to answer three questions: where are fires likely tomorrow, what is burning now, and which ground should we check first?

[**Open the live site**](https://terra-watch-tawny.vercel.app) · [Run it locally](#run-locally) · [Architecture](docs/ARCHITECTURE.md) · [Product rules](docs/PRODUCT_RULES.md) · [Where is it](docs/WHERE_IS_IT.md)

<table>
<tr>
<td width="25%" valign="top"><h3>Every day</h3>a new forecast for Tamil Nadu and Karnataka</td>
<td width="25%" valign="top"><h3>Several times a day</h3>new satellite detections, sorted by how likely they are to be a real fire</td>
<td width="25%" valign="top"><h3>Offline</h3>the ranger's pages keep working without a connection</td>
<td width="25%" valign="top"><h3>A person decides</h3>no model verifies a fire, assigns a crew or sends a warning</td>
</tr>
</table>

## From a level to a place to look

![An area of Karnataka rated Extreme on 5 February 2025, with five places to look](docs/readme/forecast-area.jpg)

*An archived day, 5 February 2025. "Extreme" alone does not help a ranger, so the page says what the level means, what to do, and names five places to look. The section under the map follows the ground through them.*

## When the outlook works, and when it does not

![The outlook for a fire near Dorakottalu, Andhra Pradesh](docs/readme/spread-andhra.jpg)

![The outlook for a fire near Chhulpani, Odisha, with the much larger burned area hatched](docs/readme/spread-odisha-miss.jpg)

*Two archived fires. Near Dorakottalu, Andhra Pradesh, the top band held 95% of what burned. Near Chhulpani, Odisha, 37.5 km² burned and the band of 7.8 km² held only 16% of it.*

Over 244 test fires the top band held a median 75% of the burned ground, and the nearest ground of the same size held 50%. The page says that the bands are a ranking, and "What burned" shows how each archived fire turned out.

## In a ranger's hand

<img src="docs/readme/phone-forecast.jpg" alt="The forecast on a phone: an area of Odisha rated Extreme" width="280"> <img src="docs/readme/phone-spread.jpg" alt="The spread outlook on a phone: more likely toward the north" width="280">

## The pages

| Page | What it is for |
|---|---|
| Forecast | A level for each forest area of about 55 km for tomorrow, with the places to look, and later what the satellite detected |
| Spread outlook | The ground within 8 km of a fire, ranked in three bands for the next one to two days |
| Fires | Fires put together from satellite detections less than 1 km and 36 hours apart: size, growth, nearest villages, who is on it. The single detections are here too, sorted by how likely they are to be a real fire |
| Stations | What each lookout station reports, compared with its own normal and its neighbours |
| Map | All of the above on one map |
| Queue | Checks to verify, assign and close, each with a reason |
| Around me | For a ranger: the fires and places near them |

Citizens can send a report with a place, a time and photos, and read official notices. A notice needs two people: one writes it and another approves it.


There is one sign-in for four roles: ranger, control room, admin and citizen. The pages are in English.

## Where the data comes from

```mermaid
flowchart LR
  FIRMS["Satellite detections"] --> H["hotspots.yml<br/>several times a day"] --> API
  FIRMS --> D["daily-forecast.yml<br/>11:40 UTC"] --> API
  WX["Weather and weather forecast"] --> D
  SP["fire-spread-model<br/>live-outlook.yml, twice a day"] --> API
  GW["Radio gateway"] --> API
  API["Backend<br/>FastAPI, PostGIS"] --> WEB["Web app<br/>React, MapLibre"]
```

- The daily forecast covers Tamil Nadu and Karnataka (`FORECAST_STATES`). GitHub sometimes drops scheduled runs, so the job repeats at 14:40 and 17:40 UTC and skips a day that is already loaded. The pages say "stale" when the newest forecast is old.
- The live spread outlook covers the same two states. It started on 21 December 2026 and no fire has qualified yet, so it has not been tested on a live one.
- The detection job is set to every 15 minutes, but GitHub delays or drops most runs: from 20 to 24 December 2026 they were 3 to 10 hours apart.
- Every satellite detection is kept. The sorting changes the order, and one that has not been scored yet is shown as unconfirmed.
- Six archived scenes of 2025 are shipped with the code for demonstration, with what the forecast got right and wrong: Karnataka 5 February, Uttarakhand 18 February, Assam 4 March, Odisha 10 March, Tamil Nadu 10 March and Chhattisgarh 24 April.

The jobs are described in [`forecast/README.md`](forecast/README.md).

## Run locally

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
docker compose up -d          # PostGIS on port 55432
```

Backend (terminal 1):

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
DATABASE_URL=postgresql+psycopg://resq:resq@localhost:55432/resq uvicorn app.main:app --reload --port 8000
```

Frontend (terminal 2):

```bash
cd frontend
npm install
npm run dev                   # http://localhost:5173
```

Local accounts are created by a script that generates new passwords on every run. Run it only against the loopback database:

```bash
cd backend
.venv/bin/python scripts/seed_dev_accounts.py --confirm-local
cat .dev-credentials          # ignored by git, mode 600
```

It creates a Citizen, a Ranger and a Control Room account. Everyone signs in at `/login`; the server opens the workspace the account is allowed to use.

<details>
<summary><b>Model files and replay data</b></summary>

- `backend/models/` is not in git; rebuild it on each machine. The map's risk layer replays the final model: `backend/models/risk` is written by `wildfire-ignition-forecasting/scripts/17_risk_replay_bundle.py` (five-seed mean on the 2025 test year, 7,148 forest cells, 17 states).
- Pin a replay day with `RISK_FORECAST_DATE=2025-03-18` when there is no live run. Build with `VITE_FORECAST_VIEW=live` to open on the live view instead of the archive.
- Replay days shipped with the code are in `backend/app/area_forecast_data`. The demo scenes were chosen by `wildfire-ignition-forecasting/scripts/16_archive_pick.py scenes`.
- The Spread outlook page serves, read-only, the run folder written by `fire-spread/scripts/62_outlook_run.py`. The shipped run is in `backend/app/fire_spread_data/`; a newer one in `backend/runtime_data/fire_spread/` (or `FIRE_SPREAD_DIR`) wins.
- Tables are created by `backend/app/schemas_ext/`; each module is idempotent and runs at start.

</details>

## Where the code is

| Part | Backend (`backend/app/`) | Frontend (`frontend/src/features/`) |
|---|---|---|
| Forecast | `routers/area_forecast.py` | `forecast/` |
| Spread outlook | `routers/fire_spread.py` | `outlook/` |
| Fires | `routers/active_fires.py`, `services/active_fires.py`, `services/hotspot_quality.py` | `fires/` |
| Stations | `routers_ext/stations.py`, `services/station_rules.py` | `stations/` |
| Checks and field work | `routers/operations.py`, `routers/workflow.py` | `ops/`, `field/` |
| Notices | `routers_ext/notices.py` | `ops/`, `citizen/` |
| Citizen reports | `routers/citizen.py`, `routers/community.py` | `citizen/`, `community/` |

## Tests

```bash
cd backend && pytest                       # needs PostgreSQL with PostGIS (docker compose up)
cd frontend && npm run test:unit           # colour check and unit tests
cd frontend && npx playwright test         # browser tests, with accessibility checks
cd frontend && npm run build && npm run budget && npm run i18n
```

GitHub runs all of them on every push (`.github/workflows/ci.yml`).

The screenshots above come from the real pages filled with the archived data in `backend/app/`. `frontend/scripts/readme-shots.mjs` takes them again.

## Safety and privacy

- The server limits what each account sees by state and community, and writes every change to an audit log.
- Emergency numbers, thresholds and retention periods come from configuration. If one is not set, the feature is off.
- Stored photos lose their location data, and faces in public copies are blurred. Number plates are not.
- An empty map does not prove that nothing is burning, and the pages say so.

## Known limits

- No forest department has used the app in the field yet.
- The grouping of detections into fires has not been checked against field reports.
- The camera and compass were tried in a desktop browser only.
- The automatic check of citizen photos is experimental and off by default ([notes](docs/fire_evidence_integration.md)).

## More

[Project overview](docs/PROJECT_OVERVIEW.md) · [Stations design](docs/STATIONS_DESIGN.md) · [Connecting a gateway](docs/STATIONS_BRIDGE_SETUP.md) · [Forecast in production](docs/FORECAST_PRODUCTION_PLAN.md) · [Scientific checks](docs/SCIENTIFIC_VALIDATION_GATE.md)

Maps © OpenStreetMap contributors. Protected-area names: UNEP-WCMC and IUCN (2026), Protected Planet: WDPA and WD-OECM, protectedplanet.net. Forest boundaries and divisions: FSI and Survey of India.
