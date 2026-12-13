import pytest
from redact import APPLICANT, redact_applicant, suspect

# Wording follows real NPAD descriptions; the names are invented.


@pytest.mark.parametrize(
    "text, expected",
    [
        (
            "We, Jane Example and John Sample, intend to apply for PLANNING PERMISSION at this site",
            f"We, {APPLICANT}, intend to apply for PLANNING PERMISSION at this site",
        ),
        (
            "RETENTION: We, Acme Holdings Ltd., intend to apply for retention permission",
            f"RETENTION: We, {APPLICANT}, intend to apply for retention permission",
        ),
        (
            "We, The Example Trust and Sample Property Ltd apply for planning permission for: Change of use",
            f"We, {APPLICANT}, apply for planning permission for: Change of use",
        ),
        (
            "PROTECTED STRUCTURE / RETENTION : Example Real Estate Limited intends to apply for retention",
            f"PROTECTED STRUCTURE / RETENTION : {APPLICANT} intends to apply for retention",
        ),
        (
            "Example D.A.C. intends to apply for permission",
            f"{APPLICANT} intends to apply for permission",
        ),
        (
            "Permission is sought by Example Land Holdings Ltd for 1) Completion of renovation",
            f"Permission is sought by {APPLICANT} for 1) Completion of renovation",
        ),
        (
            "I, A. N. Other, wish to apply for permission to retain",
            f"I, {APPLICANT}, wish to apply for permission to retain",
        ),
        (
            "PROTECTED STRUCTURE, PERMISSION & RETENTION: I, Jane Example, intend to apply for permission",
            f"PROTECTED STRUCTURE, PERMISSION & RETENTION: I, {APPLICANT}, intend to apply for permission",
        ),
        (
            "CHANGE OF USE (PART): We, Example Properties Ltd, intend to apply for permission",
            f"CHANGE OF USE (PART): We, {APPLICANT}, intend to apply for permission",
        ),
        (
            "RETENTION: DUBLIN CITY COUNCIL. SITE NOTICE. WE, Example Propco S.A.R.L. INTEND TO APPLY FOR RETENTION",
            f"RETENTION: DUBLIN CITY COUNCIL. SITE NOTICE. WE, {APPLICANT}, INTEND TO APPLY FOR RETENTION",
        ),
    ],
)
def test_applicant_removed(text, expected):
    assert redact_applicant(text) == expected
    assert not suspect(redact_applicant(text))


@pytest.mark.parametrize(
    "text",
    [
        "Retention permission for change of use to short term letting at 5 Main Street.",
        "Change of use of 3 flats. The owner intends to apply later.",
        "The development will consist of: change of use; Mr. Owner intends to apply.",
        "Planning permission is sought for the change of use of the apartment.",
        None,
        "",
    ],
)
def test_other_text_unchanged(text):
    assert redact_applicant(text) == text


def test_suspect_flags_unhandled_opening():
    assert suspect("RETENTION. We, Jane Example, are the owners and seek permission")
    assert not suspect("Change of use to short term letting")


def test_redaction_is_idempotent():
    once = redact_applicant(
        "RETENTION: We, Jane Example, intend to apply for retention permission"
    )
    assert redact_applicant(once) == once
