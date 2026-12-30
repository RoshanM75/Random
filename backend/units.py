"""Composable reduced-order operations on the five synthetic petroleum cuts.

All duties in kW are positive into the process. Components in the reaction
models are pseudo-cuts, so only total mass, not moles, is conserved there.
"""

from dataclasses import dataclass, replace
from math import exp

from .thermo import CP, MW, Balance, R, check, dot, flash, normalized, rated
from .thermo import EnergyStream as Energy
from .thermo import MaterialStream as Material

COLUMNS = ("cdu", "vdu", "distillation")
CONTACTORS = ("absorber", "stripper")
FLASHES = ("flash", "knockout")
HEAT = ("furnace", "air_cooler", "condenser", "reboiler")
LIQUID = ("centrifugal_pump", "reciprocating_pump")
GAS = ("compressor", "expander")
# Synthetic first-order reclassification from one cut to another.
# source index, destination, reference k (1/s), internal heat release (kJ/kg)
KINETICS = {
    "cstr": (2, 1, 0.010, 35.0),
    "pfr": (2, 1, 0.010, 35.0),
    "fcc_riser": (3, 0, 0.052, -85.0),
    "regenerator": (4, 3, 0.014, 125.0),
    "hydrotreater": (3, 2, 0.008, 65.0),
    "hydrocracker": (4, 2, 0.016, 45.0),
    "reformer": (1, 0, 0.021, -55.0),
}
KINDS = (
    *COLUMNS,
    *CONTACTORS,
    *FLASHES,
    *KINETICS,
    *HEAT,
    "shell_tube",
    *LIQUID,
    *GAS,
    "valve",
    "mixer",
    "splitter",
)


@dataclass(frozen=True)
class Spec:
    temp_k: float | None = None  # prescribed outlet or stage temperature
    pressure_bar: float | None = None
    stages_k: tuple[float, ...] = ()  # ordered hot to cold
    fraction: float = 0.5  # split fraction or exchanger effectiveness
    efficiency: float = 0.78
    residence_s: float = 30.0

    def __post_init__(self):
        if (
            not 0 < self.efficiency <= 1
            or not 0 <= self.fraction <= 1
            or not 0 <= self.residence_s <= 1e6
            or len(self.stages_k) > 64
            or any(not 150 <= t <= 2000 for t in self.stages_k)
            or self.temp_k is not None
            and not 150 <= self.temp_k <= 2000
            or self.pressure_bar is not None
            and not 0 < self.pressure_bar <= 1e4
        ):
            raise ValueError("Invalid equipment specification")


def mixed(ins, pressure):
    flow = tuple(sum(s.flows[i] for s in ins) for i in range(len(MW)))
    return Material("blend", ins[0].temp_k, pressure, sum(flow), normalized(flow))


def ph(s, pressure, power):
    """Adiabatic PH flash by bisection. Return separated phases."""
    lo, hi = 150.0, 2000.0
    for _ in range(75):
        mid = (lo + hi) / 2
        outs = flash(s, mid, pressure)
        if sum(o.power_kw for o in outs) < power:
            lo = mid
        else:
            hi = mid
    if abs(sum(o.power_kw for o in outs) - power) > 1e-6:
        raise ValueError("PH flash out of range or unresolved phase transition")
    return outs


def operate(kind: str, ins: list[Material], spec: Spec = Spec()) -> Balance:
    """Validate inputs and close the component, mass and energy balances."""
    if kind not in KINDS or not ins or not sum(x.molar_flow_kmolh for x in ins) > 0:
        raise ValueError("Unknown operation or empty feed")
    if kind in CONTACTORS or kind == "shell_tube":
        if len(ins) != 2:
            raise ValueError("Two inlets required")
    elif kind != "mixer" and len(ins) != 1:
        raise ValueError("One inlet required")
    s = ins[0]
    minimum = min(v.pressure_bar for v in ins)
    p = spec.pressure_bar if spec.pressure_bar is not None else minimum
    t = spec.temp_k if spec.temp_k is not None else s.temp_k
    if p > minimum and kind not in (*GAS, *LIQUID):
        raise ValueError("Compression requires a pump or compressor")

    if kind == "splitter":
        outs = [
            replace(s, tag=tag, molar_flow_kmolh=s.molar_flow_kmolh * a)
            for a, tag in ((spec.fraction, "A"), (1 - spec.fraction, "B"))
        ]
        return check(ins, outs, [])
    if kind in ("valve", "mixer"):
        if kind == "valve" and p >= minimum:
            raise ValueError("Pressure drop required")
        return check(ins, ph(mixed(ins, p), p, sum(x.power_kw for x in ins)), [])
    if kind in FLASHES + CONTACTORS:
        if kind in CONTACTORS and sorted(x.vapor_fraction for x in ins) != [0.0, 1.0]:
            raise ValueError("One gas and one liquid required")
        # A contactor is a single equilibrium stage. Chain for more stages.
        return rated(kind, ins, flash(mixed(ins, p), t, p))
    if kind in COLUMNS:
        if (
            not spec.stages_k
            or any(a <= b for a, b in zip(spec.stages_k, spec.stages_k[1:]))
            or kind == "vdu"
            and p >= 1
        ):
            raise ValueError("Specify decreasing stage temperatures and vacuum for VDU")
        vapor = s
        liquids = []
        for i, stage in enumerate(spec.stages_k):
            liquid, vapor = flash(vapor, stage, p)
            liquids.append(replace(liquid, tag=f"draw-{i + 1}"))
        return rated(kind, ins, [*liquids, replace(vapor, tag="overhead")])
    if kind in HEAT:
        if spec.temp_k is None:
            raise ValueError("Outlet temperature required")
        outs = flash(s, t, p)
        duty = rated(kind, ins, outs)
        if (kind in ("furnace", "reboiler") and duty.energy[0].power_kw < -1e-8) or (
            kind in ("air_cooler", "condenser") and duty.energy[0].power_kw > 1e-8
        ):
            raise ValueError("Wrong heat flow direction")
        return duty
    if kind == "shell_tube":
        # Counterflow effectiveness method, no change of phase or pressure.
        hot, cold = ins
        if hot.temp_k < cold.temp_k or any(
            x.molar_flow_kmolh <= 0 or x.vapor_fraction not in (0.0, 1.0) for x in ins
        ):
            raise ValueError("Supply hot then cold single-phase streams")
        ch, cc = [x.molar_flow_kmolh * dot(x.mole_fractions, CP) / 3600 for x in ins]
        q = spec.fraction * min(ch, cc) * (hot.temp_k - cold.temp_k)
        return check(
            ins,
            [
                replace(hot, tag="hot", temp_k=hot.temp_k - q / ch),
                replace(cold, tag="cold", temp_k=cold.temp_k + q / cc),
            ],
            [],
        )
    if kind in LIQUID:
        if s.vapor_fraction or p <= minimum:
            raise ValueError("Liquid and pressure increase required")
        work = (p - minimum) * 100 * s.mass_flow_kgh / (830 * 3600 * spec.efficiency)
        out = replace(
            s,
            tag="out",
            pressure_bar=p,
            temp_k=s.temp_k + work * 3600 / (2.12 * s.mass_flow_kgh),
        )
        return check(ins, [out], [Energy(kind, work)])
    if kind in GAS:
        if (
            s.vapor_fraction != 1
            or (kind == "compressor" and p <= minimum)
            or (kind == "expander" and p >= minimum)
        ):
            raise ValueError("Vapor and a valid outlet pressure required")
        ideal = s.temp_k * (p / minimum) ** (R / dot(s.mole_fractions, CP))
        actual = s.temp_k + (ideal - s.temp_k) * (
            spec.efficiency if kind == "expander" else 1 / spec.efficiency
        )
        return rated(kind, ins, [replace(s, tag="out", pressure_bar=p, temp_k=actual)])
    src, dst, k, heat = KINETICS[kind]
    # Isothermal first-order kinetics with illustrative activation temperature.
    da = k * spec.residence_s * exp(1600 * (1 / 580 - 1 / t))
    conversion = da / (1 + da) if kind in ("cstr", "regenerator") else 1 - exp(-da)
    mass = [n * m for n, m in zip(s.flows, MW)]
    converted = mass[src] * conversion
    mass[src] -= converted
    mass[dst] += converted
    n = [m / mw for m, mw in zip(mass, MW)]
    product = Material("reacted", t, p, sum(n), normalized(n))
    outs = flash(product, t, p)
    q = converted * heat / 3600
    utility = sum(v.power_kw for v in outs) - s.power_kw - q
    return check(
        ins, outs, [Energy("reaction", q), Energy("utility", utility)], reaction=True
    )


@dataclass(frozen=True)
class Node:
    tag: str
    kind: str
    inputs: tuple[str, ...]
    outputs: tuple[str, ...]
    spec: Spec = Spec()


def run_graph(feeds: dict[str, Material], nodes: list[Node]):
    """Execute a topologically ordered flowsheet, disallowing duplicate consumption."""
    streams = dict(feeds)
    energies = {}
    consumed = set()
    for node in nodes:
        if (
            not node.tag
            or node.tag in energies
            or not node.inputs
            or any(k not in streams or k in consumed for k in node.inputs)
            or len(set(node.inputs)) != len(node.inputs)
            or any(k in streams or not k for k in node.outputs)
            or len(set(node.outputs)) != len(node.outputs)
        ):
            raise ValueError("Missing or duplicate port, or repeated unit tag")
        result = operate(node.kind, [streams[k] for k in node.inputs], node.spec)
        if len(result.outlets) != len(node.outputs):
            raise ValueError("Wrong outlet count")
        energies[node.tag] = result.energy
        consumed.update(node.inputs)
        streams.update(
            {k: replace(o, tag=k) for k, o in zip(node.outputs, result.outlets)}
        )
    final = [s for k, s in streams.items() if k not in consumed]
    check(
        list(feeds.values()),
        final,
        [q for group in energies.values() for q in group],
        reaction=any(n.kind in KINETICS for n in nodes),
    )
    return streams, energies
