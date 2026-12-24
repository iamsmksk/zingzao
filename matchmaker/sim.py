"""Seeded simulated players."""

import random

from matchmaker.core import PING_CAP, ROLES, Player

OVER_CAP_SHARE = 0.15


def generate_players(n, seed):
    """Return `n` players. The same seed always gives the same players.

    Ping is to the single server. About 15% of players are at or over the cap.
    """
    rng = random.Random(seed)
    players = []
    for i in range(n):
        if rng.random() < OVER_CAP_SHARE:
            ping = rng.uniform(PING_CAP, 150)
        else:
            ping = rng.uniform(5, PING_CAP - 1)
        players.append(
            Player(
                id=f"sim-{i:04d}",
                mmr=max(0, round(rng.gauss(1500, 300))),
                ping_ms=round(ping, 1),
                comfort={role: round(rng.random(), 2) for role in ROLES},
                queued_at=round(rng.uniform(0, 300), 1),
            )
        )
    return players
