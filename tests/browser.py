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
    page.locator(".select-unit .choices button").first.click()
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
    assert not errors, errors
    print(
        "Controls, streams, export, presets, units, trends, ML, responsive layout OK",
        flush=True,
    )
    page.close()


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
