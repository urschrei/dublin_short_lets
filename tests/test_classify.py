import pytest
from classify import (
    appeal_case_id,
    final_outcome,
    includes_retention,
    normalise_appeal,
    normalise_decision,
    resolve_appeal,
    standing_outcome,
    stl_tier,
)


@pytest.mark.parametrize(
    "text",
    [
        # Real NPAD descriptions (Dublin City Council, 2019).
        "RETENTION: Retention permission for the change of use of the five houses "
        "from residential to short term lettings",
        "Planning permission is sought for retention for use as short term letting "
        "of one bedroom apartment",
        "change of use to short-term letting",
        "use as a short let apartment",
        "Shortlet accommodation",
        "use of the dwelling for Airbnb",
        "letting for periods of 21 nights or less",
        # Words between "short term" and the letting noun (F24A/1131, 3838/23).
        "material change of use from long term residential letting to short term "
        "residential letting",
        "Retention of change of use of Apartment Nos. 20, 21 and 38 from residential "
        "to serviced apartments for short term hotel letting use",
        "short- term rental accomodation",
        # WEB1648/26, WEB2125/24.
        "Permission to allow short-term and long-term letting of an existing residential unit",
        "1 No. 1 bed apartment for use as short term or long term letting",
    ],
)
def test_explicit(text):
    assert stl_tier(text) == "explicit"


@pytest.mark.parametrize(
    "text",
    [
        "change of use from dwelling to holiday let",
        "use as tourist accommodation",
        "two serviced apartments",
        "change of use to short-term accommodation",
        # 5510/22, 3983/19.
        "currently in use as residential, to 8 no. short stay apartments",
        "2 no. short-stay double occupancy studio residential units",
        # D04A/1111 (misspelt), F25A/0940E, 3091/23, F07A/0331/E1.
        "For use of existing cottage for short term self-catering accomodation",
        "change of use from family home (residential) to self-catering guest accommodation",
        "10 no units of self-catering, double bed accommodation for short term lease",
        "Agri-Tourism self catering accommodation development",
    ],
)
def test_possible(text):
    assert stl_tier(text) == "possible"


@pytest.mark.parametrize(
    "text",
    [
        "extension of hotel to provide tourist accommodation",
        "student accommodation with short-term accommodation in summer",
        "emergency accommodation for homeless families, short-term accommodation",
        "single storey rear extension",
        # Cycle and car parking, the commonest "short stay" in NPAD.
        "16 no. short stay visitor bicycle parking spaces at surface level",
        "bicycle parking (104 long stay, 48 short stay spaces and 4 cargo bike spaces)",
        "19 no. short stay surface car spaces are also provided",
        # Student accommodation let to tourists outside term (3204/20).
        "temporary use of the development for tourist or visitor accommodation "
        "(alongside permitted student accommodation)",
        # Guesthouse with self-catering rooms (4727/19); inn kitchen (WEB5103/25).
        "guesthouse. The entire first floor will comprise 18 self catering guest rooms",
        "will comprise of a self-catering kitchen at ground floor level",
        "Sunday and Bank Holidays: 07:00 to 20:00",
        # Respite care (F25A/1215E).
        "Adult Respite Centre providing short-term home-from-home residential breaks",
        "",
        None,
    ],
)
def test_not_matched(text):
    assert stl_tier(text) is None


def test_explicit_wins_over_exclusions():
    # An explicit short let is kept even beside an excluding word; curated
    # overrides handle the hostel-style cases.
    assert stl_tier("change of use from hotel to short term letting units") == "explicit"


@pytest.mark.parametrize(
    "app_type,text,expected",
    [
        ("Retention Permission", "anything", True),
        ("Permission and Retention", "", True),
        ("Permission", "RETENTION/PERMISSION : change of use", True),
        ("Permission", "retain existing facade; short term letting", False),
        (None, None, False),
    ],
)
def test_retention(app_type, text, expected):
    assert includes_retention(app_type, text) is expected


@pytest.mark.parametrize(
    "decision,expected",
    [
        ("GRANT PERMISSION", "granted"),
        ("Grant Permission", "granted"),
        ("GRANT RETENTION PERMISSIO", "granted"),
        ("ATTACH CONDITIONS", "granted"),
        ("REFUSE RETENTION PERMISSI", "refused"),
        ("REFUSE PERMISSION & REFUSE RETENTION", "refused"),
        ("SPLIT DECISION(PERMISSION & REFUSAL)", "split"),
        ("GRANT PERMISSION & REFUSE PERMISSION", "split"),
        ("APPLICATION DECLARED INVA", "invalid"),
        ("INVALID APPLICATION DUE TO SITE NOTICE", "invalid"),
        ("WITHDRAW APPLICATION", "withdrawn"),
        ("WITHDRAWN ARTICLE 33 (NO", "withdrawn"),
        ("ADDITIONAL INFORMATION", "pending"),
        ("", "pending"),
        (None, "pending"),
        ("Decision to be Made by Other Body", "other"),
    ],
)
def test_normalise_decision(decision, expected):
    assert normalise_decision(decision) == expected


def test_final_outcome():
    assert final_outcome("granted", "refused") == "refused"
    assert final_outcome("refused", "withdrawn") == "refused"
    assert final_outcome("pending", "") == "pending"


# Appeals: ACP's case layer and NPAD's copy of the appeal decision.


@pytest.mark.parametrize(
    "ref, expected",
    [
        ("ABP-321430-24", "321430"),
        ("ABP 322283-25", "322283"),
        ("ACP-323161-25", "323161"),
        ("PL-500853-DS-26", "500853"),
        ("PL06S.230837", "230837"),
        ("1234567", None),
        (None, None),
    ],
)
def test_appeal_case_id(ref, expected):
    assert appeal_case_id(ref) == expected


@pytest.mark.parametrize(
    "decision, expected",
    [
        ("Case is due to be decided by 30/11/2026", "pending"),
        ("Case due to be decided by 25-02-2027", "pending"),
        (" Case ongoing", "pending"),
        ("Refuse permission", "refused"),
        ("Grant permission with conditions", "granted"),
        ("Grant permission with conditions (Split Decision - See Board order)", "split"),
        ("Refuse Permission (Split Decision - See Board order)", "split"),
        ("Appeal withdrawn S.140(1)(a)", "withdrawn"),
        ("Invalid - Late S.37(6)(a)", "invalid"),
        ("Dismissed- vexatious or frivolous S.138(1(a)(i))", "dismissed"),
        ("Decision Quashed", "quashed"),
        ("", None),
        (None, None),
    ],
)
def test_normalise_appeal(decision, expected):
    assert normalise_appeal(decision) == expected


def test_acp_decision_preferred_over_npad():
    # WEB2664/24: NPAD records a split decision; ACP's case page says refused.
    assert resolve_appeal("ACP-323161-25", "SPLIT DECISION", "Refuse Permission") == ("refused", False)


def test_acp_decision_fills_npad_gap():
    # WEB2028/26: decided by ACP before NPAD recorded it.
    assert resolve_appeal("PL-501717-DS-26", None, "Refuse permission") == ("refused", False)


def test_appeal_pending_without_decision():
    assert resolve_appeal("PL-501717-DS-26", None, None) == ("pending", True)
    assert resolve_appeal("PL-501717-DS-26", None, "Case is due to be decided by 1/1/2027") == ("pending", True)


def test_npad_decision_used_when_acp_pending():
    assert resolve_appeal("ABP-1", "REFUSE PERMISSION", "Case ongoing") == ("refused", False)


def test_no_appeal():
    assert resolve_appeal(None, None, None) == (None, False)


def test_standing_outcome():
    assert standing_outcome("granted", "pending", True) == "pending"
    assert standing_outcome("granted", "refused", False) == "refused"
    assert standing_outcome("refused", "withdrawn", False) == "refused"
    assert standing_outcome("refused", "dismissed", False) == "refused"
    assert standing_outcome("invalid", None, False) == "invalid"
