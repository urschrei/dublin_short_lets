"""Remove applicant names from development descriptions.

NPAD's applicant fields are dropped, but councils often copy the statutory
notice into the description, and it opens with the applicant: "We, <name>,
intend to apply for permission...". New matches are published before anyone
reviews them, so the applicant clause is removed automatically, whoever the
applicant is (a rule cannot tell a person from a company).
"""

import re

APPLICANT = "[applicant]"

# Optional leading labels councils prepend ("RETENTION:", "PROTECTED
# STRUCTURE / RETENTION :").
_PREFIX = r"(?P<prefix>^(?-i:(?:[A-Z][A-Z /&-]+?\s*:\s*)*))"
# A name, matched lazily up to the verb: no sentence break, though full
# stops are allowed in abbreviations ("Ltd.", "D.A.C.", "A. N. Other").
_NAME = r"(?:\b(?:Ltd|Co|Inc|Plc|Bros|Mr|Mrs|Ms|Dr|St|[A-Za-z])\.|[^.:;]){2,160}?"
_VERB = r"(?:intends?|wish(?:es)?|are applying|am applying|is applying|hereby apply|apply|seeks?|request)"

PATTERNS = [
    # "We, A and B, intend to apply" / "I, A, wish to apply" / "We, A apply for",
    # at the start or after any heading that ends in a colon or full stop.
    re.compile(
        r"(?P<prefix>^|.*?[.:]\s*)(?P<pronoun>I|We)\s*,\s*"
        + _NAME
        + r"\s*,?\s+(?P<verb>"
        + _VERB
        + r")\b",
        re.IGNORECASE,
    ),
    # "A Limited intends to apply" at the start of the description
    re.compile(
        _PREFIX
        + r"(?!the development|permission|planning|retention)"
        + _NAME
        + r"\s+(?P<verb>intends?|wish(?:es)?)\s+to apply\b",
        re.IGNORECASE,
    ),
    # "Permission is sought by A for"
    re.compile(
        r"(?P<lead>\bis (?:being )?sought by)\s+" + _NAME + r"\s+(?P<tail>for|to|at)\b",
        re.IGNORECASE,
    ),
]

# Openings that look like a named applicant but were not removed; reported
# by the fetch so a person can check them.
SUSPECT = re.compile(r"(?:^|[.:]\s*)(?:I|We)\s*,\s", re.IGNORECASE)


def redact_applicant(description: str | None) -> str | None:
    if not description:
        return description
    text = description
    first, second, third = PATTERNS
    text, found = first.subn(
        lambda m: f"{m['prefix']}{m['pronoun']}, {APPLICANT}, {m['verb']}",
        text,
        count=1,
    )
    if not found:
        text = second.sub(
            lambda m: f"{m['prefix']}{APPLICANT} {m['verb']} to apply", text, count=1
        )
    text = third.sub(lambda m: f"{m['lead']} {APPLICANT} {m['tail']}", text)
    return text


def suspect(description: str | None) -> bool:
    """True if the text still opens a clause with "I," or "We," and a name."""
    if not description:
        return False
    return any(
        APPLICANT not in description[m.start() : m.end() + 40]
        for m in SUSPECT.finditer(description)
    )
