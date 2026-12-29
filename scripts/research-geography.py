#!/usr/bin/env python3
"""Pin approximate country reference points for distance-based uncertainty."""
import argparse
import json
from pathlib import Path
from urllib.request import urlopen

SOURCE = "https://raw.githubusercontent.com/mledoze/countries/master/countries.json"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, help="Use a cached copy of the original JSON.")
    args = parser.parse_args()
    if args.input:
        data = json.loads(args.input.read_text())
    else:
        with urlopen(SOURCE, timeout=45) as response:
            data = json.load(response)
    coordinates = {row["cca3"]: row["latlng"] for row in data
                   if len(row["latlng"]) == 2 and abs(row["latlng"][0]) <= 90 and abs(row["latlng"][1]) <= 180}
    if len(coordinates) < 230:
        raise ValueError("Unexpected country-coordinate coverage")
    path = Path("data/research-geography.json")
    path.write_text(json.dumps(coordinates, sort_keys=True, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
