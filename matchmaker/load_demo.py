"""Send simulated players to a running API and watch matches form.

    python -m matchmaker.load_demo --url http://127.0.0.1:8000 --rounds 10

Each round some players join, one tick runs, and every match formed gets rankings and a result.
The rankings are random, so what the bandit learns from this run means nothing.
"""

import argparse
import json
import random
import time
import uuid
from urllib.request import Request, urlopen

from matchmaker.bandit import RANKING_ITEMS
from matchmaker.sim import generate_players
from matchmaker.simulator import DISCONNECT_RATE


def call(url, method="GET", body=None):
    data = None if body is None else json.dumps(body).encode()
    request = Request(url, data=data, method=method, headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=10) as response:
        return json.load(response)


def play(url, match_id, rng):
    """Print the teams, send all 10 rankings and report the result."""
    match = call(f"{url}/matches/{match_id}")
    print(f"  match {match_id[:8]}")
    for name, team in zip("AB", match["teams"]):
        print(f"    team {name}: " + ", ".join(f"{role} {pid}" for role, pid in team.items()))

    players = [pid for team in match["teams"] for pid in team.values()]
    for player_id in players:
        ranking = rng.sample(RANKING_ITEMS, 2)
        body = {"player_id": player_id, "ranking": ranking}
        call(f"{url}/matches/{match_id}/feedback", "POST", body)

    result = {"status": "finished"}
    if rng.random() < DISCONNECT_RATE:
        result = {"status": "disconnected", "disconnected": [rng.choice(players)]}
    answer = call(f"{url}/matches/{match_id}/result", "POST", result)
    print(f"    {answer['status']}, bandit updated: {answer['updated']}")


def main(argv=None):
    parser = argparse.ArgumentParser(
        prog="python -m matchmaker.load_demo",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--rounds", type=int, default=10)
    parser.add_argument("--players", type=int, default=8, help="new players per round")
    parser.add_argument("--pause", type=float, default=1.0, help="seconds between rounds")
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args(argv)

    url = args.url.rstrip("/")
    rng = random.Random(args.seed)
    run = uuid.uuid4().hex[:4]  # so a second run does not reuse queued ids
    for number in range(1, args.rounds + 1):
        for player in generate_players(args.players, rng.getrandbits(64)):
            body = {
                "id": f"{run}-{number}-{player.id}",
                "mmr": player.mmr,
                "ping_ms": player.ping_ms,
                "comfort": player.comfort,
            }
            call(f"{url}/queue", "POST", body)

        report = call(f"{url}/tick", "POST")
        print(f"round {number}: {args.players} joined, {len(report['matches'])} match(es)")
        for match_id in report["matches"]:
            play(url, match_id, rng)
        time.sleep(args.pause)


if __name__ == "__main__":
    main()
