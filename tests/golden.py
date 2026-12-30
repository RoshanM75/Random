"""Run from the root with python -m tests.golden after model changes."""

import json
from dataclasses import asdict
from pathlib import Path

from backend.inference import infer
from backend.plant import Settings, solve

cases = []
for s in [
    Settings(),
    Settings(400, 390, 1.1, 4, 25, 70),
    Settings(100, 320, 2.1, 0.5, 80, 25),
    Settings(256, 357, 1.46, 2.3),
]:
    row = {"settings": asdict(s)}
    for engine in ("physics", "pytorch", "tensorflow"):
        d = solve(s) if engine == "physics" else infer(s, engine)
        row[engine] = {
            k: d[k] for k in ("fractions", "products_th", "duties_kw", "recovery")
        }
    cases.append(row)
Path("tests/golden.json").write_text(json.dumps(cases, indent=2) + "\n")
