"""Fetch short-term-letting planning applications in Dublin from NPAD.

Scans every application inside the Dublin envelope (selected by an indexed
spatial query, then filtered to the four Dublin authorities), classifies
each description with ``classify.stl_tier``, applies the hand-review
decisions in data/review.csv, tags each match with the urban area
containing it and whether that area is restricted under the 2026 Act, and
writes:

Appeal decisions are joined from A Coimisiún Pleanála's case layer on the
case number in NPAD's appeal reference; ACP's record is preferred, as
NPAD's lags it.

- data/applications.geojson: one point per application (WGS84)
- data/applications.csv: the same attributes as a table

Applicant names and addresses are dropped: most applicants are private
individuals, and republishing them is not needed for the purpose here. The
applicant clause of a statutory notice copied into the description ("We,
<name>, intend to apply") is removed too (see redact.py).

Output is deterministic (sorted keys; features ordered by authority,
received date, and application number, not by NPAD's OBJECTID, which can
change when the service is reloaded) so diffs appear only when the data
changes. Needs data/urban_areas.geojson from fetch_boundaries.py.

Uses only the standard library so it can run in CI without dependencies.
"""

import collections
import csv
import json
import sys
from datetime import datetime, timezone

import arcgis
import geometry
from redact import redact_applicant, suspect
from classify import (
    appeal_case_id,
    includes_retention,
    normalise_decision,
    resolve_appeal,
    standing_outcome,
    stl_tier,
)
from config import ACP_AUTHORITIES, ACP_CASES, AUTHORITIES, DATA, DUBLIN_BBOX, NPAD_POINTS

URBAN_AREAS_PATH = DATA / "urban_areas.geojson"
REVIEW_PATH = DATA / "review.csv"
GEOJSON_PATH = DATA / "applications.geojson"
CSV_PATH = DATA / "applications.csv"

SCAN_FIELDS = "OBJECTID,PlanningAuthority,ApplicationNumber,ApplicationType,DevelopmentDescription"

# NPAD field -> output property. Applicant fields are deliberately absent.
FIELDS = {
    "PlanningAuthority": "planning_authority",
    "ApplicationNumber": "application_number",
    "ApplicationType": "application_type",
    "DevelopmentDescription": "description",
    "DevelopmentAddress": "address",
    "DevelopmentPostcode": "eircode",
    "ApplicationStatus": "application_status",
    "Decision": "decision",
    "AppealRefNumber": "appeal_ref",
    "AppealStatus": "appeal_status",
    "AppealDecision": "appeal_decision",
    "LinkAppDetails": "link",
    "SiteId": "site_id",
}
DATE_FIELDS = {
    "ReceivedDate": "received_date",
    "DecisionDate": "decision_date",
    "GrantDate": "grant_date",
    "WithdrawnDate": "withdrawn_date",
    "AppealDecisionDate": "appeal_decision_date",
}

CSV_COLUMNS = [
    "authority",
    "application_number",
    "received_date",
    "address",
    "eircode",
    "urban_area",
    "restricted",
    "stl_tier",
    "reviewed",
    "review_note",
    "retention",
    "outcome",
    "council_outcome",
    "appeal_outcome",
    "appeal_pending",
    "application_type",
    "application_status",
    "decision",
    "decision_date",
    "grant_date",
    "withdrawn_date",
    "appeal_ref",
    "appeal_status",
    "appeal_decision",
    "appeal_decision_date",
    "acp_case",
    "acp_decision",
    "acp_decision_date",
    "acp_lodged_date",
    "acp_link",
    "longitude",
    "latitude",
    "link",
    "site_id",
    "planning_authority",
    "description",
]


def clean(value):
    if isinstance(value, str):
        value = " ".join(value.split())
        return value or None
    return value


def iso_date(ms):
    if ms is None:
        return None
    return datetime.fromtimestamp(ms / 1000, timezone.utc).date().isoformat()


def load_review() -> dict:
    """(authority code, application number) -> (decision, note).

    Every application a person has read gets a row: ``include`` keeps it
    (or adds one the classifier missed), ``exclude`` drops it. Matches with
    no row are published with ``reviewed`` false, so new applications form
    a visible review queue.
    """
    if not REVIEW_PATH.exists():
        return {}
    review = {}
    with REVIEW_PATH.open(newline="") as fh:
        for line, row in enumerate(csv.DictReader(fh), start=2):
            decision = row["decision"].strip()
            if decision not in {"include", "exclude"}:
                sys.exit(f"review.csv line {line}: bad decision {decision!r}")
            if decision == "exclude" and not row["note"].strip():
                sys.exit(f"review.csv line {line}: an exclusion needs a note")
            key = (row["authority"].strip(), row["application_number"].strip())
            if key in review:
                sys.exit(f"review.csv line {line}: duplicate row for {key}")
            review[key] = (decision, row["note"].strip() or None)
    return review


def load_urban_areas() -> list:
    areas = json.loads(URBAN_AREAS_PATH.read_text())["features"]
    return [(a, geometry.bbox(a["geometry"])) for a in areas]


def urban_area_at(areas, lon, lat):
    for area, box in areas:
        if geometry.contains(area["geometry"], lon, lat, box):
            return area["properties"]
    return None


def scan(url: str, ids: list[int], review: dict) -> tuple[dict, collections.Counter]:
    """Return {OBJECTID: tier} for matching applications, and scan counts."""
    rows = arcgis.features_by_id(url, ids, {"outFields": SCAN_FIELDS, "returnGeometry": "false"})
    counts = collections.Counter()
    matched = {}
    for row in rows:
        attrs = row["attributes"]
        authority = AUTHORITIES.get(clean(attrs["PlanningAuthority"]))
        if authority is None:
            continue
        counts[authority] += 1
        key = (authority, clean(attrs["ApplicationNumber"]))
        decision = review.get(key, (None,))[0]
        tier = stl_tier(attrs["DevelopmentDescription"])
        if decision == "include":
            matched[attrs["OBJECTID"]] = tier or "curated"
        elif tier and decision != "exclude":
            matched[attrs["OBJECTID"]] = tier
    return matched, counts


def fetch_acp_cases(refs) -> dict:
    """ACP case records for the given appeal references, keyed by case number."""
    ids = sorted({i for i in map(appeal_case_id, refs) if i})
    cases = {}
    for start in range(0, len(ids), 100):
        batch = ", ".join(f"'{i}'" for i in ids[start : start + 100])
        result = arcgis.query(
            f"{ACP_CASES}/query",
            {
                "where": f"ABPCASEID IN ({batch})",
                "outFields": "ABPCASEID,DECISION,DECIDED_ON,LODGEDON,LINKABPWEB,PLANINGATY,CATEGORY",
                "returnGeometry": "false",
            },
        )
        for feature in result.get("features", []):
            attrs = feature["attributes"]
            cases[attrs["ABPCASEID"]] = attrs
    return cases


def build_feature(record: dict, tier: str, areas, review: dict, acp_cases: dict) -> dict:
    attrs = record["attributes"]
    props = {out: clean(attrs.get(src)) for src, out in FIELDS.items()}
    props.update({out: iso_date(attrs.get(src)) for src, out in DATE_FIELDS.items()})
    props["authority"] = AUTHORITIES[props["planning_authority"]]
    props["description"] = redact_applicant(props["description"])
    decision, note = review.get((props["authority"], props["application_number"]), (None, None))
    lon = round(record["geometry"]["x"], 6)
    lat = round(record["geometry"]["y"], 6)
    area = urban_area_at(areas, lon, lat)
    council = normalise_decision(props["decision"])
    if council == "pending" and props["withdrawn_date"]:
        council = "withdrawn"
    case_id = appeal_case_id(props["appeal_ref"])
    case = acp_cases.get(case_id)
    if case and ACP_AUTHORITIES.get(case["PLANINGATY"]) != props["authority"]:
        print(f"warning: ACP case {case_id} is for {case['PLANINGATY']}, not {props['authority']}")
        case = None
    appeal, appeal_pending = resolve_appeal(
        props["appeal_ref"], props["appeal_decision"], clean(case["DECISION"]) if case else None
    )
    props.update(
        {
            "acp_case": case_id if case else None,
            "acp_decision": clean(case["DECISION"]) if case else None,
            "acp_decision_date": iso_date(case["DECIDED_ON"]) if case else None,
            "acp_lodged_date": iso_date(case["LODGEDON"]) if case else None,
            "acp_link": clean(case["LINKABPWEB"]) if case else None,
            "appeal_pending": appeal_pending,
        }
    )
    props.update(
        {
            "stl_tier": tier,
            "reviewed": decision == "include",
            "review_note": note,
            "retention": includes_retention(props["application_type"], props["description"]),
            "council_outcome": council,
            "appeal_outcome": appeal,
            "outcome": standing_outcome(council, appeal, appeal_pending),
            "urban_area": area["urban_area_name"] if area else None,
            "restricted": bool(area and area["restricted"]),
            "longitude": lon,
            "latitude": lat,
        }
    )
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [lon, lat]},
        "properties": props,
    }


def sort_key(feature):
    p = feature["properties"]
    return (p["authority"], p["received_date"] or "", p["application_number"] or "")


def main() -> None:
    url = f"{NPAD_POINTS}/query"
    minx, miny, maxx, maxy = DUBLIN_BBOX
    ids = arcgis.object_ids(
        url,
        {
            "where": "1=1",
            "geometry": f"{minx},{miny},{maxx},{maxy}",
            "geometryType": "esriGeometryEnvelope",
            "inSR": "4326",
            "spatialRel": "esriSpatialRelIntersects",
        },
    )
    review = load_review()
    matched, counts = scan(url, ids, review)
    records = arcgis.features_by_id(
        url, sorted(matched), {"outFields": "*", "outSR": "4326", "returnGeometry": "true"}
    )
    areas = load_urban_areas()
    acp_cases = fetch_acp_cases(r["attributes"].get("AppealRefNumber") for r in records)
    features = sorted(
        (build_feature(r, matched[r["attributes"]["OBJECTID"]], areas, review, acp_cases) for r in records),
        key=sort_key,
    )

    keys = [(f["properties"]["authority"], f["properties"]["application_number"]) for f in features]
    duplicates = [k for k, n in collections.Counter(keys).items() if n > 1]
    unused = sorted(k for k, (d, _) in review.items() if d == "include" and k not in set(keys))

    GEOJSON_PATH.write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, sort_keys=True, indent=1)
        + "\n"
    )
    with CSV_PATH.open("w", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=CSV_COLUMNS, lineterminator="\n")
        writer.writeheader()
        for feature in features:
            writer.writerow({c: feature["properties"].get(c) for c in CSV_COLUMNS})

    tiers = collections.Counter(f["properties"]["stl_tier"] for f in features)
    restricted = sum(f["properties"]["restricted"] for f in features)
    print(f"scanned {sum(counts.values())} Dublin applications: {dict(sorted(counts.items()))}")
    unreviewed = sorted(k for k, f in zip(keys, features) if not f["properties"]["reviewed"])
    print(f"{len(features)} short-let applications ({dict(tiers)}), {restricted} in restricted areas")
    appeals = [f["properties"] for f in features if f["properties"]["appeal_ref"]]
    print(
        f"{len(appeals)} appealed: {sum(bool(p['acp_case']) for p in appeals)} found in ACP's cases, "
        f"{sum(p['appeal_pending'] for p in appeals)} pending"
    )
    print(f"{len(unreviewed)} awaiting review" + (f": {unreviewed}" if unreviewed else ""))
    suspects = sorted(k for k, f in zip(keys, features) if suspect(f["properties"]["description"]))
    if suspects:
        print(f"warning: descriptions that may still name an applicant: {suspects}")
    if duplicates:
        print(f"warning: duplicate application numbers: {duplicates}")
    if unused:
        print(f"warning: reviewed inclusions not found in NPAD: {unused}")


if __name__ == "__main__":
    main()
