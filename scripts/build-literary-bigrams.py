"""Build a bounded bigram table and a disjoint evaluation set from Gutenberg texts."""
from collections import Counter, defaultdict
from pathlib import Path
import argparse
import hashlib
import json
import random
import re

parser = argparse.ArgumentParser()
parser.add_argument("training", type=Path)
parser.add_argument("evaluation", type=Path)
args = parser.parse_args()
if args.training.read_bytes() == args.evaluation.read_bytes():
    parser.error("Training and evaluation texts must differ")

def sentences(path):
    text = path.read_text(encoding="utf-8-sig")
    body = re.search(r"^\*\*\* START OF THE PROJECT GUTENBERG EBOOK [^\n]+\n(.*?)^\*\*\* END OF THE PROJECT GUTENBERG EBOOK ", text, re.M | re.S)
    if body:
        content = body[1]
    elif text.startswith("[") and "]" in text.splitlines()[0]:
        content = text.split("\n", 1)[1]
    else:
        raise ValueError(f"Missing recognized text boundaries: {path}")
    return [re.findall(r"\b[a-z]+\b", sentence.lower()) for sentence in re.split(r"[.!?;]|\n\s*\n", content)]

root = Path(__file__).resolve().parent.parent
prediction = root / "src/prediction"
general = set(json.loads((prediction / "expanded-english.json").read_text(encoding="utf8")))
general.update(word.lower() for group in json.loads((prediction / "common.json").read_text()) for word in group["words"])
counts = defaultdict(Counter)
trigrams = defaultdict(Counter)
for words in sentences(args.training):
    for i, (left, right) in enumerate(zip(words, words[1:])):
        if len(left) <= 64 and 4 <= len(right) <= 64 and right in general:
            counts[left][right] += 1
            if i and len(words[i - 1]) <= 64:
                trigrams[f"{words[i - 1]} {left}"][right] += 1
table = {}
for left, followers in sorted(counts.items()):
    ranked = sorted(followers.items(), key=lambda item: (-item[1], item[0]))
    selected = [[word, count] for word, count in ranked[:12] if count >= 3]
    if selected:
        table[left] = selected

candidates = []
for words in sentences(args.evaluation):
    for i in range(1, len(words)):
        word = words[i]
        if len(word) >= 4 and word in general:
            candidates.append({"context": words[max(0, i - 3):i], "prefix": word[:3], "expected": word})

def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

write(prediction / "literary-bigrams.json", table)
trigram_table = {}
for context, followers in sorted(trigrams.items()):
    selected = sorted(
        ((word, count) for word, count in followers.items() if count >= 3),
        key=lambda item: (-item[1], item[0]),
    )[:6]
    if selected:
        trigram_table[context] = selected
write(prediction / "literary-trigrams.json", trigram_table)
write(root / "tests/fixtures/literary-holdout.json", random.Random(11).sample(candidates, 300))
print(json.dumps({
    "contexts": len(table), "pairs": sum(map(len, table.values())), "evaluationCases": 300,
    "trainingSha256": hashlib.sha256(args.training.read_bytes()).hexdigest(),
    "evaluationSha256": hashlib.sha256(args.evaluation.read_bytes()).hexdigest(),
}))
