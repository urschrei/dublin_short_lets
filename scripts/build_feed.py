"""Build feed.xml, an Atom feed of changes to the published data.

One entry per application added, removed, or changed in data/changelog.json
(the newest MAX_ENTRIES), with detail from data/applications.geojson where
the application is still in it. The feed's updated time is the newest
change's, not the build time, so the file changes only when the changelog
does. Uses only the standard library.
"""

import json
import xml.etree.ElementTree as ET

from config import AUTHORITY_NAMES, DATA, ROOT, SITE_URL

ATOM = "http://www.w3.org/2005/Atom"
FEED_PATH = ROOT / "feed.xml"
MAX_ENTRIES = 100
# Tag URIs (RFC 4151) keep entry ids stable wherever the site is hosted.
TAG = "tag:urschrei.github.io,2026:dublin_short_lets"
OUTCOME_LABEL = {
    "pending": "pending",
    "granted": "granted",
    "refused": "refused",
    "split": "split decision",
    "invalid": "invalid",
    "withdrawn": "withdrawn",
    "other": "other",
    "dismissed": "dismissed",
    "quashed": "quashed",
}

ET.register_namespace("", ATOM)


def label(value) -> str:
    return OUTCOME_LABEL.get(value, str(value) if value is not None else "none")


def timestamp(date: str) -> str:
    """Changelog dates are minutes in UTC ("2026-12-13T21:44Z"); Atom wants seconds."""
    return date.replace("Z", ":00Z") if len(date) == 17 else date


def describe_change(changes: dict) -> str:
    outcome = changes.get("outcome")
    appeal = changes.get("appeal_outcome")
    lodged = changes.get("appeal_pending")
    if lodged and lodged[1]:
        return "appeal lodged"
    if outcome:
        via = " on appeal" if appeal and appeal[1] not in (None, "pending") else ""
        return f"{label(outcome[0])} to {label(outcome[1])}{via}"
    if appeal and appeal[1] not in (None, "pending"):
        return f"appeal decided, {label(appeal[1])}"
    field, (old, new) = next(iter(changes.items()))
    return f"{field.replace('_', ' ')} {label(old)} to {label(new)}"


def entries(changelog: list) -> list:
    items = []
    for log in changelog:
        for kind in ("added", "changed", "removed"):
            for item in log[kind]:
                items.append((log, kind, item))
    return items[:MAX_ENTRIES]


def entry_element(log: dict, kind: str, item: dict, current: dict) -> ET.Element:
    k = (item["authority"], item["application_number"])
    props = current.get(k, {})
    council = AUTHORITY_NAMES[item["authority"]]
    name = f"{item['application_number']} ({council})"
    if kind == "added":
        title = f"New: {name}, {item['address']}"
    elif kind == "removed":
        title = f"Removed: {name}" + (f" ({item['reason']})" if item.get("reason") else "")
    else:
        title = f"{name}: {describe_change(item['changes'])}"

    area = props.get("urban_area") or "outside urban areas"
    lines = [
        item["address"] or "",
        f"{area}, {'inside' if item['restricted'] else 'outside'} the restricted areas",
        f"Outcome: {label(item['outcome'])}" + ("; seeks retention" if item["retention"] else ""),
        f"Received {item['received_date']}" if item.get("received_date") else "",
        props.get("description") or "",
    ]
    links = [props.get("link"), props.get("acp_link")]

    el = ET.Element(f"{{{ATOM}}}entry")
    ET.SubElement(el, f"{{{ATOM}}}id").text = (
        f"{TAG}:{item['authority']}/{item['application_number']}/{kind}/{log['date']}"
    )
    ET.SubElement(el, f"{{{ATOM}}}title").text = title
    ET.SubElement(el, f"{{{ATOM}}}updated").text = timestamp(log["date"])
    href = next((u for u in links if u and u.startswith(("http://", "https://"))), SITE_URL)
    ET.SubElement(el, f"{{{ATOM}}}link", rel="alternate", href=href)
    ET.SubElement(el, f"{{{ATOM}}}summary").text = "\n".join(line for line in lines if line)
    return el


def build(changelog: list, current: dict) -> bytes:
    feed = ET.Element(f"{{{ATOM}}}feed")
    ET.SubElement(feed, f"{{{ATOM}}}id").text = SITE_URL
    ET.SubElement(feed, f"{{{ATOM}}}title").text = "Dublin short-let planning applications"
    ET.SubElement(feed, f"{{{ATOM}}}subtitle").text = (
        "New short-term letting planning applications in the four Dublin councils, "
        "and changes to their decisions"
    )
    ET.SubElement(feed, f"{{{ATOM}}}link", rel="alternate", href=SITE_URL)
    ET.SubElement(feed, f"{{{ATOM}}}link", rel="self", href=f"{SITE_URL}feed.xml")
    author = ET.SubElement(feed, f"{{{ATOM}}}author")
    ET.SubElement(author, f"{{{ATOM}}}name").text = "Dublin short-let planning applications"
    ET.SubElement(feed, f"{{{ATOM}}}updated").text = (
        timestamp(changelog[0]["date"]) if changelog else "2026-12-13T00:00:00Z"
    )
    for log, kind, item in entries(changelog):
        feed.append(entry_element(log, kind, item, current))
    ET.indent(feed, space=" ")
    return ET.tostring(feed, encoding="utf-8", xml_declaration=True) + b"\n"


def main() -> None:
    changelog_path = DATA / "changelog.json"
    changelog = json.loads(changelog_path.read_text()) if changelog_path.exists() else []
    collection = json.loads((DATA / "applications.geojson").read_text())
    current = {
        (f["properties"]["authority"], f["properties"]["application_number"]): f["properties"]
        for f in collection["features"]
    }
    FEED_PATH.write_bytes(build(changelog, current))


if __name__ == "__main__":
    main()
