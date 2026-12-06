"""Compare a held-out literary overlay against the offline conversational model."""
from collections import Counter, defaultdict
from importlib import import_module
import json
from pathlib import Path
import random
import re
import sys

base = import_module("build-next-word")
TRAIN = ("austen-persuasion.txt", "bryant-stories.txt", "burgess-busterbrown.txt", "chesterton-thursday.txt")
TEST = ("chesterton-brown.txt", "edgeworth-parents.txt", "melville-moby_dick.txt")


def clauses(directory, names):
    for filename in names:
        for clause in re.split(r"[.!?;]", (directory / filename).read_text(encoding="utf8")):
            words = tuple(base.tokens(clause))
            if 2 <= len(words) <= 32 and all(len(word) <= 32 for word in words):
                yield words


def samples(clauses):
    for words in clauses:
        for position, expected in enumerate(words[1:], 1):
            yield words[max(0, position - 3):position], expected, position <= 2


def literary_model(directory, limits):
    unigram = Counter()
    rows = [defaultdict(Counter) for _ in range(3)]
    for left, expected, _ in samples(sorted(set(clauses(directory, TRAIN)))):
        unigram[expected] += 1
        for length, table in enumerate(rows[:len(left)], 1):
            table[" ".join(left[-length:])][expected] += 1
    return {
        "unigrams": (unigram.total(), unigram.most_common(16)),
        **{name: base.compact(table, limit, 2) for name, limit, table in
           zip(("bigrams", "trigrams", "fourgrams"), limits, rows)},
    }


def scores(model, left, early):
    result = base.distribution(model["unigrams"])
    for length, (name, prior) in enumerate(zip(("bigrams", "trigrams", "fourgrams"), (16, 6, 3)), 1):
        if len(left) >= length:
            result = base.interpolate(result, model[name].get(" ".join(left[-length:])), prior)
    if early and "initial" in model:
        result = base.interpolate(result, model["initial"].get(" ".join(left)), 18 if len(left) == 1 else 10)
    return result


def evaluate(main, overlay, examples, shares):
    tests = {share: [0, 0] for share in shares}
    for left, expected, early in examples:
        general = scores(main, left, early)
        literary = scores(overlay, left, early)
        candidates = set(general) | set(literary)
        for share in shares:
            ranked = sorted(candidates, key=lambda word: (
                -(1 - share) * general.get(word, 0) - share * literary.get(word, 0), word,
            ))[:3]
            tests[share][0] += ranked[0] == expected
            # Words with zero mixture mass are outside the current candidate set.
            tests[share][1] += expected in ranked and (general.get(expected, 0) > 0 or share > 0)
    return {"positions": len(examples), "firstAndTopThree": tests}


if __name__ == "__main__":
    directory, archive = map(Path, sys.argv[1:3])
    main = json.loads((base.ROOT / "src/prediction/next-word-model.json").read_text(encoding="utf8"))
    shares = (0, 0.125, 0.25, 0.5)
    literary = list(samples(clauses(directory, TEST)))
    written = random.Random(160).sample(literary, 30000)
    conversation = list(samples(words for split, words in base.examples(archive) if split == 1))
    for limits in ((250, 800, 300), (2500, 9000, 5000)):
        overlay = literary_model(directory, limits)
        print(json.dumps({"limits": limits, "written": evaluate(main, overlay, written, shares),
                          "conversation": evaluate(main, overlay, conversation, shares),
                          "overlayBytes": len(json.dumps(overlay, separators=(",", ":")))}, indent=2))
