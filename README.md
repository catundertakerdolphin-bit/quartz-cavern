# Quartz Cavern

A quiet, interactive WebGL cavern with transparent quartz, water, fireflies and generative sound.

[Open the cavern](https://catundertakerdolphin-bit.github.io/quartz-cavern/) · [Arseniy’s Telegram](https://t.me/votposmotrim)

Tap a firefly to split it. Tap a smaller one to release fading light dust. Hold a firefly to gather the swarm and warm the cave; a long hold merges the swarm into one light, then releases it into a fresh beginning. Tap the quartz for a higher crystal note.

Drag to look around, scroll or pinch to zoom. Sound starts after a gesture. The Scene and Tracking panels adjust the atmosphere and tracking overlay separately. Settings stay in your browser. Press **H** to hide the interface; **Escape** closes a panel. With the scene focused, arrow keys turn the camera, **+ / −** zoom, **Enter** splits a visible firefly and **Space** holds it.

## Run locally

Python 3 builds the page; Node.js runs the checks. There are no runtime packages, CDN scripts, recordings or network requests from the scene.

```sh
python3 publish.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Open `http://127.0.0.1:8000`. A browser with WebGL 2 supports the full experience; an embedded still is shown when WebGL is unavailable. Audio uses Web Audio. Reduced-motion preferences are respected.

## Edit and verify

- `shell.html`: interface, settings and scene orchestration.
- `shader.glsl`, `crystal-geometry.glsl`, `postprocess.*`: cave, quartz, water and optical effects.
- `firefly-game.js`, `game-*.js`: particles, interactions and gesture handling.
- `tracking*.js`: projected tracking overlay and GPU visibility.
- `ambient-audio.js`, `interaction-audio.js`: generative music and interaction sounds.
- `build.py`: embeds the source and fallback images into `Quartz-Cavern.html`.
- `publish.py`: builds `docs/index.html` with play mode enabled for new visitors.

```sh
python3 publish.py
node check.cjs Quartz-Cavern.html
node check.cjs docs/index.html
for test in test-*.cjs; do node "$test" || exit; done
```

GitHub Pages serves `docs/` on `main`. Rebuild with `python3 publish.py` before committing a source change.

Visual inspiration: Klöss’s quartz-cavern reference, supplied by Arseniy. This implementation was created independently. The optics and particle interactions are artistic approximations, not a physical crystal-growth simulation.
