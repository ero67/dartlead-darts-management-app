# Phase 3: read live player stats from Supabase. Plain functions, no LLM: step 3 turns them into tools.
# The numbers follow getPlayerProfile in src/services/tournamentService.js, so the assistant agrees with the app.
import json
import os
import re
import sys
import time
import unicodedata
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import date, datetime, timedelta, timezone
from difflib import SequenceMatcher

from dotenv import load_dotenv
from supabase import Client, create_client

from assistant.winprob import (HISTORY_MATCHES, biggest_upset, format_chance, leg_win_probability, match_win_probability,
                               player_strength)

load_dotenv()
# Every query runs as the caller: the chat service sets a client carrying the user's JWT (as_user), so RLS
# decides what the assistant can see, exactly as in the app. Scripts and evals fall back to anon, which sees
# what a visitor without an account sees.
_anon = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"])
_client: ContextVar[Client] = ContextVar("supabase_client", default=_anon)
_user_id: ContextVar[str | None] = ContextVar("user_id", default=None)  # who "me" / "my" means


def db() -> Client:
    return _client.get()


DEMO_CACHE_SECONDS = 600
_demo_cache: tuple[float, dict[str, set[str]]] | None = None


def _demo() -> dict[str, set[str]]:
    """Ids of the demo leagues (leagues.is_demo), their tournaments and their fictional players. Searches, lists and
    records leave these out, so a demo name never reaches an answer. Tools given an id (the demo league's own page)
    still work. Cached: it costs three queries and only changes when a demo league is seeded."""
    global _demo_cache
    if _demo_cache and time.monotonic() < _demo_cache[0]:
        return _demo_cache[1]
    leagues = {l["id"] for l in db().table("leagues").select("id").eq("is_demo", True).execute().data}
    tournaments = {t["id"] for t in db().table("tournaments").select("id").in_("league_id", list(leagues)).execute().data} if leagues else set()
    players = ({p["player_id"] for p in db().table("tournament_players").select("player_id").in_("tournament_id", list(tournaments)).execute().data}
               if tournaments else set())
    demo = {"leagues": leagues, "tournaments": tournaments, "players": players}
    _demo_cache = (time.monotonic() + DEMO_CACHE_SECONDS, demo)
    return demo


def _not_demo(query, column: str, ids: set[str]):
    return query.not_.in_(column, list(ids)) if ids else query


@contextmanager
def as_user(access_token: str, user_id: str | None = None):
    """Run the stats queries inside this block as the signed-in user with that Supabase access token."""
    client = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"])
    client.postgrest.auth(access_token)
    tokens = _client.set(client), _user_id.set(user_id)
    try:
        yield
    finally:
        _client.reset(tokens[0])
        _user_id.reset(tokens[1])


HIGH_SCORE_BANDS = [80, 95, 133, 170, 180]  # same as src/utils/dartStats.js


def _norm(text: str) -> str:
    # "Ján Šťastný" -> "jan stastny": people type names without Slovak accents.
    return "".join(c for c in unicodedata.normalize("NFKD", text.casefold()) if not unicodedata.combining(c))


def _rank(query: str, rows: list[dict], limit: int) -> list[dict]:
    # Best name matches first, with a 0-1 score; the caller decides what a tie means.
    query = _norm(query).strip()
    query_words = re.findall(r"\w+", query)

    def score(row: dict) -> float:
        full = _norm(row["name"])
        words = full.split()
        if query == full:
            return 1.0
        if query in words:  # first or last name alone
            return 0.95
        if any(w.startswith(query) for w in words):  # "Pet" -> "Peter"; below 0.9 so "Martin" never means Martina unasked
            return 0.85
        if " " in query and query in full:  # part of a longer name, "demo liga" -> "Demo Liga Šípky"
            return 0.9
        if len(query_words) > 1 and set(query_words) <= set(re.findall(r"\w+", full)):  # a nickname in between, 'Ján "Drak" Novák'
            return 0.9
        return max(SequenceMatcher(None, query, w).ratio() for w in [full, *words])  # typos, "Jano" -> "Jan"

    ranked = sorted(((score(r), r) for r in rows), key=lambda sr: sr[0], reverse=True)
    return [{"id": r["id"], "name": r["name"], "match": round(s, 2)} for s, r in ranked if s >= 0.75][:limit]


def find_player(name: str, limit: int = 5) -> list[dict]:
    """Players whose name is close to `name`, best match first. More than one result means: ask which one."""
    # shortcut: ranks every player name in Python (PostgREST returns at most 1000 rows); move to a
    # pg_trgm RPC when there are more players than that.
    hidden = _demo()["players"]
    return _rank(name, [p for p in db().table("players").select("id, name").execute().data if p["id"] not in hidden], limit)


def find_league(name: str, limit: int = 5) -> list[dict]:
    """Leagues the caller can see whose name is close to `name`, best match first."""
    return _rank(name, db().table("leagues").select("id, name").eq("deleted", False).eq("is_demo", False).execute().data, limit)


def _tournaments(player_id: str, league_id: str | None = None) -> dict[str, str]:
    # The player's tournaments as {id: name}. Soft-deleted ones don't count, like on the profile page;
    # with a league, only its current season (season_id IS NULL).
    links = db().table("tournament_players").select("tournament_id").eq("player_id", player_id).execute().data
    query = db().table("tournaments").select("id, name").in_("id", [l["tournament_id"] for l in links]).eq("deleted", False)
    if league_id:
        query = query.eq("league_id", league_id).is_("season_id", "null")
    return {t["id"]: t["name"] for t in query.execute().data}


def get_player_stats(player_id: str, league_id: str | None = None, last_n: int | None = None) -> dict:
    """Career stats of one player; only the current season of `league_id`, or only the last `last_n` matches."""
    player = db().table("players").select("id, name").eq("id", player_id).single().execute().data
    tournament_ids = list(_tournaments(player_id, league_id))

    scope = "career" if not (league_id or last_n) else ", ".join(
        s for s in [league_id and "current league season", last_n and f"last {last_n} matches"] if s)
    result = {"player": player["name"], "player_id": player_id, "scope": scope}
    if not tournament_ids:
        return {**result, "matches": 0}

    fields = ", ".join(f"{alias}{n}:result->player{n}Stats->{key}" for n in (1, 2) for alias, key in
                       [("o", "oneEighties"), ("c", "checkouts"), ("a", "doubleAttempts"), ("v", "visitScores")])
    # shortcut: one page (max 1000 matches per player); page with .range() if a player ever plays more.
    query = (db().table("matches")
             .select(f"id, player1_id, winner_id, game_type, {fields}")
             .or_(f"player1_id.eq.{player_id},player2_id.eq.{player_id}")
             .eq("status", "completed")
             .is_("result->>walkover", "null")  # nobody played those, as on the profile page
             .in_("tournament_id", tournament_ids)
             .order("updated_at", desc=True))
    matches = (query.limit(last_n) if last_n else query).execute().data

    # Per-match rows; fetched by player and filtered here, as the app does (an id list can overflow the URL).
    match_ids = {m["id"] for m in matches}
    rows = [r for r in db().table("match_player_stats").select("*").eq("player_id", player_id).execute().data
            if r["match_id"] in match_ids]

    # Average, checkouts and darts are X01 numbers; Cricket matches only count for wins and legs.
    cricket = {m["id"] for m in matches if "cricket" in (m["game_type"] or "").lower()}
    x01_rows = [r for r in rows if r["match_id"] not in cricket]
    total_score = sum(r["total_score"] or 0 for r in x01_rows)
    total_darts = sum(r["total_darts"] or 0 for r in x01_rows)

    one_eighties = hits = attempts = 0
    bands = dict.fromkeys(HIGH_SCORE_BANDS, 0)
    for m in matches:
        if m["id"] in cricket:
            continue
        n = 1 if m["player1_id"] == player_id else 2
        one_eighties += m[f"o{n}"] or 0
        if (m[f"a{n}"] or 0) > 0:  # older matches never recorded attempts; leave their hits out too
            attempts += m[f"a{n}"]
            hits += len(m[f"c{n}"] or [])
        if m[f"v{n}"]:
            for score in m[f"v{n}"]:
                for band in HIGH_SCORE_BANDS:
                    bands[band] += score >= band
        else:  # older matches only know their 180s (as in the tournament statistics tab)
            bands[180] += m[f"o{n}"] or 0

    wins = sum(m["winner_id"] == player_id for m in matches)
    return {
        **result,
        "matches": len(matches),
        "wins": wins,
        "losses": len(matches) - wins,
        "legs_won": sum(r["legs_won"] or 0 for r in rows),
        "legs_lost": sum(r["legs_lost"] or 0 for r in rows),
        "x01_matches": len(matches) - len(cricket),
        # Σscore / Σdarts × 3, not the mean of match averages: long matches weigh more, as in the app.
        "average": round(total_score / total_darts * 3, 2) if total_darts else None,
        "best_match_average": max((float(r["average"] or 0) for r in x01_rows), default=None),
        "highest_checkout": max((r["highest_checkout"] or 0 for r in x01_rows), default=None) or None,
        "darts_thrown": total_darts,
        "180s": one_eighties,
        "checkout_percent": round(hits / attempts * 100, 1) if attempts else None,
        "checkout_hits": hits,
        "checkout_attempts": attempts,
        "high_scores": {f"{band}+": count for band, count in bands.items()},
    }


def get_recent_matches(player_id: str, n: int = 5) -> dict:
    """The player's newest completed matches, newest first, as on the profile page."""
    player = db().table("players").select("id, name").eq("id", player_id).single().execute().data
    tournaments = _tournaments(player_id)
    if not tournaments:
        return {"player": player["name"], "matches": []}
    matches = (db().table("matches")
               .select("id, tournament_id, winner_id, player1_id, player1_legs, player2_legs, is_playoff, game_type,"
                       " completed_at, updated_at, m1:result->player1Stats->marks, d1:result->player1Stats->darts,"
                       " m2:result->player2Stats->marks, d2:result->player2Stats->darts,"
                       " player1:players!matches_player1_id_fkey(name), player2:players!matches_player2_id_fkey(name)")
               .or_(f"player1_id.eq.{player_id},player2_id.eq.{player_id}")
               .eq("status", "completed")
               .is_("result->>walkover", "null")
               .in_("tournament_id", list(tournaments))
               .order("updated_at", desc=True)
               .limit(n)
               .execute().data)
    averages = {r["match_id"]: r["average"] for r in
                db().table("match_player_stats").select("match_id, average").eq("player_id", player_id)
                .in_("match_id", [m["id"] for m in matches]).execute().data}

    rows = []
    for m in matches:
        me, other = (1, 2) if m["player1_id"] == player_id else (2, 1)
        cricket = "cricket" in (m["game_type"] or "").lower()
        darts = m[f"d{me}"] or 0
        rows.append({
            "date": (m["completed_at"] or m["updated_at"])[:10],
            "tournament": tournaments[m["tournament_id"]],
            "opponent": (m[f"player{other}"] or {}).get("name"),
            "result": "won" if m["winner_id"] == player_id else "lost",
            "legs": f"{m[f'player{me}_legs'] or 0}:{m[f'player{other}_legs'] or 0}",
            "playoff": bool(m["is_playoff"]),
            "game": "cricket" if cricket else "x01",
            # X01: 3-dart average; Cricket: marks per round (MPR), both as on the profile page.
            **({"mpr": round((m[f"m{me}"] or 0) / darts * 3, 2) if darts else None} if cricket
               # 0 means no stats (an admin clear zeroes them), as the profile shows "—".
               else {"average": float(averages[m["id"]]) if averages.get(m["id"]) else None}),
        })
    return {"player": player["name"], "matches": rows}


def _totals_from_rows(rows: list[dict], ids: list[str], per_player: int) -> dict[str, list[dict]]:
    # Rows are newest first with s1/d1/s2/d2 = each side's total score and darts. Matches without darts are dropped.
    totals: dict[str, list[dict]] = {i: [] for i in ids}

    def add(pid, opponent_id, score, darts, row):
        mine = totals.get(pid)
        if mine is not None and len(mine) < per_player and (darts or 0) > 0:
            mine.append({"score": score or 0, "darts": darts, "at": row["completed_at"],
                         "won": row["winner_id"] == pid, "opponent_id": opponent_id})

    for r in rows:
        add(r["player1_id"], r["player2_id"], r["s1"], r["d1"], r)
        add(r["player2_id"], r["player1_id"], r["s2"], r["d2"], r)
    return totals


def recent_match_totals(player_ids: list[str], per_player: int = HISTORY_MATCHES, before: str | None = None) -> dict[str, list[dict]]:
    """Each player's recent completed X01 matches, newest first, as {score, darts, at, won, opponent_id}.

    Mirrors matchService.getRecentMatchTotals: the input for winprob.player_strength, form and head-to-head."""
    ids = list(dict.fromkeys(i for i in player_ids if re.fullmatch(r"[0-9a-fA-F-]{36}", i or "")))
    if not ids:
        return {}
    listed = ",".join(ids)
    query = (db().table("matches")
             .select("player1_id, player2_id, winner_id, completed_at, s1:result->player1Stats->totalScore,"
                     " d1:result->player1Stats->totalDarts, s2:result->player2Stats->totalScore,"
                     " d2:result->player2Stats->totalDarts")
             .eq("status", "completed")
             .eq("game_type", "x01")  # strength is X01-only; Cricket rows would also eat the limit
             .or_(f"player1_id.in.({listed}),player2_id.in.({listed})"))
    try:  # an unparseable `before` is ignored, as in the app
        query = query.lt("completed_at", datetime.fromisoformat(before).isoformat()) if before else query
    except ValueError:
        pass
    # shortcut: one global newest-first limit, so a very active player can crowd out others' older matches;
    # per-player limits need an RPC.
    rows = query.order("completed_at", desc=True, nullsfirst=False).limit(min(per_player * len(ids), 3000)).execute().data
    return _totals_from_rows(rows, ids, per_player)


def get_head_to_head(player_id: str, opponent_id: str | None = None) -> dict:
    """The player's record against each opponent over all completed matches, most played first.
    Wins and legs count every game type, as in the app's head-to-head (leagueService.getHeadToHead)."""
    player = db().table("players").select("id, name").eq("id", player_id).single().execute().data
    tournaments = _tournaments(player_id)
    if not tournaments:
        return {"player": player["name"], "opponents": []}
    # shortcut: one page (max 1000 matches per player), as in get_player_stats.
    matches = (db().table("matches")
               .select("player1_id, player2_id, winner_id, player1_legs, player2_legs,"
                       " player1:players!matches_player1_id_fkey(name), player2:players!matches_player2_id_fkey(name)")
               .or_(f"player1_id.eq.{player_id},player2_id.eq.{player_id}")
               .eq("status", "completed")
               .is_("result->>walkover", "null")
               .in_("tournament_id", list(tournaments))
               .execute().data)

    # Counted here, not by the model: summing dozens of rows is where models slip.
    records: dict[str, dict] = {}
    for m in matches:
        me, other = (1, 2) if m["player1_id"] == player_id else (2, 1)
        opponent = m[f"player{other}_id"]
        if opponent is None or (opponent_id and opponent != opponent_id):
            continue
        r = records.setdefault(opponent, {"opponent": (m[f"player{other}"] or {}).get("name"),
                                          "matches": 0, "wins": 0, "losses": 0, "legs_won": 0, "legs_lost": 0})
        r["matches"] += 1
        r["wins"] += m["winner_id"] == player_id
        r["losses"] += m["winner_id"] == opponent
        r["legs_won"] += m[f"player{me}_legs"] or 0
        r["legs_lost"] += m[f"player{other}_legs"] or 0
    return {"player": player["name"],
            "opponents": sorted(records.values(), key=lambda r: (r["matches"], r["wins"]), reverse=True)}


# Same keys as src/utils/leagueOrder.js: each "higher is better", a missing placement last.
_TIEBREAK = {
    "appearances": lambda r: r["tournaments_played"] or 0,
    "legDifference": lambda r: (r["legs_won"] or 0) - (r["legs_lost"] or 0),
    "legsWon": lambda r: r["legs_won"] or 0,
    "bestPlacement": lambda r: -(r["best_placement"] if r["best_placement"] is not None else float("inf")),
    "avgPlacement": lambda r: -(float(r["avg_placement"]) if r["avg_placement"] is not None else float("inf")),
}


def league_order_key(row: dict, scoring_rules: dict | None) -> tuple:
    """Sort key (use reverse=True): points, then the league's tiebreakers (default leg difference, legs won)."""
    keys = (scoring_rules or {}).get("tiebreakers")
    keys = [k for k in keys if k in _TIEBREAK] if isinstance(keys, list) else ["legDifference", "legsWon"]
    return (row["total_points"] or 0, *(_TIEBREAK[k](row) for k in keys))


def get_league_standings(league_id: str) -> dict:
    """The current season's league table, sorted like the app: points, then the league's tiebreakers, then name."""
    league = db().table("leagues").select("name, season_name, season_started_at, scoring_rules").eq("id", league_id).single().execute().data
    # Unnamed seasons are "Season 2026/27" from their start; one starting before July is last year's (leagueSeason.js).
    start = date.fromisoformat(league["season_started_at"][:10]) if league["season_started_at"] else date.today()
    year = start.year if start.month >= 7 else start.year - 1
    rows = (db().table("league_leaderboard")
            .select("total_points, tournaments_played, best_placement, avg_placement, legs_won, legs_lost, player:players(name)")
            .eq("league_id", league_id).execute().data)
    rows.sort(key=lambda r: r["player"]["name"])  # sorts are stable: the name decides the rest
    rows.sort(key=lambda r: league_order_key(r, league.get("scoring_rules")), reverse=True)
    return {
        "league": league["name"],
        "season": league["season_name"] or f"Season {year}/{(year + 1) % 100:02d}",
        "standings": [{
            "position": i,
            "player": r["player"]["name"],
            "points": r["total_points"] or 0,
            "tournaments_played": r["tournaments_played"] or 0,
            "best_placement": r["best_placement"],
            "average_placement": round(float(r["avg_placement"]), 2) if r["avg_placement"] is not None else None,
            "legs": f"{r['legs_won'] or 0}:{r['legs_lost'] or 0}",
        } for i, r in enumerate(rows, 1)],
    }


def get_me() -> dict:
    """The signed-in user and the players linked to their account; scripts and evals have nobody signed in."""
    user_id = _user_id.get()
    if not user_id:
        return {"signed_in": False}
    players = db().table("players").select("id, name").eq("user_id", user_id).execute().data
    managed = db().table("tournaments").select("id", count="exact").eq("user_id", user_id).eq("deleted", False).execute()
    return {"signed_in": True, "players": players, "tournaments_managed": managed.count}


# game -> (the stats key that is its main number, whether lower is better); the app's own headline per game.
PRACTICE_METRICS = {"x01": ("average", False), "checkout": ("hitPercent", False), "oneTwentyOne": ("highestSuccess", False),
                    "aroundTheClock": ("avgDartsPerTarget", True), "cricket": ("mpr", False)}
# Minimum data for a session to count, the same as in src/lib/practiceSummary.js (its Personal bests): X01 average and
# first nine from a won leg or 30 darts, checkout hit rate from 10 attempts, cricket MPR from 9 darts, Around the
# Clock only when every target was reached. X01 checkout % from 5 attempts is a rule of the assistant alone.
MIN_X01_SCORE = 301  # shorter starts are finishing practice, their averages do not compare
MIN_X01_DARTS = 30
MIN_X01_CHECKOUT_ATTEMPTS = 5
MIN_CHECKOUT_ATTEMPTS = 10
MIN_CRICKET_DARTS = 9


def _counts(game: str, s: dict) -> bool:
    if game == "x01":
        return (s.get("legs") or 0) >= 1 or (s.get("totalDarts") or 0) >= MIN_X01_DARTS
    if game == "checkout":
        return (s.get("attempts") or 0) >= MIN_CHECKOUT_ATTEMPTS
    if game == "cricket":
        return (s.get("totalDarts") or 0) >= MIN_CRICKET_DARTS
    if game == "aroundTheClock":
        return bool(s.get("targetsCompleted")) and s.get("targetsCompleted") == s.get("targetsTotal")
    return True


def _setup(game: str, settings: dict | None) -> str | None:
    """The setup a session was played with, as sessionSetup in src/lib/practiceSummary.js; only sessions with the same
    one are compared. None = no comparable setup."""
    if not settings:
        return ""
    if game == "x01":
        start = settings.get("startingScore") or 0
        return str(start) if start >= MIN_X01_SCORE else None
    if game == "checkout":
        return "doubles" if settings.get("oneDartOnly") else f"{settings.get('min')}-{settings.get('max')}"
    if game == "aroundTheClock":
        return f"{settings.get('mode')}{'+bull' if settings.get('includeBull') else ''}"
    return ""


def _most_played(game: str, sessions: list[dict]) -> tuple[str | None, list[dict]]:
    """The setup played most among the sessions that count (oldest first; the newest one on a tie), and its sessions."""
    groups: dict[str, list[dict]] = {}
    for s in sessions:
        setup = _setup(game, s.get("settings"))
        if setup is not None and _counts(game, s["stats"] or {}):
            groups.setdefault(setup, []).append(s)
    if not groups:
        return None, []
    return max(groups.items(), key=lambda kv: (len(kv[1]), _when(kv[1][-1]["finished_at"])))


def _day(timestamp: str) -> str:
    return _when(timestamp).astimezone(timezone.utc).date().isoformat()


def _when(timestamp: str) -> datetime:
    return datetime.fromisoformat(timestamp)


def _mean(values: list) -> float | None:
    return round(sum(values) / len(values), 1) if values else None


def _practice_summary(rows: list[dict], linked_player_stats: dict | None, since: datetime | None = None) -> dict:
    """Per game: the main number's mean, older-half vs newer-half trend and best, from practice_sessions rows.
    `rows` are all of the user's finished sessions; the mean, trend and weak spots cover those since `since`,
    `best` covers every row. All but the weak spots compare one setup only: the one played most, named in `setup`."""
    by_game: dict[str, list[dict]] = {}
    for r in sorted((r for r in rows if r.get("finished_at")), key=lambda r: _when(r["finished_at"])):
        by_game.setdefault(r["game"], []).append(r)

    games = {}
    for game, sessions in by_game.items():
        if game not in PRACTICE_METRICS:
            continue
        key, lower = PRACTICE_METRICS[game]
        setup, comparable = _most_played(game, sessions)

        def in_window(some):
            return [s for s in some if since is None or _when(s["finished_at"]) >= since]

        def numbers(some, stat):
            return [v for s in some if (v := (s["stats"] or {}).get(stat)) is not None]

        window = in_window(sessions)
        values, everything = numbers(in_window(comparable), key), numbers(comparable, key)
        half = len(values) // 2  # an odd one out (the middle session) counts as newer
        games[game] = {
            "setup": setup or None,
            "sessions": len(window), "sessions_counted": len(values),  # the rest was too short or another setup
            "first_session": _day(window[0]["finished_at"]) if window else None,
            "last_session": _day(window[-1]["finished_at"]) if window else None, "metric": key, "lower_is_better": lower, "mean": _mean(values),
            "trend": {"older_half": _mean(values[:half]), "newer_half": _mean(values[half:])} if len(values) >= 2 else None,
            "best": (min if lower else max)(everything, default=None),
        }
        if game in ("checkout", "aroundTheClock"):
            counts: dict = {}
            for session in window:
                for item in (session["stats"] or {}).get("hardest") or []:
                    # the app stores {target, misses} (checkout) or {target, darts} (Around the Clock); a number is a plain target
                    if isinstance(item, dict):  # one dart, or a single miss, is no trouble
                        item = None if item.get("darts", 2) <= 1 or item.get("misses", 2) < 2 else item.get("target")
                    if item is not None:
                        counts[item] = counts.get(item, 0) + 1
            top = sorted(counts.items(), key=lambda kv: -kv[1])[:3]  # stable: ties keep first-seen order
            games[game]["weak_spots"] = [{"target": t, "count": c} for t, c in top]
        if game == "x01":
            # Older sessions counted visits, not darts at a double: neither the matches nor the new ones compare to them.
            by_darts = [s for s in window if (s["stats"] or {}).get("checkoutCounting") == "darts"
                        and (s["stats"].get("checkoutAttempts") or 0) >= MIN_X01_CHECKOUT_ATTEMPTS]
            games[game]["practice"] = {
                "first_nine_average": _mean(numbers(in_window(comparable), "firstNineAverage")),
                "checkout_percent": _mean(numbers(by_darts, "checkoutPercent"))}
            if linked_player_stats:
                games[game]["matches"] = {k: linked_player_stats.get(k) for k in ("average", "checkout_percent")}
    return {"games": games}


def get_my_practice(game: str | None = None, days: int = 30) -> dict:
    """The signed-in user's own practice sessions (RLS shows nobody else's), summarised per game."""
    user_id = _user_id.get()
    if not user_id:
        return {"signed_in": False}
    days = min(max(days, 1), 365)

    def build():
        query = db().table("practice_sessions").select("game, settings, stats, finished_at").eq("user_id", user_id)
        return (query.eq("game", game) if game else query).order("finished_at").order("client_id")

    # One query without a date filter, windowed in Python, so `best` can cover every session.
    rows = _all_rows(build)
    linked = None
    if any(r["game"] == "x01" for r in rows):  # their match numbers sit beside the practice ones
        players = db().table("players").select("id").eq("user_id", user_id).limit(1).execute().data
        linked = get_player_stats(players[0]["id"]) if players else None
    since = datetime.now(timezone.utc) - timedelta(days=days)
    return {"signed_in": True, "days": days, **_practice_summary(rows, linked, since)}


MIN_EARLIER_MATCHES = 20  # matches older than the window that a "rating then" and a change need


def _form(history: list[dict], matches: int) -> dict:
    """X01 form from a newest-first history (recent_match_totals rows): the app's form rating now and
    `matches` matches ago (only with enough earlier matches), the average and record over the last `matches`, and calendar-month averages."""
    recent = history[:matches]
    if not recent:
        return {"matches": 0}
    current = player_strength(history[:HISTORY_MATCHES])
    # A short earlier history is dominated by the 240-dart prior at the field average and would show a false jump.
    before = (player_strength(history[matches:matches + HISTORY_MATCHES])
              if len(history) >= matches + MIN_EARLIER_MATCHES else None)

    months: dict[str, list[int]] = {}  # month -> [score, darts, matches]
    for m in history:
        if m.get("at"):
            total = months.setdefault(_when(m["at"]).astimezone(timezone.utc).strftime("%Y-%m"), [0, 0, 0])
            total[0] += m["score"]
            total[1] += m["darts"]
            total[2] += 1
    return {
        "window": matches, "matches": len(recent),
        "wins": sum(m["won"] for m in recent), "losses": sum(not m["won"] for m in recent),
        "average": round(sum(m["score"] for m in recent) / sum(m["darts"] for m in recent) * 3, 1),
        "form": {"current": round(current, 1), "before": None if before is None else round(before, 1),
                 "change": None if before is None else round(current - before, 1)},
        "monthly_averages": [{"month": k, "average": round(s / d * 3, 1), "matches": n}
                             for k, (s, d, n) in sorted(months.items())[-6:]],
    }


def get_player_form(player_id: str, matches: int = 20) -> dict:
    """A player's X01 form trend over their last `matches` matches (at most 60)."""
    matches = min(max(matches, 1), 60)
    player = db().table("players").select("id, name").eq("id", player_id).single().execute().data
    # Extra history so the rating from `matches` matches ago has its full weight window too.
    history = recent_match_totals([player_id], matches + HISTORY_MATCHES).get(player_id, [])
    return {"player": player["name"], "player_id": player_id, **_form(history, matches)}


def _date(row: dict) -> str | None:
    return (row.get("starts_at") or row.get("created_at") or "")[:10] or None


def _checkout_value(checkout) -> int:
    # Newer results store a number, older ones a string like "T20 + T20 + D25" (getCheckoutValue in the app).
    if isinstance(checkout, (int, float)):
        return int(checkout)
    if not isinstance(checkout, str):
        return 0
    total = 0
    for part in (p.strip() for p in checkout.split("+")):
        factor = {"T": 3, "D": 2, "S": 1}.get(part[:1])
        digits = part[1:] if factor else part
        total += int(digits) * (factor or 1) if digits.isdigit() else 0
    return total


def _podium(matches: list[dict]) -> dict[str, int]:
    """player_id -> place 1-3 from a tournament's completed playoff matches, as on the tournament summary page:
    the final decides 1 and 2, the 3rd-place match decides 3, without one both semi-final losers are 3rd."""
    playoff = [m for m in matches if m["is_playoff"] and m["winner_id"]]
    if not playoff:
        return {}
    last = max(m["playoff_round"] or 0 for m in playoff)
    loser = lambda m: m["player2_id"] if m["winner_id"] == m["player1_id"] else m["player1_id"]  # noqa: E731
    places = {}
    third = [m for m in playoff if m["playoff_round"] == last and m["playoff_match_number"] == 2]
    for m in (third or [m for m in playoff if m["playoff_round"] == last - 1]):
        places[m["winner_id"] if third else loser(m)] = 3
    for m in playoff:
        if m["playoff_round"] == last and (m["playoff_match_number"] or 1) == 1:
            places[m["winner_id"]], places[loser(m)] = 1, 2
    return places


_MATCH_FIELDS = ("id, tournament_id, player1_id, player2_id, winner_id, is_playoff, playoff_round, playoff_match_number,"
                 " game_type, player1:players!matches_player1_id_fkey(name), player2:players!matches_player2_id_fkey(name),"
                 + ", ".join(f"{a}{n}:result->player{n}Stats->{k}" for n in (1, 2) for a, k in
                             [("s", "totalScore"), ("d", "totalDarts"), ("a", "average"), ("c", "checkouts"), ("o", "oneEighties")]))


def _sides(m: dict):
    """Both players' view of one match: (player_id, name, opponent name, their stats from the match result)."""
    for me, other in ((1, 2), (2, 1)):
        yield (m[f"player{me}_id"], (m[f"player{me}"] or {}).get("name"), (m[f"player{other}"] or {}).get("name"),
               {k: m[f"{k}{me}"] for k in "sdaco"})


def list_tournaments(mine: bool = False, player_id: str | None = None, league_id: str | None = None,
                     status: str | None = None, limit: int = 10) -> dict:
    """Tournaments newest first: the signed-in user's own (mine), one player's, one league's, or any."""
    query = db().table("tournaments").select("id, name, status, starts_at, created_at, leagues(name)", count="exact").eq("deleted", False)
    if mine:
        if not _user_id.get():
            return {"error": "Nobody is signed in, so there are no own tournaments to list."}
        query = query.eq("user_id", _user_id.get())  # the dashboard's "My tournaments"
    if player_id:
        query = query.in_("id", list(_tournaments(player_id)))
    if league_id:
        query = query.eq("league_id", league_id)
    if not (player_id or league_id):
        query = _not_demo(query, "id", _demo()["tournaments"])
    if status:
        query = query.eq("status", status)
    result = query.order("created_at", desc=True).limit(limit).execute()
    return {"total": result.count, "tournaments": [
        {"id": t["id"], "name": t["name"], "date": _date(t), "status": t["status"], "league": (t["leagues"] or {}).get("name")}
        for t in result.data]}


def find_tournament(name: str, limit: int = 5) -> list[dict]:
    """Tournaments whose name is close to `name`, best match first, with date, status and league_id to tell rounds
    (and same-named leagues) apart."""
    hidden = _demo()["tournaments"]
    rows = [t for t in db().table("tournaments").select("id, name, status, starts_at, created_at, league_id").eq("deleted", False).execute().data
            if t["id"] not in hidden]
    by_id = {r["id"]: r for r in rows}
    return [{**c, "date": _date(by_id[c["id"]]), "status": by_id[c["id"]]["status"], "league_id": by_id[c["id"]]["league_id"]} for c in _rank(name, rows, limit)]


def list_leagues(mine: bool = False) -> dict:
    """Leagues the caller can see (RLS decides), or only the ones the signed-in user created."""
    query = db().table("leagues").select("id, name, status, season_name").eq("deleted", False).eq("is_demo", False)
    if mine:
        if not _user_id.get():
            return {"error": "Nobody is signed in, so there are no own leagues to list."}
        query = query.eq("created_by", _user_id.get())
    return {"leagues": query.order("name").execute().data}


def get_tournament_summary(tournament_id: str) -> dict:
    """A tournament's podium and awards, as on its summary page: best tournament average, best single-match
    average, highest checkout and most 180s (X01; ties are all listed)."""
    t = (db().table("tournaments").select("name, status, starts_at, created_at, game_type, leagues(name)")
         .eq("id", tournament_id).single().execute().data)
    players = db().table("tournament_players").select("player_id", count="exact").eq("tournament_id", tournament_id).execute().count
    matches = (db().table("matches").select(_MATCH_FIELDS).eq("tournament_id", tournament_id)
               .eq("status", "completed").execute().data)
    names = {pid: name for m in matches for pid, name, _, _ in _sides(m)}
    places = _podium(matches)
    summary = {"tournament": t["name"], "date": _date(t), "status": t["status"], "game": t["game_type"] or "x01",
               "league": (t["leagues"] or {}).get("name"), "players": players, "completed_matches": len(matches),
               "podium": sorted(({"place": p, "player": names.get(pid)} for pid, p in places.items()), key=lambda r: r["place"])}
    if "cricket" in (t["game_type"] or "").lower():
        return {**summary, "awards": "Cricket tournament: the X01 averages, checkouts and 180s do not apply."}

    totals, best_match, checkout, one_eighties = {}, [], {}, {}
    for m in matches:
        for pid, name, opponent, s in _sides(m):
            if not pid:
                continue
            score, darts = totals.get(pid, (0, 0))
            totals[pid] = (score + (s["s"] or 0), darts + (s["d"] or 0))
            if (s["a"] or 0) > 0:
                best_match.append({"player": name, "opponent": opponent, "average": round(float(s["a"]), 2)})
            checkout[pid] = max([checkout.get(pid, 0), *(_checkout_value((c or {}).get("checkout")) for c in s["c"] or [])])
            one_eighties[pid] = one_eighties.get(pid, 0) + (s["o"] or 0)

    def leaders(values: dict) -> dict | None:
        top = max(values.values(), default=0)
        return {"value": top, "players": [names.get(p) for p, v in values.items() if v == top]} if top else None

    averages = {p: round(s / d * 3, 2) for p, (s, d) in totals.items() if d}
    best_match.sort(key=lambda r: r["average"], reverse=True)
    return {**summary, "awards": {
        "best_tournament_average": leaders(averages),
        "tournament_averages_top5": [{"player": names.get(p), "average": a}
                                     for p, a in sorted(averages.items(), key=lambda pa: pa[1], reverse=True)[:5]],
        "best_match_average": [r for r in best_match if r["average"] == best_match[0]["average"]] if best_match else None,
        "highest_checkout": leaders(checkout),
        "most_180s": leaders(one_eighties),
    }}


def _all_rows(build) -> list[dict]:
    # PostgREST returns at most 1000 rows per request; app-wide questions page with .range() (a fresh query each time).
    rows, start = [], 0
    while True:
        page = build().range(start, start + 999).execute().data
        rows += page
        if len(page) < 1000:
            return rows
        start += 1000


def get_records(stat: str, min_checkout: int | None = None, league_id: str | None = None, limit: int = 10) -> dict:
    """Records across every tournament the caller can see (or one league's), from the match results the summary
    pages use: checkouts (highest per player, or how often each player finished min_checkout or more), 180s,
    best single-match averages, best overall averages (players with 5+ X01 matches). X01 only."""
    query = db().table("tournaments").select("id, name, starts_at, created_at").eq("deleted", False)
    query = query.eq("league_id", league_id) if league_id else _not_demo(query, "id", _demo()["tournaments"])
    tournaments = {t["id"]: t for t in query.execute().data}
    if not tournaments:
        return {"stat": stat, "records": []}
    matches = _all_rows(lambda: db().table("matches").select(_MATCH_FIELDS).in_("tournament_id", list(tournaments))
                        .eq("status", "completed").order("id"))

    names, checkouts, one_eighties, totals, match_averages = {}, {}, {}, {}, []
    for m in matches:
        if "cricket" in (m["game_type"] or "").lower():
            continue
        t = tournaments[m["tournament_id"]]
        for pid, name, opponent, s in _sides(m):
            if not pid:
                continue
            names[pid] = name
            checkouts.setdefault(pid, []).extend(_checkout_value((c or {}).get("checkout")) for c in s["c"] or [])
            one_eighties[pid] = one_eighties.get(pid, 0) + (s["o"] or 0)
            score, darts, played = totals.get(pid, (0, 0, 0))
            totals[pid] = (score + (s["s"] or 0), darts + (s["d"] or 0), played + 1)
            if s["a"]:
                match_averages.append({"player": name, "opponent": opponent, "average": round(float(s["a"]), 2),
                                       "tournament": t["name"], "date": _date(t)})

    if stat == "checkouts" and min_checkout:
        hits = {p: [v for v in vals if v >= min_checkout] for p, vals in checkouts.items()}
        rows = [{"player": names[p], "times": len(v), "highest": max(v)} for p, v in hits.items() if v]
        rows.sort(key=lambda r: (r["times"], r["highest"]), reverse=True)
    elif stat == "checkouts":
        rows = sorted(({"player": names[p], "highest": max(v), "checkouts": len(v)} for p, v in checkouts.items() if v),
                      key=lambda r: r["highest"], reverse=True)
    elif stat == "180s":
        rows = sorted(({"player": names[p], "180s": n} for p, n in one_eighties.items() if n), key=lambda r: r["180s"], reverse=True)
    elif stat == "match_average":
        rows = sorted(match_averages, key=lambda r: r["average"], reverse=True)
    elif stat == "average":
        rows = sorted(({"player": names[p], "average": round(s / d * 3, 2), "matches": n}
                       for p, (s, d, n) in totals.items() if d and n >= 5), key=lambda r: r["average"], reverse=True)
    else:
        return {"error": f"Unknown stat {stat!r}; use checkouts, 180s, match_average or average."}
    # Records count per player record, as the profile pages do; when two records share a name (a duplicate in the
    # data), say so, or "Jozef Dániel: 9" hides the other Jozef Dániel's 3.
    same_name = {}
    for name in names.values():
        same_name[name] = same_name.get(name, 0) + 1
    for row in rows[:limit]:
        if same_name.get(row["player"], 0) > 1:
            row["note"] = f"{same_name[row['player']]} separate player records share this name; counted separately"
    return {"stat": stat, "min_checkout": min_checkout, "league_id": league_id, "tournaments": len(tournaments),
            "players_with_records": len(rows), "records": rows[:limit]}


MIN_CHART_POINTS = 3  # fewer than this is a sentence, not a chart
FORM_CHART_MATCHES = 20
RANKING_CHART_ROWS = 8  # the most bars that stay readable; also the default
PRACTICE_CHART_POINTS = 30  # a heavy user's hundreds of sessions would bloat the event, the model context and the checkpoint
_RANKING_FIELD = {"180s": "180s", "average": "average", "match_average": "average", "checkouts": "highest"}


def practice_series(game: str, days: int = 90) -> dict:
    """One practice game's main number per finished session in the window, oldest first, counted like the summary: only
    the setup played most."""
    user_id = _user_id.get()
    if not user_id:
        return {"error": "The user is not signed in, so there are no practice sessions to chart."}
    if game not in PRACTICE_METRICS:
        return {"error": f"Unknown game {game!r}; use {', '.join(PRACTICE_METRICS)}."}
    key, lower = PRACTICE_METRICS[game]
    since = datetime.now(timezone.utc) - timedelta(days=min(max(days, 1), 365))
    rows = _all_rows(lambda: db().table("practice_sessions").select("game, settings, stats, finished_at")
                     .eq("user_id", user_id).eq("game", game).order("finished_at").order("client_id"))
    setup, comparable = _most_played(game, [r for r in rows if r.get("finished_at")])
    points = [{"label": _day(r["finished_at"]), "value": v} for r in comparable
              if _when(r["finished_at"]) >= since and (v := (r["stats"] or {}).get(key)) is not None]
    return {"metric": key, "setup": setup or None, "lower_is_better": lower, "points": points[-PRACTICE_CHART_POINTS:]}


def _league_name(league_id: str) -> str:
    return db().table("leagues").select("name").eq("id", league_id).single().execute().data["name"]


def _head_to_head_chart(player_id: str, opponent_id: str) -> dict:
    record = next(iter(get_head_to_head(player_id, opponent_id)["opponents"]), None)
    if record is None:
        return {"error": "These two players have not met in a completed match, so there is nothing to compare."}
    a, b = get_player_stats(player_id), get_player_stats(opponent_id)
    rows = [{"stat": "wins", "scope": "direct", "a": record["wins"], "b": record["losses"]},
            {"stat": "legs", "scope": "direct", "a": record["legs_won"], "b": record["legs_lost"]}]
    for stat in ("average", "checkout_percent", "180s"):
        if a.get(stat) is not None and b.get(stat) is not None:  # a player without darts has no such number
            rows.append({"stat": stat, "scope": "career", "a": a[stat], "b": b[stat]})
    return {"kind": "versus", "chart": "head_to_head", "players": [a["player"], b["player"]], "rows": rows}


def chart(kind: str, player_id: str | None = None, opponent_id: str | None = None, stat: str | None = None,
          league_id: str | None = None, game: str | None = None, days: int = 90, limit: int = RANKING_CHART_ROWS) -> dict:
    """Data for one chart: form (a player's match average over time), ranking (top players by a stat), practice
    (the user's sessions of one game) or head_to_head (two players side by side)."""
    if kind == "head_to_head":
        if not (player_id and opponent_id) or player_id == opponent_id:
            return {"error": "head_to_head needs two different players: player_id and opponent_id."}
        return _head_to_head_chart(player_id, opponent_id)

    lower, unit, subject, setup = False, None, None, None
    if kind == "form":
        if not player_id:
            return {"error": "form needs player_id."}
        subject = db().table("players").select("name").eq("id", player_id).single().execute().data["name"]
        history = recent_match_totals([player_id], FORM_CHART_MATCHES).get(player_id, [])
        stat, shape = "average", "line"
        points = [{"label": _day(m["at"]) if m["at"] else "", "value": round(m["score"] / m["darts"] * 3, 1)}
                  for m in reversed(history)]
    elif kind == "ranking":
        shape = "bars"
        limit = min(max(limit, MIN_CHART_POINTS), RANKING_CHART_ROWS)
        if stat == "points":
            if not league_id:
                return {"error": "Ranking by points needs league_id."}
            table = get_league_standings(league_id)
            subject = table["league"]
            points = [{"label": r["player"], "value": r["points"]} for r in table["standings"][:limit]]
        else:
            if not stat:
                return {"error": "ranking needs a stat."}
            records = get_records(stat, league_id=league_id, limit=limit)
            if "error" in records:
                return records
            subject = _league_name(league_id) if league_id else None
            field = _RANKING_FIELD[stat]
            points = [{"label": r["player"], "value": r[field]} for r in records["records"]]
    elif kind == "practice":
        if not game:
            return {"error": "practice needs game."}
        series = practice_series(game, days)
        if "error" in series:
            return series
        stat, lower, points, shape = series["metric"], series["lower_is_better"], series["points"], "line"
        setup = series["setup"]
        unit = "%" if stat.endswith("Percent") else None
    else:
        return {"error": f"Unknown chart kind {kind!r}; use form, ranking, practice or head_to_head."}

    if len(points) < MIN_CHART_POINTS:
        return {"error": f"Only {len(points)} data points, too few for a chart; answer in text."}
    return {"kind": shape, "chart": kind, "stat": stat, "subject": subject, "unit": unit, "lower_is_better": lower,
            "points": points, **({"setup": setup} if setup else {})}


def get_player_tournaments(player_id: str) -> dict:
    """Every tournament the player played, newest first, with their placing (1-3 from the playoffs, or the league's
    recorded placement), wins and losses, tournament average, best match average, highest checkout and 180s."""
    player = db().table("players").select("id, name").eq("id", player_id).single().execute().data
    tournaments = _tournaments(player_id)
    if not tournaments:
        return {"player": player["name"], "tournaments": []}
    meta = {t["id"]: t for t in db().table("tournaments").select("id, starts_at, created_at, game_type, status")
            .in_("id", list(tournaments)).execute().data}
    matches = (db().table("matches").select(_MATCH_FIELDS).in_("tournament_id", list(tournaments))
               .eq("status", "completed").execute().data)
    # League rounds record a placement for every player; it fills in where the playoffs don't decide one.
    league_places = {r["tournament_id"]: r["placement"] for r in
                     db().table("league_tournament_results").select("tournament_id, placement").eq("player_id", player_id).execute().data}

    rows = []
    for tid, name in tournaments.items():
        in_t = [m for m in matches if m["tournament_id"] == tid]
        mine = [(m, s) for m in in_t for pid, _, _, s in _sides(m) if pid == player_id]
        score = sum(s["s"] or 0 for _, s in mine)
        darts = sum(s["d"] or 0 for _, s in mine)
        cricket = "cricket" in (meta[tid]["game_type"] or "").lower()
        rows.append({
            "tournament": name, "tournament_id": tid, "date": _date(meta[tid]), "status": meta[tid]["status"],
            "game": "cricket" if cricket else "x01",
            "placement": _podium(in_t).get(player_id) or league_places.get(tid),
            "wins": sum(m["winner_id"] == player_id for m, _ in mine),
            "losses": sum(bool(m["winner_id"]) and m["winner_id"] != player_id for m, _ in mine),
            **({} if cricket else {
                "average": round(score / darts * 3, 2) if darts else None,
                "best_match_average": max((round(float(s["a"]), 2) for _, s in mine if s["a"]), default=None),
                "highest_checkout": max((_checkout_value((c or {}).get("checkout")) for _, s in mine for c in s["c"] or []),
                                        default=None) or None,
                "180s": sum(s["o"] or 0 for _, s in mine),
            }),
        })
    rows.sort(key=lambda r: r["date"] or "", reverse=True)
    return {"player": player["name"], "tournaments": rows}


def _is_cricket(game_type: str | None) -> bool:
    return "cricket" in (game_type or "").lower()


def _preview(players: list[dict], histories: dict, legs_to_win: int, legs: tuple[int, int], game_type: str | None,
             status: str | None, winner_id: str | None = None) -> dict:
    """The win chance before (or during) a match from already-fetched histories, as PreMatchCard.jsx shows it:
    form ratings from player_strength, none for a player without an X01 match (the app gives them no entry).
    Each player gets win_chance and leg_win_chance as display strings, formatted as the card does ("63%", "<1%")."""
    predictable = status != "completed" and not _is_cricket(game_type)
    strengths = [player_strength(histories[p["id"]]) if predictable and histories.get(p["id"]) else None for p in players]
    result = {"players": [{**p, "form_rating": None if s is None else round(s, 1),
                           "matches_counted": len(histories.get(p["id"], [])) if predictable else None,
                           "win_chance": None, "leg_win_chance": None} for p, s in zip(players, strengths)],
              "legs_to_win": legs_to_win, "legs": list(legs), "note": None}
    if status == "completed":
        winner = next((p["name"] for p in players if p["id"] == winner_id), None)
        result["note"] = (f"The match is finished: {players[0]['name']} {legs[0]}:{legs[1]} {players[1]['name']}, "
                          f"{winner or 'no winner recorded'}{' won' if winner else ''}. There is no prediction for a finished match.")
    elif not predictable:
        result["note"] = "This is a Cricket match: the win-chance model is X01-only, so there is no probability."
    elif None in strengths:
        missing = " and ".join(p["name"] for p, s in zip(players, strengths) if s is None)
        result["note"] = f"No completed X01 matches on record for {missing}, so there is no win chance."
    else:
        match = match_win_probability(*strengths, legs_to_win=legs_to_win, legs_a=legs[0], legs_b=legs[1])
        leg = leg_win_probability(*strengths)
        for player, (m, l) in zip(result["players"], ((match, leg), (1 - match, 1 - leg))):
            player["win_chance"], player["leg_win_chance"] = format_chance(m), format_chance(l)
    return result


MAX_LEGS_TO_WIN = 25


def get_match_preview(match_id: str | None = None, player_id: str | None = None, opponent_id: str | None = None,
                      legs_to_win: int = 3) -> dict:
    """Win chance, form rating and head-to-head for a match (by id, using its current legs) or for two players.
    head_to_head counts wins and legs from the first player's side (players[0])."""
    status = winner_id = game_type = None
    legs = (0, 0)
    if match_id:
        m = (db().table("matches")
             .select("player1_id, player2_id, winner_id, status, player1_legs, player2_legs, legs_to_win, game_type,"
                     " player1:players!matches_player1_id_fkey(name), player2:players!matches_player2_id_fkey(name)")
             .eq("id", match_id).single().execute().data)
        if not (m["player1_id"] and m["player2_id"]):
            return {"error": "This match does not have both players yet, so there is nothing to preview."}
        players = [{"id": m[f"player{n}_id"], "name": (m[f"player{n}"] or {}).get("name")} for n in (1, 2)]
        status, winner_id, game_type = m["status"], m["winner_id"], m["game_type"]
        legs, legs_to_win = (m["player1_legs"] or 0, m["player2_legs"] or 0), m["legs_to_win"] or legs_to_win
    elif player_id and opponent_id:
        names = {p["id"]: p["name"] for p in db().table("players").select("id, name").in_("id", [player_id, opponent_id]).execute().data}
        if len(names) != 2:
            return {"error": "Unknown player id: use find_player to get both ids."}
        players = [{"id": i, "name": names[i]} for i in (player_id, opponent_id)]
    else:
        return {"error": "Give either a match_id or both player_id and opponent_id."}

    legs_to_win = min(max(legs_to_win, 1), MAX_LEGS_TO_WIN)  # the negative binomial sum runs legs_to_win times
    ids = [p["id"] for p in players]
    # Current form, like the pre-match card (no `before`); a finished or Cricket match needs no strengths.
    needs_strengths = status != "completed" and not _is_cricket(game_type)
    histories = recent_match_totals(ids) if needs_strengths else {}
    result = _preview(players, histories, legs_to_win, legs, game_type, status, winner_id)
    h2h = get_head_to_head(ids[0], ids[1])["opponents"]
    return {**result, "head_to_head": h2h[0] if h2h else {"matches": 0},
            "recent": {i: get_recent_matches(i, 5)["matches"] for i in ids}}


def _recap(matches: list[dict], strengths: dict[str, float]) -> dict:
    """Total 180s and the biggest upset of a round's completed matches, from rows shaped like _MATCH_FIELDS plus the
    match columns; `strengths` are as they were before the round (the app's TournamentSummary does the same)."""
    names = {pid: name for m in matches for pid, name, _, _ in _sides(m)}
    # The app sums result.playerNStats.oneEighties per player and match (TournamentSummary.jsx).
    one_eighties = sum(s["o"] or 0 for m in matches for _, _, _, s in _sides(m))
    upset = biggest_upset(matches, strengths)
    return {"total_180s": one_eighties,
            "biggest_upset": upset and {"winner": names[upset["winner_id"]], "loser": names[upset["loser_id"]],
                                        "score": upset["score"], "chance": format_chance(upset["chance"])}}


def get_round_recap(tournament_id: str) -> dict:
    """The facts for a short post about one tournament (round): its summary, total 180s, the biggest upset (its chance
    as a display string) and, for a round of the league's current season, the top 3 of the league table."""
    t = (db().table("tournaments").select("starts_at, created_at, league_id, season_id, game_type")
         .eq("id", tournament_id).single().execute().data)
    summary = get_tournament_summary(tournament_id)
    matches = (db().table("matches")
               .select(_MATCH_FIELDS + ", status, player1_legs, player2_legs, legs_to_win, completed_at")
               .eq("tournament_id", tournament_id).eq("status", "completed").execute().data)
    facts = {"total_180s": None, "biggest_upset": None}  # X01 numbers: nothing to say for a Cricket round
    if not _is_cricket(t["game_type"]):
        ids = list({pid for m in matches for pid in (m["player1_id"], m["player2_id"]) if pid})
        # Strengths as they were before the round's first result, like firstResultAt in the app's TournamentSummary;
        # starts_at / created_at only when nothing is completed yet.
        before = min((m["completed_at"] for m in matches if m["completed_at"]), key=_when, default=None) \
            or t["starts_at"] or t["created_at"]
        histories = recent_match_totals(ids, before=before) if ids else {}
        facts = _recap(matches, {i: player_strength(h) for i, h in histories.items() if h})
    # The table is the league's current season; a round from an archived season (season_id set) gets none.
    current = t["league_id"] and t["season_id"] is None
    standings = get_league_standings(t["league_id"])["standings"][:3] if current else None
    return {"summary": summary, **facts, "league_top3": standings}


def main() -> None:
    name = " ".join(sys.argv[1:]) or "Peter"
    candidates = find_player(name)
    print("candidates:", candidates)
    if candidates:
        print(json.dumps(get_player_stats(candidates[0]["id"]), indent=2, ensure_ascii=False))
