from pathlib import Path
from base64 import b64encode
from scene_assets import fireflies, firefly_glsl
import json
root = Path(__file__).resolve().parent
def inline(name):
    return "data:image/jpeg;base64," + b64encode((root / name).read_bytes()).decode("ascii")
html = (root / "shell.html").read_text()
shader = (root / "shader.glsl").read_text()
assert shader.count("__CRYSTAL_GLSL__") == 1
shader = shader.replace("__CRYSTAL_GLSL__", (root / "crystal-geometry.glsl").read_text())
shader = shader.replace('__FIREFLY_GLSL__', firefly_glsl())
tracking = (root / 'tracking.js').read_text().replace('__FIREFLY_DATA__', json.dumps(fireflies(), separators=(',', ':')))
for token, value in {"__FIREFLY_DATA__": json.dumps(fireflies()), "__FIREFLY_GAME__": (root / 'firefly-game.js').read_text(), "__GAME_GESTURES__": (root / 'game-gestures.js').read_text(), "__INTERACTION_AUDIO__": (root / 'interaction-audio.js').read_text(), "__GAME_RENDERER__": (root / 'game-render.js').read_text(), "__GAME_CONTROLLER__": (root / 'game-controller.js').read_text(), "__SHADER__": shader, "__POST_SHADER__": (root / "postprocess.glsl").read_text(), "__POST_PROCESS__": (root / "postprocess.js").read_text(), "__TRACKING__": tracking, "__VISIBILITY__": (root / "tracking-visibility.js").read_text(), "__AUDIO__": (root / "ambient-audio.js").read_text(), "__POSTER__": inline("quartz-wide.jpg"), "__MOBILE__": inline("quartz-tall.jpg")}.items():
    assert html.count(token) == 1, token
    html = html.replace(token, value)
(root / "Quartz-Cavern.html").write_text(html)
