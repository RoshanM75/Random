"""Smoke test a production build served beneath a project subpath."""

import os
import tempfile
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright


def run(browser, url, webgl):
    page = browser.new_page(
        viewport={"width": 1180, "height": 790}, device_scale_factor=1
    )
    page.set_default_timeout(45000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on(
        "response",
        lambda response: (
            errors.append(str(response.status) + " " + response.url)
            if response.status >= 400
            else None
        ),
    )
    page.goto(url, wait_until="networkidle")
    btn = lambda n: page.get_by_role("button", name=n, exact=True).first
    if webgl:
        page.locator(".marker button").first.wait_for()
        page.locator('[data-id="H-101"] button').click()
        assert "Fired heater" in page.locator(".select-unit").inner_text()
        btn("Visualization layer").click()
        btn("Temperature").click()
        page.locator(".legend").wait_for()
        btn("Fit view").click()
        btn("Flowsheet").click()
        print("3D selection, heatmap, camera and flowsheet OK", flush=True)
    else:
        page.locator(".notice").wait_for()
    page.locator(".diagram").wait_for()
    btn("Pause").click()
    assert page.locator(".status").inner_text() == "Paused"
    btn("Select equipment").click()
    page.locator(".select-unit .choices button").filter(has_text="C-101").click()
    btn("Operating preset").click()
    btn("High throughput").click()
    assert page.locator("#feed_th").input_value() == "360"
    btn("Details").click()
    assert "Stage profile" in page.locator(".details").inner_text()
    btn("Controls").click()
    btn("Simulation speed").click()
    btn("5×").click()
    btn("Resume").click()
    page.wait_for_timeout(1100)
    assert page.locator(".timer").inner_text() != "00:00:00"
    btn("Streams").click()
    assert page.locator("tbody tr").count() == 12
    page.locator("tbody tr").nth(5).click()
    assert "Kerosene" in page.locator(".composition h3").inner_text()
    with page.expect_download() as download:
        btn("CSV").click()
    assert download.value.suggested_filename == "flux-streams.csv"
    btn("Trends").click()
    btn("30s").click()
    assert page.locator(".graph").count() == 4
    btn("ML Lab").click()
    btn("TensorFlow").click()
    btn("Inject drift").click()
    assert "Deviation forecast" in page.locator(".predictions").inner_text()
    btn("Run with TensorFlow").click()
    btn("Apply setpoints").click()
    btn("Settings").click()
    btn("US customary").click()
    btn("Apply").click()
    btn("Simulator").click()
    assert "klb/h" in page.locator(".kpis").inner_text()
    btn("Restart simulation").click()
    assert page.locator("#feed_th").input_value() == "280"
    for w in [390, 800, 1024, 1440]:
        page.set_viewport_size({"width": w, "height": 840})
        page.wait_for_timeout(120)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), w
    studio(page, webgl)
    assert not errors, errors
    print(
        "Controls, streams, export, presets, units, trends, ML, responsive layout OK",
        flush=True,
    )
    page.close()


def studio(page, webgl):
    """Exercise the same static build, with and without accelerated rendering."""
    page.set_viewport_size({"width": 1340, "height": 840})
    page.set_default_timeout(12000)

    def click(label):
        page.get_by_role("button", name=label, exact=True).first.click()

    def inspect_assembly():
        click("Explode")
        screen = page.locator(".part-canvas .workshop")
        screen.locator("canvas" if webgl else "svg").wait_for()
        page.locator(".components button").last.click()
        assert page.locator(".components button.active").count() == 1
        click("Assemble")
        assert page.get_by_label("Part separation").input_value() == "0"
        page.locator(".part-slider button").nth(1).click()
        assert page.get_by_label("Part separation").input_value() == "100"
        click("Close")

    click("Flowsheet")
    click("Edit data")
    page.get_by_label("Equipment name").fill("Training tower")
    page.get_by_label("tag 2", exact=True).fill("CUT-2")
    page.get_by_label("service 2", exact=True).fill("Middle, light")
    click("Save data")
    click("Streams")
    assert "CUT-2" in page.locator("tbody tr").nth(5).inner_text()
    with page.expect_download() as download:
        click("CSV")
    assert '"Middle, light"' in download.value.path().read_text()
    click("Simulator")
    inspect_assembly()
    click("Editable copy")
    click("Create copy")
    page.locator(".network-stats .ok").wait_for()
    assert "Design" in page.locator(".project-btn").inner_text()
    assert "Training tower" in page.locator(".diagram").text_content()
    click("Projects")
    click("New project")
    page.get_by_label("Project name").fill("Pump study")
    click("Create project")
    page.locator(".library-items button").first.wait_for()
    assert page.locator(".library-items button").count() == 28
    page.locator(".library-items button").filter(has_text="Feed tank").first.drag_to(
        page.locator(".drawing"), target_position={"x": 500, "y": 330}
    )
    page.locator(".diagram").wait_for()
    page.get_by_label("Feed assay", exact=True).select_option("Heavy crude")
    page.get_by_label("Mass flow", exact=True).fill("72")
    page.get_by_label("Mass flow", exact=True).press("Enter")
    click("Add unit")
    page.get_by_placeholder("Search equipment").fill("centrifugal")
    page.locator(".library-items button").first.click()
    assert "unresolved" in page.locator(".network-stats").inner_text()
    click("Connect from S-01")
    click("Connect to P-101 Inlet")
    page.locator(".network-stats .ok").wait_for()
    page.get_by_label("Operating dataset").select_option("High efficiency")
    assert page.get_by_label("Efficiency", exact=True).input_value() == "88"
    click("Edit data")
    page.get_by_label("Equipment tag").fill("P-301")
    page.get_by_label("Equipment name").fill("Charge pump")
    page.get_by_label("Notes").fill("Pump efficiency comparison")
    click("Save data")
    click("Details")
    assert "efficiency comparison" in page.locator(".unit-note").inner_text()
    page.locator(".panel-tabs button").last.click()
    assert "Shaft power" in page.locator(".calculation").inner_text()
    click("P&ID")
    with page.expect_download() as download:
        click("Download drawing")
    drawing = download.value.path().read_text()
    from xml.etree import ElementTree

    assert ElementTree.fromstring(drawing).tag.endswith("svg")
    assert all(
        text in drawing
        for text in (
            "P-301",
            "PT",
            "PIPING",
            "direction",
            "LINE LIST",
            "Piping specification",
        )
    )
    assert "data-editor" not in drawing
    click("Focus selected unit")
    click("Fit view")
    click("Inspect S-01")
    click("Disconnect")
    assert "unresolved" in page.locator(".network-stats").inner_text()
    click("Undo")
    page.locator(".network-stats .ok").wait_for()
    click("Redo")
    click("Controls")
    page.get_by_label("Inlet source").select_option("TK-101/0")
    page.locator(".network-stats .ok").wait_for()
    inspect_assembly()
    if webgl:
        click("3D View")
        page.locator(".skid-label").first.wait_for()
        assert page.locator(".skid-label").count() == 2
        click("Flowsheet")
    page.reload(wait_until="networkidle")
    page.locator(".network-stats .ok").wait_for()
    assert "Pump study" in page.locator(".project-btn").inner_text()
    assert "Charge pump" in page.locator(".select-unit").inner_text()
    assert "72.00" in page.locator(".network-stats").inner_text()
    click("Projects")
    with page.expect_download() as download:
        click("Export Pump study")
    text = download.value.path().read_text()
    assert "Pump efficiency comparison" in text
    assert '"efficiency": 88' in text
    click("Duplicate Pump study")
    click("Projects")
    click("Delete Pump study · Copy")
    click("Delete project")
    click("Projects")
    page.locator(".project-modal input[type=file]").set_input_files(
        {
            "name": "Case.flux.json",
            "mimeType": "application/json",
            "buffer": text.encode(),
        }
    )
    page.locator(".project-modal").wait_for(state="detached")
    click("Remove unit")
    click("Remove equipment")
    assert "1 unit" in page.locator(".network-stats").inner_text()
    click("Undo")
    assert "2 units" in page.locator(".network-stats").inner_text()
    click("Projects")
    assert page.locator(".project-name").filter(has_text="Pump study").count() == 2
    page.locator(".project-name").filter(has_text="Live CDU").first.click()
    assert "Training tower" in page.locator(".select-unit").inner_text()
    print(
        "Projects, drawing, data editing, connections, balances and assemblies OK",
        flush=True,
    )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as p:
        (Path(temp) / "Random").symlink_to(
            Path("dist").resolve(), target_is_directory=True
        )
        server = ThreadingHTTPServer(
            ("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=temp)
        )
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/Random/"
        for webgl in (False, True):
            args = (
                ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"]
                if webgl
                else ["--disable-webgl"]
            )
            b = p.chromium.launch(
                executable_path=os.environ.get("CHROMIUM_PATH"), args=args
            )
            run(b, url, webgl)
            b.close()
        server.shutdown()
