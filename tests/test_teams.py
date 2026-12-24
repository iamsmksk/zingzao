"""Team split rules: MM-05, MM-06, MM-07."""

import support as s
from hypothesis import given, settings
from hypothesis import strategies as st

common = settings(deadline=None)


def split(role_pairs, affinity):
    return s.load("teams").split_teams(role_pairs, affinity)


def ids(team):
    return {role: player.id for role, player in team.items()}


def team_sets(*numbers):
    return frozenset(frozenset(f"p{i:02d}" for i in team) for team in numbers)


@common
@given(inputs=s.split_inputs())
def test_mm05_envy_free(inputs):
    records, affinity = inputs
    role_pairs = s.role_pairs_from(s.build(records))

    team_a, team_b = split(role_pairs, affinity)

    assert set(team_a) == set(team_b) == set(s.ROLES)
    for role in s.ROLES:
        assert {team_a[role].id, team_b[role].id} == {p.id for p in role_pairs[role]}
    assert s.envious_roles(team_a, team_b, affinity) == []


def test_mm05_and_mm06_a_balanced_but_envious_split_is_rejected():
    """p00 and p03 like each other, as do p01 and p02.

    Pairing p00 with p02 balances MMR exactly, but both tops would then gain by swapping.
    """
    mmr = {0: 1000, 1: 1200, 2: 1200, 3: 1000}
    players = s.build([s.record(i, mmr=mmr.get(i, 1000)) for i in range(10)])
    role_pairs = s.role_pairs_from(players)
    affinity = {frozenset(("p00", "p03")): 1.0, frozenset(("p01", "p02")): 1.0}
    bad_a = {role: pair[0] for role, pair in role_pairs.items()}
    bad_b = {role: pair[1] for role, pair in role_pairs.items()}

    team_a, team_b = split(role_pairs, affinity)

    assert s.envious_roles(bad_a, bad_b, affinity) == ["top", "jungle"]
    assert s.envious_roles(team_a, team_b, affinity) == []
    assert s.unordered(team_a, team_b) == team_sets((0, 3, 4, 6, 8), (1, 2, 5, 7, 9))


@common
@given(inputs=s.split_inputs())
def test_mm06_best_split(inputs):
    records, affinity = inputs
    role_pairs = s.role_pairs_from(s.build(records))

    team_a, team_b = split(role_pairs, affinity)

    assert s.unordered(team_a, team_b) == s.best_split(role_pairs, affinity)


def test_mm06_equal_affinity_goes_to_the_smallest_mmr_gap():
    mmr = {0: 1000, 1: 1200, 2: 1000, 3: 1200}
    players = s.build([s.record(i, mmr=mmr.get(i, 1000)) for i in range(10)])

    team_a, team_b = split(s.role_pairs_from(players), {})

    assert s.unordered(team_a, team_b) == team_sets((0, 3, 4, 6, 8), (1, 2, 5, 7, 9))


def test_mm06_full_tie_goes_to_the_lowest_sorted_ids():
    players = s.build([s.record(i) for i in range(10)])

    team_a, team_b = split(s.role_pairs_from(players), {})

    assert s.unordered(team_a, team_b) == team_sets((0, 2, 4, 6, 8), (1, 3, 5, 7, 9))


@common
@given(inputs=s.split_inputs(), data=st.data())
def test_mm07_split_ignores_input_order(inputs, data):
    records, affinity = inputs
    role_pairs = s.role_pairs_from(s.build(records))
    reordered = {
        role: tuple(data.draw(st.permutations(role_pairs[role])))
        for role in data.draw(st.permutations(s.ROLES))
    }

    first = split(role_pairs, affinity)
    second = split(reordered, affinity)

    assert [ids(team) for team in first] == [ids(team) for team in second]
