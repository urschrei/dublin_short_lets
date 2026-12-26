import csv

import arcgis
import pytest
from fetch_applications import locate_entries, scan
from locate import Geocoder, address_queries, normalise_eircode, precision, read, write

# Addresses follow DCC's weekly lists; the numbers are invented.


@pytest.mark.parametrize(
    "location, expected",
    [
        (
            "10, Example Street, Dublin 1, D01 YR70",
            ["10 Example Street, Dublin 1", "Example Street, Dublin 1"],
        ),
        (
            "Apartment 20, Block A, (17-28) Example Green, Example Place, Stoneybatter, Dublin 7, D07 PP63",
            [
                "Example Green, Example Place, Stoneybatter, Dublin 7",
                "Example Green, Dublin 7",
                "Example Place, Dublin 7",
                "Stoneybatter, Dublin 7",
            ],
        ),
        (
            "Nos. 1-6, 8-23 and 25-37 Example Hall, High Street, Dublin 8",
            [
                "Example Hall, High Street, Dublin 8",
                "Example Hall, Dublin 8",
                "High Street, Dublin 8",
            ],
        ),
        ("Nos. 1-110, 42-76 Example Street, Dublin 8.", ["Example Street, Dublin 8"]),
        (
            "Example Lodge, Example Road",
            [
                "Example Lodge, Example Road, Dublin",
                "Example Lodge, Dublin",
                "Example Road, Dublin",
            ],
        ),
        ("Dublin 4", []),
        # A leading zero in the district is removed.
        ("Example Street, Dublin 08", ["Example Street, Dublin 8"]),
        # With no numbered district, the Eircode gives it.
        ("Apt 3, Example Avenue, D08 R1X9", ["Example Avenue, Dublin 8"]),
        ("Example Avenue, Dublin, D6W X123", ["Example Avenue, Dublin 6W"]),
        (
            "Example Avenue, Swords, K67 X123",
            [
                "Example Avenue, Swords, Dublin",
                "Example Avenue, Dublin",
                "Swords, Dublin",
            ],
        ),
    ],
)
def test_address_queries(location, expected):
    assert address_queries(location) == expected


def test_normalise_eircode():
    assert normalise_eircode("d04 xw63") == "D04XW63"
    assert normalise_eircode("D6W B123") is None
    assert normalise_eircode("D6W X123") == "D6WX123"
    assert normalise_eircode("Dublin 4") is None
    assert normalise_eircode(None) is None


BUILDING = {"category": "building", "place_rank": 30}
STREET = {"category": "highway", "place_rank": 26}
SHOP = {"category": "amenity", "place_rank": 30}
SUBURB = {"category": "place", "place_rank": 20}


def test_precision():
    assert precision(BUILDING, "59 Example Road, Dublin 4") == "address"
    assert precision(BUILDING, "Example Hall, Dublin 8") == "address"
    assert precision(STREET, "Example Road, Dublin 4") == "street"
    # A shop found by searching for a street name places the street only.
    assert precision(SHOP, "Example Quay, Dublin 4") == "street"
    assert precision(SUBURB, "Stoneybatter, Dublin 7") is None


def test_geocoder_tries_simpler_queries():
    asked = []

    def search(query):
        asked.append(query)
        if query.startswith("59 "):
            return []
        return [{"lon": "-6.23299", "lat": "53.341551", **STREET}]

    found = Geocoder(search=search, pause=0).locate("59, Example Road, Dublin 4")
    assert found == (-6.23299, 53.341551, "street", "Example Road, Dublin 4")
    assert asked == ["59 Example Road, Dublin 4", "Example Road, Dublin 4"]


def test_geocoder_rejects_coarse_results_and_stops_at_limit():
    geocoder = Geocoder(
        search=lambda q: [{"lon": "0", "lat": "0", **SUBURB}],
        limit=2,
        pause=0,
    )
    assert (
        geocoder.locate("Example Lodge, Example Road, Stoneybatter, Dublin 7") is None
    )
    assert geocoder.requests == 2


def test_locate_entries_keeps_hand_rows_and_records_new_ones(tmp_path):
    rows = {
        ("DCC", "1/26"): {
            "authority": "DCC",
            "application_number": "1/26",
            "longitude": "-6.1",
            "latitude": "53.1",
        }
    }
    entries = {
        ("DCC", "1/26"): {"Location": "1, Example Road, Dublin 4"},
        ("DCC", "2/26"): {"Location": "2, Example Road, Dublin 4"},
        ("DCC", "3/26"): {"Location": "Dublin 4"},
    }
    geocoder = Geocoder(
        search=lambda q: [{"lon": "-6.2", "lat": "53.2", **BUILDING}],
        pause=0,
    )
    unlocated = locate_entries(entries, rows, {}, "unused", geocoder)
    assert unlocated == ["3/26"]
    assert rows[("DCC", "1/26")]["longitude"] == "-6.1"
    assert rows[("DCC", "2/26")]["source"] == "nominatim"
    assert geocoder.requests == 1

    path = tmp_path / "locations.csv"
    write(path, rows)
    assert read(path)[("DCC", "2/26")]["precision"] == "address"
    with path.open() as fh:
        assert next(csv.reader(fh))[:4] == [
            "authority",
            "application_number",
            "longitude",
            "latitude",
        ]


def test_scan_reads_eircodes_from_the_field_then_the_address(monkeypatch):
    def record(oid, address, postcode=None):
        return {
            "attributes": {
                "OBJECTID": oid,
                "ApplicationNumber": f"{oid}/26",
                "PlanningAuthority": "Dublin City Council",
                "DevelopmentAddress": address,
                "DevelopmentPostcode": postcode,
                "DevelopmentDescription": "New window",
            }
        }

    records = [
        record(1, "1 Example Court, Dublin 8, D08 W3P3"),
        record(2, "2 Example Court, Dublin 8, D08 X924"),
        record(3, "2 Example Court, Dublin 8", "D08X924"),
        record(4, None),
    ]

    def features_by_id(url, ids, params):
        fields = params["outFields"].split(",")
        return [
            {"attributes": {f: r["attributes"].get(f) for f in fields}} for r in records
        ]

    monkeypatch.setattr(arcgis, "features_by_id", features_by_id)
    *_, eircodes = scan("unused", [1, 2, 3, 4], {})
    assert eircodes == {"D08W3P3": 1, "D08X924": 3}
