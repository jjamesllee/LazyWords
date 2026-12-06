"""Train and evaluate the offline next-word model from the existing Tatoeba CC0 archive."""
from collections import Counter, defaultdict
import hashlib
from itertools import pairwise
import json
from math import log, log1p, sqrt
from pathlib import Path
import re
import sys
import tarfile
from time import perf_counter

from nasa_lessons import PAGES, TRAINING, lesson

ROOT = Path(__file__).resolve().parents[1]
TOKEN = re.compile(r"[a-z]+(?:'[a-z]+)*")
MAX_CANDIDATES = 8
DEFAULT_PRIORS = (48, 20, 10)
PRACTICE_PRIORS = (16, 6, 3)


def tokens(text):
    return TOKEN.findall(text.lower().replace("’", "'"))


def examples(archive):
    seen = set()
    with tarfile.open(archive, "r:bz2") as source:
        with source.extractfile("sentences_CC0.csv") as stream:
            for raw in stream:
                parts = raw.decode("utf8").split("\t", 3)
                if len(parts) != 4 or parts[1] != "eng":
                    continue
                for clause in re.split(r"[.!?;]", parts[2]):
                    words = tuple(tokens(clause))
                    if not 2 <= len(words) <= 32 or any(len(word) > 32 for word in words) or words in seen:
                        continue
                    seen.add(words)
                    digest = hashlib.sha256(" ".join(words).encode()).digest()
                    yield int.from_bytes(digest[:4], "big") % 10, words


def compact(rows, limit, floor, follower_limit=lambda total: MAX_CANDIDATES):
    def key(item):
        context, counts = item
        return -counts.total(), context

    result = {}
    for context, counts in sorted(rows.items(), key=key):
        total = counts.total()
        candidates = sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:follower_limit(total)]
        candidates = [pair for pair in candidates if pair[1] >= floor]
        if candidates:
            result[context] = (total, candidates)
        if len(result) == limit:
            break
    return result


def distribution(row):
    if not row:
        return {}
    total, pairs = row
    return {word: count / total for word, count in pairs}


def interpolate(scores, row, prior):
    if not row:
        return scores
    weight = row[0] / (row[0] + prior)
    result = {word: score * (1 - weight) for word, score in scores.items()}
    for word, probability in distribution(row).items():
        result[word] = result.get(word, 0) + weight * probability
    return result


def nearest_contexts(rows):
    """Use sparse normalized distributional vectors built only from training continuations."""
    documents = Counter(word for _, pairs in rows.values() for word, _ in pairs)
    vectors = {}
    inverted = defaultdict(list)
    for context, (_, pairs) in rows.items():
        vector = {word: log1p(count) / sqrt(documents[word]) for word, count in pairs}
        norm = sqrt(sum(weight * weight for weight in vector.values()))
        vectors[context] = {word: weight / norm for word, weight in vector.items()}
        for word, weight in vectors[context].items():
            inverted[word].append((context, weight))
    result = {}
    for context, vector in vectors.items():
        similarities = Counter()
        for word, weight in vector.items():
            for other, component in inverted[word]:
                if other != context:
                    similarities[other] += weight * component
        if similarities:
            other, similarity = min(similarities.items(), key=lambda pair: (-pair[1], pair[0]))
            if similarity >= 0.65:
                result[context] = rows[other]
    return result


def rank(model, context, order=3, neighbors=None, domain=None, priors=DEFAULT_PRIORS):
    scores = distribution(model["unigrams"])
    clause_start = context[0] == ""
    if clause_start:
        context = context[1:]
    previous = context[-1]
    if neighbors and previous in neighbors:
        scores = interpolate(scores, neighbors[previous], 120)
    if order >= 2:
        scores = interpolate(scores, model["bigrams"].get(previous), priors[0])
    if order >= 3 and len(context) >= 2:
        scores = interpolate(scores, model["trigrams"].get(" ".join(context[-2:])), priors[1])
    if order >= 4 and len(context) >= 3:
        scores = interpolate(scores, model["fourgrams"].get(" ".join(context[-3:])), priors[2])
    if clause_start and "initial" in model:
        scores = interpolate(scores, model["initial"].get(" ".join(context)), 18 if len(context) == 1 else 10)
    if domain:
        scores = interpolate(scores, domain[0].get(previous), 24)
        if len(context) >= 2:
            scores = interpolate(scores, domain[1].get(" ".join(context[-2:])), 8)
    return sorted(scores.items(), key=lambda item: (-item[1], item[0]))[:3]


def evaluate(model, sample, order=3, neighbors=None, gated=False, domain=None, priors=DEFAULT_PRIORS):
    top_one = top_three = offered = correct_offers = 0
    started = perf_counter()
    for context, expected in sample:
        guesses = rank(model, context, order, neighbors, domain, priors)
        correct = guesses[0][0] == expected
        top_one += correct
        top_three += any(word == expected for word, _ in guesses)
        if context[0] == "":
            context = context[1:]
        context_key = " ".join(context[-(order - 1):])
        qualified = model["qualified"].get(context_key) or model["qualified"].get(" ".join(context[-2:]))
        if not gated or qualified == guesses[0][0]:
            offered += 1
            correct_offers += correct
    return {
        "samples": len(sample),
        "top1": top_one,
        "top3": top_three,
        "offered": offered,
        "correctOffers": correct_offers,
        "microsecondsPerLookup": round((perf_counter() - started) * 1e6 / len(sample), 2),
    }


def neural_probe(training, calibration, test):
    """Optional compact positional-embedding classifier. No neural weights are shipped."""
    import numpy as np

    rng = np.random.default_rng(160)
    counts = Counter(word for _, word in training)
    words = [word for word, _ in counts.most_common(512)]
    output = {word: index for index, word in enumerate(words)}
    common = Counter(word for context, _ in training for word in context)
    vocabulary = {word: index for index, (word, _) in enumerate(common.most_common(1024), 2)}

    def encode(sample):
        contexts = [context[1:] if context[0] == "" else context for context, _ in sample]
        left = np.array([
            [vocabulary.get(context[-2], 1) if len(context) > 1 else 0, vocabulary.get(context[-1], 1)]
            for context in contexts
        ], dtype=np.int32)
        expected = np.array([output.get(word, -1) for _, word in sample], dtype=np.int32)
        return left, expected

    train_context, train_word = encode(training)
    valid = np.flatnonzero(train_word >= 0)
    embeddings = rng.normal(0, 0.1, (2, len(vocabulary) + 2, 24)).astype(np.float32)
    decoder = rng.normal(0, 0.03, (48, len(words))).astype(np.float32)
    bias = np.log(np.array([counts[word] for word in words], dtype=np.float32))

    def features(context):
        return embeddings[np.arange(2), context].reshape(-1, 48)

    for _ in range(4):
        batch_order = rng.permutation(valid)[:120000]
        for start in range(0, len(batch_order), 512):
            batch = batch_order[start:start + 512]
            left, target = train_context[batch], train_word[batch]
            hidden = features(left)
            logits = hidden @ decoder + bias
            probabilities = np.exp(logits - logits.max(axis=1, keepdims=True))
            probabilities /= probabilities.sum(axis=1, keepdims=True)
            probabilities[np.arange(len(batch)), target] -= 1
            gradient = probabilities * (0.4 / len(batch))
            hidden_gradient = (gradient @ decoder.T).reshape(-1, 2, 24)
            decoder -= hidden.T @ gradient
            bias -= gradient.sum(axis=0)
            for side in range(2):
                np.add.at(embeddings[side], left[:, side], -hidden_gradient[:, side])

    def score(sample):
        left, target = encode(sample)
        best, alternatives, confidence = [], [], []
        start = perf_counter()
        for offset in range(0, len(left), 512):
            logits = features(left[offset:offset + 512]) @ decoder + bias
            top = logits.argmax(axis=1)
            best.extend(top)
            alternatives.extend(np.argpartition(logits, -3, axis=1)[:, -3:])
            confidence.extend(1 / np.exp(logits - logits.max(axis=1, keepdims=True)).sum(axis=1))
        accuracy = np.asarray(best) == target
        top_three = np.any(np.asarray(alternatives) == target[:, None], axis=1)
        return accuracy, top_three, np.asarray(confidence), (perf_counter() - start) / len(sample)

    cal_hits, _, cal_confidence, _ = score(calibration)
    threshold = 1
    for value in (0.40, 0.50, 0.60, 0.70, 0.80, 0.90):
        selected = cal_confidence >= value
        if selected.sum() >= 40 and cal_hits[selected].mean() >= 0.8:
            threshold = value
            break
    hits, top_three, confidence, elapsed = score(test)
    selected = confidence >= threshold
    return {
        "samples": len(test), "top1": int(hits.sum()), "top3": int(top_three.sum()),
        "offered": int(selected.sum()), "correctOffers": int(hits[selected].sum()),
        "threshold": threshold, "batchMicrosecondsPerLookup": round(elapsed * 1e6, 2),
        "parameterBytes": embeddings.nbytes + decoder.nbytes + bias.nbytes,
    }


def qualified_contexts(model, calibration, order, table, priors=DEFAULT_PRIORS):
    support, hits = Counter(), Counter()
    for context, expected in calibration:
        if context[0] == "":
            context = context[1:]
        context_key = " ".join(context[-(order - 1):])
        if context_key in table:
            support[context_key] += 1
            hits[context_key] += rank(model, context, order, priors=priors)[0][0] == expected
    # Pool small samples toward an even prior. Only keep exact contexts with repeated evidence.
    return {
        context: rank(model, context.split(" "), order, priors=priors)[0][0]
        for context, total in sorted(support.items())
        if total >= 8 and (hits[context] + 1) / (total + 2) >= 0.80
    }


def confidence_probe(model, calibration, test):
    """Calibrate a conservative score threshold without looking at test labels."""
    def predictions(sample):
        for context, expected in sample:
            choices = rank(model, context, 4, priors=PRACTICE_PRIORS)
            yield choices[0][1], choices[0][0] == expected

    def summary(rows, threshold):
        hits = [correct for score, correct in rows if score >= threshold]
        return {"offered": len(hits), "correctOffers": sum(hits)}

    calibration_rows = list(predictions(calibration))
    thresholds = (0.45, 0.50, 0.55, 0.60, 0.65, 0.70, 0.75, 0.80)
    calibration_report = []
    selected = None
    for threshold in thresholds:
        result = summary(calibration_rows, threshold)
        count = result["offered"]
        # Bound selection across the fixed threshold grid. Correlated word positions
        # make this an exploratory bound, not a production guarantee.
        lower = result["correctOffers"] / count - sqrt(log(len(thresholds) / 0.05) / (2 * count)) if count else 0
        calibration_report.append({"threshold": threshold, **result, "estimatedLowerPrecision": round(max(0, lower), 4)})
        if selected is None and lower >= 0.8:
            selected = threshold
    return {"calibration": calibration_report, "selected": selected,
            "test": summary(predictions(test), selected) if selected is not None else None}


def technical_probe(model):
    def clauses(pages):
        return {
            tuple(tokens(clause))
            for slug in pages for paragraph in lesson(slug)[0]
            for clause in re.split(r"[.!?;]", paragraph)
        }

    training = clauses(TRAINING)
    test = [
        (words[max(0, index - 2):index], word)
        for words in sorted(clauses(PAGES) - training)
        for index, word in enumerate(words[1:], 1)
    ]
    bigrams, trigrams = defaultdict(Counter), defaultdict(Counter)
    for words in sorted(training):
        for previous, word in pairwise(words):
            bigrams[previous][word] += 1
        for first, second, word in zip(words, words[1:], words[2:]):
            trigrams[first + " " + second][word] += 1
    overlay = compact(bigrams, 600, 2), compact(trigrams, 1000, 2)
    return {
        "technicalFullFrequency": evaluate(model, test, 1),
        "technicalFullTrigram": evaluate(model, test, gated=True),
        "technicalFullDomain": evaluate(model, test, gated=True, domain=overlay),
    }


def main(archive, probe_neural=False, probe_technical=False, probe_weights=False, probe_confidence=False, probe_capacity=False):
    unigram = Counter()
    bigram, trigram = defaultdict(Counter), defaultdict(Counter)
    fourgram = defaultdict(Counter)
    initial = [defaultdict(Counter), defaultdict(Counter)]
    partitions = {0: [], 1: []}
    training = []
    for partition, words in examples(archive):
        if partition in partitions:
            partitions[partition].extend(
                ((("", *words[:i]) if i <= 2 else words[i - 3:i]), word)
                for i, word in enumerate(words[1:], 1)
            )
            continue
        unigram.update(words[1:])
        for i, word in enumerate(words[1:3], 1):
            initial[i - 1][" ".join(words[:i])][word] += 1
        if probe_neural:
            training.extend((words[max(0, i - 2):i], word) for i, word in enumerate(words[1:], 1))
        for left, right in pairwise(words):
            bigram[left][right] += 1
        for first, second, third in zip(words, words[1:], words[2:]):
            trigram[first + " " + second][third] += 1
        for first, second, third, fourth in zip(words, words[1:], words[2:], words[3:]):
            fourgram[" ".join((first, second, third))][fourth] += 1

    model = {
        "version": 2,
        "unigrams": (unigram.total(), sorted(unigram.items(), key=lambda item: (-item[1], item[0]))[:16]),
        "bigrams": compact(bigram, 1200, 4),
        "trigrams": compact(trigram, 3500, 4),
    }
    calibration, test = partitions[0], partitions[1]
    technical = [(tuple(row["context"]), row["expected"]) for row in json.loads(
        (ROOT / "tests/fixtures/technical-holdout.json").read_text(encoding="utf8"))["cases"]]
    neighbors = nearest_contexts(model["bigrams"])
    model["qualified"] = qualified_contexts(model, calibration, 3, model["trigrams"])
    report = {
        "calibration": evaluate(model, calibration, gated=True),
        "everydayFrequency": evaluate(model, test, 1),
        "everydayBigram": evaluate(model, test, 2),
        "everydayTrigram": evaluate(model, test, gated=True),
        "everydayVector": evaluate(model, test, neighbors=neighbors, gated=True),
        "technicalTrigram": evaluate(model, technical, gated=True),
        "technicalVector": evaluate(model, technical, neighbors=neighbors, gated=True),
        "qualifiedContexts": len(model["qualified"]),
    }
    if probe_neural:
        report["everydayNeural"] = neural_probe(training, calibration, test)
    extended = {**model, "fourgrams": compact(fourgram, 4500, 2)}
    extension = qualified_contexts(extended, calibration, 4, extended["fourgrams"])
    extended["qualified"] = {**model["qualified"], **extension}
    report["fourgramAdditionalQualifiedContexts"] = len(extension)
    report["everydayFourgram"] = evaluate(extended, test, 4, gated=True)
    report["technicalFourgram"] = evaluate(extended, technical, 4, gated=True)
    if probe_technical:
        report.update(technical_probe(model))
    practice = {
        "version": 5,
        "priors": PRACTICE_PRIORS,
        "unigrams": model["unigrams"],
        "bigrams": compact(bigram, 5000, 2),
        "trigrams": compact(trigram, 26000, 2),
        "fourgrams": compact(fourgram, 26000, 2),
    }
    practice["qualified"] = {
        **qualified_contexts(practice, calibration, 3, practice["trigrams"], PRACTICE_PRIORS),
        **qualified_contexts(practice, calibration, 4, practice["fourgrams"], PRACTICE_PRIORS),
    }
    report["practiceCalibration"] = evaluate(practice, calibration, 4, gated=True, priors=PRACTICE_PRIORS)
    report["practiceTest"] = evaluate(practice, test, 4, gated=True, priors=PRACTICE_PRIORS)
    report["practiceTechnical"] = evaluate(practice, technical, 4, gated=True, priors=PRACTICE_PRIORS)
    practice["initial"] = {**compact(initial[0], 1200, 2), **compact(initial[1], 2800, 2)}
    report["practiceInitialCalibration"] = evaluate(practice, calibration, 4, gated=True, priors=PRACTICE_PRIORS)
    report["practiceInitialTest"] = evaluate(practice, test, 4, gated=True, priors=PRACTICE_PRIORS)
    if probe_capacity:
        profiles = (
            ("shipped", lambda total: MAX_CANDIDATES),
            ("balanced", lambda total: 24 if total >= 100 else 12 if total >= 24 else 8),
            ("wide", lambda total: 32),
        )
        variants = {}
        for name, follower_limit in profiles:
            variants[name] = {
                **practice,
                "bigrams": compact(bigram, 5000, 2, follower_limit),
                "trigrams": compact(trigram, 26000, 2, follower_limit),
                "fourgrams": compact(fourgram, 26000, 2, follower_limit),
                "initial": {**compact(initial[0], 1200, 2, follower_limit), **compact(initial[1], 2800, 2, follower_limit)},
            }
        scores = {name: evaluate(variant, calibration, 4, gated=True, priors=PRACTICE_PRIORS) for name, variant in variants.items()}
        selected = max(scores, key=lambda name: (scores[name]["top1"], scores[name]["top3"]))
        candidate = variants[selected]
        report["capacityProbe"] = {"calibration": scores, "selected": selected,
                                   "bytes": len(json.dumps(candidate, separators=(",", ":"))),
                                   "test": evaluate(candidate, test, 4, gated=True, priors=PRACTICE_PRIORS)}
    if probe_confidence:
        report["confidenceProbe"] = confidence_probe(practice, calibration, test)
    if probe_weights:
        options = [(48, 20, 10), (96, 40, 20), (24, 10, 5), (16, 6, 3), (8, 6, 4)]
        calibration_results = [(priors, evaluate(extended, calibration, 4, priors=priors)) for priors in options]
        selected, _ = max(calibration_results, key=lambda item: (item[1]["top1"], item[1]["top3"]))
        report["weightCalibration"] = calibration_results
        report["selectedWeights"] = selected
        report["everydaySelectedWeights"] = evaluate(extended, test, 4, priors=selected)
        report["technicalSelectedWeights"] = evaluate(extended, technical, 4, priors=selected)
    print(json.dumps(report, indent=2))
    if probe_weights or probe_confidence or probe_capacity:
        return
    output = ROOT / "src/prediction/next-word-model.json"
    output.write_text(json.dumps(practice, separators=(",", ":")) + "\n", encoding="utf8")


if __name__ == "__main__":
    main(Path(sys.argv[1]), "--neural" in sys.argv[2:], "--technical" in sys.argv[2:],
         "--weights" in sys.argv[2:], "--confidence" in sys.argv[2:], "--capacity" in sys.argv[2:])
