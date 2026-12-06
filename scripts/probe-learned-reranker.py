"""Fit a compact log-linear reranker over offline n-gram predictions."""
from importlib import import_module
import json
from math import log, log1p
from pathlib import Path
import sys

import numpy as np

base = import_module("build-next-word")


def observations(source, model, partition):
    for split, words in base.examples(source):
        if split != partition:
            continue
        for index, word in enumerate(words[1:], 1):
            left = words[max(0, index - 3):index]
            raw_context = ("", *left) if index <= 2 else left
            ranking = base.rank(model, raw_context, 4, priors=tuple(model["priors"]))
            yield left, index <= 2, word, [candidate for candidate, _ in ranking]


def features(model, context, early):
    rows = [
        model["unigrams"],
        model["bigrams"].get(context[-1]),
        model["trigrams"].get(" ".join(context[-2:])) if len(context) >= 2 else None,
        model["fourgrams"].get(" ".join(context)) if len(context) == 3 else None,
        model["initial"].get(" ".join(context)) if early else None,
    ]
    candidates = sorted({word for row in rows if row for word, _ in row[1]})
    vectors = np.zeros((len(candidates), len(rows) * 3 + 1), dtype=np.float32)
    index = {word: position for position, word in enumerate(candidates)}
    for feature, row in enumerate(rows):
        if not row:
            continue
        total, pairs = row
        for word, count in pairs:
            position = index[word]
            vectors[position, feature * 3:feature * 3 + 3] = count / total, log1p(count) / 10, 1
    scores = base.distribution(rows[0])
    for row, prior in zip(rows[1:], (*model["priors"], 18 if len(context) == 1 else 10)):
        scores = base.interpolate(scores, row, prior)
    vectors[:, -1] = [log(scores.get(word, 0) + 1e-9) for word in candidates]
    return candidates, vectors


def encoded(source, model, partition):
    for context, early, word, baseline in observations(source, model, partition):
        candidates, matrix = features(model, context, early)
        yield candidates, matrix, word, baseline


def fit(training, residual=False):
    prior = np.zeros(16, dtype=np.float64)
    prior[-1] = 1 if residual else 0
    weights = prior.copy()
    rng = np.random.default_rng(160)
    for epoch in range(5):
        order = rng.permutation(len(training))
        for offset in range(0, len(order), 128):
            batch = [training[position] for position in order[offset:offset + 128]]
            gradient = np.zeros_like(weights)
            for matrix, target in batch:
                logits = matrix @ weights
                probability = np.exp(logits - logits.max())
                probability /= probability.sum()
                probability[target] -= 1
                gradient += probability @ matrix
            if not residual:
                gradient[-1] = 0
            weights -= (0.4 / (1 + epoch * 0.5)) * (gradient / len(batch) + 0.005 * (weights - prior))
    return weights


def evaluate(samples, weights):
    total = available = base_first = base_three = model_first = model_three = 0
    for candidates, matrix, word, original in samples:
        scores = matrix @ weights
        best = sorted(range(len(candidates)), key=lambda index: (-scores[index], candidates[index]))[:3]
        predictions = [candidates[index] for index in best]
        total += 1
        available += word in candidates
        base_first += original[0] == word
        base_three += word in original
        model_first += predictions[0] == word
        model_three += word in predictions
    return {"positions": total, "candidateCoverage": available, "baseline": [base_first, base_three],
            "reranker": [model_first, model_three]}


if __name__ == "__main__":
    source = Path(sys.argv[1])
    model = json.loads((base.ROOT / "src/prediction/next-word-model.json").read_text(encoding="utf8"))
    training = [(matrix, candidates.index(word))
                for candidates, matrix, word, _ in encoded(source, model, 0) if word in candidates]
    for residual in (False, True):
        weights = fit(training, residual=residual)
        print(json.dumps({"examplesWithCandidate": len(training), "residual": residual,
                          "test": evaluate(encoded(source, model, 1), weights)}, indent=2))
