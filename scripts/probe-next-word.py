"""Compare longer contexts, coverage and sparse skip contexts without writing a model."""
from collections import Counter, defaultdict
import json
from math import log1p
from pathlib import Path
import sys

from importlib import import_module

base = import_module("build-next-word")
CLASSES = {
    word: group
    for group, words in (
        ("<third-person>", ("he", "she", "it")),
        ("<plural-person>", ("we", "they")),
        ("<possessive>", ("my", "your", "his", "her", "its", "our", "their")),
        ("<singular-demonstrative>", ("this", "that")),
        ("<plural-demonstrative>", ("these", "those")),
    )
    for word in words
}


def word_classes(context):
    return tuple(CLASSES.get(word, word) for word in context)


class ClassBackoff(dict):
    def get(self, key, default=None):
        return super().get(word_classes(key), default)


def pack(rows, limit, min_count, concentrated=False):
    ranked = []
    for context, counts in rows.items():
        candidates = sorted(
            ((word, count) for word, count in counts.items() if count >= min_count),
            key=lambda item: (-item[1], item[0]),
        )[:8]
        if not candidates:
            continue
        total = counts.total()
        utility = candidates[0][1] * log1p(candidates[0][1] / total) if concentrated else total
        ranked.append((-utility, context, (total, candidates)))
    return {context: row for _, context, row in sorted(ranked)[:limit]}


def evaluate(unigram, sample, priors):
    first = top3 = 0
    for context, expected in sample:
        scores = base.distribution(unigram)
        for positions, table, prior in priors:
            if len(context) >= -min(positions):
                key = tuple(context[position] for position in positions)
                scores = base.interpolate(scores, table.get(key), prior)
        choices = sorted(scores, key=lambda word: (-scores[word], word))[:3]
        first += choices[0] == expected
        top3 += expected in choices
    return {"positions": len(sample), "top1": first, "top3": top3}


def main(archive):
    counts = Counter()
    adjacent = [defaultdict(Counter) for _ in range(5)]
    skipped = defaultdict(Counter)
    initial = [defaultdict(Counter), defaultdict(Counter)]
    class_counts = defaultdict(Counter)
    holdouts = {0: [], 1: [], 2: []}
    for split, words in base.examples(archive):
        for position, word in enumerate(words[1:], 1):
            context = words[max(0, position - 5):position]
            if split in holdouts:
                holdouts[split].append((("", *context) if position <= 2 else context, word))
                continue
            counts[word] += 1
            for length, table in enumerate(adjacent[:len(context)], 1):
                table[context[-length:]][word] += 1
            if len(context) >= 3:
                skipped[context[-3], context[-1]][word] += 1
            if position <= 2:
                initial[position - 1][("", *context)][word] += 1
            if position >= 2:
                observed = context[-2:]
                generalized = word_classes(observed)
                if observed != generalized:
                    class_counts[generalized][word] += 1
    unigram = (counts.total(), sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:16])
    models = {}
    for name, limits, floor, concentrated in (
        ("baseline", (2400, 12000, 12000), 2, False),
        ("long", (2400, 12000, 12000, 8000, 3500), 2, False),
        ("repeatedWide", (5000, 26000, 26000), 2, False),
        ("medium", (3200, 16000, 12000), 1, False),
        ("wide", (5000, 26000, 26000), 1, False),
        ("concentrated", (2400, 12000, 12000), 2, True),
        ("longWide", (5000, 26000, 26000, 8000, 3500), 1, True),
    ):
        models[name] = [
            (tuple(range(-length, 0)), pack(table, limit, floor, concentrated), prior)
            for length, (table, limit, prior) in enumerate(zip(adjacent, limits, (16, 6, 3, 4, 5)), 1)
        ]
    skip = pack(skipped, 10000, 2, True)
    models["skip"] = [((-3, -1), skip, 30), *models["baseline"]]
    models["sentenceInitial"] = [*models["repeatedWide"], *[
        (tuple(range(-length, 0)), pack(table, limit, 2), prior)
        for length, table, limit, prior in zip((2, 3), initial, (1200, 2800), (18, 10))
    ]]
    class_rows = ClassBackoff(pack(class_counts, 6500, 3))
    models["classBackoff"] = [*models["sentenceInitial"][:1], ((-2, -1), class_rows, 30), *models["sentenceInitial"][1:]]
    calibration = {name: evaluate(unigram, holdouts[0], model) for name, model in models.items()}
    selected = max(calibration, key=lambda name: (calibration[name]["top1"], calibration[name]["top3"]))
    report = {
        "calibration": calibration,
        "tableBytes": {name: sum(len(json.dumps((" ".join(key), value), separators=(",", ":")))
                                 for _, table, _ in model for key, value in table.items())
                       for name, model in models.items()},
        "selected": selected,
        "test": {
            str(split): {name: evaluate(unigram, holdouts[split], models[name]) for name in ("baseline", selected)}
            for split in (1, 2)
        },
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
