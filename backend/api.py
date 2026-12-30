"""Run with uvicorn backend.api:app from the project root."""

import asyncio
from typing import Literal

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from .inference import infer, models
from .plant import BOUNDS, Settings, advance, solve
from .thermo import MaterialStream
from .units import KINDS, Node, run_graph

app = FastAPI(title="Flux", version="1.0.0")
Engine = Literal["physics", "pytorch", "tensorflow"]


class Inputs(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    target: Settings = Settings()
    engine: Engine = "physics"


class Command(Inputs):
    initial: Settings = Settings()
    speed: Literal[0, 1, 2, 5, 10] = 1


class Flowsheet(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    feeds: dict[str, MaterialStream] = Field(min_length=1, max_length=64)
    nodes: list[Node] = Field(min_length=1, max_length=128)


def calculate(state: Settings, engine: Engine):
    return solve(state) if engine == "physics" else infer(state, engine)


@app.get("/catalog")
def catalog():
    return {
        "units": KINDS,
        "limits": BOUNDS,
        "engines": ["physics", *models()],
        "metrics": {
            k: {f: m[f] for f in ("mae", "q95", "train_count", "test_count")}
            for k, m in models().items()
        },
    }


@app.post("/solve")
def steady(request: Inputs):
    return calculate(request.target, request.engine)


@app.post("/flowsheet")
def graph(request: Flowsheet):
    try:
        streams, energy = run_graph(request.feeds, request.nodes)
        return {
            "streams": {k: x.record() for k, x in streams.items()},
            "energy": energy,
        }
    except (ValueError, OverflowError, ZeroDivisionError) as err:
        raise HTTPException(status_code=422, detail=str(err)) from err


@app.websocket("/ws")
async def stream(ws: WebSocket):
    await ws.accept()
    try:
        cmd = Command.model_validate_json(await ws.receive_text())
        state = cmd.initial
        loop = asyncio.get_running_loop()
        deadline = loop.time() + 0.5
        while True:
            try:
                text = await asyncio.wait_for(
                    ws.receive_text(), timeout=max(0, deadline - loop.time())
                )
                cmd = Command.model_validate_json(text)
            except TimeoutError:
                deadline = loop.time() + 0.5
                if cmd.speed:
                    dt = 0.5 * cmd.speed
                    state = advance(state, cmd.target, dt)
                    data = await asyncio.to_thread(calculate, state, cmd.engine)
                    await ws.send_json({"dt_s": dt, "data": data})
    except ValidationError:
        await ws.close(code=1008, reason="Invalid command or setpoint")
    except WebSocketDisconnect:
        return
