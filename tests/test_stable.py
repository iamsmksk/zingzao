"""Stable (envy-free) team split: MM-18 and MM-19, plus MM-01 and MM-07 for `stable_teams`.

MM-18  No two players of the same role would both prefer to swap teams. A player prefers the
       team that gives the smaller team MMR-sum gap, then the smaller team ping-sum gap.
MM-19  The team MMR-sum gap is at most the largest MMR difference between two players of the
       same role. This follows from MM-18: if team A is ahead by D > 0, some role has its
       stronger player on A, by d > 0; swapping that role leaves a gap of |D - 2d|, which is
       smaller than D whenever d < D. So a stable split has D <= d.
"""

import pytest
import support as s
from hypothesis import given, settings
from hypothesis import strategies as st

common = settings(deadline=None)


def stable(role_pairs):
    return s.load("stable").stable_teams(role_pairs)


def pairs_for(mmr=None, ping=None):
    """Role pairs for p00..p09; players not listed have MMR 1500 and 20 ms ping."""
    mmr, ping = mmr or {}, ping or {}
    records = [s.record(i, mmr=mmr.get(i, 1500), ping_ms=ping.get(i, 20.0)) for i in range(10)]
    return s.role_pairs_from(s.build(records))


def together(teams, first, second):
    """Whether players number `first` and `second` are on the same team."""
    wanted = {f"p{first:02d}", f"p{second:02d}"}
    return any(wanted <= {p.id for p in team.values()} for team in teams)


# ------------------------------------------------------------------ MM-01


@common
@given(records=s.stable_inputs())
def test_mm01_stable_teams_have_one_player_per_role(records):
    role_pairs = s.role_pairs_from(s.build(records))

    team_a, team_b = stable(role_pairs)

    assert set(team_a) == set(team_b) == set(s.ROLES)
    for role in s.ROLES:
        assert sorted((team_a[role].id, team_b[role].id)) == sorted(p.id for p in role_pairs[role])


# ------------------------------------------------------------------ MM-18


@common
@given(records=s.stable_inputs())
def test_mm18_no_same_role_pair_wants_to_swap(records):
    team_a, team_b = stable(s.role_pairs_from(s.build(records)))

    assert s.swap_envious_roles(team_a, team_b) == []


def test_mm18_two_strong_players_are_put_on_opposite_teams():
    teams = stable(pairs_for(mmr={0: 2000, 1: 1000, 2: 2000, 3: 1000}))

    assert not together(teams, 0, 2)
    assert s.team_gap(*teams, "mmr") == 0


def test_mm18_equal_mmr_is_decided_by_ping():
    teams = stable(pairs_for(ping={0: 10.0, 1: 30.0, 2: 10.0, 3: 30.0}))

    assert not together(teams, 0, 2)
    assert s.team_gap(*teams, "ping_ms") == 0


def test_mm18_mmr_comes_before_ping():
    """Putting p00 with p02 would even out ping, but leave the MMR gap at 200 instead of 0."""
    role_pairs = pairs_for(
        mmr={0: 1100, 1: 1000, 2: 1100, 3: 1000},
        ping={0: 10.0, 1: 30.0, 2: 30.0, 3: 10.0},
    )

    teams = stable(role_pairs)

    assert together(teams, 0, 3)
    assert s.team_gap(*teams, "mmr") == 0
    assert s.team_gap(*teams, "ping_ms") == 40


# ------------------------------------------------------------------ MM-19


@common
@given(records=s.stable_inputs())
def test_mm19_mmr_gap_is_bounded_by_the_largest_same_role_difference(records):
    role_pairs = s.role_pairs_from(s.build(records))
    bound = max(abs(a.mmr - b.mmr) for a, b in role_pairs.values())

    assert s.team_gap(*stable(role_pairs), "mmr") <= bound


@pytest.mark.parametrize("difference", [0, 500, 4000])
def test_mm19_the_bound_is_reached_when_only_one_role_differs(difference):
    teams = stable(pairs_for(mmr={0: 1500 + difference}))

    assert s.team_gap(*teams, "mmr") == difference


# ------------------------------------------------------------------ MM-07


@common
@given(records=s.stable_inputs(), data=st.data())
def test_mm07_stable_teams_ignore_input_order(records, data):
    role_pairs = s.role_pairs_from(s.build(records))
    reordered = {
        role: tuple(data.draw(st.permutations(role_pairs[role])))
        for role in data.draw(st.permutations(s.ROLES))
    }

    first = stable(role_pairs)
    second = stable(reordered)

    assert [{r: p.id for r, p in team.items()} for team in first] == [
        {r: p.id for r, p in team.items()} for team in second
    ]
