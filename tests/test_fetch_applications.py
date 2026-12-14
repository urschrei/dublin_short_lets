from fetch_applications import build_list_feature, dcc_link

PORTAL = "https://planning.agileapplications.ie/dublincity/application-details/"


def test_dcc_link_keeps_the_reference_slash():
    assert dcc_link("2165/19") == f"{PORTAL}?ref=2165/19"
    assert dcc_link("WEB3878/26") == f"{PORTAL}?ref=WEB3878/26"


def test_list_feature_has_a_portal_link():
    entry = {
        "Proposal": "Retention of short-term letting use.",
        "Location": "1 Example Street, Dublin 8",
    }
    feature = build_list_feature("WEB1/26", entry, "explicit", (-6.27, 53.34), [], {})
    assert feature["properties"]["link"] == f"{PORTAL}?ref=WEB1/26"
