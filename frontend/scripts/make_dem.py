"""Build the self-hosted elevation archives (Terrarium tiles, lossless WebP) as PMTiles.

Source: AWS Open Data "Terrain Tiles" (public, no account). Run on the laptop:
    python3 scripts/make_dem.py            # from website/frontend
Outputs public/tiles/dem.pmtiles (all forecast areas, z5-10), public/tiles/dem-fires.pmtiles
(z11-12 around the shipped spread-outlook fires) and public/tiles/dem.manifest.json.
Downloads are cached (resumable) in scripts/.dem-cache, which is git-ignored.
shortcut: z10 is about 140 m a pixel; upgrade path is per-state z11-12 files fetched on demand.
"""
import glob, hashlib, io, json, math, os, sqlite3, subprocess, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
FRONT = os.path.dirname(HERE)
BACK = os.path.join(FRONT, "..", "backend", "app")
OUT = os.path.join(FRONT, "public", "tiles")
CACHE = os.path.join(HERE, ".dem-cache")
URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
WORKERS = 4


def tile_of(lon, lat, z):
    n = 2 ** z
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return min(max(x, 0), n - 1), min(max(y, 0), n - 1)


def tiles_for(bboxes, zooms):
    out = set()
    for w, s, e, n in bboxes:
        for z in zooms:
            x0, y1 = tile_of(w, s, z)
            x1, y0 = tile_of(e, n, z)
            out.update((z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1))
    return sorted(out)


def area_bboxes():
    res = set()
    for f in sorted(glob.glob(os.path.join(BACK, "area_forecast_data", "2*.json"))):
        res.update(tuple(a["bbox"]) for a in json.load(open(f))["areas"])
    return sorted(res)


def fire_bboxes(pad=0.15):
    res = []
    for f in glob.glob(os.path.join(BACK, "fire_spread_data", "*", "*_48h.geojson")):
        if "_places_" in f or "_roads_" in f or "_burned_" in f:
            continue
        xs, ys = [], []
        def walk(c):
            if isinstance(c[0], (int, float)):
                xs.append(c[0]); ys.append(c[1])
            else:
                for i in c: walk(i)
        for ft in json.load(open(f)).get("features", []):
            if ft.get("geometry"): walk(ft["geometry"]["coordinates"])
        if xs:
            res.append((min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad))
    return res


def fetch(t):
    z, x, y = t
    p = os.path.join(CACHE, str(z), str(x), f"{y}.png")
    if os.path.exists(p) and os.path.getsize(p) > 0:
        return t, p
    os.makedirs(os.path.dirname(p), exist_ok=True)
    for i in range(5):
        try:
            with urllib.request.urlopen(URL.format(z=z, x=x, y=y), timeout=30) as r:
                data = r.read()
            open(p + ".part", "wb").write(data)
            os.replace(p + ".part", p)
            return t, p
        except Exception as e:
            err = e
            time.sleep(2 ** i)
    raise RuntimeError(f"failed {t}: {err}")


def build(name, tiles, bbox):
    zs = sorted({t[0] for t in tiles})
    print(name, len(tiles), "tiles, zooms", zs, flush=True)
    paths = {}
    with ThreadPoolExecutor(WORKERS) as ex:
        for i, (t, p) in enumerate(ex.map(fetch, tiles)):
            paths[t] = p
            if i % 500 == 0: print("  downloaded", i, flush=True)
    mb = os.path.join(CACHE, name + ".mbtiles")
    if os.path.exists(mb): os.remove(mb)
    db = sqlite3.connect(mb)
    db.executescript("create table metadata(name text, value text); create table tiles(zoom_level integer, tile_column integer, tile_row integer, tile_data blob); create unique index ti on tiles(zoom_level,tile_column,tile_row);")
    meta = {"name": name, "format": "webp", "type": "baselayer", "version": "1", "minzoom": str(zs[0]), "maxzoom": str(zs[-1]),
            "bounds": ",".join(f"{v:.5f}" for v in bbox), "description": "Terrarium elevation, AWS Open Data Terrain Tiles"}
    db.executemany("insert into metadata values(?,?)", meta.items())
    raw = 0
    for (z, x, y), p in paths.items():
        buf = io.BytesIO()
        Image.open(p).convert("RGB").save(buf, "WEBP", lossless=True, exact=True)
        raw += os.path.getsize(p)
        db.execute("insert into tiles values(?,?,?,?)", (z, x, (2 ** z - 1) - y, buf.getvalue()))
    db.commit(); db.close()
    out = os.path.join(OUT, name + ".pmtiles")
    if os.path.exists(out): os.remove(out)
    subprocess.run(["pmtiles", "convert", mb, out], check=True)
    sha = hashlib.sha256(open(out, "rb").read()).hexdigest()
    per_z = {str(z): sum(1 for t in tiles if t[0] == z) for z in zs}
    return {"file": name + ".pmtiles", "bytes": os.path.getsize(out), "sha256": sha, "tiles": len(tiles),
            "tiles_per_zoom": per_z, "zooms": [zs[0], zs[-1]], "bbox_w_s_e_n": [round(v, 5) for v in bbox],
            "source_png_bytes": raw}


def union(bs):
    return (min(b[0] for b in bs), min(b[1] for b in bs), max(b[2] for b in bs), max(b[3] for b in bs))


def main():
    os.makedirs(OUT, exist_ok=True); os.makedirs(CACHE, exist_ok=True)
    ab, fb = area_bboxes(), fire_bboxes()
    res = [build("dem", tiles_for(ab, range(5, 11)), union(ab)),
           build("dem-fires", tiles_for(fb, (11, 12)), union(fb))]
    man = {"source": "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png (AWS Open Data Terrain Tiles; SRTM, GMTED and others)",
           "encoding": "Terrarium (elevation m = R*256 + G + B/256 - 32768), re-encoded lossless WebP, 256 px",
           "built_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "python": sys.version.split()[0], "pillow": __import__("PIL").__version__,
           "pmtiles_cli": subprocess.run(["pmtiles", "version"], capture_output=True, text=True).stdout.strip(),
           "archives": res}
    json.dump(man, open(os.path.join(OUT, "dem.manifest.json"), "w"), indent=2)
    print(json.dumps(man, indent=2))


if __name__ == "__main__":
    main()
