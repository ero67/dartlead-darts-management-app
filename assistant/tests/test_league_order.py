from assistant.stats import league_order_key


def _row(name, points, played=0, won=0, lost=0, best=None):
    return {"player": {"name": name}, "total_points": points, "tournaments_played": played,
            "legs_won": won, "legs_lost": lost, "best_placement": best, "avg_placement": None}


def _order(rows, rules):
    rows = sorted(rows, key=lambda r: r["player"]["name"])
    return [r["player"]["name"] for r in sorted(rows, key=lambda r: league_order_key(r, rules), reverse=True)]


def test_default_is_leg_difference_then_legs_won():
    rows = [_row("A", 10, played=3, won=20, lost=5), _row("B", 10, played=5, won=10, lost=10), _row("C", 12)]
    assert _order(rows, {}) == ["C", "A", "B"]
    assert _order(rows, None) == ["C", "A", "B"]


def test_appearances_first_and_unknown_keys_ignored():
    rows = [_row("A", 10, played=3, won=20, lost=5), _row("B", 10, played=5, won=10, lost=10)]
    assert _order(rows, {"tiebreakers": ["nope", "appearances"]}) == ["B", "A"]


def test_best_placement_lower_wins_none_last_then_name():
    rows = [_row("Cid", 5), _row("Bob", 5, best=1), _row("Ann", 5, best=2), _row("Abe", 5)]
    assert _order(rows, {"tiebreakers": ["bestPlacement"]}) == ["Bob", "Ann", "Abe", "Cid"]
