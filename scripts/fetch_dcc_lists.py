"""Archive Dublin City Council's weekly planning lists as text.

The council publishes the lists for the last eight weeks only. Run this at
least once a week. Each list is written once to data/dcc_lists/ and never
rewritten, so a list stays in the archive after it leaves the council's
page. See dcc_lists.py for the archive format.

Uses only the standard library so it can run in CI without dependencies.
"""

import re
import sys
import urllib.parse
import urllib.request
from pathlib import PurePosixPath

from arcgis import USER_AGENT
from config import DCC_LISTS, DCC_WEEKLY_LISTS
from dcc_lists import archive_name, archive_text

LINK = re.compile(r'href="([^"]+\.docx)"', re.IGNORECASE)


def get(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def main() -> None:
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


if __name__ == "__main__":
    main()
