#!/usr/bin/env python3
"""Build the Brazil research data from MapBiomas collection 11 and IBGE's 2025 boundaries."""
import argparse
import json
from collections import defaultdict
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

import openpyxl
import shapefile
from shapely.geometry import shape

COVERAGE_URL = "https://brasil.mapbiomas.org/wp-content/uploads/sites/3/2026/08/MAPBIOMAS_BRAZIL-COL.11-BIOME_STATE.xlsx"
LIMITS_URL = "https://geoftp.ibge.gov.br/informacoes_ambientais/estudos_ambientais/biomas/vetores/2025_Biomas-e-Sistema-Costeiro-Marinho-do-Brasil-1-250000_shp.zip"
BIOMES = {"Amazônia":"amazonia", "Caatinga":"caatinga", "Cerrado":"cerrado", "Mata Atlântica":"mata-atlantica", "Pampa":"pampa", "Pantanal":"pantanal"}
NATIVE = {3,4,5,6,7,11,12,13,29,32,49,50,84}
CROPS = {20,35,39,40,41,46,47,48,62}
COVERAGE = ["native","pasture","crops","observed"]
FLOWS = ["native-pasture","native-crops","pasture-crops","pasture-native"]


def download(path, url):
    if path:
        return BytesIO(path.read_bytes())
    with urlopen(url, timeout=90) as response:
        return BytesIO(response.read())


def family(code):
    if code in NATIVE:
        return "native"
    if code == 15:
        return "pasture"
    if code in CROPS:
        return "crops"
    return "other"


def add(series, row, column, start):
    for index, value in enumerate(row[start:start+len(series)]):
        if isinstance(value,(int,float)):
            series[index][column] += value


def build_tables(book):
    annual = defaultdict(lambda: [[0]*len(COVERAGE) for _ in range(41)])
    transitions = {}
    regions = defaultdict(set)
    items = book["COVERAGE_11"].values
    header = next(items)
    if tuple(header[11:]) != tuple(f"y{year}" for year in range(1985,2026)):
        raise ValueError("Unexpected coverage years")
    for row in items:
        if len(row)<52 or row[2] not in BIOMES or not isinstance(row[5],(int,float)):
            continue
        biome, uf, code = BIOMES[row[2]], row[4], int(row[5])
        regions[biome].add(uf)
        if code == 0:
            continue
        metric = family(code)
        for key in (biome, f"{biome}|{uf}"):
            if metric in COVERAGE:
                add(annual[key], row, COVERAGE.index(metric), 11)
            add(annual[key], row, COVERAGE.index("observed"), 11)

    items = book["TRANSITION_11"].values
    header = next(items)
    periods = [(i, label[1:].replace("_","–")) for i,label in enumerate(header[15:],15)
               if label and int(label[-4:])-int(label[1:5])>=5]
    periods.sort(key=lambda item: (item[1]!="1985–2025", -(int(item[1][-4:])), item[1]))
    for row in items:
        if len(row)<len(header) or row[2] not in BIOMES or not isinstance(row[5],(int,float)) or not isinstance(row[6],(int,float)):
            continue
        biome, uf = BIOMES[row[2]], row[4]
        flow = f"{family(int(row[5]))}-{family(int(row[6]))}"
        for key in (biome, f"{biome}|{uf}"):
            array = transitions.setdefault(key, [[0]*len(FLOWS) for _ in periods])
            if flow not in FLOWS:
                continue
            column = FLOWS.index(flow)
            for index,(source,_) in enumerate(periods):
                if isinstance(row[source],(int,float)):
                    array[index][column] += row[source]
    if set(annual)!=set(transitions) or len(annual)!=55 or len(periods)<18:
        raise ValueError("Unexpected biome, state or period coverage")
    for key,values in annual.items():
        for native,pasture,crops,observed in values:
            if observed<=0 or native+pasture+crops>observed*1.0000001:
                raise ValueError(f"Invalid annual area in {key}")
    trim = lambda values: [[round(value,3) for value in row] for row in values]
    return {"years":list(range(1985,2026)), "periods":[label for _, label in periods],
            "states":{key:sorted(states) for key,states in sorted(regions.items())},
            "coverage":{key:trim(row) for key,row in sorted(annual.items())},
            "transitions":{key:trim(row) for key,row in sorted(transitions.items())}}


def build_paths(geo):
    with ZipFile(geo) as source:
        filename = next(name for name in source.namelist() if name.endswith(".shp"))
        stem = filename[:-4]
        with source.open(filename) as shp, source.open(stem+".shx") as shx, source.open(stem+".dbf") as dbf:
            features = shapefile.Reader(shp=shp,shx=shx,dbf=dbf,encoding="utf-8").shapeRecords()
    def ring(coords):
        return "M"+" ".join(f"{(lon+75)*12:.1f},{(6.2-lat)*12:.1f}" for lon,lat in list(coords)[:-1])+"Z"
    paths = {}
    for feature in features:
        key = BIOMES.get(feature.record["NM_BIOMA"])
        if not key:
            continue
        geom = shape(feature.shape.__geo_interface__).simplify(0.065,preserve_topology=True)
        polygons = geom.geoms if geom.geom_type == "MultiPolygon" else [geom]
        paths[key] = "".join(ring(polygon.exterior.coords)+"".join(ring(hole.coords) for hole in polygon.interiors)
                             for polygon in polygons if polygon.area>0.001)
    if len(paths)!=6:
        raise ValueError("Missing biome geometry")
    return paths


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workbook", type=Path)
    parser.add_argument("--boundaries", type=Path)
    args=parser.parse_args()
    book=openpyxl.load_workbook(download(args.workbook,COVERAGE_URL),read_only=True,data_only=True)
    try:
        result=build_tables(book)
    finally:
        book.close()
    result.update({"source":"MapBiomas 11 v1 · IBGE 2025","coverageFields":COVERAGE,"transitionFields":FLOWS,
                   "paths":build_paths(download(args.boundaries,LIMITS_URL))})
    Path("data/research-brazil.json").write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print(f"{len(result['coverage'])} geographies, {len(result['years'])} annual observations and {len(result['periods'])} transition periods each.")


if __name__=="__main__":
    main()
