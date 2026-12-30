# Flux · Crude distillation simulator

[Open the simulator on GitHub Pages](https://roshanm75.github.io/Random/)

Explore an atmospheric crude distillation unit in a browser. The static site includes both trained networks, all geometry and the property model. A Python server is optional. This is an educational model with synthetic oil cuts. It has no plant validation and must not be used for design, safety decisions or operation.

## Try a comparison

1. Open **Simulator** and select **C-101**. Drag to orbit the plant, scroll to zoom, right-drag to pan or choose **Flowsheet**. A browser without WebGL 2 starts in the flowsheet.
2. Increase feed temperature by 10 °C and watch heater duty, distillate yield and the product split. Choose **Details** for the stage profile and balance residuals. Use the space bar or the playback dock to pause. Setpoints edited during pause take effect on resume.
3. Open **Streams** for calculated phase and composition data. **Trends** shows synthetic sensor readings, including baseline samples before time zero. Exports keep explicit engineering units.
4. In **ML Lab**, stage a change without disturbing the current run. Compare the neural and physical recovery, try a temperature sweep or inject a sensor drift. Applying the settings resumes the simulation. The active engine changes separately.

The 3D case has six selectable pieces of equipment. Other unit operations are available from Python and the flowsheet API. The browser does not include a general flowsheet editor.

## Run and check the site

Use Node 22.13+ or 24 with npm. The lockfile records the tested dependency tree.

```sh
npm ci
npm test
npm run dev
```

Use `npm run build` to type-check and generate the self-contained `dist/` directory, including dependency and font notices. Use `npm run preview` to serve it locally. Relative assets allow hosting at the repository subpath.

For a browser smoke test, build the site first. Use Python with Playwright and Chromium installed. The smoke test uses a temporary directory symlink and a loopback HTTP server.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

Set `CHROMIUM_PATH` to use an existing Chromium binary. Tests exercise the `/Random/` path with and without WebGL, stream downloads, playback, equipment and engine selection, the drift indicator and responsive widths.

## GitHub Pages

The source lives on `main`. The compiled release belongs at the root of `gh-pages`. Under [Settings → Pages](https://github.com/RoshanM75/Random/settings/pages), select **Deploy from a branch**, **gh-pages**, **/ (root)** and **Save** if publishing is off. The included `.nojekyll` file skips Jekyll processing.

For subsequent releases, check out the latest source with the GitHub repository as `origin`, sign in to Git with write access and run the following commands.

```sh
npm ci
npm test
npm run deploy
```

This builds and publishes the static branch. Pushing source alone does not rebuild it. GitHub Pages only hosts the browser application. It does not start FastAPI, install training libraries or store user data.

## Optional Python service

Use Python 3.12 in a virtual environment. The solver and exported neural networks use the standard library. The API needs the dependencies below.

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
python -m uvicorn backend.api:app --host 127.0.0.1 --port 8000
```

Open [the API explorer](http://127.0.0.1:8000/docs) or connect the locally served UI under **Settings** using `ws://localhost:8000/ws`. For an HTTPS site, supply a trusted, separately hosted `wss://` endpoint. No external service is contacted by default. The example API is for local use. Add authentication, origin controls, transport security and limits before exposing it publicly.

| Endpoint | Behavior |
| --- | --- |
| `GET /catalog` | Lists the 26 operation identifiers, case operating bounds and model metrics |
| `POST /solve` | Accepts a partial target object and an engine named physics, pytorch or tensorflow |
| `POST /flowsheet` | Evaluates feeds and a topologically ordered list of nodes with named material ports |
| `WS /ws` | One state per connection. Send initial settings, target, engine and speed (0, 1, 2, 5 or 10). Subsequent commands update the target, speed and engine. A running session emits dt_s and data twice per second. |

```sh
curl -s http://127.0.0.1:8000/solve -H 'Content-Type: application/json' \
  -d '{"target":{"feed_th":240,"furnace_c":360},"engine":"pytorch"}'
```

A runnable example of a two-unit flowsheet follows. Use the same material stream and node fields in the REST payload.

```python
from backend.plant import Settings, feed
from backend.units import Node, Spec, run_graph

streams, energy = run_graph(
    {"feed": feed(Settings())},
    [
        Node("P-1", "centrifugal_pump", ("feed",), ("pumped",), Spec(pressure_bar=1.5)),
        Node("H-1", "furnace", ("pumped",), ("liquid", "vapor"), Spec(temp_k=623.15)),
    ],
)
print(streams["vapor"].record())
print(energy["H-1"])
```

## Assumptions and limits

- The five pseudo-components have invented boiling points, molecular weights, heat capacities, latent heats and mass fractions. No proprietary data, process files, commercial simulators or plant history are required.
- The core uses constant latent heat Clausius–Clapeyron vapor pressures, ideal Raoult K values and a bracketed Rachford–Rice flash. Vapor fraction is molar. Temperatures are K in stream records, pressure is absolute bar, rates are kmol/h and kg/h, enthalpy is kJ/kmol, entropy is kJ/(kmol K) and duty is kW into the control volume. Reference liquid enthalpies are zero at 298.15 K. The entropy model uses ideal mixing and a vapor pressure correction.
- The atmospheric case uses four successive equilibrium flashes at specified temperatures. The first splits the hot feed. Each cooler stage receives the preceding vapor. The condenser returns a proportion of the top condensate. Reflux heat load and return flow are balanced explicitly, while its separation effect is approximated through a temperature adjustment. Product names indicate draws, not purity guarantees. No rigorous tray hydraulics, full MESH solve or real-crude assay is implied.
- Quasi-steady states follow independent first-order setpoint lags. This approximates transients without integrating vessel inventories. The tank gauge displays normalized feed loading. Pipe tracers indicate relative motion. A heatmap colors representative equipment surfaces, including four temperature regions on the column. The 3D layout is illustrative.
- Every operation checks mass and energy closure. Nonreactive operations also check each component. Specified-temperature units report the utility needed to achieve the target. Strict balance closure does not validate the property assumptions.
- The acyclic graph rejects reused ports and duplicate tags. Splitters enable branches. Energy streams are signed duty reports. General recycle convergence and automatic heat integration are outside this version.

| Library models | Approximation |
| --- | --- |
| CDU, VDU, distillation | Prescribed decreasing stage temperatures, successive vapor flashes, explicit vacuum pressure for VDU |
| Flash, knockout, absorber, stripper | Ideal TP equilibrium. Absorption and stripping take one gas and one liquid in a single contact stage |
| Furnace, air cooler, condenser, reboiler | Specified outlet temperature with vapor and liquid outlets and signed duty |
| Shell and tube | Single-phase effectiveness model with constant heat capacity |
| Centrifugal and reciprocating pumps, compressor, expander | Fixed-efficiency incompressible liquid or ideal-gas pressure change |
| Valve, mixer, splitter | Isenthalpic flash, adiabatic mixing or component-preserving split |
| CSTR and PFR | First-order synthetic mass transfer between two pseudo-cuts with explicit reaction energy |
| FCC riser, regenerator, hydrotreater, hydrocracker, reformer | Illustrative lumped conversion cases only. No catalyst circulation, hydrogen, sulfur, combustion, elemental chemistry or validated kinetics |

## Reproduce the models

The export in `src/model/weights.json` contains two 3–24–24–4 dense networks trained independently with PyTorch and TensorFlow. Features are furnace temperature, absolute pressure and reflux ratio. Upstream temperature, feed rate and condenser temperature affect duties or scale flows but do not determine the equilibrium splits in this fixed-assay case.

Training uses 2,048 steady cases with supervision and a scaled Rachford–Rice residual. The networks replace four root solves. Inference bounds the split and allocates each component once using its K value. The same energy and material accounting is used for both engines. A projected split conserves mass but can retain an equilibrium residual. The first-principles engine remains the default.

| Export | Recovery MAE, percentage points | Absolute error at calibration 95th percentile, percentage points |
| --- | ---: | ---: |
| PyTorch | 0.0603 | 0.2399 |
| TensorFlow | 0.0798 | 0.2901 |

Training, calibration and test use separate seeded runs (81, 82 and 83). Calibration and test each contain 500 cases. The displayed band describes synthetic calibration errors only. ML Lab extrapolates ten consecutive sensor residuals five samples ahead using a straight line. Its drift indicator is illustrative.

```sh
python -m backend.data --mode steady --count 1000 > steady.jsonl
python -m backend.data --mode dynamic --count 1200 > dynamic.jsonl
python -m pip install -r requirements-training.txt
python -m backend.train pytorch
python -m backend.train tensorflow
python -m tests.golden
python -m unittest discover -s tests
npm test
npm run build
```

The training requirements target Linux CPU environments. Install the matching CPU wheel of PyTorch first if desired. Each training command rewrites only its own model in the shared export, so run them sequentially. The data generator creates separate runs for each split. Dynamic records sample the state before applying that second’s command and maintain causal sensor lags. Preserve run boundaries and chronological order when building windows. The bundled networks train on steady samples only.

## Sources and implementation

The engineering relationships are implemented from open educational descriptions of [Clausius–Clapeyron](https://chem.libretexts.org/Courses/Knox_College/Chem_321%3A_Physical_Chemistry_I/10%3A_Phase_Equilibria/10.04%3A_The_Clausius-Clapeyron_Equation), [Raoult’s law](https://chem.libretexts.org/Bookshelves/Physical_and_Theoretical_Chemistry_Textbook_Maps/Thermodynamics_and_Chemical_Equilibrium_%28Ellgen%29/16%3A_Raoult%27s_Law_and_Ideal_Solutions/16.02%3A_Raoult%27s_Law_and_Ideal_Solutions) and [Penn State’s material balance and Rachford–Rice derivation](https://courses.ems.psu.edu/png520/print/m13.html). The scene is assembled procedurally with Three.js and React Three Fiber using instanced primitives, merged pipe meshes and an independent animation loop.

The frontend is in `src/`, solver and data code in `backend/`, and parity, conservation and browser checks in `tests/`. Dependency notices are emitted into `THIRD-PARTY.md` at build time.
