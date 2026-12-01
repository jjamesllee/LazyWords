"""Read the lesson body from the existing NASA Glenn source snapshots."""
import hashlib
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TRAINING = ("bernoulli-and-newton", "boundary-layer", "gas-properties-definitions", "thrust-force")
PAGES = ("lift-equation", "drag-equation", "forces-in-a-climb")


class LessonText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.main = False
        self.paragraph = None
        self.paragraphs = []

    def handle_starttag(self, tag, attrs):
        if tag == "main" and dict(attrs).get("id") == "main-content":
            self.main = True
        if self.main and tag == "p":
            self.paragraph = []

    def handle_data(self, data):
        if self.paragraph is not None:
            self.paragraph.append(data)

    def handle_endtag(self, tag):
        if tag == "p" and self.paragraph is not None:
            self.paragraphs.append("".join(self.paragraph))
            self.paragraph = None
        if tag == "main":
            self.main = False


def lesson(slug):
    raw = (ROOT / "corpus" / "sources" / f"nasa-{slug}.html").read_bytes()
    parser = LessonText()
    parser.feed(raw.decode("utf-8"))
    if not parser.paragraphs:
        raise ValueError(f"No main lesson paragraphs in {slug}")
    return parser.paragraphs, hashlib.sha256(raw).hexdigest()
