#!/usr/bin/env python3
"""Fetch and pin public country-year indicators without changing Atlas observations."""
import argparse
import csv
import datetime
import io
import json
import math
import pathlib
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

OWID = "https://ourworldindata.org/grapher/"
SERIES = {
    "forest": "forest-area-as-share-of-land-area",
    "protected": "terrestrial-protected-areas",
    "agriculture": "share-of-land-area-used-for-agriculture",
}
COUNTRIES = "https://raw.githubusercontent.com/lukes/ISO-3166-Countries-with-Regional-Codes/master/all/all.csv"
GBIF = "https://api.gbif.org/v1/occurrence/search"

def get(url):
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "AtlasVivo public research catalogue / 1.0"})
            with urllib.request.urlopen(request, timeout=25) as response:
                return response.read().decode("utf-8-sig")
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise
            time.sleep(attempt + 1)

def csv_records(text):
    return csv.DictReader(io.StringIO(text))

def land_data(key, years, countries):
    reader = csv_records(get(OWID + SERIES[key] + ".csv?v=1&csvType=full"))
    value_columns = [name for name in reader.fieldnames if name not in {"Entity", "Code", "Year"}]
    if len(value_columns) != 1:
        raise ValueError(f"Unexpected columns for {key}: {value_columns}")
    cells = {}
    for row in reader:
        country, year, value = row["Code"], int(row["Year"]), row[value_columns[0]]
        if country not in countries or year not in years or not value:
            continue
        number = float(value)
        if math.isfinite(number) and 0 <= number <= 100:
            cells[(country, year)] = round(number, 6)
    return cells

def gbif_url(year):
    return GBIF + "?" + urllib.parse.urlencode({
        "year": year, "limit": 0, "facet": "country", "facetLimit": 300,
        "hasCoordinate": "true", "hasGeospatialIssue": "false",
    })

def gbif_counts(year, iso2):
    payload = json.loads(get(gbif_url(year)))
    facets = [facet["counts"] for facet in payload["facets"] if facet["field"] == "COUNTRY"]
    if len(facets) != 1 or len(facets[0]) >= 300:
        raise ValueError(f"Unexpected or truncated GBIF facet for {year}")
    return {iso2[item["name"]]: item["count"] for item in facets[0] if item["name"] in iso2}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", type=int, default=2015)
    parser.add_argument("--end", type=int, default=datetime.date.today().year - 1)
    parser.add_argument("--output", type=pathlib.Path, default=pathlib.Path("data/research-snapshot.json"))
    args = parser.parse_args()
    if not 1990 <= args.start <= args.end <= datetime.date.today().year:
        parser.error("Choose an ordered range from 1990 through the current year.")
    years = range(args.start, args.end + 1)
    countries = {
        row["alpha-3"]: [row["alpha-2"], row["region"]]
        for row in csv_records(get(COUNTRIES)) if row["region"]
    }
    iso2 = {value[0]: code for code, value in countries.items()}
    with ThreadPoolExecutor(max_workers=5) as pool:
        land_jobs = {key: pool.submit(land_data, key, years, countries) for key in SERIES}
        gbif_jobs = {year: pool.submit(gbif_counts, year, iso2) for year in years}
        land = {key: job.result() for key, job in land_jobs.items()}
        gbif = {year: job.result() for year, job in gbif_jobs.items()}
    rows = []
    for year in years:
        for country in sorted(countries):
            values = [land[key].get((country, year)) for key in SERIES] + [gbif[year].get(country)]
            if any(value is not None for value in values):
                rows.append([country, year, *values])
    if len(rows) < len(years) * 100 or any(not mapping for mapping in land.values()):
        raise ValueError("Unexpectedly low coverage. The pinned dataset was not overwritten.")
    snapshot = {
        "asOf": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "columns": ["country", "year", *SERIES, "gbif"],
        "countries": countries,
        "rows": rows,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temp = args.output.with_suffix(".tmp")
    temp.write_text(json.dumps(snapshot, separators=(",", ":")) + "\n", encoding="utf8")
    temp.replace(args.output)
    print(f"{len(rows)} country-years, {len({row[0] for row in rows})} countries and territories, {args.start}–{args.end}")

if __name__ == "__main__":
    main()
