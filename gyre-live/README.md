# Gyre Live

Gyre Live is the sequence 4 browser viewer for the Python realtime backend. The
backend owns the match, fixed-step simulation, random stream, and resolved events.
The browser only renders resolved snapshots and sends session commands; it does
not simulate or predict a match.

## Run locally

Use Node.js 22 or newer, npm, and [uv](https://docs.astral.sh/uv/). Start the
backend in one terminal:

```sh
cd gyre-live/backend
uv sync --extra test
uv run uvicorn gyre_live.app:app --host 127.0.0.1 --port 8000
```

Start the frontend in another terminal:

```sh
cd gyre-live/frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open <http://127.0.0.1:5173>. From the repository root, the frontend can also be
started with:

```sh
npm run web:live -- --host 127.0.0.1 --port 5173
```

The existing `npm run web` command still starts the old precomputed-film `gyre3d`
application; it is not the Python-backed viewer.

## WebSocket connection

The Vite development server proxies same-origin `/ws` requests to
`http://127.0.0.1:8000` with WebSocket support. The viewer therefore connects to
`ws://127.0.0.1:5173/ws` by default, and Vite forwards it to the backend.

For local debugging, `GYRE_LIVE_BACKEND_URL` changes the development proxy target.
`VITE_GYRE_LIVE_BACKEND_URL` can instead be set to an HTTP(S) or WS(S) backend URL
for a direct browser connection. Neither setting changes match scheduling or
simulation behavior.

## Controls

| Input | Presentation action |
| --- | --- |
| Middle-mouse drag | Orbit the free camera |
| Shift + middle-mouse drag | Pan the free camera |
| Mouse wheel | Zoom/dolly |
| W/A/S/D | Move the viewed area |
| Q/E | Lower/raise the viewed area |
| F | Focus the latest resolved ball position |
| C | No-op/status; automatic camera belongs to sequence 5 |

Free mode is the default. Manual camera input selects free mode immediately and
does not consume snapshot data or simulation randomness. Player selection and the
intelligent/automatic camera remain sequence 5 work.

The session HUD provides pause, resume, and speed commands. These commands affect
only subsequent backend scheduling.

## Resolved match behavior and remaining limits

Sequence 4 resolves deterministic player movement, ball flight, passing and
catching, interceptions, loose-ball recovery, four-second/four-step possession
limits, Window scoring, and Spout restarts. The viewer copies the resolved player,
ball, and Keep transforms and displays the resolved score, possession resources,
and latest event. It does not interpolate a future outcome or advance match state
from wall time.

Athletes use the baked skinned model in `frontend/public/athlete.bin`, with the
local parser, rig, appearance, and instanced renderer under `frontend/src/athlete`.
Idle, walking, jogging, sprinting, crouching, throwing, catching, hitting, and
celebration clips are selected from resolved snapshot time, velocity, actions, and
events. Repeated paused snapshots do not advance the animation phase. The browser
only observes resolved values; it does not run the old film motion pipeline or
consume simulation randomness.

The local roster is a reduced test configuration. Full seven-a-side procedures,
complete foul sanctions and restarts, league/coach/tactics/scouting, cameras,
film/replay, workers, precomputed data, and calibration remain outside this
sequence. No old `gyre3d` simulation, film, league, director, season UI, LED, or
worker path is imported by the viewer.

## Verification

Run the backend tests:

```sh
cd gyre-live/backend
uv run pytest
```

Run the frontend checks and production build:

```sh
cd ../frontend
npm run typecheck
npm test
npm run build
```

For a manual smoke test, keep both processes running and verify the initial
snapshot, increasing ticks, Keep rotation, pause/resume/speed, and the free-camera
controls above. The frontend source should contain no imports from the old
`gyre3d` film, league, coaching, director, LED, cosmic, or worker paths.
