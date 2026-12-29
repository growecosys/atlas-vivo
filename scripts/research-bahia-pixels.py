"""Build the published 2023 Bahia raster map. See README for the source files."""
import argparse
import json
import tempfile
import zlib
from pathlib import Path

import numpy as np
from osgeo import gdal, ogr, osr
from scipy.ndimage import distance_transform_edt

gdal.UseExceptions()
ogr.UseExceptions()
TILE = 512
PIXEL = 30
RADIUS = 1000
HALO = (RADIUS + PIXEL - 1) // PIXEL
SOURCE_FILES = ("fire-2023", "water-2021", "water-2022", "water-2024", "water-2025")
BIOMES = ("cerrado", "caatinga", "mata-atlantica")
LEVELS = 7


def geometry(path):
    source = ogr.Open(str(path))
    feature = next(iter(source.GetLayer()))
    return feature.GetGeometryRef().Clone()


def retain_prodes(path):
    data = json.loads(path.read_text())
    features = data["features"]
    if not features or data["numberMatched"] != len(features):
        raise ValueError(f"Empty or incomplete WFS response: {path}")
    return [
        {"type": "Feature", "geometry": f["geometry"], "properties": {}}
        for f in features
        if f["properties"]["year"] == 2023
        and f["properties"]["main_class"] == "DESMATAMENTO"
        and f["geometry"]
    ]


def encode(tile):
    return zlib.compress(np.ascontiguousarray(tile).tobytes(), 7)


def downsample(a):
    return a[::2, ::2] | a[1::2, ::2] | a[::2, 1::2] | a[1::2, 1::2]


def process(source, output, temp):
    projection = osr.SpatialReference()
    projection.ImportFromEPSG(5880)
    boundary = source / "bahia-boundary.json"
    outline = geometry(boundary)
    outline.TransformTo(projection)
    left, right, bottom, top = outline.GetEnvelope()
    origin_x = int(np.floor(left / PIXEL) * PIXEL)
    origin_y = int(np.ceil(top / PIXEL) * PIXEL)
    width = int(np.ceil((right - origin_x) / (PIXEL * TILE))) * TILE
    height = int(np.ceil((origin_y - bottom) / (PIXEL * TILE))) * TILE
    geotransform = (origin_x, PIXEL, 0, origin_y, 0, -PIXEL)
    bounds = (origin_x, origin_y - height * PIXEL, origin_x + width * PIXEL, origin_y)
    print("Grid", width, height, flush=True)

    def rasterize(path, name, reproject=False):
        dst = gdal.GetDriverByName("GTiff").Create(
            str(temp / f"{name}.tif"), width, height, 1, gdal.GDT_Byte,
            options=["TILED=YES", "COMPRESS=DEFLATE", "SPARSE_OK=YES"],
        )
        dst.SetGeoTransform(geotransform)
        dst.SetProjection(projection.ExportToWkt())
        vector = ogr.Open(str(path))
        if reproject:
            # Transform once up front so buffer work stays on the 30 m grid.
            projected = temp / f"{name}.gpkg"
            gdal.VectorTranslate(str(projected), str(path), dstSRS="EPSG:5880")
            vector = ogr.Open(str(projected))
        gdal.RasterizeLayer(dst, [1], vector.GetLayer(), burn_values=[1])
        dst.FlushCache()
        return dst

    mask = rasterize(boundary, "mask", reproject=True)
    official_raster = source / "loss-2023.tif"
    if official_raster.is_file():
        loss_source = "mapbiomas11"
    else:
        loss_source = "prodes"
        features = [f for biome in BIOMES for f in retain_prodes(source / f"prodes-{biome}.json")]
        loss_file = temp / "loss.json"
        loss_file.write_text(json.dumps({"type": "FeatureCollection", "features": features}))
        loss = rasterize(loss_file, "loss", reproject=True)
        print("Read PRODES source polygons", len(features), flush=True)

    def warp(name):
        input_file = source / (name + ".tif")
        if not input_file.is_file():
            raise FileNotFoundError(input_file)
        return gdal.Warp(
            str(temp / f"{name}.vrt"), str(input_file), format="VRT",
            dstSRS="EPSG:5880", outputBounds=bounds,
            xRes=PIXEL, yRes=PIXEL, resampleAlg="near", dstNodata=0,
        )

    if loss_source == "mapbiomas11":
        loss = warp("loss-2023")
    rasters = [warp(name) for name in SOURCE_FILES]
    cached = {}
    stats = {"fire": 0, "loss": 0, "overlap": 0, "water": 0, "near": 0}
    hotspots = []
    near_hotspots = []
    observed_fire = set()
    water_valid = [True] * 4
    water_seen = [False] * 4

    def read(raster, x0, y0, x1, y1):
        return raster.ReadAsArray(x0, y0, x1 - x0, y1 - y0)

    for iy, y in enumerate(range(0, height, TILE)):
        for ix, x in enumerate(range(0, width, TILE)):
            if not mask.ReadAsArray(x, y, TILE, TILE).any():
                continue
            x0, y0 = max(0, x-HALO), max(0, y-HALO)
            x1, y1 = min(width, x+TILE+HALO), min(height, y+TILE+HALO)
            core = np.s_[y-y0:y-y0+TILE, x-x0:x-x0+TILE]
            in_state = read(mask, x0, y0, x1, y1) == 1
            fire_raw = read(rasters[0], x0, y0, x1, y1)
            burned = (fire_raw > 0) & in_state
            raw = read(loss, x0, y0, x1, y1)
            cleared = (np.isin(raw, [4, 6]) if loss_source == "mapbiomas11" else raw == 1) & in_state
            overlap = burned & cleared
            water_raw = [r.ReadAsArray(x, y, TILE, TILE) for r in rasters[1:]]
            observed_fire.update(np.flatnonzero(np.bincount(fire_raw.ravel(), minlength=256)))
            for index, values in enumerate(water_raw):
                water_valid[index] &= values.max() <= 1
                water_seen[index] |= values.any()
            water_lost = (
                (water_raw[0] == 1) & (water_raw[1] == 1) &
                (water_raw[2] == 0) & (water_raw[3] == 0) & in_state[core]
            )
            close = np.zeros((TILE, TILE), dtype=bool)
            if overlap.any() and water_lost.any():
                distance = distance_transform_edt(~overlap)
                close = (distance[core] <= RADIUS / PIXEL) & water_lost
            items = (burned[core], cleared[core], water_lost, close, overlap[core])
            counts = [np.count_nonzero(a) for a in items]
            for key, count in zip(("fire", "loss", "water", "near", "overlap"), counts):
                stats[key] += count
            if counts[-1]:
                hotspots.append((counts[-1], ix, iy))
            if counts[3]:
                near_hotspots.append((counts[3], ix, iy))
            if any(counts):
                tile = np.zeros((TILE, TILE), dtype=np.uint8)
                for bit, item in enumerate(items):
                    tile |= item.astype(np.uint8) << bit
                cached[(ix, iy)] = encode(tile)
        if iy % 12 == 0:
            print("Rows of tiles", iy + 1, "/", height // TILE, flush=True)

    if any(stats[field] <= 0 for field in ("fire", "loss", "overlap", "water")):
        raise ValueError(f"Unexpected empty primary layer: {stats}")
    # The official annual Fire file encodes burned land-cover classes as
    # positive values. Its background is zero. Water is binary.
    if 0 not in observed_fire or not all(water_valid) or not all(water_seen):
        raise ValueError(f"Unexpected classification codes: {observed_fire}, {water_valid}, {water_seen}")
    print("Fire codes", sorted(observed_fire), flush=True)

    output.mkdir(parents=True, exist_ok=True)
    tile_index = {}
    with (output / "bahia-pixels.bin").open("wb") as pack:
        for level in range(LEVELS):
            tiles = {}
            for (x, y), payload in sorted(cached.items()):
                tile_index[f"{level}/{x}/{y}"] = [pack.tell(), len(payload)]
                pack.write(payload)
                if level + 1 < LEVELS:
                    a = np.frombuffer(zlib.decompress(payload), dtype=np.uint8).reshape(TILE, TILE)
                    parent = tiles.setdefault((x//2, y//2), np.zeros((TILE, TILE), dtype=np.uint8))
                    i, j = (y % 2) * TILE // 2, (x % 2) * TILE // 2
                    parent[i:i+TILE//2, j:j+TILE//2] = downsample(a)
            cached = {k: encode(a) for k, a in tiles.items()}
        print("Packed bytes", pack.tell(), "tiles", len(tile_index), flush=True)

    municipal = ogr.Open(str(source / "geo-ibge.json"))
    # Store municipality rings individually so unrelated outlines never touch.
    borders = []
    for f in municipal.GetLayer():
        geom = f.GetGeometryRef().Clone()
        geom.TransformTo(projection)
        item = json.loads(geom.SimplifyPreserveTopology(240).ExportToJson())
        polys = item["coordinates"] if item["type"] == "MultiPolygon" else [item["coordinates"]]
        borders.extend(
            [coord for px, py in ring for coord in (round((px-origin_x)/PIXEL), round((origin_y-py)/PIXEL))]
            for poly in polys for ring in poly
        )
    projections = []
    for nome, longitude, latitude in (
        ("Barreiras", -45.00, -12.15), ("São Desidério", -44.98, -12.36),
        ("Juazeiro", -40.50, -9.42), ("Irecê", -41.86, -11.30),
        ("Lençóis", -41.39, -12.56), ("Salvador", -38.50, -12.97),
        ("Vitória da Conquista", -40.84, -14.86), ("Ilhéus", -39.04, -14.79),
        ("Porto Seguro", -39.06, -16.45),
    ):
        srs = osr.SpatialReference()
        srs.ImportFromEPSG(4326)
        srs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
        pt = osr.CoordinateTransformation(srs, projection).TransformPoint(longitude, latitude)
        projections.append([nome, round((pt[0]-origin_x)/PIXEL), round((origin_y-pt[1])/PIXEL)])
    meta = {
        "year": 2023, "before": [2021, 2022], "after": [2024, 2025], "radius": RADIUS,
        "lossSource": loss_source, "pixel": PIXEL, "tile": TILE, "levels": LEVELS,
        "width": width, "height": height, "borders": borders, "landmarks": projections,
        "tiles": tile_index, "stats": stats, "focusTile": list(max(hotspots)[1:]),
        "nearTile": list(max(near_hotspots)[1:]) if near_hotspots else None,
        "crs": "EPSG:5880", "origin": [origin_x, origin_y],
    }
    (output / "bahia-pixels.json").write_text(json.dumps(meta, separators=(",", ":")))
    print("Counts", stats, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        process(args.source.resolve(), args.output.resolve(), Path(tmp))
