#!/usr/bin/env python3
"""Join public MapBiomas municipality tables and IBGE boundaries for Bahia."""
import argparse
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from io import BytesIO
import json
import math
from pathlib import Path
from urllib.request import urlopen
from shutil import copyfileobj
from zipfile import ZipFile

from openpyxl import load_workbook
from shapely.geometry import shape

DATA_URLS = {
    "cover-drive":"https://drive.usercontent.google.com/download?id=1otOqymHuixvkRGVl65zTTNyfaHo46Gqk&export=download&confirm=t",
    "loss.xlsx":"https://brasil.mapbiomas.org/wp-content/uploads/sites/3/2026/10/MAPBIOMAS-BRAZIL-DEFORESTATION-ANNUAL-MUNICIPALITY-COLLECTION_11.xlsx",
    "fire.zip":"https://brasil.mapbiomas.org/wp-content/uploads/sites/3/2026/12/MAPBIOMAS-BRAZIL-FIRE-ANNUAL_BURNED_AREA_BY_COVERAGE-COLLECTION_11-MULTIPLE_TERRITORIES.zip",
    "water.zip":"https://brasil.mapbiomas.org/wp-content/uploads/sites/3/2026/10/5-MAPBIOMAS-BRAZIL-WATER-ANNUAL-SURFACE-WATER-COLLECTION_5-MULTIPLE_TERRITORIES.zip",
    "geo-ibge.json":"https://servicodados.ibge.gov.br/api/v3/malhas/estados/29?formato=application%2Fvnd.geo%2Bjson&qualidade=intermediaria&intrarregiao=municipio",
}
YEARS = list(range(1987, 2026))
NATIVE = {3,4,5,6,7,11,12,13,29,32,49,50,84}
CROPS = {20,35,39,40,41,46,47,48,62}
TABLES = [
    ("cover-drive", "COVERAGE_11", {"native_ha","pasture_ha","crops_ha","observed_ha"}),
    ("loss.xlsx", "ANNUAL_DEFORESTATION", {"loss_ha"}),
    ("fire.zip", "ANNUAL_FIRE_BY_COVERAGE", {"burned_ha","burned_native_ha"}),
    ("water.zip", "WATER_SURFACE", {"water_ha"}),
]
FIELDS = ["native_ha","pasture_ha","crops_ha","loss_ha","burned_ha","water_ha","burned_native_ha"]


def fetch(folder):
    for name, url in DATA_URLS.items():
        dest = folder / name
        if not dest.is_file():
            temp = dest.with_suffix(".part")
            with urlopen(url, timeout=120) as response, temp.open("wb") as file:
                copyfileobj(response, file)
            temp.replace(dest)


def open_table(path):
    if path.suffix == ".xlsx":
        return load_workbook(path, read_only=True, data_only=True)
    with ZipFile(path) as archive:
        suffix = "-MUNICIPALITIES.xlsm" if path.suffix == ".zip" else "_MUNICIPALITY.xlsx"
        name = next(name for name in archive.namelist() if name.endswith(suffix) and "-PRIORITY_" not in name)
        return load_workbook(BytesIO(archive.read(name)), read_only=True, data_only=True)


def matching_fields(sheet, row, columns):
    class_id = row[columns.get("class_id", columns.get("class", 0))]
    if not isinstance(class_id, (int, float)):
        return []
    if sheet == "COVERAGE_11":
        if not class_id:
            return []
        group = "native_ha" if class_id in NATIVE else "pasture_ha" if class_id == 15 else "crops_ha" if class_id in CROPS else None
        return ["observed_ha", group] if group else ["observed_ha"]
    if sheet == "ANNUAL_FIRE_BY_COVERAGE":
        return ["burned_ha", "burned_native_ha"] if class_id in NATIVE else ["burned_ha"]
    if sheet == "ANNUAL_DEFORESTATION":
        return ["loss_ha"] if row[columns["transition_class_id"]] in (4, 6, "4", "6") else []
    return ["water_ha"] if class_id == 1 else []


def read_table(path, sheet, fields):
    book = open_table(path)
    rows = book[sheet].values
    columns = {str(key).lower(): i for i, key in enumerate(next(rows))}
    years = [columns[f"y{year}"] for year in YEARS]
    code_index = columns["geocode"]
    result = {}
    names = {}
    class_counts = defaultdict(set)
    for row in rows:
        if len(row) <= code_index or row[code_index] is None:
            continue
        code = str(row[code_index]).removesuffix(".0")
        if len(code)!=7 or not code.startswith("29") or not code.isdecimal():
            continue
        if len(row) <= years[-1]:
            row = (*row, *([None]*(years[-1]+1-len(row))))
        if sheet == "COVERAGE_11":
            names[code] = row[columns["municipality"]]
        groups = matching_fields(sheet, row, columns)
        class_counts[code].update(groups)
        totals = result.setdefault(code, {field:[0]*len(YEARS) for field in fields})
        for i, column in enumerate(years):
            value = row[column]
            if isinstance(value,(int,float)):
                if not math.isfinite(value) or value<0:
                    raise ValueError(f"Unexpected area for {code} in {sheet}, year {YEARS[i]}")
                for field in groups:
                    totals[field][i] += value
    book.close()
    print(f"{sheet}: {len(result)} Bahia municipalities, {len(set.union(set(), *class_counts.values()))} indicators.",flush=True)
    return result, names


def boundary_paths(geojson):
    features = json.loads(geojson.read_text())["features"]
    def ring(coords):
        return "M"+" ".join(f"{(lon+47)*39:.1f},{(-7.9-lat)*40:.1f}" for lon,lat in list(coords)[:-1])+"Z"
    paths = {}
    for feature in features:
        code = str(feature["properties"]["codarea"])
        geometry = shape(feature["geometry"]).simplify(.011,preserve_topology=True)
        polygons = geometry.geoms if geometry.geom_type=="MultiPolygon" else [geometry]
        paths[code] = "".join(ring(polygon.exterior.coords)+"".join(ring(hole.coords) for hole in polygon.interiors)
                              for polygon in polygons if not polygon.is_empty)
    return paths


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", type=Path, default=Path("/tmp/atlas-bahia"))
    args = parser.parse_args()
    folder = args.input_dir
    folder.mkdir(parents=True,exist_ok=True)
    fetch(folder)
    with ProcessPoolExecutor(max_workers=4) as pool:
        tasks = [pool.submit(read_table,folder/filename,sheet,fields) for filename,sheet,fields in TABLES]
        tables = [task.result() for task in tasks]
    paths = boundary_paths(folder/"geo-ibge.json")
    names = tables[0][1]
    if len(paths)!=417 or any(code not in names for code in paths):
        raise ValueError("Incomplete municipality shapes or land cover")
    combined = defaultdict(dict)
    for table,_ in tables:
        for code,fields in table.items():
            combined[code].update(fields)
    cities = {}
    for code, path in sorted(paths.items()):
        values = combined[code]
        ref = values["observed_ha"][-1]
        if ref<=0 or not path:
            raise ValueError(f"Invalid municipal area or shape {code}")
        series = [[round(values[field][index],2) if field in values else None
                   for field in FIELDS] for index in range(len(YEARS))]
        if any(row[6] is not None and not 0 <= row[6]<=row[4] for row in series):
            raise ValueError(f"Burned native area exceeds total: {code}")
        cities[code] = {"name":names[code],"area":round(ref,2),"path":path,"series":series}
    full = sum(all(None not in row for row in city["series"]) for city in cities.values())
    if full<390:
        raise ValueError("Joint municipal coverage too low")
    payload = {"years":YEARS,"fields":FIELDS,"cities":cities,"complete":full}
    output = Path("data/research-bahia.json")
    output.write_text(json.dumps(payload,ensure_ascii=False,separators=(",",":"))+"\n")
    print(f"Joined {len(cities)} municipalities; {full} complete in all years.")


if __name__=="__main__":
    main()
