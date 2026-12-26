"""Find a point for an application that has only an address.

Dublin City Council's weekly lists give an address, sometimes with an
Eircode, but no coordinates. ``fetch_applications.py`` tries, in order:

1. a row in data/locations.csv (set or corrected by hand);
2. an NPAD application with the same Eircode, which gives NPAD's point
   for the same address;
3. OpenStreetMap's Nominatim geocoder, with the address simplified step
   by step.

A point found by step 2 or 3 is written to data/locations.csv with its
precision and source, so a person can correct it and it is not looked up
again.

Nominatim's usage policy allows one request per second and asks clients
to cache results; the file is that cache.

Uses only the standard library.
"""

import csv
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

from arcgis import USER_AGENT
from config import DUBLIN_BBOX

NOMINATIM = "https://nominatim.openstreetmap.org/search"
COLUMNS = [
    "authority",
    "application_number",
    "longitude",
    "latitude",
    "precision",
    "source",
    "note",
]


# Address parts that name a unit inside a building, not a place.
UNIT = re.compile(
    r"^(?:apartment|apt\.?|flat|unit|block|suite|no\.?|nos\.?)\b", re.IGNORECASE
)
EIRCODE = re.compile(
    r"\b(?:[AC-FHKNPRTV-Y]\d{2}|D6W)\s?[AC-FHKNPRTV-Y0-9]{4}\b", re.IGNORECASE
)
HOUSE_NUMBER = re.compile(r"\d+[a-z]?", re.IGNORECASE)
# Leading house numbers and ranges: "1-6", "8-23 and 25-37", "4 & 5".
LEADING_NUMBERS = re.compile(
    r"^(?:\d+[a-z]?(?:\s*(?:-|&|and)\s*|\s+))+(?=[^\d\s])", re.IGNORECASE
)
HOUSE_PREFIX = re.compile(r"^\d+[a-z]?\s+", re.IGNORECASE)
STREET_NAME = re.compile(
    r"\b(?:street|st|road|rd|avenue|ave|lane|quay|place|terrace|square|row|parade|drive|way|"
    r"crescent|grove|close|hill|walk|gardens|mall|green|park|court|upper|lower|north|south)\.?$",
    re.IGNORECASE,
)
DISTRICT = re.compile(r"^(?:co\.?\s+)?dublin(?:\s+\d{1,2}w?)?$", re.IGNORECASE)
# "Dublin 08": Nominatim finds nothing for a district with a leading zero.
PADDED_DISTRICT = re.compile(r"\b(dublin\s+)0+(?=[1-9])", re.IGNORECASE)


def normalise_eircode(code: str | None) -> str | None:
    """Return the Eircode in upper case without spaces, or None."""
    if not code:
        return None
    code = re.sub(r"\s+", "", code).upper()
    return (
        code
        if re.fullmatch(r"(?:[AC-FHKNPRTV-Y]\d{2}|D6W)[AC-FHKNPRTV-Y0-9]{4}", code)
        else None
    )


def eircode_district(location: str) -> str | None:
    """Return the postal district of a Dublin Eircode: ``Dublin 8`` for D08."""
    match = EIRCODE.search(location)
    if not match or match.group(0)[0].upper() != "D":
        return None
    return f"Dublin {match.group(0)[1:3].lstrip('0').upper()}"


def address_queries(location: str) -> list[str]:
    """Return search strings for an address, most specific first.

    The Eircode, unit parts ("Apartment 20", "Block A"), and number ranges
    in brackets are removed. A bare house number is joined to the street.
    If the address names no numbered district, the Eircode gives it, because
    different parts of Dublin have streets with the same name.
    The first search is the whole address; then each part on its own with
    the district, and with no house number.
    """
    text = PADDED_DISTRICT.sub(r"\1", EIRCODE.sub("", location))
    text = re.sub(r"\([^)]*\)", "", text)
    parts = []
    for part in (p.strip(" .") for p in text.split(",")):
        if not part or UNIT.match(part):
            continue
        numbers = LEADING_NUMBERS.match(part)
        if numbers and re.search(r"-|&|\band\b", numbers.group(0)):
            part = part[numbers.end() :]
        if parts and HOUSE_NUMBER.fullmatch(parts[-1]):
            part = f"{parts.pop()} {part}"
        parts.append(part)
    if parts and HOUSE_NUMBER.fullmatch(parts[-1]):
        parts.pop()
    districts = [p for p in parts if DISTRICT.match(p)]
    district = districts[-1] if districts else "Dublin"
    if not re.search(r"\d", district):
        district = eircode_district(location) or district
    places = [p for p in parts if not DISTRICT.match(p)]
    if not places:
        return []
    candidates = [", ".join([*places, district])]
    for place in places:
        candidates.append(f"{place}, {district}")
        candidates.append(f"{HOUSE_PREFIX.sub('', place)}, {district}")
    return list(dict.fromkeys(candidates))


def names_street(query: str) -> bool:
    """True if the first part of the query is a street name with no house number."""
    first = query.split(",")[0].strip()
    return not HOUSE_PREFIX.match(first) and bool(STREET_NAME.search(first))


def precision(result: dict, query: str) -> str | None:
    """Return ``address``, ``street``, or None for a result too coarse to use.

    A street, or any place found by searching for a street name (a shop or
    a station on it), is street precision. A building or other place found
    by its own name or house number is address precision.
    """
    rank = int(result.get("place_rank") or 0)
    if rank < 26:
        return None
    if result.get("category") == "highway" or rank < 28 or names_street(query):
        return "street"
    return "address"


def nominatim(query: str) -> list[dict]:
    minx, miny, maxx, maxy = DUBLIN_BBOX
    params = {
        "q": query,
        "format": "jsonv2",
        "limit": 1,
        "countrycodes": "ie",
        "viewbox": f"{minx},{maxy},{maxx},{miny}",
        "bounded": 1,
    }
    url = f"{NOMINATIM}?{urllib.parse.urlencode(params)}"
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


class Geocoder:
    """Nominatim lookups, at most one request a second and ``limit`` a run."""

    def __init__(self, search=nominatim, limit: int = 40, pause: float = 1.1):
        self.search, self.limit, self.pause = search, limit, pause
        self.requests, self.last = 0, 0.0

    def locate(self, location: str) -> tuple[float, float, str, str] | None:
        """Return (longitude, latitude, precision, query), or None."""
        for query in address_queries(location):
            if self.requests >= self.limit:
                return None
            time.sleep(max(0.0, self.last + self.pause - time.monotonic()))
            self.requests += 1
            try:
                results = self.search(query)
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
                print(f"warning: Nominatim lookup failed for {query!r}: {exc}")
                return None
            finally:
                self.last = time.monotonic()
            for result in results:
                level = precision(result, query)
                if level:
                    return (
                        round(float(result["lon"]), 6),
                        round(float(result["lat"]), 6),
                        level,
                        query,
                    )
        return None


def read(path) -> dict:
    """(authority, application number) -> row dict."""
    if not path.exists():
        return {}
    with path.open(newline="") as fh:
        return {
            (row["authority"].strip(), row["application_number"].strip()): row
            for row in csv.DictReader(fh)
        }


def write(path, rows: dict) -> None:
    with path.open("w", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=COLUMNS, lineterminator="\n")
        writer.writeheader()
        for key in sorted(rows):
            writer.writerow({c: rows[key].get(c) or "" for c in COLUMNS})
