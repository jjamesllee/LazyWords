"""Build bounded everyday English context tables from Tatoeba's CC0 export."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import random
import re
import tarfile

parser = argparse.ArgumentParser()
parser.add_argument("archive", type=Path)
parser.add_argument("--output", type=Path, help="Write an experimental context table without updating the holdout.")
parser.add_argument("--contraction-holdout", type=Path, help="Also write the separate contraction diagnostic sample.")
args = parser.parse_args()
root = Path(__file__).resolve().parent.parent
prediction = root / "src/prediction"

def read(path):
    return json.loads(path.read_text(encoding="utf8"))

def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8")

general = set(read(prediction / "expanded-english.json"))
general.update(word.lower() for group in read(prediction / "common.json") for word in group["words"])
training = [defaultdict(Counter), defaultdict(Counter)]
evaluation = {}
seen = set()
contractions = [defaultdict(Counter), defaultdict(Counter)]
contraction_evaluation = {}
contraction_seen = set()
split_counts = Counter()
with tarfile.open(args.archive, "r:bz2") as archive:
    entry = next(member for member in archive.getmembers() if member.name == "sentences_CC0.csv")
    with archive.extractfile(entry) as stream:
        for row in stream:
            fields = row.decode("utf8").rstrip("\r\n").split("\t")
            if len(fields) != 4 or fields[1] != "eng":
                continue
            for clause in re.split(r"[.!?;]", fields[2]):
                words = tuple(re.findall(r"[a-z]+", clause.lower()))
                if not 3 <= len(words) <= 32 or words in seen:
                    continue
                seen.add(words)
                digest = hashlib.sha256(" ".join(words).encode()).digest()
                held_out = int.from_bytes(digest[:2], "big") % 10 == 0
                split_counts["evaluation" if held_out else "training"] += 1
                if not args.output or args.contraction_holdout:
                    apostrophe_words = tuple(re.findall(r"[a-z]+(?:'[a-z]+)*", clause.lower().replace("’", "'")))
                    if apostrophe_words not in contraction_seen and any("'" in word for word in apostrophe_words):
                        contraction_seen.add(apostrophe_words)
                        for i, word in enumerate(apostrophe_words[1:], 1):
                            context = apostrophe_words[max(0, i - 2):i]
                            if not any("'" in left for left in context) or not 4 <= len(word) <= 48 or word not in general:
                                continue
                            if held_out and args.contraction_holdout:
                                contraction_evaluation[context, word] = {"context": context, "prefix": word[:3], "expected": word}
                            elif not held_out:
                                for size, table in enumerate(contractions, 1):
                                    left = context[-size:]
                                    if len(left) == size and any("'" in token for token in left):
                                        table[" ".join(left)][word] += 1
                for i, word in enumerate(words[1:], 1):
                    if not 4 <= len(word) <= 48 or word not in general:
                        continue
                    if held_out:
                        context = words[max(0, i - 3):i]
                        evaluation[context, word] = {"context": context, "prefix": word[:3], "expected": word}
                    else:
                        for size, table in enumerate(training, 1):
                            if i >= size and all(len(left) <= 48 for left in words[i-size:i]):
                                table[" ".join(words[i-size:i])][word] += 1

tables = []
limits = (3000, 6000) if args.output and not args.contraction_holdout else (1200, 2200)
minimums = (2, 2) if args.output and not args.contraction_holdout else (4, 3)
for table, cap, minimum in zip(training, limits, minimums):
    out = {}
    ranked_contexts = sorted(table.items(), key=lambda entry: (-sum(entry[1].values()), entry[0]))
    for context, followers in ranked_contexts:
        selected = sorted(
            ((word, count) for word, count in followers.items() if count >= minimum),
            key=lambda entry: (-entry[1], entry[0]),
        )[:8]
        if selected:
            out[context] = selected
        if len(out) == cap:
            break
    tables.append(out)

if not args.output or args.contraction_holdout:
    for table, observed, cap in zip(tables, contractions, (160, 300)):
        for context, followers in sorted(observed.items(), key=lambda row: (-row[1].total(), row[0]))[:cap]:
            candidates = sorted(((word, count) for word, count in followers.items() if count >= 2),
                                key=lambda row: (-row[1], row[0]))[:8]
            if candidates:
                table[context] = candidates
    if args.contraction_holdout:
        write(args.contraction_holdout, list(contraction_evaluation.values()))

if args.output:
    write(args.output, {"bigrams": tables[0], "trigrams": tables[1]})
    raise SystemExit

sample = random.Random(160).sample(list(evaluation.values()), 500)
write(prediction / "everyday-context.json", {"bigrams": tables[0], "trigrams": tables[1]})
write(root / "tests/fixtures/everyday-holdout.json", sample)
with args.archive.open("rb") as stream:
    checksum = hashlib.file_digest(stream, "sha256").hexdigest()
report = {"archiveSha256": checksum, "splitClauses": dict(split_counts), "sampleCases": len(sample),
          "contexts": [len(table) for table in tables], "pairs": [sum(map(len, table.values())) for table in tables]}
write(root / "corpus/tatoeba-context-counts.json", report)
print(json.dumps(report, indent=2))
