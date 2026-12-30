"""Train the same physics-informed architecture in two independent frameworks."""

import json
import os

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
os.environ.setdefault("TF_NUM_INTRAOP_THREADS", "2")
os.environ.setdefault("TF_NUM_INTEROP_THREADS", "1")
import numpy as np

from .data import schedule, steady
from .inference import MODEL, features, predict
from .plant import Settings, solve

CENTER = [0.92, 0.89, 0.73, 0.5]
STEPS = 2400
SEED = 81


def dataset(n):
    rows = list(steady(SEED, n))
    return tuple(
        np.array(arr, dtype=np.float32)
        for arr in (
            [features(Settings(**r["settings"])) for r in rows],
            [r["beta"] for r in rows],
            [r["z"] for r in rows],
            [r["k"] for r in rows],
        )
    )


def loss(y, p, z, k, mean, reduce):
    # beta(1-beta)*Rachford-Rice, well behaved at both phase limits.
    b = p[:, :, None]
    residual = reduce(z * (b * k / ((1 - b) + b * k)), 2) - p
    return 25 * mean((p - y) ** 2 + 0.3 * residual**2)


def pytorch(data):
    import torch
    from torch import nn

    torch.set_num_threads(2)
    torch.manual_seed(SEED)
    x, y, z, k = map(torch.tensor, data)
    model = nn.Sequential(
        nn.Linear(3, 24), nn.Tanh(), nn.Linear(24, 24), nn.Tanh(), nn.Linear(24, 4)
    )
    opt = torch.optim.Adam(model.parameters(), lr=0.007)
    center = torch.tensor(CENTER)
    for step in range(STEPS):
        if step == 1500:
            opt.param_groups[0]["lr"] = 0.001
        opt.zero_grad()
        p = center + 0.2 * model(x)
        # Allow the supervised loss to pull out-of-range predictions back.
        l = loss(y, p.clamp(0, 1), z, k, torch.mean, torch.sum) + ((p - y) ** 2).mean()
        l.backward()
        opt.step()
    return [
        [l.weight.tolist(), l.bias.tolist()] for l in model if isinstance(l, nn.Linear)
    ]


def tensorflow(data):
    import tensorflow as tf

    tf.keras.utils.set_random_seed(SEED)
    x, y, z, k = map(tf.constant, data)
    dense = tf.keras.layers.Dense
    model = tf.keras.Sequential(
        [
            tf.keras.Input((3,)),
            dense(24, activation="tanh"),
            dense(24, activation="tanh"),
            dense(4),
        ]
    )
    opt = tf.keras.optimizers.Adam(0.007)

    @tf.function
    def step():
        with tf.GradientTape() as tape:
            p = tf.constant(CENTER) + 0.2 * model(x)
            objective = loss(
                y, tf.clip_by_value(p, 0.0, 1.0), z, k, tf.reduce_mean, tf.reduce_sum
            ) + tf.reduce_mean((p - y) ** 2)
        opt.apply_gradients(
            zip(
                tape.gradient(objective, model.trainable_variables),
                model.trainable_variables,
            )
        )

    for i in range(STEPS):
        if i == 1500:
            opt.learning_rate.assign(0.001)
        step()
    return [
        [w.T.tolist(), b.tolist()] for w, b in [l.get_weights() for l in model.layers]
    ]


def errors(net, seed, n=500):
    return np.array(
        [
            abs(solve(s)["recovery"] - solve(s, predict(s, net))["recovery"])
            for s in schedule(seed, n)
        ]
    )


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("engine", choices=("pytorch", "tensorflow"))
    args = parser.parse_args()
    n = 2048
    layers = (pytorch if args.engine == "pytorch" else tensorflow)(dataset(n))
    net = {"layers": layers, "train_count": n, "test_count": 500}
    calibration = errors(net, SEED + 1)
    test = errors(net, SEED + 2)
    net.update(
        mae=float(test.mean()),
        q95=float(np.quantile(calibration, 0.95, method="higher")),
        worst=float(test.max()),
    )
    print(args.engine, {k: v for k, v in net.items() if k != "layers"})
    result = json.loads(MODEL.read_text()) if MODEL.exists() else {}
    result[args.engine] = net
    MODEL.write_text(json.dumps(result, separators=(",", ":")) + "\n")
