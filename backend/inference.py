"""Framework-neutral dense inference for the two exported networks."""

import json
from functools import lru_cache
from math import tanh
from pathlib import Path

from .plant import solve
from .thermo import dot

MODEL = Path(__file__).resolve().parents[1] / "src" / "model" / "weights.json"


def features(s):
    return [
        (s.furnace_c - 355) / 35,
        (s.pressure_bar - 1.6) / 0.5,
        (s.reflux - 2.25) / 1.75,
    ]


def predict(s, net):
    a = features(s)
    for i, (weights, bias) in enumerate(net["layers"]):
        a = [dot(row, a) + b for row, b in zip(weights, bias)]
        if i < len(net["layers"]) - 1:
            a = [tanh(v) for v in a]
    return [min(1, max(0, c + 0.2 * v)) for c, v in zip([0.92, 0.89, 0.73, 0.5], a)]


@lru_cache
def models():
    return json.loads(MODEL.read_text())


def infer(s, engine):
    net = models()[engine]
    return solve(s, predict(s, net))
