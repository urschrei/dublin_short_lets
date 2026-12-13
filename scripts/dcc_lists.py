"""Read Dublin City Council's weekly planning lists.

DCC publishes one Word file per electoral area per week, with the
applications it received, its decisions, and appeals. Only the last eight
weeks are online, so fetch_dcc_lists.py archives each file as text in
data/dcc_lists/.

Archive format: one line per line of the list. A line is a field label, a
tab, and the text. The label is empty when the line continues the field
above. A blank line separates paragraphs. Applicant fields are not
written, and the applicant clause of a statutory notice is replaced (see
redact.py).

Uses only the standard library.
"""

import re
import zipfile
from datetime import date
from io import BytesIO
from xml.etree import ElementTree

from redact import redact_applicant

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

# Labels whose values are not written to the archive.
DROPPED = {"Applicant", "Applicant Name"}

PERIOD = re.compile(r"\((\d{2})/(\d{2})/(\d{4})\s*-\s*(\d{2})/(\d{2})/(\d{4})\)")
AREA = re.compile(r"^Area\tArea (\d)\b", re.MULTILINE)
RULE = re.compile(r"_{5,}")
EMBEDDED_DATE = re.compile(
    r"\s*\b(Registration Date|Decision Date)\s+(\d{2}/\d{2}/\d{4})"
)
EIRCODE = re.compile(r"\b([AC-FHKNPRTV-Y]\d{2}|D6W)\s?([AC-FHKNPRTV-Y0-9]{4})\b")


def _runs(paragraph):
    """Yield (bold, kind, text) for each run part: kind is text, tab or br."""
    for run in paragraph.iter(W + "r"):
        props = run.find(W + "rPr")
        bold = props is not None and props.find(W + "b") is not None
        for child in run:
            if child.tag == W + "t":
                yield bold, "text", child.text or ""
            elif child.tag == W + "tab":
                yield bold, "tab", ""
            elif child.tag in (W + "br", W + "cr"):
                yield bold, "br", ""


def _lines(paragraph) -> list[tuple[str, str]]:
    """Split a paragraph at line breaks into (label, text) pairs.

    The bold text at the start of a line is its label. A line with no
    leading bold text continues the field above.
    """
    lines, current = [], []
    for part in _runs(paragraph):
        if part[1] == "br":
            lines.append(current)
            current = []
        else:
            current.append(part)
    lines.append(current)
    out = []
    for parts in lines:
        n = 0
        while n < len(parts) and parts[n][0] and parts[n][1] == "text":
            n += 1
        label = " ".join("".join(p[2] for p in parts[:n]).split()).rstrip(":").rstrip()
        body = " ".join(
            "".join(" " if p[1] == "tab" else p[2] for p in parts[n:]).split()
        )
        body = body.removeprefix(":").lstrip()
        if label or body:
            out.append((label, body))
    return out


def archive_text(docx: bytes) -> str:
    """Return the archive text of a weekly list."""
    root = ElementTree.fromstring(
        zipfile.ZipFile(BytesIO(docx)).read("word/document.xml")
    )
    paragraphs = []
    for paragraph in root.iter(W + "p"):
        lines, dropping = [], False
        for label, body in _lines(paragraph):
            if label:
                dropping = label in DROPPED
            if not dropping:
                lines.append(f"{label}\t{redact_applicant(body) or ''}".rstrip("\t"))
        if lines:
            paragraphs.append("\n".join(lines))
    return "\n\n".join(paragraphs) + "\n"


def archive_name(text: str, fallback: str) -> str:
    """Name an archive file by the first day of its week and its area."""
    period = PERIOD.search(text)
    area = AREA.search(text)
    if not (period and area):
        return f"{fallback}.txt"
    day, month, year = (int(x) for x in period.groups()[:3])
    return f"{date(year, month, day).isoformat()}-area-{area.group(1)}.txt"


def records(text: str) -> list[dict]:
    """Parse archive text into one dict per entry, keyed by field label.

    An entry starts at an ``Area`` line. The heading above it (for example
    ``Area 1 COMMERCIAL`` or a decisions heading) is kept as ``section``.
    """
    out, current, last, section = [], None, None, None
    for line in text.splitlines():
        if not line.strip():
            continue
        label, _, body = line.partition("\t")
        if RULE.fullmatch(body):
            continue
        if not label and (match := UNMARKED_LABEL.match(body)):
            label, body = match.groups()
        if label == "Area":
            current = {"section": section}
            out.append(current)
        elif current is None or (label and label not in KNOWN_LABELS and not body):
            heading = f"{label} {body}".strip()
            if len(heading) <= 40:
                section = heading
            current = None
            continue
        if label:
            last = label
            current.setdefault(label, body)
        elif last in current:
            sep = "\n" if last == "Proposal" else " "
            current[last] = f"{current[last]}{sep}{body}".strip()
    for record in out:
        _split_dates(record)
    return out


def _split_dates(record: dict) -> None:
    """Move a date field set inside another field's text to its own key."""
    for key, value in list(record.items()):
        if key == "section" or not value:
            continue
        for match in EMBEDDED_DATE.finditer(value):
            record.setdefault(match.group(1), match.group(2))
        record[key] = EMBEDDED_DATE.sub("", value).strip()


KNOWN_LABELS = {
    "Area",
    "Application Number",
    "Application Type",
    "Location",
    "Registration Date",
    "Additional Information",
    "Proposal",
    "Decision",
    "Decision Date",
    "Appeal Type",
    "Appeal Decision",
    "Appeal Decision Date",
}


def eircode(location: str | None) -> str | None:
    match = EIRCODE.search((location or "").upper())
    return f"{match.group(1)} {match.group(2)}" if match else None


def iso(day_month_year: str | None) -> str | None:
    match = re.fullmatch(r"(\d{2})/(\d{2})/(\d{4})", (day_month_year or "").strip())
    if not match:
        return None
    day, month, year = match.groups()
    return f"{year}-{month}-{day}"


# Some entries set a label in plain text; match the longest label first.
UNMARKED_LABEL = re.compile(
    "("
    + "|".join(
        re.escape(x) for x in sorted(KNOWN_LABELS - {"Area"}, key=len, reverse=True)
    )
    + r")(?:\s+|:\s*)(.*)"
)
