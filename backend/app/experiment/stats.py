"""The mean of a few people's answers with a 95% interval, found by drawing the same people again and again.

Pure and always the same for the same answers, so anyone can repeat it."""

from collections.abc import Sequence

import numpy as np

_DRAWS, _SEED = 2000, 20261222


def mean_with_interval(values: Sequence[float]) -> tuple[float, float, float]:
    """The mean, and the lower and upper end of the interval."""
    each, chance = np.asarray(values, dtype=float), np.random.default_rng(_SEED)
    means = [each[chance.integers(0, len(each), len(each))].mean() for _ in range(_DRAWS)]
    low, high = np.percentile(means, [2.5, 97.5])
    return float(each.mean()), float(low), float(high)
