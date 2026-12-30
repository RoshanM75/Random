# Flux · Process simulator and flowsheet editor

[Open the simulator on GitHub Pages](https://roshanm75.github.io/Random/)

Build a custom process or explore a live atmospheric crude distillation unit in a browser. The static site includes both trained networks, all geometry and the property model. A Python server is optional. This is an educational model with synthetic oil cuts. It has no plant validation and must not be used for design, safety decisions or operation.

## Try a comparison

1. Open **Simulator** and select **C-101**. Drag to orbit the plant, scroll to zoom, right-drag to pan or choose **Flowsheet**. A browser without WebGL 2 starts in the flowsheet.
2. Increase feed temperature by 10 °C and watch heater duty, distillate yield and the product split. Choose **Details** for the stage profile and balance residuals. Use the space bar or the playback dock to pause. Setpoints edited during pause take effect on resume.
3. Open **Streams** for calculated phase and composition data. **Trends** shows synthetic sensor readings, including baseline samples before time zero. Exports keep explicit engineering units.
4. In **ML Lab**, stage a change without disturbing the current run. Compare the neural and physical recovery, try a temperature sweep or inject a sensor drift. Applying the settings resumes the simulation. The active engine changes separately.

## Build and save a process

1. Select the **folder and project name** in the header, then **New project**. Start with an empty sheet or one of nine examples. The project list also supports search, rename, notes, duplicate, delete and file import.
2. For a short exercise, start with **Flash separation**. Choose the tank and switch its feed assay from Medium crude to Heavy crude. Select the flash drum and open **Calculations** to compare vapor production. Expand the input, stage and outlet rows to see phase properties, mole fractions and K values.
3. Use **Add unit** to search or filter 28 equipment types. Drag a card onto the sheet or select it to add. Drag a symbol to reposition it. Click a green outlet, then a blue inlet, or select a source in **Controls**. Click a stream to inspect or disconnect it. Use the trash icon to remove equipment. Undo and redo retain the last 40 equipment changes in the current session.
4. Change **Operating dataset** where available, move a slider or type a value and press Enter. The catalog includes 80 synthetic configurations across 28 types and six synthetic feed assays. A custom feed needs five mass percentages totaling 100%. The solver flags missing feeds, incompatible phases and inconsistent pressure or temperature settings. It recalculates downstream results after edits.
5. **Edit data** changes equipment tags, names, notes, stream identifiers, service descriptions and line specifications. Stable internal IDs preserve connections. **Explode** opens a separate assembly for the selected unit. Drag to rotate, slide between assembled and separated parts, or select a part to highlight it. The original schematic models share 16 equipment families. A vector renderer supports exploded views without WebGL.
6. Export **Project · JSON** to back up a case. Drop the file into **Projects** to create a separate copy. Export the stream table as CSV or the custom project calculations as JSON.

Autosave uses IndexedDB in the current browser profile on the current site. Clearing site data removes local cases. Export before changing devices, clearing storage or leaving private browsing. The project file contains setpoints, equipment, lines and drawing positions. It omits live time histories, WebSocket addresses and remote credentials. There is no cloud database or account sync.

### Two calculation modes

The **live CDU** keeps its integrated six-unit reflux circuit and trained model domain. Adding or removing equipment there creates a new **steady-state** design with the stage temperatures calculated from the current target settings. Use **Editable copy** on the flowsheet to do this explicitly. The original stays saved. In the copy the condenser and product drum process the net overhead, with the return line removed. Condenser and column duties therefore differ from the circulating case.

Custom projects use the browser solver in `src/studio/solver.ts`. Up to 100 units can be connected in an acyclic network. Each outlet can feed one inlet. Add a splitter to branch a line. A feed tank sets a boundary condition and a surge drum passes the stream through unchanged. Unconnected outlets count as terminal products. In the editor a heater or cooler discharges a combined stream with its two-phase enthalpy and vapor fraction. Add a separator to obtain two physical lines. The live stream report retains separate L and V rows for the furnace line. The optional Python graph API has its own node schema and separate phase outlets. It does not read project files.

### Read a drawing

- **PFD** shows major equipment, material flow arrows, stream identifiers and flow values. **P&ID** adds indicative line classes, isolation valves, instrument tags, control signals and utility connections. The drawing comes from the same port connections as the balances. A crossing without a junction does not mix streams.
- Drag the background to pan, scroll to zoom about the pointer, double-click a symbol to focus, or use the drawing toolbar. **Download drawing** exports the full sheet as SVG with a process stream table or line list. The line list retains full identifiers, endpoints, services and piping specifications. Review automatic routing after moving units, especially on crowded sheets.
- The original symbols and labels follow common conventions described by [ISO 10628-1](https://www.iso.org/standard/51840.html), [ISO 10628-2](https://www.iso.org/standard/51841.html) and [ISA-5.1](https://www.isa.org/standard/isa-5-1). These are educational diagrams. Instrument loops, sizes and line classes are illustrative. There is no standards certification, plant-specific symbol library, safeguarding analysis or design validation. Do not use these drawings for construction or operation.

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

Set `CHROMIUM_PATH` to use an existing Chromium binary. Tests exercise the `/Random/` path with and without WebGL, stream downloads, playback, equipment and engine selection, the drift indicator and responsive widths. They also exercise drag and drop, saved cases, stream connections, metadata, drawings, project backup and restore, and both assembly renderers.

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
