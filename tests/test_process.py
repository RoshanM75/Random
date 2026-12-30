import math
import unittest
from dataclasses import asdict, replace
from itertools import pairwise, product

from fastapi.testclient import TestClient

from backend.api import app
from backend.data import dynamic
from backend.inference import infer, models
from backend.plant import BOUNDS, Settings, advance, feed, solve
from backend.thermo import EnergyStream, check, flash, ratios
from backend.units import KINDS, KINETICS, Node, Spec, operate, run_graph


class Physics(unittest.TestCase):
    def test_corners(self):
        for values in product(*BOUNDS.values()):
            s = Settings(*values)
            for result in [solve(s), infer(s, "pytorch"), infer(s, "tensorflow")]:
                self.assertLess(abs(result["energy_error_kw"]), 1e-6)
                self.assertLess(abs(result["mass_error_kgh"]), 1e-6)
                self.assertAlmostEqual(sum(result["products_th"]), s.feed_th)
                self.assertTrue(all(0 <= x <= 1 for x in result["fractions"]))
                for st in result["streams"]:
                    self.assertGreaterEqual(st["mass_flow_kgh"], 0)
                    self.assertAlmostEqual(sum(st["mole_fractions"]), 1.0)
                    self.assertTrue(all(0 <= x <= 1 for x in st["mole_fractions"]))

    def test_vle(self):
        s = feed(Settings())
        for t in (450, 515, 600):
            l, v = flash(s, t, 1.3)
            self.assertGreater(l.mass_flow_kgh * v.mass_flow_kgh, 0.0)
            for x, y, k in zip(l.mole_fractions, v.mole_fractions, ratios(t, 1.3)):
                self.assertAlmostEqual(x * k, y, places=8)
        self.assertEqual(flash(s, 290, 1)[1].mass_flow_kgh, 0)
        self.assertEqual(flash(s, 900, 1)[0].mass_flow_kgh, 0)

    def test_bounds(self):
        s = feed(Settings())
        for overrides in [
            {"pressure_bar": -1},
            {"temp_k": math.nan},
            {"molar_flow_kmolh": -1},
            {"vapor_fraction": 1.1},
            {"mole_fractions": (1.0, 2.0, 0.0, 0.0, 0.0)},
        ]:
            with self.assertRaises(ValueError):
                replace(s, **overrides)
        with self.assertRaises(ValueError):
            check([s], [s], [EnergyStream("bad", 1)])
        with self.assertRaises(ValueError):
            solve(Settings(), [2] * 4)
        with self.assertRaises(ValueError):
            advance(Settings(), Settings(), -1)

    def test_dynamics(self):
        a = Settings()
        b = replace(a, feed_th=350)
        self.assertEqual(advance(a, b, 0), a)
        self.assertAlmostEqual(
            advance(a, b, 5).feed_th, 350 - (350 - a.feed_th) / math.e
        )
        rows = list(dynamic(2, 6, 2))
        self.assertEqual(rows[0]["state"], asdict(a))
        for prev, row in pairwise(rows):
            self.assertEqual(
                row["state"],
                asdict(
                    advance(Settings(**prev["state"]), Settings(**prev["command"]), 1)
                ),
            )
        self.assertNotEqual(rows, list(dynamic(3, 6, 2)))

    def test_every_unit(self):
        cold = feed(Settings())
        hot = replace(cold, temp_k=358.15)
        vapor = flash(cold, 620, 1)[1]
        for kind in KINDS:
            with self.subTest(kind=kind):
                ins, spec = [cold], Spec()
                if kind in ("cdu", "vdu", "distillation"):
                    spec = Spec(
                        stages_k=(620.0, 510.0, 420.0),
                        pressure_bar=0.35 if kind == "vdu" else 1,
                    )
                if kind in ("absorber", "stripper"):
                    ins, spec = [cold, vapor], Spec(temp_k=440)
                if kind in ("flash", "knockout", "furnace", "reboiler", *KINETICS):
                    spec = Spec(temp_k=605.0)
                if kind in ("air_cooler", "condenser"):
                    ins, spec = [vapor], Spec(temp_k=315.0)
                if kind == "shell_tube":
                    ins = [hot, cold]
                if "pump" in kind:
                    spec = Spec(pressure_bar=3.0)
                if kind in ("compressor", "expander"):
                    ins, spec = (
                        [vapor],
                        Spec(pressure_bar=1.5 if kind == "compressor" else 0.5),
                    )
                if kind == "mixer":
                    ins = [cold, hot]
                if kind == "valve":
                    spec = Spec(pressure_bar=0.65)
                result = operate(kind, ins, spec)
                self.assertLess(abs(result.mass_error_kgh), 1e-6)
                self.assertLess(abs(result.energy_error_kw), 1e-6)
                self.assertTrue(result.outlets)

    def test_graph(self):
        inlet = {"crude": feed(Settings())}
        pump = Node(
            "P", "centrifugal_pump", ("crude",), ("pumped",), Spec(pressure_bar=1.5)
        )
        heater = Node("H", "furnace", ("pumped",), ("L", "V"), Spec(temp_k=623.15))
        streams, energies = run_graph(inlet, [pump, heater])
        self.assertAlmostEqual(
            streams["V"].mass_flow_kgh + streams["L"].mass_flow_kgh,
            inlet["crude"].mass_flow_kgh,
        )
        self.assertAlmostEqual(
            energies["H"][0].power_kw, solve(Settings())["duties_kw"]["H-101"]
        )
        for nodes in (
            [heater, pump],
            [pump, pump],
            [pump, replace(pump, tag="P2", outputs=("b",))],
        ):
            with self.assertRaises(ValueError):
                run_graph(inlet, nodes)


class API(unittest.TestCase):
    def test_http(self):
        client = TestClient(app)
        self.assertEqual(client.get("/catalog").json()["units"], list(KINDS))
        for engine in ("physics", *models()):
            data = client.post(
                "/solve", json={"engine": engine, "target": {"feed_th": 260}}
            ).json()
            self.assertAlmostEqual(sum(data["products_th"]), 260)
        self.assertEqual(
            client.post("/solve", json={"target": {"pressure_bar": 0}}).status_code, 422
        )
        node = Node(
            "P", "centrifugal_pump", ("crude",), ("out",), Spec(pressure_bar=1.5)
        )
        graph = {"feeds": {"crude": asdict(feed(Settings()))}, "nodes": [asdict(node)]}
        self.assertEqual(
            client.post("/flowsheet", json=graph).json()["streams"]["out"][
                "pressure_bar"
            ],
            1.5,
        )
        graph["nodes"].append(asdict(node))
        self.assertEqual(client.post("/flowsheet", json=graph).status_code, 422)

    def test_ws(self):
        with TestClient(app).websocket_connect("/ws") as ws:
            ws.send_json({"speed": 2, "target": {"feed_th": 300}})
            first = ws.receive_json()
            self.assertEqual(first["dt_s"], 1)
            ws.send_json(
                {"speed": 5, "engine": "tensorflow", "target": {"feed_th": 300}}
            )
            second = ws.receive_json()
            self.assertLess(
                first["data"]["settings"]["feed_th"],
                second["data"]["settings"]["feed_th"],
            )
            self.assertEqual(second["dt_s"], 2.5)
