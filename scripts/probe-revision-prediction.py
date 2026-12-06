"""Measure following-word evidence for a partially typed word inside a draft."""
from collections import Counter, defaultdict
from importlib import import_module
import json
from pathlib import Path
import sys

base = import_module("build-next-word")
MIN_LETTERS = 3


def record(rows, context, word):
    rows[context][word] += 1


def rank(unigrams, tables, left, typed, right, right_priors):
    scores = Counter(unigrams.get(typed, {}))
    backward = [(right[:width], table, prior) for width, (table, prior) in enumerate(zip(tables[2:], right_priors), 1)]
    forward = [(left[-width:], table, prior) for width, (table, prior) in enumerate(zip(tables[:2], (24, 12)), 1)]
    for context, table, prior in (*forward, *backward):
        if not prior:
            continue
        row = table.get(context)
        if not row:
            continue
        total, candidates = row
        for word in scores:
            scores[word] *= prior / (total + prior)
        for word, count in candidates:
            if word.startswith(typed) and word != typed:
                scores[word] += count / (total + prior)
    return sorted(scores, key=lambda word: (-scores[word], word))[:3]


def evaluate(unigrams, tables, sample, priors):
    first = top3 = 0
    for left, expected, right in sample:
        choices = rank(unigrams, tables, left, expected[:MIN_LETTERS], right, priors)
        first += bool(choices and choices[0] == expected)
        top3 += expected in choices
    return {"positions": len(sample), "top1": first, "top3": top3}


def main(archive):
    raw_unigrams = defaultdict(Counter)
    raw_tables = [defaultdict(Counter) for _ in range(4)]
    holdouts = {0: [], 1: [], 2: []}
    for split, words in base.examples(archive):
        for index, word in enumerate(words[1:-1], 1):
            if len(word) <= MIN_LETTERS or not word.isalpha():
                continue
            left = words[max(0, index - 2):index]
            right = words[index + 1:index + 3]
            if split in holdouts:
                holdouts[split].append((left, word, right))
                continue
            raw_unigrams[word[:MIN_LETTERS]][word] += 1
            record(raw_tables[0], left[-1:], word)
            record(raw_tables[2], right[:1], word)
            if len(left) == 2:
                record(raw_tables[1], left, word)
            if len(right) == 2:
                record(raw_tables[3], right, word)

    unigrams = {prefix: {word: count / counts.total() for word, count in counts.most_common(8)}
                for prefix, counts in raw_unigrams.items()}
    tables = [base.compact(table, cap, 2) for table, cap in zip(raw_tables, (3500, 7000, 3500, 7000))]
    choices = [(0, 0), (48, 0), (48, 24), (96, 48), (160, 80)]
    calibration = [(priors, evaluate(unigrams, tables, holdouts[0], priors)) for priors in choices]
    selected, _ = max(calibration, key=lambda row: (row[1]["top1"], row[1]["top3"]))
    print(json.dumps({"calibration": calibration, "selected": selected, "test": {
        str(split): {"forward": evaluate(unigrams, tables, holdouts[split], (0, 0)),
                     "selected": evaluate(unigrams, tables, holdouts[split], selected)}
        for split in (1, 2)
    }}, indent=2))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
