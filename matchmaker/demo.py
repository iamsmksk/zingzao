"""Demo: python -m matchmaker.demo"""

from matchmaker.core import ROLES, NoMatch, is_eligible, make_match
from matchmaker.sim import generate_players
from matchmaker.stable import stable_teams

SEED = 7


def show_queue(players):
    print(f"{'id':<9} {'mmr':>5} {'ping':>6}  " + " ".join(f"{role:>7}" for role in ROLES))
    for p in players:
        comfort = " ".join(f"{p.comfort[role]:>7.2f}" for role in ROLES)
        note = "" if is_eligible(p) else "  over ping cap"
        print(f"{p.id:<9} {p.mmr:>5} {p.ping_ms:>6.1f}  {comfort}{note}")


def show_result(result):
    if isinstance(result, NoMatch):
        print(f"no match yet ({result.reason}); everyone stays in the queue")
        return
    # The match says who plays which role; the stable split decides the sides.
    role_pairs = {role: (result.slots[(0, role)], result.slots[(1, role)]) for role in ROLES}
    cost_of = {p.id: result.costs[key] for key, p in result.slots.items()}
    averages = []
    for name, team in zip("AB", stable_teams(role_pairs)):
        averages.append(sum(p.mmr for p in team.values()) / len(team))
        print(f"Team {name}  average mmr {averages[-1]:.1f}")
        for role in ROLES:
            p = team[role]
            cost = cost_of[p.id]
            print(f"  {role:<8} {p.id}  mmr {p.mmr}  ping {p.ping_ms:.1f}  cost {cost:.3f}")
    print(f"average mmr gap {abs(averages[0] - averages[1]):.1f}")
    print(f"total cost {sum(result.costs.values()):.3f}")


def main():
    queue = generate_players(16, SEED)
    print(f"Queue of {len(queue)} (seed {SEED}); columns after ping are role comfort")
    show_queue(queue)
    print()
    show_result(make_match(queue))

    short = [p for p in queue if is_eligible(p)][:9]
    print(f"\nQueue of {len(short)}:")
    show_result(make_match(short))


if __name__ == "__main__":
    main()
