from track_changes import counts, describe, diff, index, record_history


def feature(number, outcome="pending", restricted=True, **extra):
    props = {
        "authority": "DCC",
        "application_number": number,
        "address": "1 Example Street",
        "received_date": "2026-11-01",
        "restricted": restricted,
        "retention": False,
        "outcome": outcome,
        "appeal_outcome": None,
        "appeal_status": None,
        **extra,
    }
    props.setdefault("council_outcome", outcome)
    return {"type": "Feature", "geometry": None, "properties": props}


def collection(*features):
    return {"type": "FeatureCollection", "features": list(features)}


def test_added_removed_and_decided():
    old = index(collection(feature("1/26"), feature("2/26"), feature("3/26")))
    new = index(collection(feature("1/26", outcome="refused"), feature("2/26"), feature("4/26")))
    changes = diff(old, new, excluded={("DCC", "3/26")})
    assert [a["application_number"] for a in changes["added"]] == ["4/26"]
    assert changes["removed"][0]["application_number"] == "3/26"
    assert changes["removed"][0]["reason"] == "excluded in review"
    (changed,) = changes["changed"]
    assert changed["application_number"] == "1/26"
    assert changed["changes"] == {
        "outcome": ["pending", "refused"],
        "council_outcome": ["pending", "refused"],
    }
    assert describe(changes) == [
        "+ DCC 4/26 (pending)",
        "- DCC 3/26: excluded in review",
        "~ DCC 1/26: outcome pending -> refused, council_outcome pending -> refused",
    ]


def test_untracked_fields_are_ignored():
    old = index(collection(feature("1/26", application_status="OFFICER ALLOCATION")))
    new = index(collection(feature("1/26", application_status="Decision made")))
    assert diff(old, new, excluded=set()) == {"added": [], "removed": [], "changed": []}


def test_appeal_tracked():
    old = index(collection(feature("1/26", outcome="refused")))
    new = index(
        collection(
            feature(
                "1/26",
                outcome="granted",
                council_outcome="refused",
                appeal_outcome="granted",
                appeal_status="Decided",
            )
        )
    )
    (changed,) = diff(old, new, excluded=set())["changed"]
    assert set(changed["changes"]) == {"outcome", "appeal_outcome", "appeal_status"}


def test_history_records_only_changes():
    series = []
    first = counts(collection(feature("1/26"), feature("2/26", restricted=False, outcome="granted")))
    assert first == {"inside": {"pending": 1}, "outside": {"granted": 1}}
    assert record_history(series, "2026-12-13T07:17Z", first)
    assert not record_history(series, "2026-12-14T07:17Z", first)
    second = counts(collection(feature("1/26", outcome="refused")))
    assert record_history(series, "2026-12-15T07:17Z", second)
    assert [entry["date"] for entry in series] == ["2026-12-13T07:17Z", "2026-12-15T07:17Z"]


def test_new_field_is_not_a_change():
    old = {"a": {"outcome": "refused"}}
    new = {"a": {"outcome": "refused", "appeal_pending": False}}
    assert diff(old, new, set())["changed"] == []
