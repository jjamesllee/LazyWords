import argparse
import csv
import hashlib
import json
from collections import defaultdict
from pathlib import Path
import unicodedata

parser = argparse.ArgumentParser(description="Count candidate labels in NASA's thesaurus hierarchy")
parser.add_argument("input", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()

roots = {
    "mechanical": {"aerospace engineering", "mechanical engineering"},
    "thermodynamics": {"thermodynamics", "heat transfer"},
    "materials": {"materials science", "metallurgy", "materials engineering"},
    "mathematics": {"mathematics", "~ mathematics"},
    "computing": {"computer science", "computer programming", "computer systems"},
}
labels = {}
children = defaultdict(set)
with args.input.open(encoding="utf-8-sig", newline="") as stream:
    for number, fields in enumerate(csv.reader(stream), 1):
        if not fields:
            continue
        row = next(csv.reader(fields)) if len(fields) == 1 else fields
        if len(row) != 7:
            raise ValueError(f"Unexpected NASA thesaurus row {number}")
        first, label, kind, relationship, second, related, related_kind = row
        if number == 1 and first == "Key UID":
            continue
        if kind == "NASA Thesaurus":
            labels[first] = label
        if related_kind == "NASA Thesaurus":
            labels[second] = related
        if kind == related_kind == "NASA Thesaurus":
            if relationship == "BT":
                children[second].add(first)
            elif relationship == "NT":
                children[first].add(second)

def normalize(label):
    return unicodedata.normalize("NFC", " ".join(label.lower().split()))

def format_of(word):
    atoms = word.replace("-", " ").split(" ")
    if not all(atom.isalpha() for atom in atoms) or len(word) > 64:
        return "other"
    return "phrase" if " " in word else "hyphenated" if "-" in word else "single"

def count(forms):
    return {kind: sum(format_of(form) == kind for form in forms)
            for kind in ("single", "hyphenated", "phrase", "other")}

packs = {}
matched = {}
for pack, names in roots.items():
    pending = [uid for uid, label in labels.items() if normalize(label) in names]
    matched[pack] = sorted({labels[uid] for uid in pending})
    visited = set()
    while pending:
        uid = pending.pop()
        if uid in visited:
            continue
        visited.add(uid)
        pending.extend(children[uid] - visited)
    packs[pack] = {normalize(labels[uid]) for uid in visited}

all_forms = set().union(*packs.values())
report = {
    "sourceSha256": hashlib.file_digest(args.input.open("rb"), "sha256").hexdigest(),
    "descriptorIds": len(labels),
    "allDescriptorForms": count({normalize(label) for label in labels.values()}),
    "matchedRoots": matched,
    "packCandidates": {pack: count(forms) for pack, forms in packs.items()},
    "uniquePackCandidates": count(all_forms),
    "crossPackDuplicateAssignments": sum(map(len, packs.values())) - len(all_forms),
}
args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
print(json.dumps(report, indent=2))
