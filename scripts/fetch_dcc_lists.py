"""Archive Dublin City Council's weekly planning lists as text.

The council publishes the lists for the last eight weeks only. Run this at
least once a week. Each list is written once to data/dcc_lists/ and never
rewritten, so a list stays in the archive after it leaves the council's
page. See dcc_lists.py for the archive format.

With --check-age, fetch nothing, and fail if the newest archived list is
too old. The refresh workflow continues when the council's site refuses a
request; this check fails the run while the missing lists are still online.

Uses only the standard library so it can run in CI without dependencies.
"""

import argparse
import re
import sys
import urllib.parse
import urllib.request
from collections.abc import Iterable
from datetime import date
from pathlib import PurePosixPath

from arcgis import USER_AGENT
from config import DCC_LISTS, DCC_WEEKLY_LISTS
from dcc_lists import archive_name, archive_text

LINK = re.compile(r'href="([^"]+\.docx)"', re.IGNORECASE)
ARCHIVED_WEEK = re.compile(r"(\d{4}-\d{2}-\d{2})-area-\d\.txt")

# Days since the first day of the newest archived week. A list appears up to
# two weeks after its week starts and stays online for eight weeks, so this
# limit leaves about five weeks to archive the lists by hand.
MAX_AGE_DAYS = 35


def get(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def archive_age(names: Iterable[str], today: date) -> int | None:
    """Days since the first day of the newest archived week, if there is one."""
    weeks = [
        date.fromisoformat(match.group(1))
        for name in names
        if (match := ARCHIVED_WEEK.fullmatch(name))
    ]
    return (today - max(weeks)).days if weeks else None


def check_age() -> None:
    age = archive_age((path.name for path in DCC_LISTS.glob("*.txt")), date.today())
    if age is None or age > MAX_AGE_DAYS:
        sys.exit(
            f"error: the newest DCC weekly list is {age} days old (limit "
            f"{MAX_AGE_DAYS}): run scripts/fetch_dcc_lists.py on another "
            "machine and commit data/dcc_lists/ before the lists go offline"
        )
    print(f"newest DCC weekly list: week started {age} days ago")


def fetch() -> None:
    page = get(DCC_WEEKLY_LISTS).decode("utf-8", "replace")
    links = sorted(
        {urllib.parse.urljoin(DCC_WEEKLY_LISTS, m) for m in LINK.findall(page)}
    )
    if not links:
        sys.exit("error: no weekly list files found on the council's page")
    DCC_LISTS.mkdir(exist_ok=True)
    written = []
    for url in links:
        text = archive_text(get(url))
        name = archive_name(text, PurePosixPath(urllib.parse.urlparse(url).path).stem)
        path = DCC_LISTS / name
        if path.exists():
            continue
        path.write_text(text)
        written.append(name)
    print(
        f"{len(links)} weekly list files on the council's page; {len(written)} new: {written}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--check-age",
        action="store_true",
        help="fetch nothing; fail if the newest archived list is too old",
    )
    if parser.parse_args().check_age:
        check_age()
    else:
        fetch()


if __name__ == "__main__":
    main()
