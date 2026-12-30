"""Reproducible, independent runs. No random time-row splitting or look-ahead."""

import json
from dataclasses import asdict
from random import Random

from .plant import BOUNDS, Settings, advance, cascade, feed, solve, temperatures
from .thermo import ratios


def schedule(seed, count):
    rng = Random(seed)
    for _ in range(count):
        yield Settings(**{k: rng.uniform(*v) for k, v in BOUNDS.items()})


def steady(seed, count):
    for s in schedule(seed, count):
        _, vapors, beta = cascade(s)
        upstream = [feed(s), *vapors[:-1]]
        yield {
            "settings": asdict(s),
            "beta": beta,
            "z": [x.mole_fractions for x in upstream],
            "k": [ratios(t, s.pressure_bar) for t in temperatures(s)],
        }


def dynamic(seed, count, dwell_s=55):
    """One-second samples. State at t depends only on commands before t."""
    if dwell_s <= 0:
        raise ValueError("Positive dwell required")
    targets = schedule(seed, count // dwell_s + 1)
    noise = Random(seed + 10000)
    s = Settings()
    lagged = solve(s)["recovery"]
    for t in range(count):
        if t % dwell_s == 0:
            target = next(targets)
        state = solve(s)
        lagged += 0.25 * (state["recovery"] - lagged)
        yield {
            "time_s": t,
            "command": asdict(target),
            "state": asdict(s),
            "products_th": state["products_th"],
            "recovery": state["recovery"],
            "sensor_recovery": min(1, max(0, lagged + noise.gauss(0, 0.002))),
            "sensor_temp_c": s.furnace_c + noise.gauss(0, 0.15),
            "sensor_pressure_bar": max(0, s.pressure_bar + noise.gauss(0, 0.003)),
        }
        s = advance(s, target, 1)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=("steady", "dynamic"), default="dynamic")
    parser.add_argument("--count", type=int, default=1200)
    args = parser.parse_args()
    for i, split in enumerate(("train", "calibrate", "test")):
        for row in (steady if args.mode == "steady" else dynamic)(81 + i, args.count):
            print(json.dumps(dict(split=split, **row)))
