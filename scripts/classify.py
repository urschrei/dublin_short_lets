"""Classify planning applications as short-term-letting related.

NPAD has no use-class or short-let flag, so classification reads the free
text of the development description. Two tiers:

- ``explicit``: the description names short-term letting (or a short let,
  Airbnb, or the 21-night threshold). Always included.
- ``possible``: holiday lets, tourist or visitor accommodation, serviced
  apartments, and short-stay accommodation. These also describe hotels,
  hostels, student housing, and emergency accommodation, so a possible
  match is dropped when one of those excluding terms is present.

Curated overrides (``data/stl_overrides.csv``) include or exclude
individual applications after classification; they are the place to fix
both kinds of error.
"""

import re

# Up to three words may sit between "short term" and the letting noun:
# "short term residential letting", "short term hotel letting use",
# "short-term and long-term letting", "short term or long term letting".
EXPLICIT = re.compile(
    r"short[\s-]*term[\s-]+(?:[\w-]+\s+){0,3}?(?:let|letting|lettings|rental|rentals|tourist)\b"
    r"|short[\s-]*lets?\b|short[\s-]*letting|shortlet"
    r"|\bair\s?bnb\b"
    r"|\b21\s+nights?\b|\btwenty[\s-]+one\s+nights?\b",
    re.IGNORECASE,
)

# "Short stay" is mostly bicycle and car parking ("16 no. short stay
# visitor spaces"), so it counts only when a dwelling noun follows within
# three words ("8 no. short stay apartments", "short-stay double occupancy
# studio residential units").
POSSIBLE = re.compile(
    r"holiday[\s-]*(?:let|lets|letting|home|homes|apartment|apartments|accom+odation|rental)"
    r"|(?:tourist|tourism|visitor)\s+accom+odation"
    r"|serviced\s+apartments?"
    r"|self[\s-]*catering\s+(?:[\w-]+\s+){0,2}?"
    r"(?:accom+odation|units?|apartments?|holiday|guest|cottages?|lodges?|chalets?)\b"
    r"|short[\s-]*term\s+leas(?:e|ing)\b"
    r"|short[\s-]*(?:term|stay)\s+(?:[\w/-]+\s+){0,3}?"
    r"(?:accom+odation|residential|apartments?|units?|studios?|stay)\b",
    re.IGNORECASE,
)

# Guesthouses and hostels are separate tourist-accommodation categories.
# Purpose-built student accommodation let to tourists outside term is a
# distinct use (and a common one in Dublin City); it is excluded here
# rather than counted as residential short-term letting.
POSSIBLE_EXCLUSIONS = re.compile(
    r"\bhotel|\baparthotel|\bhostel|\bguest\s*house|\bstudent|\bhomeless|\bemergency\s+accommodation"
    r"|\binternational\s+protection|\bnursing\s+home|\bcare\s+home|\brespite",
    re.IGNORECASE,
)

RETENTION = re.compile(r"\bretention\b", re.IGNORECASE)


def stl_tier(description: str | None) -> str | None:
    text = description or ""
    if EXPLICIT.search(text):
        return "explicit"
    if POSSIBLE.search(text) and not POSSIBLE_EXCLUSIONS.search(text):
        return "possible"
    return None


def includes_retention(application_type: str | None, description: str | None) -> bool:
    """True when the application seeks retention of anything.

    The retention may concern other works in the same application, not the
    short-term letting use itself; the description has to be read to tell.
    "Retain" is deliberately not matched: it mostly describes existing
    fabric being kept ("retain existing facade").
    """
    return "RETENTION" in (application_type or "").upper() or bool(
        RETENTION.search(description or "")
    )


def normalise_decision(decision: str | None) -> str:
    """Map a council or appeal decision string to a small vocabulary.

    Returns one of: pending, granted, refused, split, invalid, withdrawn,
    other. Councils truncate and vary these strings ("APPLICATION DECLARED
    INVA", "Grant Permission", "ATTACH CONDITIONS"), so the matching is by
    keyword.
    """
    text = (decision or "").upper().strip()
    if not text or "ADDITIONAL INFORMATION" in text:
        return "pending"
    if "INVA" in text:
        return "invalid"
    if "WITHDRAW" in text:
        return "withdrawn"
    if "SPLIT" in text or ("GRANT" in text and "REFUSE" in text):
        return "split"
    if "GRANT" in text or "APPROVED" in text or "ATTACH CONDITIONS" in text:
        return "granted"
    if "REFUSE" in text:
        return "refused"
    return "other"


def final_outcome(council: str, appeal: str) -> str:
    """The outcome that stands: an appeal decision replaces the council's."""
    if appeal in {"granted", "refused", "split"}:
        return appeal
    return council


APPEAL_PENDING = re.compile(
    r"due to be decided|case ongoing|further consideration|decision date not ?available"
    r"|application received",
    re.IGNORECASE,
)


def normalise_appeal(decision: str | None) -> str | None:
    """Map an A Coimisiún Pleanála case decision to the outcome vocabulary.

    Adds "dismissed" (the council decision stands) and "quashed" (set aside
    by the courts, to be decided again) to normalise_decision's values, and
    reads "Case is due to be decided by ..." as pending. None if empty.
    """
    text = " ".join((decision or "").split())
    if not text:
        return None
    if APPEAL_PENDING.search(text):
        return "pending"
    upper = text.upper()
    if upper.startswith("DISMISSED"):
        return "dismissed"
    if "QUASHED" in upper or "ANNULLED" in upper:
        return "quashed"
    return normalise_decision(text)


def appeal_case_id(ref: str | None) -> str | None:
    """The six-digit case number in an appeal reference, as ACP's layer keys it.

    "ABP-321430-24", "ABP 322283-25", "ACP-323161-25" and "PL-500853-DS-26"
    all carry one; "PL06S.230837" (pre-2016) does too, though ACP's layer
    of cases from 2016 onwards will not hold it.
    """
    match = re.search(r"(?<!\d)(\d{6})(?!\d)", ref or "")
    return match.group(1) if match else None


def resolve_appeal(appeal_ref, npad_decision, acp_decision):
    """Combine the council's record of an appeal with ACP's own.

    ACP's decision is preferred: it is the body's record, and NPAD lags it
    by months. Returns (appeal_outcome, appeal_pending): the outcome is
    None when there is no appeal; an appeal with a reference and no
    decision in either source is pending.
    """
    acp = normalise_appeal(acp_decision)
    npad = normalise_decision(npad_decision) if npad_decision else None
    if acp and acp != "pending":
        return acp, False
    if npad and npad != "pending":
        return npad, False
    if acp == "pending" or appeal_ref:
        return "pending", True
    return None, False


def standing_outcome(council: str, appeal: str | None, appeal_pending: bool) -> str:
    """The decision that stands. While an appeal is open none does: a
    council grant does not take effect, and a refusal may be overturned."""
    if appeal_pending:
        return "pending"
    return final_outcome(council, appeal or "")
