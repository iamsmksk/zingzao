"""Bandit demo on SYNTHETIC rewards: python -m matchmaker.bandit_demo --seed 7

One arm is secretly best: players in its matches are more likely to rank "this match" first. This
is planted by the demo to show that the bandit can find it. It says nothing about which weights
are fairest for real players. The fixed-weights baseline always plays arm 0.
"""

import argparse
from collections import Counter
from functools import partial
from statistics import fmean

from matchmaker.bandit import ARMS, RANKING_ITEMS, Bandit, reward
from matchmaker.simulator import Simulator

SECRET_ARM = 2
BEST_CHANCE = 0.7  # chance that a player ranks "this match" first under the secret arm
OTHER_CHANCE = 0.4  # and under any other arm
ARRIVALS_PER_TICK = 12  # about one match per tick
TICK_SECONDS = 5.0


def planted_outcome(match, match_id, rng, disconnect_rate, secret=SECRET_ARM):
    """A result in which only the arm behind the match decides how players rank it."""
    arm = 0 if match.arm is None else match.arm  # without a bandit the weights are arm 0's
    chance = BEST_CHANCE if arm == secret else OTHER_CHANCE
    this, fair = RANKING_ITEMS
    players = [p.id for p in match.slots.values()]
    rankings = {
        player_id: [this, fair] if rng.random() < chance else [fair, this] for player_id in players
    }
    disconnected = [rng.choice(players)] if rng.random() < disconnect_rate else []
    return {"match_id": match_id, "rankings": rankings, "disconnected": disconnected}


def run(seed, ticks, bandit=None, secret=SECRET_ARM):
    """The TickReports of one simulated run."""
    sim = Simulator(
        seed,
        ARRIVALS_PER_TICK,
        TICK_SECONDS,
        bandit=bandit,
        outcome=partial(planted_outcome, secret=secret),
    )
    return [sim.tick() for _ in range(ticks)]


def mean_reward(reports):
    values = [reward(result["rankings"]) for report in reports for result in report.results]
    return f"{fmean(values):.3f}" if values else "n/a"


def table(seed, ticks, block, secret=SECRET_ARM):
    """Lines comparing the bandit's arm choice share with the fixed baseline, block by block."""
    learned = run(seed, ticks, Bandit(seed), secret)
    fixed = run(seed, ticks, None, secret)

    names = [f"arm {arm}{'*' if arm == secret else ''}" for arm in range(len(ARMS))]
    lines = [
        f"{'':<11}{'bandit: share of ticks per arm':<32}{'share on best arm':<28}avg reward",
        f"{'ticks':<11}"
        + "".join(f"{name:>7} " for name in names)
        + f"{'bandit':<21}{'fixed':>5}  {'bandit':>6} {'fixed':>6}",
    ]
    for start in range(0, ticks, block):
        part = learned[start : start + block]
        counts = Counter(report.arm for report in part)
        shares = [counts[arm] / len(part) for arm in range(len(ARMS))]
        bar = "#" * round(20 * shares[secret])
        lines.append(
            f"{f'{start + 1}-{start + len(part)}':<11}"
            + "".join(f"{share:>7.0%} " for share in shares)
            + f"{bar:<21}{float(secret == 0):>5.0%}  "
            + f"{mean_reward(part):>6} {mean_reward(fixed[start : start + block]):>6}"
        )
    return lines


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m matchmaker.bandit_demo", description=__doc__)
    parser.add_argument("--seed", type=int, default=7, help="0 or higher")
    parser.add_argument("--ticks", type=int, default=500)
    parser.add_argument("--block", type=int, default=50, help="ticks per table row")
    args = parser.parse_args(argv)

    print(f"SYNTHETIC rewards, seed {args.seed}. Arm {SECRET_ARM} (*) is secretly best.")
    print("The fixed baseline always plays arm 0. Weights are (skill, ping, comfort):")
    for arm, weights in enumerate(ARMS):
        print(f"  arm {arm}: " + ", ".join(f"{w:.2f}" for w in weights))
    print()
    print("\n".join(table(args.seed, args.ticks, args.block)))


if __name__ == "__main__":
    main()
