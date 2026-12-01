"""Build a deterministic technical evaluation sample from NASA Glenn lesson pages."""
from collections import Counter, defaultdict
import json
import random
import re
from nasa_lessons import ROOT, TRAINING, PAGES, lesson


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))

prediction = ROOT / "src/prediction"
known = set(read(prediction / "expanded-english.json"))
for filename in ("common.json", "engineering.json"):
    known.update(word.lower() for group in read(prediction / filename) for word in group["words"])

sample = []
sources = []
for slug in PAGES:
    paragraphs, digest = lesson(slug)
    candidates = {}
    for paragraph in paragraphs:
        for sentence in re.split(r"[.!?;]", paragraph):
            words = re.findall(r"\b[a-z]+\b", sentence.lower())
            for i, word in enumerate(words[1:], 1):
                if len(word) < 4 or word not in known:
                    continue
                previous = tuple(words[max(0, i - 3):i])
                candidates[previous, word] = {"context": previous, "prefix": word[:3], "expected": word, "lesson": slug}
    sample.extend(random.Random(slug).sample(list(candidates.values()), 60))
    sources.append({
        "url": f"https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/{slug}/",
        "sha256": digest,
        "eligibleCases": len(candidates),
    })
output = {"sources": sources, "cases": sample}
(ROOT / "tests/fixtures/technical-holdout.json").write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
print(f"Generated {len(sample)} technical evaluation cases")

if set(TRAINING) & set(PAGES):
    raise ValueError("Training and evaluation lessons overlap")
pairs = defaultdict(Counter)
training_sources = []
for slug in TRAINING:
    paragraphs, digest = lesson(slug)
    training_sources.append({"lesson": slug, "sha256": digest})
    for paragraph in paragraphs:
        for sentence in re.split(r"[.!?;]", paragraph):
            words = re.findall(r"\b[a-z]+\b", sentence.lower())
            for previous, word in zip(words, words[1:]):
                if len(previous) <= 64 and len(word) >= 4 and word in known:
                    pairs[previous][word] += 1
table = {}
for previous, frequencies in sorted(pairs.items()):
    followers = sorted(frequencies.items(), key=lambda row: (-row[1], row[0]))
    eligible = [row for row in followers[:8] if row[1] >= 2]
    if eligible:
        table[previous] = eligible
(prediction / "technical-bigrams.json").write_text(json.dumps(table, separators=(",", ":")) + "\n", encoding="utf-8")
(ROOT / "corpus/technical-bigram-sources.json").write_text(json.dumps(training_sources, indent=2) + "\n", encoding="utf-8")
print(f"Generated {sum(map(len, table.values()))} technical pairs across {len(table)} contexts")
