"""Fetch site outlines for the applications in data/applications.geojson.

NPAD's site layer (layer 1) is matched on application number and authority.
Where it has no outline (Fingal publishes none) and the application was
appealed, A Coimisiún Pleanála's case polygon is used instead. Writes
data/sites.geojson (WGS84), one feature per application with an outline,
carrying the application's key and outcome so the map can style it.
Run after fetch_applications.py. Uses only the standard library.
"""

import json

import arcgis
from config import ACP_AUTHORITIES, ACP_CASES, AUTHORITIES, DATA, NPAD_SITES

APPLICATIONS_PATH = DATA / "applications.geojson"
SITES_PATH = DATA / "sites.geojson"
BATCH = 50


def quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def round_coords(coords):
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], 6), round(coords[1], 6)]
    return [round_coords(c) for c in coords]


def geojson_query(url: str, where: str, fields: str) -> list:
    result = arcgis.query(
        f"{url}/query",
        {"where": where, "outFields": fields, "outSR": "4326", "returnGeometry": "true", "f": "geojson"},
    )
    return result.get("features", [])


def npad_sites(keys: set) -> dict:
    numbers = sorted({number for _, number in keys})
    sites = {}
    for start in range(0, len(numbers), BATCH):
        batch = ", ".join(quote(n) for n in numbers[start : start + BATCH])
        for feature in geojson_query(
            NPAD_SITES, f"ApplicationNumber IN ({batch})", "PlanningAuthority,ApplicationNumber"
        ):
            props = feature["properties"]
            key = (AUTHORITIES.get(props["PlanningAuthority"]), props["ApplicationNumber"])
            if key in keys and feature.get("geometry"):
                # Keep the first outline if an application has several.
                sites.setdefault(key, feature["geometry"])
    return sites


def acp_sites(cases: dict) -> dict:
    """Case polygons for {key: (case_id)} where the case is in ACP's layer."""
    ids = sorted(set(cases.values()))
    by_case = {}
    for start in range(0, len(ids), BATCH):
        batch = ", ".join(quote(i) for i in ids[start : start + BATCH])
        for feature in geojson_query(ACP_CASES, f"ABPCASEID IN ({batch})", "ABPCASEID,PLANINGATY"):
            props = feature["properties"]
            if feature.get("geometry"):
                by_case[props["ABPCASEID"]] = (ACP_AUTHORITIES.get(props["PLANINGATY"]), feature["geometry"])
    return {
        key: by_case[case][1]
        for key, case in cases.items()
        if case in by_case and by_case[case][0] == key[0]
    }


def main() -> None:
    applications = json.loads(APPLICATIONS_PATH.read_text())["features"]
    props = {(f["properties"]["authority"], f["properties"]["application_number"]): f["properties"] for f in applications}
    npad = npad_sites(set(props))
    missing_cases = {k: p["acp_case"] for k, p in props.items() if k not in npad and p.get("acp_case")}
    acp = acp_sites(missing_cases)

    features = []
    for key in sorted(props):
        geometry, source = (npad.get(key), "npad") if key in npad else (acp.get(key), "acp")
        if not geometry:
            continue
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": geometry["type"], "coordinates": round_coords(geometry["coordinates"])},
                "properties": {
                    "authority": key[0],
                    "application_number": key[1],
                    "outcome": props[key]["outcome"],
                    "source": source,
                },
            }
        )
    # One feature per line: compact, but diffs still show which sites changed.
    lines = ",\n".join(json.dumps(f, sort_keys=True, separators=(",", ":")) for f in features)
    SITES_PATH.write_text('{"type":"FeatureCollection","features":[\n' + lines + "\n]}\n")
    print(f"{len(features)} of {len(props)} applications have a site outline: {len(npad)} from NPAD, {len(acp)} from ACP")


if __name__ == "__main__":
    main()
