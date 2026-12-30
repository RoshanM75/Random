"""Ideal teaching fluid. T in K, absolute P in bar, energy in kJ and time in hours."""

from collections.abc import Sequence
from dataclasses import asdict, dataclass
from math import exp, isclose, isfinite, log

R = 8.314462618  # kJ/(kmol K)
T_REF = 298.15
CUTS = ("Naphtha", "Kerosene", "Diesel", "Gas oil", "Residue")
MW = (99.0, 155.0, 210.0, 292.0, 452.0)  # kg/kmol
TB = (373.15, 463.15, 533.15, 610.15, 765.15)  # synthetic 1 bar boiling points
HV = tuple(94.0 * t for t in TB)  # kJ/kmol, synthetic Trouton coefficient
CP = tuple(2.12 * m for m in MW)
ASSAY = (0.22, 0.14, 0.22, 0.16, 0.26)  # mass fractions


def normalized(v):
    if (
        len(v) != len(MW)
        or any(x < 0 or not isfinite(x) for x in v)
        or not 0 < sum(v) < float("inf")
    ):
        raise ValueError("Invalid component flows")
    return tuple(x / sum(v) for x in v)


def dot(x, y):
    return sum(a * b for a, b in zip(x, y, strict=True))


def ratios(temp_k, pressure_bar):
    if not 150 <= temp_k <= 2000 or not 0 < pressure_bar <= 1e4:
        raise ValueError("Outside synthetic property range")
    return tuple(
        exp(h / R * (1 / t - 1 / temp_k)) / pressure_bar for h, t in zip(HV, TB)
    )


def rr(z, k, beta):
    return sum(zi * (ki - 1) / ((1 - beta) + beta * ki) for zi, ki in zip(z, k))


def fraction(z, k):
    if rr(z, k, 0) <= 0:
        return 0.0
    if rr(z, k, 1) >= 0:
        return 1.0
    lo, hi = 0.0, 1.0
    for _ in range(42):
        b = (lo + hi) / 2
        if rr(z, k, b) > 0:
            lo = b
        else:
            hi = b
    return (lo + hi) / 2


@dataclass(frozen=True)
class MaterialStream:
    tag: str
    temp_k: float
    pressure_bar: float
    molar_flow_kmolh: float
    mole_fractions: tuple[float, ...]
    vapor_fraction: float = 0.0

    def __post_init__(self):
        ratios(self.temp_k, self.pressure_bar)
        normalized(self.mole_fractions)
        if (
            not isclose(sum(self.mole_fractions), 1.0, abs_tol=1e-10)
            or not 0 <= self.molar_flow_kmolh <= 1e10
            or not 0 <= self.vapor_fraction <= 1
        ):
            raise ValueError("Invalid stream")

    @property
    def flows(self):
        return tuple(self.molar_flow_kmolh * z for z in self.mole_fractions)

    @property
    def mass_flow_kgh(self):
        return dot(MW, self.flows)

    @property
    def enthalpy_kjkmol(self):
        return dot(CP, self.mole_fractions) * (
            self.temp_k - T_REF
        ) + self.vapor_fraction * dot(HV, self.mole_fractions)

    @property
    def power_kw(self):
        return self.molar_flow_kmolh * self.enthalpy_kjkmol / 3600

    @property
    def entropy_kjkmolk(self):
        z = self.mole_fractions
        ideal = dot(CP, z) * log(self.temp_k / T_REF) - R * sum(
            x * log(x) for x in z if x
        )
        return ideal + self.vapor_fraction * (
            dot(z, [h / t for h, t in zip(HV, TB)]) - R * log(self.pressure_bar)
        )

    def record(self):
        return dict(
            asdict(self),
            mass_flow_kgh=self.mass_flow_kgh,
            enthalpy_kjkmol=self.enthalpy_kjkmol,
            entropy_kjkmolk=self.entropy_kjkmolk,
            power_kw=self.power_kw,
        )


@dataclass(frozen=True)
class EnergyStream:
    tag: str
    power_kw: float  # positive into the control volume

    def __post_init__(self):
        if not isfinite(self.power_kw):
            raise ValueError("Non-finite energy")


@dataclass(frozen=True)
class Balance:
    outlets: Sequence[MaterialStream]
    energy: Sequence[EnergyStream]
    mass_error_kgh: float
    energy_error_kw: float


def check(ins, outs, energy, *, reaction=False):
    dm = sum(s.mass_flow_kgh for s in ins) - sum(s.mass_flow_kgh for s in outs)
    dh = (
        sum(s.power_kw for s in ins)
        + sum(q.power_kw for q in energy)
        - sum(s.power_kw for s in outs)
    )
    if not reaction:
        for i in range(len(MW)):
            if abs(sum(s.flows[i] for s in ins) - sum(s.flows[i] for s in outs)) > 1e-6:
                raise ValueError("Component balance violated")
    if not abs(dm) < 1e-5 or not abs(dh) < 1e-5:
        raise ValueError(f"Balance violated: {dm=}, {dh=}")
    return Balance(tuple(outs), tuple(energy), dm, dh)


def rated(tag, ins, outs):
    duty = sum(s.power_kw for s in outs) - sum(s.power_kw for s in ins)
    return check(ins, outs, [EnergyStream(tag, duty)])


def flash(s, temp_k, pressure_bar, beta=None):
    """TP flash or component-conserving projection of an inferred vapor split."""
    k = ratios(temp_k, pressure_bar)
    if beta is None:
        beta = fraction(s.mole_fractions, k)
    if not 0 <= beta <= 1:
        raise ValueError("Invalid vapor split")
    # Allocate each component once. This conserves even for an approximate beta.
    v = tuple(n * (beta * ki / ((1 - beta) + beta * ki)) for n, ki in zip(s.flows, k))
    l = tuple(n - vi for n, vi in zip(s.flows, v))

    def phase(tag, flows, state):
        z = normalized(flows) if sum(flows) else s.mole_fractions
        return MaterialStream(tag, temp_k, pressure_bar, sum(flows), z, state)

    return phase("L", l, 0.0), phase("V", v, 1.0)
