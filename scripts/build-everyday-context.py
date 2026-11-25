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
for table, cap, minimum in zip(training, (1200, 2200), (4, 3)):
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

sample = random.Random(160).sample(list(evaluation.values()), 500)
write(prediction / "everyday-context.json", {"bigrams": tables[0], "trigrams": tables[1]})
write(root / "tests/fixtures/everyday-holdout.json", sample)
with args.archive.open("rb") as stream:
    checksum = hashlib.file_digest(stream, "sha256").hexdigest()
report = {"archiveSha256": checksum, "splitClauses": dict(split_counts), "sampleCases": len(sample),
          "contexts": [len(table) for table in tables], "pairs": [sum(map(len, table.values())) for table in tables]}
write(root / "corpus/tatoeba-context-counts.json", report)
print(json.dumps(report, indent=2))
