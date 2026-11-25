"""Export and count pinned ESDB candidates. Run after building the source database."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import unicodedata

parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--ranking-tiers", action="store_true")
parser.add_argument("--tier", type=int, choices=(35, 50, 60, 70, 80))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
report = {}
for tier in ([args.tier] if args.tier else (35, 50) if args.ranking_tiers else (60, 70, 80)):
    result = subprocess.check_output([
        sys.executable, "-X", "utf8", "scowl", "word-list", "--db",
        "lazywords-scowl.db", "--regions", "CA", "--space", "--hyphen",
        "--nosuggest", "vulgar-1,vulgar-2,vulgar-3,offensive-1,offensive-2,offensive-3",
        "--nosuggest-suffix", "/!", str(tier), "C", "1"
    ], cwd=args.source, encoding="utf-8")
    groups = {"single": set(), "hyphenated": set(), "multiword": set()}
    lowercase_single = set()
    excluded = 0
    for raw in result.splitlines():
        word = unicodedata.normalize("NFC", " ".join(raw.split()).lower())
        atoms = word.replace("-", " ").split(" ")
        if len(word) > 64 or not all(
            atom and atom[0].isalpha()
            and all(ch.isalpha() or unicodedata.category(ch).startswith("M") for ch in atom)
            for atom in atoms
        ):
            excluded += 1
            continue
        kind = "multiword" if " " in word else "hyphenated" if "-" in word else "single"
        groups[kind].add(word)
        if tier == 80 and kind == "single" and raw.strip() == raw.strip().lower():
            lowercase_single.add(word)
    report[tier] = {kind: len(words) for kind, words in groups.items()}
    report[tier]["excluded_rows"] = excluded
    if tier in (35, 50, 60, 70, 80):
        (args.output / f"en-CA-{tier}.json").write_text(
            json.dumps({**{kind: sorted(words) for kind, words in groups.items()}, **({"lowercaseSingle": sorted(lowercase_single)} if tier == 80 else {})}, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
report_name = (f"en-CA-{args.tier}-counts.json" if args.tier else
               "en-CA-ranking-counts.json" if args.ranking_tiers else "en-CA-counts.json")
(args.output / report_name).write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
print(json.dumps(report, indent=2))
