"""Fetch the CSO 2022 urban areas around Dublin and mark the restricted ones.

Writes data/urban_areas.geojson (WGS84): every urban area intersecting the
Dublin envelope, with ``restricted`` true for the built up areas listed in
the Short-Term Letting and Tourism Act 2026, and their Act population.

Fails without writing if the boundary layer's data has been edited since
the 16 June 2023 edition the Act cites, or if a restricted area named in
the Act cannot be found in the layer.

Uses only the standard library so it can run in CI without dependencies.
"""

import json
import sys

import arcgis
from config import (
    DATA,
    DUBLIN_BBOX,
    RELEVANT_BUILT_UP_AREAS,
    URBAN_AREAS,
    URBAN_AREAS_DATA_EDIT_CUTOFF_MS,
)

OUTPUT = DATA / "urban_areas.geojson"
COORD_DP = 6  # about 0.1 m; keeps output stable and compact


def round_coords(value):
    if isinstance(value, float):
        return round(value, COORD_DP)
    return [round_coords(v) for v in value]


def check_edition() -> None:
    info = arcgis.layer_info(URBAN_AREAS)
    edited = (info.get("editingInfo") or {}).get("dataLastEditDate")
    if edited is None or edited > URBAN_AREAS_DATA_EDIT_CUTOFF_MS:
        sys.exit(
            f"urban areas data last edited at {edited} ms, after the 16 June 2023 "
            "edition the Act cites: check the boundaries before publishing"
        )


def main() -> None:
    check_edition()
    url = f"{URBAN_AREAS}/query"
    minx, miny, maxx, maxy = DUBLIN_BBOX
    selection = {
        "where": "1=1",
        "geometry": f"{minx},{miny},{maxx},{maxy}",
        "geometryType": "esriGeometryEnvelope",
        "inSR": "4326",
        "spatialRel": "esriSpatialRelIntersects",
    }
    ids = arcgis.object_ids(url, selection)
    body = arcgis.query(
        url,
        {
            "objectIds": ",".join(map(str, ids)),
            "outFields": "URBAN_AREA_CODE,URBAN_AREA_NAME,COUNTY",
            "outSR": "4326",
            "f": "geojson",
        },
        timeout=300,
    )
    features = []
    for feature in body["features"]:
        props = feature["properties"]
        name = props["URBAN_AREA_NAME"]
        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": feature["geometry"]["type"],
                    "coordinates": round_coords(feature["geometry"]["coordinates"]),
                },
                "properties": {
                    "urban_area_code": props["URBAN_AREA_CODE"],
                    "urban_area_name": name,
                    "county": props["COUNTY"],
                    "restricted": name in RELEVANT_BUILT_UP_AREAS,
                    "act_population": RELEVANT_BUILT_UP_AREAS.get(name),
                },
            }
        )
    features.sort(key=lambda f: f["properties"]["urban_area_code"])

    expected = {"Dublin city and suburbs", "Swords", "Balbriggan", "Bray"}
    found = {f["properties"]["urban_area_name"] for f in features}
    if missing := expected - found:
        sys.exit(f"restricted areas missing from the boundary layer: {sorted(missing)}")

    OUTPUT.parent.mkdir(exist_ok=True)
    collection = {"type": "FeatureCollection", "features": features}
    OUTPUT.write_text(json.dumps(collection, sort_keys=True, separators=(",", ":")) + "\n")
    restricted = sorted(n for n in found if n in RELEVANT_BUILT_UP_AREAS)
    print(f"{len(features)} urban areas written; restricted: {', '.join(restricted)}")


if __name__ == "__main__":
    main()
