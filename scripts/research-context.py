#!/usr/bin/env python3
"""Build the national climate, soil and sampling-context data for Atlas Vivo."""
import argparse
import datetime
import json
import pathlib
import tempfile
import urllib.request
import zipfile

SOIL = "https://files.isric.org/soilgrids/latest/data_aggregated/5000m/soc/soc_0-5cm_mean_5000.tif"
BOUNDARIES = "https://naturalearth.s3.amazonaws.com/50m_cultural/ne_50m_admin_0_map_units.zip"
WORLD_BANK = "https://api.worldbank.org/v2/country/all/indicator/"
RAIN_REFERENCE = 2021
AREA_REFERENCE = 2021


def fetch(cache, name, url):
    path = cache / name
    if not path.exists():
        with urllib.request.urlopen(url, timeout=90) as response:
            content = response.read()
        path.write_bytes(content)
    return path


def wdi(cache, name, indicator, dates, codes):
    path = fetch(cache, name, f"{WORLD_BANK}{indicator}?date={dates}&format=json&per_page=6000")
    metadata, rows = json.loads(path.read_text())
    if metadata["pages"] != 1:
        raise ValueError(f"Incomplete World Bank series {indicator}")
    return {
        (row["countryiso3code"], int(row["date"])): row["value"]
        for row in rows if row["countryiso3code"] in codes and row["value"] is not None
    }


def soil_by_country(cache, codes):
    import numpy as np
    import rasterio
    import shapefile
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    from rasterio.warp import Resampling, reproject

    tiff = fetch(cache, "soc.tif", SOIL)
    boundaries = fetch(cache, "boundaries.zip", BOUNDARIES)
    with zipfile.ZipFile(boundaries) as archive:
        stem = "ne_50m_admin_0_map_units."
        with archive.open(stem + "shp") as shp, archive.open(stem + "shx") as shx, archive.open(stem + "dbf") as dbf:
            shapes = shapefile.Reader(shp=shp, shx=shx, dbf=dbf, encoding="utf-8").shapeRecords()
    index = {code: i for i, code in enumerate(sorted(codes), 1)}
    polygons = []
    for feature in shapes:
        record = feature.record
        code = next((record[key] for key in ("ISO_A3", "ISO_A3_EH", "GU_A3") if record[key] in index), None)
        if code and feature.shape.points:
            polygons.append((feature.shape.__geo_interface__, index[code]))

    step = 0.05
    shape = (3600, 7200)
    transform = from_origin(-180, 90, step, step)
    code_grid = rasterize(polygons, out_shape=shape, transform=transform, fill=0, dtype="uint16")
    soil = np.empty(shape, dtype=np.int16)
    with rasterio.open(tiff) as src:
        reproject(rasterio.band(src, 1), soil, dst_transform=transform, dst_crs="EPSG:4326",
                  dst_nodata=-32768, resampling=Resampling.nearest)
    # Latitude weights approximate relative surface area on the regular geographic grid.
    lat = 90 - (np.arange(shape[0]) + 0.5) * step
    weights = np.broadcast_to(np.cos(np.deg2rad(lat))[:, None], shape)
    inside = code_grid > 0
    usable = inside & (soil >= 0)
    total_weight = np.bincount(code_grid[inside], weights=weights[inside], minlength=len(index)+1)
    valid_weight = np.bincount(code_grid[usable], weights=weights[usable], minlength=len(index)+1)
    weighted_sum = np.bincount(code_grid[usable], weights=weights[usable]*soil[usable], minlength=len(index)+1)
    counts = np.bincount(code_grid[usable], minlength=len(index)+1)
    result = {}
    for code, i in index.items():
        if total_weight[i] and counts[i] >= 10 and valid_weight[i] / total_weight[i] >= 0.8:
            # SoilGrids stores organic carbon concentration in dg/kg.
            result[code] = [round(weighted_sum[i] / valid_weight[i] / 10, 3),
                            round(valid_weight[i] / total_weight[i], 4)]
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=pathlib.Path, help="Optional cache of the source downloads")
    parser.add_argument("--snapshot", type=pathlib.Path, default=pathlib.Path("data/research-snapshot.json"))
    parser.add_argument("--output", type=pathlib.Path, default=pathlib.Path("data/research-context.json"))
    args = parser.parse_args()
    snapshot = json.loads(args.snapshot.read_text())
    codes = set(snapshot["countries"])
    start = min(row[1] for row in snapshot["rows"])
    end = max(row[1] for row in snapshot["rows"])
    with tempfile.TemporaryDirectory(prefix="atlas-research-") as temp:
        cache = args.cache or pathlib.Path(temp)
        cache.mkdir(parents=True, exist_ok=True)
        rain = wdi(cache, "rain.json", "AG.LND.PRCP.MM", str(RAIN_REFERENCE), codes)
        area = wdi(cache, "area2.json", "AG.LND.TOTL.K2", str(AREA_REFERENCE), codes)
        population = wdi(cache, "pop.json", "SP.POP.TOTL", f"{start}:{end}", codes)
        soil = soil_by_country(cache, codes)
    if min(len(rain), len(area), len(soil)) < 130 or len(population) < 130 * (end-start+1):
        raise ValueError("Source coverage is too low to replace the current dataset.")
    payload = {
        "asOf": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "rainReference": RAIN_REFERENCE,
        "areaReference": AREA_REFERENCE,
        "rain": {code: value for (code, year), value in sorted(rain.items()) if year == RAIN_REFERENCE},
        "land": {code: value for (code, year), value in sorted(area.items()) if year == AREA_REFERENCE and value > 0},
        "soil": dict(sorted(soil.items())),
        "population": [[code, year, value] for (code, year), value in sorted(population.items())],
    }
    temp = args.output.with_suffix(".tmp")
    temp.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    temp.replace(args.output)
    print(f"rain: {len(payload['rain'])}, land: {len(payload['land'])}, soil: {len(soil)}, population observations: {len(population)}")


if __name__ == "__main__":
    main()
