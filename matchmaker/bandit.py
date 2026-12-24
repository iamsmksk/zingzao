"""Linear Thompson Sampling over cost-weight vectors (spec rules MM-09 to MM-15).

One linear model per arm predicts the fairness reward from the queue context. Each choice samples
every model and takes the arm with the highest sampled score. Updates are weighted by clipped
inverse propensity. All randomness comes from the bandit's own seeded generators.
"""

import math
from dataclasses import dataclass

import numpy as np

ARMS = (  # (skill parity, ping, role comfort)
    (1 / 3, 1 / 3, 1 / 3),
    (0.6, 0.2, 0.2),
    (0.2, 0.6, 0.2),
    (0.2, 0.2, 0.6),
)
CONTEXT_SIZE = 4
DEPTH_SCALE = 100  # queue depth that saturates the context
VARIANCE_SCALE = 250_000  # MMR variance that saturates the context
WAIT_SCALE = 300  # average wait in seconds that saturates the context
PROPENSITY_DRAWS = 1000
PROPENSITY_FLOOR = 0.01
MAX_CLOSED = 200  # closed match ids kept in the saved state (MM-23)
MAX_WEIGHT = 10  # default clip on the inverse propensity weight
RANKING_ITEMS = ("this match", "a fair match")


@dataclass
class Choice:
    arm: int
    weights: tuple  # (skill, ping, comfort)
    propensity: float


def context(features):
    """The bandit context x for the queue features of one tick, every value within 0 to 1."""
    scaled = (
        features.depth / DEPTH_SCALE,
        features.mmr_variance / VARIANCE_SCALE,
        features.average_wait / WAIT_SCALE,
    )
    return [1.0, *(float(min(max(value, 0), 1)) for value in scaled)]


def best_arm(scores):
    """Index of the highest score; the lowest index on a tie."""
    return int(np.argmax(scores))


def ips_weight(propensity, max_weight=MAX_WEIGHT):
    """Inverse propensity, never above `max_weight`."""
    if not 0 < propensity <= 1:  # NaN fails too
        raise ValueError("propensity must be above 0 and at most 1")
    return min(1 / propensity, max_weight)


def reward(rankings):
    """Plackett-Luce score of "this match" against "a fair match", or None with no valid ranking.

    A ranking is valid if it lists both items exactly once. Others are ignored.
    """
    this, fair = RANKING_ITEMS
    valid = [
        ranking
        for ranking in rankings.values()
        if isinstance(ranking, (list, tuple)) and list(ranking) in ([this, fair], [fair, this])
    ]
    if not valid:
        return None
    first_places = sum(ranking[0] == this for ranking in valid)
    return (first_places + 1) / (len(valid) + 2)


class Bandit:
    def __init__(self, seed, max_weight=MAX_WEIGHT):
        if not (math.isfinite(max_weight) and max_weight > 0):
            raise ValueError("max_weight must be a positive number")
        self.max_weight = max_weight
        self.seed = seed
        self.A = np.stack([np.eye(CONTEXT_SIZE) for _ in ARMS])
        self.b = np.zeros((len(ARMS), CONTEXT_SIZE))
        self._choice_rng = np.random.default_rng([seed, 0])
        # Drawn once, so asking for a propensity is repeatable and never changes later choices.
        self._draws = np.random.default_rng([seed, 1]).standard_normal(
            (PROPENSITY_DRAWS, len(ARMS))
        )
        self._pending = {}  # match id -> (x, arm, propensity)
        self._closed = {}  # the latest closed match ids, oldest first

    def to_state(self):
        """Everything needed to carry on later, as JSON-able values."""
        return {
            "seed": self.seed,
            "max_weight": self.max_weight,
            "A": self.A.tolist(),
            "b": self.b.tolist(),
            "choice_rng": self._choice_rng.bit_generator.state,
            "pending": {
                match_id: [x.tolist(), arm, propensity]
                for match_id, (x, arm, propensity) in self._pending.items()
            },
            "closed": list(self._closed),
        }

    @classmethod
    def from_state(cls, state):
        """Rebuild the bandit that `to_state` described."""
        bandit = cls(state["seed"], state["max_weight"])
        bandit.A = np.array(state["A"], dtype=float)
        bandit.b = np.array(state["b"], dtype=float)
        bandit._choice_rng.bit_generator.state = state["choice_rng"]
        bandit._pending = {
            match_id: (np.array(x, dtype=float), arm, propensity)
            for match_id, (x, arm, propensity) in state["pending"].items()
        }
        bandit._closed = dict.fromkeys(state["closed"])
        return bandit

    def _score_distribution(self, x):
        """Mean and standard deviation of each arm's sampled score x . theta.

        theta ~ N(A^-1 b, A^-1) at sampling scale 1, so the score is a normal number and can be
        sampled directly.
        """
        x = np.asarray(x, dtype=float)
        columns = np.broadcast_to(x[:, None], (len(ARMS), CONTEXT_SIZE, 1))
        solved = np.linalg.solve(self.A, columns)[..., 0]  # A^-1 x for each arm
        means = np.sum(solved * self.b, axis=1)
        return means, np.sqrt(np.maximum(solved @ x, 0))

    def choose(self, x):
        """Sample an arm for context `x` and estimate the probability of having picked it."""
        means, deviations = self._score_distribution(x)
        arm = best_arm(means + deviations * self._choice_rng.standard_normal(len(ARMS)))
        return Choice(arm, ARMS[arm], self.propensity(x, arm))

    def propensity(self, x, arm):
        """Share of the seeded draws in which `arm` wins, raised to the floor."""
        means, deviations = self._score_distribution(x)
        winners = np.argmax(means + deviations * self._draws, axis=1)
        return max(float(np.mean(winners == arm)), PROPENSITY_FLOOR)

    def _close(self, match_id):
        """Remember a closed match id. Only the last MAX_CLOSED are kept so the saved state stays
        small (MM-23); an older id is no longer pending, so a result for it still changes nothing."""
        self._closed[match_id] = None
        while len(self._closed) > MAX_CLOSED:
            del self._closed[next(iter(self._closed))]

    def register(self, match_id, x, arm, propensity):
        """Remember a match that is awaiting its result."""
        if match_id in self._pending or match_id in self._closed:
            raise ValueError("match id already registered")
        x = np.array(x, dtype=float)  # a copy, so the caller cannot change it later
        # Bounded contexts keep A well conditioned, so it stays positive definite.
        if x.shape != (CONTEXT_SIZE,) or not np.all((x >= 0) & (x <= 1)):
            raise ValueError("context must be 4 numbers from 0 to 1")
        if arm not in range(len(ARMS)):
            raise ValueError("unknown arm")
        if not 0 < propensity <= 1:
            raise ValueError("propensity must be above 0 and at most 1")
        self._pending[match_id] = (x, arm, propensity)

    def record(self, result):
        """Learn from a match result. True if A and b were updated.

        Unknown and already closed ids change nothing. A disconnect closes the match without an
        update. A result with no valid ranking leaves the match waiting.
        """
        match_id = result["match_id"]
        if match_id not in self._pending:
            return False
        if result["disconnected"]:
            del self._pending[match_id]
            self._close(match_id)
            return False
        value = reward(result["rankings"])
        if value is None:
            return False

        x, arm, propensity = self._pending.pop(match_id)
        self._close(match_id)
        weight = ips_weight(propensity, self.max_weight)
        self.A[arm] += weight * np.outer(x, x)
        self.b[arm] += weight * value * x
        return True
