# Practice summary and form trend: pure helpers tested directly, the db-facing functions with a recording fake. No network.
from datetime import datetime, timedelta, timezone

import pytest

from assistant import stats, winprob


class FakeTable:
    """Stands in for stats.db(): every query method returns itself, execute() returns the rows of the table."""

    def __init__(self, tables=None):
        self.tables, self.calls, self.queries, self.name = tables or {}, [], [], None

    def table(self, name):
        self.calls.append(name)
        self.name = name
        return self

    def __getattr__(self, method):  # select / eq / order / range / limit ...
        def record(*args, **kwargs):
            self.queries.append((self.name, method, args))
            return self
        return record

    def execute(self):
        rows = self.tables.get(self.name, [])
        return type("Result", (), {"data": rows, "count": len(rows)})()


def session(avg, day, **extra):
    return {"game": "x01", "finished_at": f"2026-10-{day:02d}T10:00:00+00:00",
            "stats": {"average": avg, "totalDarts": 60, **extra}}


def test_not_signed_in(monkeypatch):
    db = FakeTable()
    monkeypatch.setattr(stats, "db", lambda: db)
    assert stats.get_my_practice() == {"signed_in": False}
    assert db.calls == []


def test_trend_halves_and_bests():
    rows = [session(a, d) for a, d in [(40, 1), (42, 2), (50, 3), (52, 4)]]
    x01 = stats._practice_summary(rows, None)["games"]["x01"]
    assert x01["trend"] == {"older_half": 41.0, "newer_half": 51.0}
    assert x01["best"] == 52
    assert (x01["first_session"], x01["last_session"]) == ("2026-10-01", "2026-10-04")
    assert (x01["sessions"], x01["sessions_counted"]) == (4, 4)


def test_odd_count_middle_goes_to_newer_half():
    rows = [session(a, d) for a, d in [(10, 1), (20, 2), (30, 3)]]
    assert stats._practice_summary(rows, None)["games"]["x01"]["trend"] == {"older_half": 10.0, "newer_half": 25.0}


def test_best_covers_sessions_outside_the_window():
    rows = [session(80, 1), session(40, 20), session(42, 21)]
    since = datetime(2026, 10, 10, tzinfo=timezone.utc)
    x01 = stats._practice_summary(rows, None, since)["games"]["x01"]
    assert (x01["sessions"], x01["best"]) == (2, 80)


def test_x01_ignores_short_sessions_without_a_leg():
    rows = [session(120, 1, totalDarts=29, legs=0), session(45, 2), session(47, 3, totalDarts=15, legs=1)]
    x01 = stats._practice_summary(rows, None)["games"]["x01"]
    assert (x01["best"], x01["mean"], x01["sessions"], x01["sessions_counted"]) == (47, 46.0, 3, 2)
    assert x01["trend"] == {"older_half": 45.0, "newer_half": 47.0}
    assert (x01["first_session"], x01["last_session"]) == ("2026-10-01", "2026-10-03")  # still the window's dates


def test_checkout_percent_needs_five_attempts():
    rows = [session(45, 1, firstNineAverage=90, checkoutPercent=100, checkoutAttempts=1, checkoutCounting="darts"),
            session(45, 2, firstNineAverage=50, checkoutPercent=20, checkoutAttempts=5, checkoutCounting="darts"),
            session(45, 3, firstNineAverage=70, checkoutPercent=40, checkoutAttempts=10, totalDarts=3, checkoutCounting="darts")]
    practice = stats._practice_summary(rows, None)["games"]["x01"]["practice"]
    assert practice == {"first_nine_average": 70.0, "checkout_percent": 30.0}  # 3-dart session out of first nine


def test_one_attempt_checkout_session_is_not_a_best_or_a_trend():
    def row(day, attempts, percent):
        return {"game": "checkout", "finished_at": f"2026-10-{day:02d}T10:00:00+00:00",
                "stats": {"attempts": attempts, "hitPercent": percent}}
    rows = [row(1, 10, 30.0), row(2, 1, 100.0), row(3, 20, 40.0)]
    checkout = stats._practice_summary(rows, None)["games"]["checkout"]
    assert (checkout["best"], checkout["mean"], checkout["sessions"], checkout["sessions_counted"]) == (40.0, 35.0, 3, 2)
    assert checkout["trend"] == {"older_half": 30.0, "newer_half": 40.0}


def test_cricket_mpr_needs_nine_darts():
    def row(day, darts, mpr):
        return {"game": "cricket", "finished_at": f"2026-10-{day:02d}T10:00:00+00:00",
                "stats": {"totalDarts": darts, "mpr": mpr}}
    cricket = stats._practice_summary([row(1, 3, 9.0), row(2, 30, 2.5)], None)["games"]["cricket"]
    assert (cricket["best"], cricket["sessions_counted"]) == (2.5, 1)


def atc_row(day, avg, completed=21, total=21):
    return {"game": "aroundTheClock", "finished_at": f"2026-10-{day:02d}T10:00:00+00:00",
            "stats": {"avgDartsPerTarget": avg, "targetsCompleted": completed, "targetsTotal": total}}


def test_unfinished_aroundtheclock_session_is_ignored():
    rows = [atc_row(1, 1.0, completed=1), atc_row(2, 3.0), atc_row(3, 2.0)]  # a 1-target session of 21
    atc = stats._practice_summary(rows, None)["games"]["aroundTheClock"]
    assert (atc["best"], atc["mean"], atc["sessions"], atc["sessions_counted"]) == (2.0, 2.5, 3, 2)


def test_aroundtheclock_lower_is_better():
    rows = [atc_row(d, v) for d, v in [(1, 3.0), (2, 2.5)]]
    atc = stats._practice_summary(rows, None)["games"]["aroundTheClock"]
    assert atc["lower_is_better"] is True and atc["best"] == 2.5
    assert stats._practice_summary([session(40, 1)], None)["games"]["x01"]["lower_is_better"] is False


def checkout(day, hardest):
    return {"game": "checkout", "finished_at": f"2026-10-{day:02d}T10:00:00+00:00",
            "stats": {"hitPercent": 30, "hardest": hardest}}


def test_hardest_counts():
    rows = [checkout(1, [40, 32]), checkout(2, [32, 16]), checkout(3, [32])]
    assert stats._practice_summary(rows, None)["games"]["checkout"]["weak_spots"] == [
        {"target": 32, "count": 3}, {"target": 40, "count": 1}, {"target": 16, "count": 1}]


def test_hardest_items_as_the_app_stores_them():
    # checkoutTrainer.js stores {target, misses}; aroundTheClock.js {target, darts} (1 dart = no trouble)
    rows = [checkout(1, [{"target": 40, "misses": 2}]), checkout(2, [{"target": 40, "misses": 1}])]
    assert stats._practice_summary(rows, None)["games"]["checkout"]["weak_spots"] == [{"target": 40, "count": 1}]  # one miss is no weak spot
    atc = [{"game": "aroundTheClock", "finished_at": "2026-10-01T10:00:00+00:00",
            "stats": {"avgDartsPerTarget": 2, "hardest": [{"target": 7, "darts": 5}, {"target": 3, "darts": 1}]}}]
    assert stats._practice_summary(atc, None)["games"]["aroundTheClock"]["weak_spots"] == [{"target": 7, "count": 1}]


def played(game, day, settings, **stat):
    return {"game": game, "finished_at": f"2026-10-{day:02d}T10:00:00+00:00", "settings": settings, "stats": stat}


def x01_from(start, day, average, **extra):
    return played("x01", day, {"startingScore": start}, average=average, totalDarts=60, legs=1, **extra)


def test_setup_names_match_the_app():
    # the same strings as sessionSetup in src/lib/practiceSummary.js
    assert stats._setup("x01", {"startingScore": 501}) == "501"
    assert stats._setup("x01", {"startingScore": 170}) is None
    assert stats._setup("checkout", {"min": 2, "max": 50, "oneDartOnly": True}) == "doubles"
    assert stats._setup("checkout", {"min": 2, "max": 60, "oneDartOnly": False}) == "2-60"
    assert stats._setup("aroundTheClock", {"mode": "singles", "includeBull": True}) == "singles+bull"
    assert stats._setup("aroundTheClock", {"mode": "doubles", "includeBull": False}) == "doubles"
    assert stats._setup("cricket", {"legsTarget": 3}) == "" == stats._setup("x01", None)


def test_starting_scores_are_not_averaged_together():
    rows = [x01_from(501, 1, 50, firstNineAverage=55), x01_from(501, 2, 54, firstNineAverage=57),
            x01_from(121, 3, 90, firstNineAverage=90), x01_from(301, 4, 80, firstNineAverage=80)]
    x01 = stats._practice_summary(rows, None)["games"]["x01"]
    assert (x01["setup"], x01["mean"], x01["best"], x01["sessions"], x01["sessions_counted"]) == ("501", 52.0, 54, 4, 2)
    assert x01["practice"]["first_nine_average"] == 56.0


def test_setup_is_the_one_played_most_and_the_newest_on_a_tie():
    assert stats._practice_summary([x01_from(501, 1, 50), x01_from(301, 2, 60)], None)["games"]["x01"]["setup"] == "301"
    # chosen over every session, not only those in the period
    rows = [x01_from(501, 1, 50), x01_from(501, 2, 52), x01_from(301, 20, 70)]
    x01 = stats._practice_summary(rows, None, datetime(2026, 10, 10, tzinfo=timezone.utc))["games"]["x01"]
    assert (x01["setup"], x01["sessions"], x01["sessions_counted"], x01["mean"], x01["best"]) == ("501", 1, 0, None, 52)


def test_checkout_ranges_are_not_mixed():
    low, doubles = {"min": 2, "max": 60}, {"min": 2, "max": 50, "oneDartOnly": True}
    rows = [played("checkout", d, s, attempts=20, hitPercent=p) for d, s, p in [(1, low, 20), (2, low, 30), (3, doubles, 90)]]
    checkout_ = stats._practice_summary(rows, None)["games"]["checkout"]
    assert (checkout_["setup"], checkout_["mean"], checkout_["best"]) == ("2-60", 25.0, 30)


def test_old_and_new_checkout_percent_are_not_averaged():
    rows = [x01_from(501, 1, 50, checkoutPercent=60, checkoutAttempts=10),  # counted visits, before the change
            x01_from(501, 2, 50, checkoutPercent=20, checkoutAttempts=10, checkoutCounting="darts")]
    assert stats._practice_summary(rows, None)["games"]["x01"]["practice"]["checkout_percent"] == 20.0


def test_121_is_judged_by_the_highest_target_made():
    rows = [played("oneTwentyOne", d, {"startTarget": 121}, rounds=10, successPercent=50, highestSuccess=h)
            for d, h in [(1, 116), (2, None), (3, 126)]]
    game = stats._practice_summary(rows, None)["games"]["oneTwentyOne"]
    assert (game["metric"], game["best"], game["mean"], game["sessions_counted"]) == ("highestSuccess", 126, 121.0, 2)


def test_practice_series_keeps_one_setup(monkeypatch):
    now = datetime.now(timezone.utc)
    rows = [{**x01_from(start, 1, average), "finished_at": (now - timedelta(days=ago)).isoformat()}
            for start, average, ago in [(501, 50, 9), (121, 95, 8), (501, 52, 7), (301, 60, 6)]]
    db = FakeTable({"practice_sessions": rows})
    monkeypatch.setattr(stats, "db", lambda: db)
    token = stats._user_id.set("user-1")
    try:
        series = stats.practice_series("x01")
    finally:
        stats._user_id.reset(token)
    assert series["setup"] == "501" and [p["value"] for p in series["points"]] == [50, 52]
    assert any(method == "select" and "settings" in args[0] for _, method, args in db.queries)


def test_x01_vs_matches():
    rows = [session(45, 1, firstNineAverage=50, checkoutPercent=20, checkoutAttempts=6, checkoutCounting="darts")]
    x01 = stats._practice_summary(rows, {"average": 55.1, "checkout_percent": 30.0})["games"]["x01"]
    assert x01["practice"] == {"first_nine_average": 50.0, "checkout_percent": 20.0}
    assert x01["matches"] == {"average": 55.1, "checkout_percent": 30.0}
    assert "matches" not in stats._practice_summary(rows, None)["games"]["x01"]


def test_days_capped_at_a_year(monkeypatch):
    now = datetime.now(timezone.utc)
    rows = [{"game": "x01", "finished_at": (now - timedelta(days=d)).isoformat(), "stats": {"average": 40, "totalDarts": 30}}
            for d in (300, 400)]
    monkeypatch.setattr(stats, "db", lambda: FakeTable({"practice_sessions": rows, "players": []}))
    token = stats._user_id.set("user-1")
    try:
        result = stats.get_my_practice(days=1000)
    finally:
        stats._user_id.reset(token)
    assert result["days"] == 365
    assert result["games"]["x01"]["sessions"] == 1  # the 400-day-old one is outside the window


def test_queries_are_filtered_to_the_signed_in_user(monkeypatch):
    rows = [{"game": "x01", "finished_at": datetime.now(timezone.utc).isoformat(), "stats": {"average": 40, "totalDarts": 30}}]
    db = FakeTable({"practice_sessions": rows, "players": []})
    monkeypatch.setattr(stats, "db", lambda: db)
    token = stats._user_id.set("user-1")
    try:
        stats.get_my_practice()
    finally:
        stats._user_id.reset(token)
    assert ("practice_sessions", "eq", ("user_id", "user-1")) in db.queries
    assert ("players", "eq", ("user_id", "user-1")) in db.queries


def history(n, start=datetime(2026, 10, 25, tzinfo=timezone.utc)):
    # newest first, one match every 3 days; score 100 / 6 darts = 50 average, improving by 1 point per match
    return [{"score": 100 + (n - i) * 2, "darts": 6, "at": (start - timedelta(days=3 * i)).isoformat(),
             "won": i % 2 == 0, "opponent_id": "x"} for i in range(n)]


def test_form_change_and_months():
    h = history(25)
    form = stats._form(h, 5)  # 20 earlier matches: just enough for a "before"
    assert form["form"]["current"] == round(winprob.player_strength(h), 1)
    assert form["form"]["before"] == round(winprob.player_strength(h[5:]), 1)  # 5 matches ago
    assert form["form"]["change"] == round(winprob.player_strength(h) - winprob.player_strength(h[5:]), 1)
    months = form["monthly_averages"]
    assert [m["month"] for m in months] == ["2026-08", "2026-09", "2026-10"]  # newest last
    aug = [m for m in h if m["at"].startswith("2026-08")]
    assert months[0]["average"] == round(sum(m["score"] for m in aug) / sum(m["darts"] for m in aug) * 3, 1)
    assert sum(m["matches"] for m in months) == 25


def test_monthly_averages_keep_the_newest_six():
    h = history(30, start=datetime(2026, 10, 25, tzinfo=timezone.utc))
    h = [{**m, "at": (datetime(2026, 10, 25, tzinfo=timezone.utc) - timedelta(days=31 * i)).isoformat()} for i, m in enumerate(h)]
    months = stats._form(h, 20)["monthly_averages"]
    assert len(months) == 6 and months[-1]["month"] == "2026-10"


def test_form_without_enough_history():
    assert stats._form([], 20) == {"matches": 0}
    assert stats._form(history(5), 20)["form"]["before"] is None


def flat(n, avg=60):
    return [{"score": avg * 2, "darts": 6, "at": f"2026-10-{25 - i % 25:02d}T10:00:00+00:00", "won": True, "opponent_id": "x"}
            for i in range(n)]


@pytest.mark.parametrize("n", [21, 30, 39])
def test_form_needs_twenty_earlier_matches(n):
    # A short remainder is mostly the 240-dart prior at 41, so a flat 60-average player would show about +10.
    form = stats._form(flat(n), 20)["form"]
    assert form["before"] is None and form["change"] is None and form["current"] is not None


def test_flat_player_with_enough_history_has_no_change():
    form = stats._form(flat(40), 20)["form"]
    assert form["before"] is not None and abs(form["change"]) < 1.5


def test_form_caps_matches_at_60(monkeypatch):
    monkeypatch.setattr(stats, "db", lambda: FakeTable({"players": {"id": "p", "name": "Peter"}}))
    seen = []
    monkeypatch.setattr(stats, "recent_match_totals",
                        lambda ids, per_player, **kw: seen.append(per_player) or {"p": history(10)})
    result = stats.get_player_form("p", matches=200)
    assert result["window"] == 60 and result["player"] == "Peter"
    assert seen == [60 + winprob.HISTORY_MATCHES]
