import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parent.parent
prediction = root / "src/prediction"
def read(path):
    return json.loads(path.read_text(encoding="utf8"))

general = {word.lower() for group in read(prediction / "common.json") for word in group["words"]}
technical = {word.lower() for group in read(prediction / "engineering.json") for word in group["words"]}
technical.update(word.lower() for pack in read(prediction / "pack-terms.json").values() for word in pack)
target = 150_000
tiers = (35, 50, 60, 70, 80)
tier_words = {tier: set(read(root / f"corpus/en-CA-{tier}.json")["single"]) for tier in tiers}
ordinary = set(read(root / "corpus/en-CA-80.json")["lowercaseSingle"])
selected = {}
for tier in (60, 70, 80):
    eligible = sorted(
        {word for word in tier_words[tier] if word.isalpha() and 3 <= len(word) <= 24}
        - general - technical - selected.keys(),
        key=lambda word: (len(word), word),
    )
    for word in eligible[:target - len(general) - len(selected)]:
        first_tier = next(i for i, level in enumerate(tiers) if word in tier_words[level])
        # Prefer forms attested in lowercase before applying the commonness tier.
        selected[word] = str((5 if word in ordinary else 0) + len(tiers) - 1 - first_tier)
if len(general) + len(selected) != target:
    raise ValueError(f"Cannot build {target:,} general forms")
output = sorted(selected)
(prediction / "expanded-english.json").write_text(
    json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8"
)
print(f"{len(general)} starter + {len(output)} additional = {target:,} general forms")

# One digit per sorted word avoids a second word lookup table.
bands = "".join(selected[word] for word in output)
print("Expanded ranking bands:", {band: bands.count(band) for band in "0123456789"})

block_size = 64
starts = []
offset = 0
for index, word in enumerate(output):
    if index % block_size == 0:
        starts.append(offset)
    # JavaScript slices UTF-16 code units.
    offset += len(word.encode("utf-16-le")) // 2 + 1
packed = {
    "version": 2, "count": len(output), "words": " ".join(output), "bands": bands,
    "wordsSha256": hashlib.sha256(" ".join(output).encode("utf8")).hexdigest(),
    "blockSize": block_size, "starts": starts,
}
(prediction / "expanded-english-packed.json").write_text(
    json.dumps(packed, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8"
)
