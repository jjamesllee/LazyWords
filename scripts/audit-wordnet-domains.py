"""Audit word forms explicitly tagged with a selected Open English WordNet topic."""
import argparse
from collections import defaultdict
import gzip
import hashlib
import json
from pathlib import Path
import unicodedata
import xml.etree.ElementTree as ET

parser = argparse.ArgumentParser()
parser.add_argument("input", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--candidates", type=Path)
parser.add_argument("--general", required=True, type=Path, nargs=2)
args = parser.parse_args()

topics = {
    "mechanical": {"engineering", "mechanical engineering", "aeronautics", "aerospace engineering"},
    "thermodynamics": {"thermodynamics", "heat transfer"},
    "materials": {"materials science", "metallurgy", "polymer chemistry"},
    "mathematics": {"mathematics", "arithmetic", "algebra", "geometry", "statistics", "calculus", "trigonometry"},
    "computing": {"computer science", "computing", "computer programming", "computer technology", "information technology"},
}

def normalize(value):
    return unicodedata.normalize("NFC", " ".join(value.lower().split()))

labels = defaultdict(set)
domains = defaultdict(set)
version = None
with gzip.open(args.input, "rb") as source:
    for _, node in ET.iterparse(source, events=("end",)):
        if node.tag == "LexicalEntry":
            lemma = node.find("Lemma")
            if lemma is not None:
                word = normalize(lemma.attrib["writtenForm"])
                for sense in node.findall("Sense"):
                    labels[sense.attrib["synset"]].add(word)
            node.clear()
        elif node.tag == "Synset":
            for link in node.findall("SynsetRelation"):
                if link.attrib["relType"] == "domain_topic":
                    domains[node.attrib["id"]].add(link.attrib["target"])
                elif link.attrib["relType"] == "has_domain_topic":
                    domains[link.attrib["target"]].add(node.attrib["id"])
            node.clear()
        elif node.tag == "Lexicon":
            version = node.attrib.get("version")

matched = {pack: sorted({name for topic in domains.values() for uid in topic
                        for name in labels[uid] & names}) for pack, names in topics.items()}
packs = {pack: set() for pack in topics}
for uid, links in domains.items():
    tagged = set().union(*(labels[target] for target in links))
    for pack, names in topics.items():
        if tagged & names:
            packs[pack].update(labels[uid])

def form_type(word):
    atoms = word.replace("-", " ").split()
    if not atoms or len(word) > 64 or not all(atom.isalpha() for atom in atoms):
        return "other"
    if " " in word:
        return "phrase"
    if "-" in word:
        return "hyphenated"
    return "single" if len(word) >= 2 else "other"

def counts(words):
    return {kind: sum(form_type(word) == kind for word in words)
            for kind in ("single", "hyphenated", "phrase", "other")}

starter, expansion = [json.loads(path.read_text(encoding="utf-8")) for path in args.general]
general = set(expansion) | {normalize(word) for group in starter for word in group["words"]}
merged = set().union(*packs.values())
single = {word for word in merged if form_type(word) == "single"}
with args.input.open("rb") as source:
    checksum = hashlib.file_digest(source, "sha256").hexdigest()
report = {
    "version": version,
    "sha256": checksum,
    "domainTaggedSynsets": len(domains),
    "matchedTopics": matched,
    "packCandidates": {pack: counts(words) for pack, words in packs.items()},
    "uniqueCandidates": counts(merged),
    "crossPackDuplicateAssignments": sum(map(len, packs.values())) - len(merged),
    "singleWordOverlapWithGeneral": len(single & general),
    "singleWordsOutsideGeneral": len(single - general),
}
args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
print(json.dumps(report, indent=2))

if args.candidates:
    candidates = {
        pack: sorted(word for word in words if form_type(word) == "single" and word not in general)
        for pack, words in packs.items()
    }
    args.candidates.write_text(json.dumps(candidates, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
