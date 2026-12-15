# Elevation data (DEM) for the map

Status: implemented and built locally (2026-12-15), not yet deployed. Checked by `frontend/unit/dem.unit.ts` (manifest, sha256 field, file size). Whether the host accepts a 92 MB static file is not verified.

## What it is
Two PMTiles archives in `frontend/public/tiles/`, read by the map for hillshade, contours and the 3D ground and ground-section views:

| File | Zooms | Tiles | Size | Covers |
|---|---|---|---|---|
| `dem.pmtiles` | 5 to 10 | 2427 | about 92 MB | all 17 forecast states (72.5E 8N to 97.5E 33.5N) |
| `dem-fires.pmtiles` | 11 to 12 | 195 | about 4 MB | the shipped archived spread-outlook fires |

`dem.manifest.json` records the source, build time, tile counts, byte sizes and a SHA-256 for each file. Zoom 10 is about 140 m a pixel; finer ground needs the fire file or a new one.

## Source
AWS Open Data "Terrain Tiles" (Terrarium PNG, `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`; SRTM, GMTED and other inputs, public, no account). Elevation in metres = R*256 + G + B/256 - 32768.

## How `frontend/scripts/make_dem.py` builds it
1. Works out which tiles are needed: the state boxes for z5 to 10 and the fire boxes for z11 to 12.
2. Downloads them (4 workers) into `frontend/scripts/.dem-cache`, which is git-ignored. A rerun resumes and skips tiles already cached.
3. Re-encodes each tile as lossless WebP (256 px), writes the archives with the `pmtiles` command line tool, and writes the manifest.

## Rebuild
From `website/frontend`: `python3 scripts/make_dem.py` (needs Pillow and the `pmtiles` CLI on the path; network to AWS). Then run `npm run test:unit` so `dem.unit.ts` checks the new manifest against the files. Never overwrite a deployed archive silently: note the new SHA-256 from the manifest in the commit message.

## Limits
- GitHub refuses files over 100 MB; `dem.pmtiles` is 92 MB. If the host refuses it, split by region.
- The service worker does not save `dem.pmtiles` offline, so offline has no 3D or ground section (GAPS_PLAN B4, owner decision on data use).
