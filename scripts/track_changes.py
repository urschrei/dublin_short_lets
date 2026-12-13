"""Record changes to the short-let applications after a data refresh.

Compares data/applications.geojson in the working tree with the version
committed at HEAD and, when anything tracked has changed, prepends an
entry to data/changelog.json:

- ``added``: applications that newly match (new lodgements, or ones
  newly classified or included in review)
- ``removed``: applications that no longer appear, with the reason when
  it is known (excluded in review)
- ``changed``: applications whose outcome, council decision, appeal
  decision, or appeal status changed, with the old and new values

It also appends to data/history.json the counts of applications by
outcome, inside and outside the restricted areas, whenever those counts
change, for the site's time series. Git history is not available to the
static site, hence both files. Prints a plain-text summary for the commit
message.

With ``--stamp SHA``, records the data commit's hash on the newest
changelog entry instead (the entry is written before the commit exists).

Uses only the standard library so it can run in CI without dependencies.
"""

import csv
import json
import subprocess
import sys
from datetime import datetime, timezone

from config import DATA, ROOT

APPLICATIONS = "data/applications.geojson"
CHANGELOG_PATH = DATA / "changelog.json"
HISTORY_PATH = DATA / "history.json"
REVIEW_PATH = DATA / "review.csv"

TRACKED = ("outcome", "council_outcome", "appeal_outcome", "appeal_pending", "appeal_status")
SUMMARY_FIELDS = (
    "authority",
    "application_number",
    "address",
    "received_date",
    "restricted",
    "retention",
    "outcome",
)


def key(props: dict) -> tuple:
    return (props["authority"], props["application_number"])


def index(collection: dict) -> dict:
    return {key(f["properties"]): f["properties"] for f in collection["features"]}


def summary(props: dict) -> dict:
    return {field: props.get(field) for field in SUMMARY_FIELDS}


def diff(old: dict, new: dict, excluded: set) -> dict:
    """Compare two indexed collections; see the module docstring."""
    added = [summary(new[k]) for k in sorted(new.keys() - old.keys())]
    removed = []
    for k in sorted(old.keys() - new.keys()):
        entry = summary(old[k])
        entry["reason"] = "excluded in review" if k in excluded else None
        removed.append(entry)
    changed = []
    for k in sorted(old.keys() & new.keys()):
        changes = {
            field: [old[k].get(field), new[k].get(field)]
            for field in TRACKED
            # A field new to the schema is not a change in the application.
            if field in old[k] and old[k].get(field) != new[k].get(field)
        }
        if changes:
            entry = summary(new[k])
            entry["changes"] = changes
            changed.append(entry)
    return {"added": added, "removed": removed, "changed": changed}


def counts(collection: dict) -> dict:
    out = {"inside": {}, "outside": {}}
    for feature in collection["features"]:
        props = feature["properties"]
        side = out["inside" if props["restricted"] else "outside"]
        side[props["outcome"]] = side.get(props["outcome"], 0) + 1
    return out


def record_history(series: list, date: str, current: dict) -> bool:
    if series and {k: series[-1][k] for k in ("inside", "outside")} == current:
        return False
    series.append({"date": date, **current})
    return True


def describe(changes: dict) -> list[str]:
    lines = []
    for entry in changes["added"]:
        lines.append(f"+ {entry['authority']} {entry['application_number']} ({entry['outcome']})")
    for entry in changes["removed"]:
        reason = f": {entry['reason']}" if entry["reason"] else ""
        lines.append(f"- {entry['authority']} {entry['application_number']}{reason}")
    for entry in changes["changed"]:
        parts = ", ".join(f"{f} {a} -> {b}" for f, (a, b) in entry["changes"].items())
        lines.append(f"~ {entry['authority']} {entry['application_number']}: {parts}")
    return lines


def head_version(path: str) -> str | None:
    result = subprocess.run(
        ["git", "show", f"HEAD:{path}"], capture_output=True, text=True, cwd=ROOT
    )
    return result.stdout if result.returncode == 0 else None


def excluded_in_review() -> set:
    if not REVIEW_PATH.exists():
        return set()
    with REVIEW_PATH.open(newline="") as fh:
        return {
            (row["authority"], row["application_number"])
            for row in csv.DictReader(fh)
            if row["decision"] == "exclude"
        }


def write_json(path, value) -> None:
    path.write_text(json.dumps(value, indent=1, sort_keys=True) + "\n")


def stamp(sha: str) -> None:
    if not CHANGELOG_PATH.exists():
        return
    entries = json.loads(CHANGELOG_PATH.read_text())
    if entries and "commit" not in entries[0]:
        entries[0]["commit"] = sha
        write_json(CHANGELOG_PATH, entries)


def main() -> None:
    date = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    current = json.loads((ROOT / APPLICATIONS).read_text())
    lines = []

    old_text = head_version(APPLICATIONS)
    if old_text is None:
        lines.append("Changelog: no baseline at HEAD, skipped")
    else:
        changes = diff(index(json.loads(old_text)), index(current), excluded_in_review())
        if any(changes.values()):
            entries = json.loads(CHANGELOG_PATH.read_text()) if CHANGELOG_PATH.exists() else []
            entries.insert(0, {"date": date, **changes})
            write_json(CHANGELOG_PATH, entries)
            lines.extend(describe(changes))
        else:
            lines.append("No tracked changes")

    history = json.loads(HISTORY_PATH.read_text()) if HISTORY_PATH.exists() else []
    if record_history(history, date, counts(current)):
        write_json(HISTORY_PATH, history)
        lines.append("History: counts updated")
    print("\n".join(lines))


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--stamp":
        stamp(sys.argv[2])
    else:
        main()
