"""Build the self-contained interactive page for GitHub Pages."""
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
subprocess.run([sys.executable, str(ROOT / "build.py")], check=True, cwd=ROOT)
html = (ROOT / "Quartz-Cavern.html").read_text()
assert '<html lang="en"' in html, "Publish the English interface"
assert "https://t.me/votposmotrim" in html, "Missing creator link"
assert not re.search(r"__[A-Z_]+__", html), "Unresolved build placeholder"

def play_mode(match):
    attributes = re.sub(r'\sdata-play="[^"]*"', '', match.group(1))
    return '<body' + attributes + ' data-play="true">'

html, count = re.subn(r"<body\b([^>]*)>", play_mode, html, count=1)
assert count == 1, "Expected a single page body"
destination = ROOT / "docs"
destination.mkdir(exist_ok=True)
(destination / "index.html").write_text(html)
(destination / ".nojekyll").touch()
print(f"Built {destination / 'index.html'} ({len(html.encode()):,} bytes)")
