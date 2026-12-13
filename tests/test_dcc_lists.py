import io
import zipfile

from dcc_lists import archive_name, archive_text, eircode, iso, records
from fetch_applications import list_tier

# Layout follows DCC's weekly lists: a bold label, tabs, the value, and a
# line break per field. The names are invented.

NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def run(text="", bold=False, tab=False, br=False):
    props = "<w:rPr><w:b/></w:rPr>" if bold else ""
    parts = ("<w:tab/>" if tab else "") + (
        f"<w:t xml:space='preserve'>{text}</w:t>" if text else ""
    )
    return f"<w:r>{props}{parts}{'<w:br/>' if br else ''}</w:r>"


def field(label, value):
    return run(label, bold=True) + run(tab=True) + run(value, tab=True) + run(br=True)


def docx(*paragraphs):
    body = "".join(f"<w:p>{p}</w:p>" for p in paragraphs)
    xml = f"<w:document xmlns:w='{NS}'><w:body>{body}</w:body></w:document>"
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("word/document.xml", xml)
    return buffer.getvalue()


ENTRY = (
    field("Area", "Area 1 - South East")
    + field("Application Number", "WEB1234/26")
    + field("Application Type", "Retention (STL)")
    + field("Applicant", "Jane Example")
    + field("Location", "Apartment 1, Example House, Dublin 4, D04 XW63")
    + field("Registration Date", "01/12/2026")
    + run("Proposal", bold=True)
    + run(
        ": RETENTION: We, Jane Example, intend to apply for change of use to short-term letting."
    )
)
LIST = docx(
    run("(30/11/2026-06/12/2026)"),
    run("Area 1 ", bold=True) + run("COMMERCIAL", bold=True),
    ENTRY,
)


def test_archive_drops_applicant():
    text = archive_text(LIST)
    assert "Jane Example" not in text
    assert "Applicant\t" not in text
    assert "Application Type\tRetention (STL)" in text


def test_archive_name():
    assert archive_name(archive_text(LIST), "fallback") == "2026-11-30-area-1.txt"
    assert archive_name("no period here", "a1-wpl-49-26") == "a1-wpl-49-26.txt"


def test_records():
    (entry,) = records(archive_text(LIST))
    assert entry["Application Number"] == "WEB1234/26"
    assert entry["Registration Date"] == "01/12/2026"
    assert entry["Location"] == "Apartment 1, Example House, Dublin 4, D04 XW63"
    assert entry["Proposal"].startswith("RETENTION: We, [applicant], intend")


def test_continuation_and_rules():
    text = (
        "Area\tArea 3 - Central\n"
        "Application Number\t5261/26\n"
        "Location\tNos. 1-110 Example Street,\n"
        "\tDublin 8. Registration Date 24/11/2026\n"
        "Proposal\tChange of use\n"
        "\t- to short-term letting\n"
        "\t______________________________\n"
    )
    (entry,) = records(text)
    assert entry["Location"] == "Nos. 1-110 Example Street, Dublin 8."
    assert entry["Registration Date"] == "24/11/2026"
    assert entry["Proposal"] == "Change of use\n- to short-term letting"


def test_unmarked_label():
    text = "Area\tArea 2 - South Central\nApplication Number\tWEB2/26\n\tDecision Date 03/12/2026\n"
    (entry,) = records(text)
    assert entry["Decision Date"] == "03/12/2026"


def test_eircode_and_dates():
    assert eircode("59, Example Road, Dublin 4, d04xw63") == "D04 XW63"
    assert eircode("Example Road, Dublin 6W, D6W A123") == "D6W A123"
    assert eircode("Example Road, Dublin 4") is None
    assert iso("01/12/2026") == "2026-12-01"
    assert iso("") is None


def test_list_tier():
    assert (
        list_tier({"Application Type": "Retention (STL)", "Proposal": "Change of use"})
        == "explicit"
    )
    assert (
        list_tier(
            {
                "Application Type": "Permission",
                "Proposal": "use as a short let apartment",
            }
        )
        == "explicit"
    )
    assert (
        list_tier({"Application Type": "Permission", "Proposal": "rear extension"})
        is None
    )
