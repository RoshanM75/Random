"""Four-stage, specified-temperature cascade with a total condenser and reflux."""

from dataclasses import asdict, dataclass, replace
from math import exp

from .thermo import (
    ASSAY,
    MW,
    EnergyStream,
    MaterialStream,
    check,
    flash,
    normalized,
    rated,
)

BOUNDS = {
    "feed_th": (100, 400),
    "furnace_c": (320, 390),
    "pressure_bar": (1.1, 2.1),
    "reflux": (0.5, 4),
    "inlet_c": (25, 80),
    "condenser_c": (25, 70),
}
LAGS_S = (5.0, 12.0, 6.0, 10.0, 8.0, 6.0)


@dataclass(frozen=True)
class Settings:
    feed_th: float = 280
    furnace_c: float = 350
    pressure_bar: float = 1.5
    reflux: float = 1.6
    inlet_c: float = 45
    condenser_c: float = 40

    def __post_init__(self):
        for key, (lo, hi) in BOUNDS.items():
            if not lo <= getattr(self, key) <= hi:
                raise ValueError(f"{key} outside [{lo}, {hi}]")


def advance(state, target, dt_s):
    if not 0 <= dt_s <= 3600:
        raise ValueError("Invalid time step")
    return Settings(
        **{
            key: getattr(target, key)
            + (getattr(state, key) - getattr(target, key)) * exp(-dt_s / tau)
            for key, tau in zip(BOUNDS, LAGS_S)
        }
    )


def temperatures(s):
    # Synthetic top cooling response to reflux and finite vapor traffic.
    d = s.furnace_c - 355
    r = s.reflux - 2
    dp = s.pressure_bar - 1.5
    return [
        273.15 + x
        for x in (
            s.furnace_c,
            282 + 0.55 * d - 3 * r + 20 * dp,
            214 + 0.35 * d - 5 * r + 21 * dp,
            145 + 0.2 * d - 7 * r + 19 * dp,
        )
    ]


def feed(s):
    per_kg = [x / mw for x, mw in zip(ASSAY, MW)]
    return MaterialStream(
        "S-01",
        s.inlet_c + 273.15,
        1.0,
        s.feed_th * 1000 * sum(per_kg),
        normalized(per_kg),
    )


def cascade(s, splits=None):
    current = feed(s)
    liquids, vapors, fractions = [], [], []
    for i, t in enumerate(temperatures(s)):
        liquid, vapor = flash(
            current, t, s.pressure_bar, None if splits is None else splits[i]
        )
        liquids.append(replace(liquid, tag=f"S-0{8 - i}"))
        vapors.append(vapor)
        fractions.append(
            vapor.molar_flow_kmolh / current.molar_flow_kmolh
            if current.molar_flow_kmolh
            else 0.0
        )
        current = vapor
    return liquids, vapors, fractions


def solve(s, splits=None):
    crude = feed(s)
    p = s.pressure_bar
    pump_kw = (p - 1) * 100 * crude.mass_flow_kgh / (830 * 3600 * 0.78)
    pumped = replace(
        crude,
        tag="S-02",
        pressure_bar=p,
        temp_k=crude.temp_k + pump_kw * 3600 / (2.12 * crude.mass_flow_kgh),
    )
    liquids, vapors, fractions = cascade(s, splits)
    # Feed to the column is represented by its separate equilibrium phases.
    hot = [replace(liquids[0], tag="S-03L"), replace(vapors[0], tag="S-03V")]
    distillate = replace(
        vapors[-1], tag="S-04", temp_k=s.condenser_c + 273.15, vapor_fraction=0.0
    )
    reflux = replace(
        distillate, tag="S-11", molar_flow_kmolh=distillate.molar_flow_kmolh * s.reflux
    )
    overhead = replace(
        vapors[-1],
        tag="S-09",
        molar_flow_kmolh=distillate.molar_flow_kmolh * (1 + s.reflux),
    )
    condensed = replace(
        distillate, tag="S-10", molar_flow_kmolh=overhead.molar_flow_kmolh
    )
    products = [distillate, *reversed(liquids)]
    check([crude], [pumped], [EnergyStream("P-101", pump_kw)])
    units = [
        rated("P-101", [crude], [pumped]),
        rated("H-101", [pumped], hot),
        rated("C-101", [*hot, reflux], [*liquids, overhead]),
        rated("E-101", [overhead], [condensed]),
        rated("V-101", [condensed], [distillate, reflux]),
    ]
    q = [unit.energy[0] for unit in units]
    b = check([crude], products, q)
    return {
        "settings": asdict(s),
        "streams": [
            x.record()
            for x in [crude, pumped, *hot, *products, overhead, condensed, reflux]
        ],
        "products_th": [x.mass_flow_kgh / 1000 for x in products],
        "stages_k": temperatures(s),
        "fractions": fractions,
        "duties_kw": {x.tag: x.power_kw for x in q},
        "recovery": 1 - products[-1].mass_flow_kgh / crude.mass_flow_kgh,
        "mass_error_kgh": b.mass_error_kgh,
        "energy_error_kw": b.energy_error_kw,
    }
