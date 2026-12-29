#!/usr/bin/env python3
"""Prepare simplified Equal Earth paths from public-domain Natural Earth map units."""
import argparse
import io
import json
import math
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

import shapefile
from shapely.geometry import shape

SOURCE = "https://naturalearth.s3.amazonaws.com/50m_cultural/ne_50m_admin_0_map_units.zip"
BASE = "ne_50m_admin_0_map_units."

def project(lon, lat):
    a, b, c, d = 1.340264, -0.081106, 0.000893, 0.003796
    m = math.sqrt(3) / 2
    p = math.asin(m * math.sin(math.radians(lat)))
    q = p * p
    x = math.radians(lon) * math.cos(p) / (m * (a + 3*b*q + q**3*(7*c + 9*d*q)))
    y = p * (a + b*q + q**3*(c + d*q))
    return 465 + 167*x, 247 - 167*y

def path(points, close=False):
    return "M" + " ".join(f"{x:.1f},{y:.1f}" for x,y in points) + ("Z" if close else "")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path)
    args = parser.parse_args()
    data = args.input.read_bytes() if args.input else urlopen(SOURCE, timeout=60).read()
    iso = json.loads(Path("data/research-snapshot.json").read_text())["countries"]
    with ZipFile(io.BytesIO(data)) as archive:
        with archive.open(BASE+"shp") as shp, archive.open(BASE+"shx") as shx, archive.open(BASE+"dbf") as dbf:
            points = shapefile.Reader(shp=shp, shx=shx, dbf=dbf, encoding="utf-8").shapeRecords()
    groups = {}
    for feature in points:
        record = feature.record
        if record["ISO_A3"] == "ATA" or record["CONTINENT"] == "Antarctica":
            continue
        code = next((record[key] for key in ("ISO_A3", "ISO_A3_EH", "GU_A3") if record[key] in iso), "")
        group = groups.setdefault(code, {"paths":[], "bounds":[930,500,0,0]})
        geometry = shape(feature.shape.__geo_interface__).simplify(0.16, preserve_topology=True)
        polygons = list(geometry.geoms) if geometry.geom_type == "MultiPolygon" else [geometry]
        for polygon in polygons:
            shell = [project(lon,lat) for lon,lat in list(polygon.exterior.coords)[:-1]]
            if len(shell)<3:
                continue
            holes = [path([project(lon,lat) for lon,lat in list(hole.coords)[:-1]],True) for hole in polygon.interiors]
            group["paths"].append(path(shell,True)+"".join(holes))
            xs,ys=zip(*shell)
            lo_x,lo_y,hi_x,hi_y=group["bounds"]
            group["bounds"]=[min(lo_x,min(xs)),min(lo_y,min(ys)),max(hi_x,max(xs)),max(hi_y,max(ys))]
    features = [[code,"".join(item["paths"]),[round(v,1) for v in item["bounds"]]]
                for code,item in sorted(groups.items()) if item["paths"]]
    if len(features)<185:
        raise ValueError("Unexpected geographic coverage")
    meridians = [path([project(lon,lat) for lat in range(-60,90,3)]) for lon in range(-180,181,30)]
    parallels = [path([project(lon,lat) for lon in range(-180,181,3)]) for lat in range(-60,81,20)]
    Path("data/research-atlas.json").write_text(json.dumps({"features":features,"grid":"".join(meridians+parallels)},
                                                         separators=(",",":"))+"\n")
    print(f"{len(features)} joined map groups")

if __name__ == "__main__":
    main()
