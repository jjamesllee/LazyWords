"""Extract one compact word-frequency band per sorted English expansion word."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile
import msgpack

parser = argparse.ArgumentParser()
parser.add_argument("wheel", type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parent.parent
pred = root / "src/prediction"
words = json.loads((pred / "expanded-english.json").read_text(encoding="utf-8"))
with ZipFile(args.wheel) as archive:
    raw = archive.read("wordfreq/data/large_en.msgpack.gz")
buckets = msgpack.unpackb(gzip.decompress(raw), raw=False)
if buckets[0] != {"format": "cB", "version": 1}:
    raise ValueError("Unexpected frequency table version")
bands = {}
for centibel, bucket in enumerate(buckets[1:]):
    # Missing or Zipf below 1.5 uses band zero; each increment is half a Zipf unit.
    band = min(9, max(0, (900 - centibel - 100) // 50))
    if band:
        bands.update((word, band) for word in bucket)
packed = "".join(str(bands.get(word, 0)) for word in words)
(pred / "wordfreq-en-bands.json").write_text(json.dumps({"wordsSha256": hashlib.sha256(" ".join(words).encode("utf8")).hexdigest(), "bands": packed}) + "\n", encoding="utf8")
report = {
    "package": "wordfreq 3.1.1",
    "wheelSha256": hashlib.sha256(args.wheel.read_bytes()).hexdigest(),
    "tableSha256": hashlib.sha256(raw).hexdigest(),
    "forms": len(words),
    "nonzeroForms": len(packed) - packed.count("0"),
}
(root / "corpus/wordfreq-bands-counts.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
print(report)
