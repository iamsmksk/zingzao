"""Tick-based queue simulator: python -m matchmaker.simulator --seed 7 --ticks 100

Each tick, new players arrive, the queue features are measured and the matcher forms every match
it can. Players it cannot match stay queued. All randomness comes from the seed.
"""

import argparse
import math
import random
from dataclasses import dataclass, replace
from statistics import fmean, pvariance

from matchmaker.bandit import RANKING_ITEMS, context
from matchmaker.core import DEFAULT_WEIGHTS, ROLES, NoMatch, is_eligible, make_match
from matchmaker.sim import generate_players

DISCONNECT_RATE = 0.05  # share of games with a disconnect
FAIR_MATCH_STRENGTH = 0.5
GAP_SCALE = 100  # team average MMR gap that divides the strength of "this match" by e


@dataclass
class Features:
    depth: int
    mmr_variance: float  # population variance, 0 below 2 players
    average_wait: float  # seconds, 0 for an empty queue


@dataclass
class TickReport:
    now: float
    arrived: list  # of Player
    features: Features
    matches: list  # of core.Match
    results: list  # of dict, results[i] belongs to matches[i]
    arm: int | None = None  # the bandit's choice for this tick, None without a bandit
    propensity: float | None = None


def queue_features(players, now):
    """Features of the whole queue, players over the ping cap included."""
    mmrs = [p.mmr for p in players]
    return Features(
        depth=len(players),
        mmr_variance=float(pvariance(mmrs)) if len(mmrs) > 1 else 0.0,
        average_wait=fmean(now - p.queued_at for p in players) if players else 0.0,
    )


def mmr_gap(match):
    """Absolute difference between the two teams' average MMR."""
    first, second = (fmean(match.slots[(team, role)].mmr for role in ROLES) for team in (0, 1))
    return abs(first - second)


def plackett_luce(strengths, rng):
    """Order the items: each next place goes to a remaining item in proportion to its strength."""
    remaining = dict(strengths)
    ranking = []
    while remaining:
        item = rng.choices(list(remaining), weights=list(remaining.values()))[0]
        del remaining[item]
        ranking.append(item)
    return ranking


def simulate_outcome(match, match_id, rng, disconnect_rate=DISCONNECT_RATE):
    """Return the JSON-able result a client would send for `match`.

    A player likes "this match" less the larger the team MMR gap and their own assignment cost.
    All 10 players rank, also when someone disconnected.
    """
    gap = mmr_gap(match)
    rankings = {}
    for slot, player in match.slots.items():
        strengths = (math.exp(-(gap / GAP_SCALE + match.costs[slot])), FAIR_MATCH_STRENGTH)
        rankings[player.id] = plackett_luce(dict(zip(RANKING_ITEMS, strengths)), rng)

    disconnected = []
    if rng.random() < disconnect_rate:
        disconnected.append(rng.choice([p.id for p in match.slots.values()]))
    return {"match_id": match_id, "rankings": rankings, "disconnected": disconnected}


class Simulator:
    def __init__(
        self,
        seed,
        arrivals_per_tick,
        tick_seconds,
        disconnect_rate=DISCONNECT_RATE,
        bandit=None,
        outcome=simulate_outcome,
    ):
        """`bandit` picks the cost weights each tick; without one the default weights are used.

        `outcome` makes each match's result and takes the arguments of `simulate_outcome`.
        """
        self.bandit = bandit
        self._outcome = outcome
        self.now = 0.0
        self.arrivals_per_tick = arrivals_per_tick
        self.tick_seconds = tick_seconds
        self.disconnect_rate = disconnect_rate
        # Separate streams, so the number of results drawn never changes who arrives.
        self._arrival_rng = random.Random(f"{seed}-arrivals")
        self._outcome_rng = random.Random(f"{seed}-outcomes")
        self._queue = {}  # id -> Player
        self._used_ids = set()
        self._next_number = 0
        self._matches_made = 0

    @property
    def queue(self):
        """The players waiting, as a new list."""
        return list(self._queue.values())

    def add(self, players):
        """Queue these players as given. Raises ValueError if an id is already queued."""
        players = list(players)
        new = {p.id: p for p in players}
        if len(new) != len(players) or new.keys() & self._queue.keys():
            raise ValueError("duplicate player id")
        self._queue.update(new)
        self._used_ids.update(new)

    def leave(self, player_id):
        """Remove a player from the queue; an id that is not queued is ignored."""
        self._queue.pop(player_id, None)

    def _new_id(self):
        while True:
            player_id = f"q-{self._next_number:06d}"
            self._next_number += 1
            if player_id not in self._used_ids:
                return player_id

    def _arrivals(self):
        drawn = generate_players(self.arrivals_per_tick, self._arrival_rng.getrandbits(64))
        return [replace(p, id=self._new_id(), queued_at=self.now) for p in drawn]

    def tick(self):
        self.now += self.tick_seconds
        arrived = self._arrivals()
        self.add(arrived)
        features = queue_features(self.queue, self.now)

        # One choice per tick, made before matching, even if no match follows.
        x = choice = None
        weights = DEFAULT_WEIGHTS
        if self.bandit is not None:
            x = context(features)
            choice = self.bandit.choose(x)
            weights = choice.weights

        matches, results = [], []
        while True:
            match = make_match(self.queue, weights, {})
            if isinstance(match, NoMatch):
                break
            for player in match.slots.values():
                del self._queue[player.id]
            self._matches_made += 1
            match.id = f"m{self._matches_made}"
            if choice is not None:
                match.context, match.arm = list(x), choice.arm
                match.propensity = choice.propensity
                self.bandit.register(match.id, x, choice.arm, choice.propensity)
            result = self._outcome(match, match.id, self._outcome_rng, self.disconnect_rate)
            if choice is not None:
                self.bandit.record(result)
            matches.append(match)
            results.append(result)

        report = TickReport(self.now, arrived, features, matches, results)
        if choice is not None:
            report.arm, report.propensity = choice.arm, choice.propensity
        return report


def summarize(seed, ticks, arrivals_per_tick, tick_seconds):
    """Run the simulator and return the summary as (label, value) rows."""
    sim = Simulator(seed, arrivals_per_tick, tick_seconds)
    waits, gaps = [], []
    violations = disconnected_games = 0
    for _ in range(ticks):
        report = sim.tick()
        for match, result in zip(report.matches, report.results):
            players = match.slots.values()
            waits.extend(report.now - p.queued_at for p in players)
            gaps.append(mmr_gap(match))
            violations += sum(not is_eligible(p) for p in players)
            disconnected_games += bool(result["disconnected"])

    left = queue_features(sim.queue, sim.now)

    def mean(values):
        return f"{fmean(values):.1f}" if values else "n/a"

    return [
        ("matches made", str(len(gaps))),
        ("average wait of matched players (s)", mean(waits)),
        ("average team MMR gap", mean(gaps)),
        ("ping cap violations", str(violations)),
        ("games with a disconnect", str(disconnected_games)),
        ("players still queued", str(left.depth)),
        ("average wait of queued players (s)", f"{left.average_wait:.1f}"),
    ]


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m matchmaker.simulator", description=__doc__)
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--ticks", type=int, default=100)
    parser.add_argument("--arrivals", type=int, default=6, help="new players per tick")
    parser.add_argument("--tick-seconds", type=float, default=5.0)
    args = parser.parse_args(argv)

    print(
        f"seed {args.seed}, {args.ticks} ticks of {args.tick_seconds:g} s, "
        f"{args.arrivals} arrivals per tick"
    )
    for label, value in summarize(args.seed, args.ticks, args.arrivals, args.tick_seconds):
        print(f"{label:<36} {value:>8}")


if __name__ == "__main__":
    main()
