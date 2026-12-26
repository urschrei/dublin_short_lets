from datetime import date

import fetch_dcc_lists
import pytest
from fetch_dcc_lists import MAX_AGE_DAYS, archive_age, check_age


def test_archive_age_uses_the_newest_week():
    names = ["2026-12-07-area-5.txt", "2026-12-14-area-1.txt", "2026-11-30-area-2.txt"]
    assert archive_age(names, date(2026, 12, 26)) == 12


def test_archive_age_ignores_files_not_named_by_week():
    assert archive_age(["some-list.txt"], date(2026, 12, 26)) is None


@pytest.mark.parametrize(
    ("age", "fails"), [(MAX_AGE_DAYS, False), (MAX_AGE_DAYS + 1, True)]
)
def test_check_age_fails_past_the_limit(tmp_path, monkeypatch, age, fails):
    week = date.fromordinal(date.today().toordinal() - age)
    (tmp_path / f"{week.isoformat()}-area-1.txt").write_text("")
    monkeypatch.setattr(fetch_dcc_lists, "DCC_LISTS", tmp_path)
    if fails:
        with pytest.raises(SystemExit, match="error: the newest DCC weekly list"):
            check_age()
    else:
        check_age()


def test_check_age_fails_on_an_empty_archive(tmp_path, monkeypatch):
    monkeypatch.setattr(fetch_dcc_lists, "DCC_LISTS", tmp_path)
    with pytest.raises(SystemExit):
        check_age()
