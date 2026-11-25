"""Build a narrow single-word engineering subset from pinned Kaikki topic exports."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import unicodedata

parser = argparse.ArgumentParser()
parser.add_argument("sources", type=Path, nargs="+")
args = parser.parse_args()
root = Path(__file__).resolve().parent.parent
prediction = root / "src/prediction"

def read(path):
    return json.loads(path.read_text(encoding="utf-8"))

topics = {
    "mechanical": {"mechanical-engineering", "mechanics", "aerospace", "aeronautics", "civil-engineering", "manufacturing", "acoustics", "fluid-dynamics"},
    "thermodynamics": {"thermodynamics", "heat-transfer", "cryogenics", "refrigeration", "statistical-mechanics"},
    "materials": {"materials-science", "metallurgy", "polymer-chemistry", "ceramics", "crystallography", "solid-state-physics"},
    "mathematics": {"mathematics", "category-theory", "algebra", "geometry", "calculus", "statistics", "computing-theory"},
    "computing": {"computing", "programming", "software", "databases", "networking", "computer-graphics", "computer-hardware",
                  "electrical-engineering", "electronics", "telecommunications", "electromagnetism", "signal-processing"},
}
excluded_tags = {"obsolete", "archaic", "rare", "dated", "historical", "slang", "offensive", "vulgar",
                 "derogatory", "humorous", "abbreviation", "initialism", "acronym", "alt-of", "form-of"}
excluded_topics = {"weaponry", "firearms", "military", "war", "politics", "entertainment"}
general = set(read(prediction / "expanded-english.json"))
general.update(word.lower() for group in read(prediction / "common.json") for word in group["words"])
technical = {word.lower() for group in read(prediction / "engineering.json") for word in group["words"]}
technical.update(word.lower() for pack in read(prediction / "pack-terms.json").values() for word in pack)
technical.update(read(prediction / "nist-computing.json"))
technical.update(row["completion"] for row in read(root / "corpus/wikidata-technical.json") if row["completion"])

domains = defaultdict(set)
shape_counts = defaultdict(set)
records = 0
source_hashes = {}
def entries():
    for path in args.sources:
        with path.open("rb") as stream:
            source_hashes[path.name] = hashlib.file_digest(stream, "sha256").hexdigest()
        with path.open(encoding="utf-8") as stream:
            yield from stream

for line in entries():
    entry = json.loads(line)
    records += 1
    if entry.get("lang_code") != "en" or entry.get("pos") not in {"noun", "verb", "adj", "adv"}:
        continue
    raw = entry["word"]
    word = unicodedata.normalize("NFC", raw)
    if word != word.lower() or not 4 <= len(word) <= 48:
        continue
    qualifying = set()
    for sense in entry.get("senses", []):
        tags = set(sense.get("tags", []))
        domains_in_sense = set(sense.get("topics", []))
        if tags & excluded_tags or domains_in_sense & excluded_topics or sense.get("form_of") or sense.get("alt_of"):
            continue
        # Kaikki includes ancestor topics. Do not classify every computing term as mathematics.
        if domains_in_sense & {"computing", "engineering"}:
            domains_in_sense.discard("mathematics")
        qualifying.update(pack for pack, labels in topics.items() if domains_in_sense & labels)
    if not qualifying:
        continue
    shape = ("single" if word.isalpha() else "phrase" if " " in word else "hyphenated" if "-" in word else "other")
    shape_counts[shape].add(word)
    if shape == "single":
        for pack in qualifying:
            domains[pack].add(word)

selected = {pack: sorted(domains[pack] - general - technical) for pack in topics}
union = set().union(*map(set, selected.values()))
report = {
    "source": "https://kaikki.org/dictionary/English/topics/jI/engineering/index.html",
    "sources": source_hashes,
    "records": records,
    "eligibleByShape": {shape: len(words) for shape, words in sorted(shape_counts.items())},
    "eligibleSingleByCategory": {pack: len(domains[pack]) for pack in topics},
    "singleOverlapGeneral": len(shape_counts["single"] & general),
    "singleOverlapTechnical": len(shape_counts["single"] & technical),
    "newAssignmentCounts": {pack: len(words) for pack, words in selected.items()},
    "newUniqueSingleForms": len(union),
}
(root / "corpus/kaikki-engineering-counts.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
(prediction / "kaikki-technical.json").write_text(json.dumps(selected, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
print(json.dumps(report, indent=2))
