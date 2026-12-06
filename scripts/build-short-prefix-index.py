"""Generate the fixed short-prefix index from the shipped dictionary and bands."""
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import re

PREDICTION = Path(__file__).resolve().parents[1] / "src/prediction"
SHORT_ASCII = re.compile("[a-z]{1,3}")
DENSE_PREFIX_MINIMUM = 96


def read(name):
    return json.loads((PREDICTION / name).read_text(encoding="utf8"))


def main():
    words = read("expanded-english.json")
    expansion = read("expanded-english-packed.json")
    frequencies = read("wordfreq-en-bands.json")
    checksum = hashlib.sha256(" ".join(words).encode()).hexdigest()
    if checksum != expansion["wordsSha256"] or checksum != frequencies["wordsSha256"]:
        raise ValueError("Short-prefix inputs must use the same ordered vocabulary")
    bands = expansion["bands"]
    measured = frequencies["bands"]
    if len(words) != len(bands) or len(words) != len(measured):
        raise ValueError("Short-prefix metadata is incomplete")

    rows = defaultdict(list)
    for position, (word, raw, frequency) in enumerate(zip(words, bands, measured)):
        band = int(raw)
        score = (50 if band >= 5 else 0) + int(frequency) * 4 + band % 5 * 2
        for size in (1, 2, 3):
            prefix = word[:size]
            if len(word) > size and SHORT_ASCII.fullmatch(prefix):
                rows[prefix].append((-score, position))

    index = {prefix: [position for _, position in sorted(candidates)[:3]]
             for prefix, candidates in sorted(rows.items())
             if len(prefix) < 3 or len(candidates) >= DENSE_PREFIX_MINIMUM}
    data = {"wordsSha256": checksum, "rows": index}
    target = PREDICTION / "short-prefix-index.json"
    target.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf8")
    print(f"{len(index)} fixed short prefixes, {target.stat().st_size} bytes")


if __name__ == "__main__":
    main()
