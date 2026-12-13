import xml.etree.ElementTree as ET

from build_feed import ATOM, build, timestamp

CHANGELOG = [
    {
        "date": "2026-12-14T07:20Z",
        "added": [
            {
                "authority": "Fingal",
                "application_number": "F26A/9999",
                "address": "1 Example Road",
                "received_date": "2026-12-01",
                "restricted": True,
                "retention": False,
                "outcome": "pending",
            }
        ],
        "changed": [
            {
                "authority": "DCC",
                "application_number": "WEB1/26",
                "address": "2 Example Street",
                "received_date": "2026-01-01",
                "restricted": True,
                "retention": True,
                "outcome": "refused",
                "changes": {"outcome": ["pending", "refused"]},
            }
        ],
        "removed": [],
    }
]


def test_timestamp():
    assert timestamp("2026-12-14T07:20Z") == "2026-12-14T07:20:00Z"


def test_feed_entries():
    current = {("DCC", "WEB1/26"): {"link": "https://example.ie/file", "urban_area": "Dublin city and suburbs"}}
    root = ET.fromstring(build(CHANGELOG, current))
    ns = {"a": ATOM}
    assert root.find("a:updated", ns).text == "2026-12-14T07:20:00Z"
    entries = root.findall("a:entry", ns)
    assert [e.find("a:title", ns).text for e in entries] == [
        "New: F26A/9999 (Fingal), 1 Example Road",
        "WEB1/26 (Dublin City): pending to refused",
    ]
    assert entries[1].find("a:link", ns).get("href") == "https://example.ie/file"
    assert len({e.find("a:id", ns).text for e in entries}) == 2


def test_feed_is_deterministic():
    assert build(CHANGELOG, {}) == build(CHANGELOG, {})
