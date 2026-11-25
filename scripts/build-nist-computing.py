"""Extract reviewed computing labels from the NIST DADS index; skip definitions and aliases."""
import argparse
import hashlib
import html
import json
from pathlib import Path
import re

parser = argparse.ArgumentParser()
parser.add_argument("index", type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parent.parent
raw = args.index.read_bytes()
entries = re.findall(r'<dt>\s*<a href="(HTML/[^"]+)">(.*?)</a>', raw.decode("utf8"), re.I | re.S)
labels = {html.unescape(re.sub(r"<[^>]*>", "", text)).strip().lower() for _, text in entries}
single = {word for word in labels if 3 <= len(word) <= 64 and word.isalpha()}
reviewed = set("""
antichain antisymmetric arborescence bogosort deque diagonalization extremal
heapify heapsort homeomorphic hyperloglog irreflexive metaheuristic minimax
multigraph multiprefix octree planarization poissonization polylogarithmic
polytope poset quadtree quicksort smoothsort sparsification subgraph substring
subtree superset supersink supersource treap trie unranking
""".split())
if missing := reviewed - single:
    raise ValueError(f"Review missing source labels: {sorted(missing)}")
output = sorted(reviewed)
prediction = root / "src/prediction"
(prediction / "nist-computing.json").write_text(json.dumps(output, indent=2) + "\n", encoding="utf8")
report = {
    "source": "https://xlinux.nist.gov/dads/",
    "sha256": hashlib.sha256(raw).hexdigest(),
    "canonicalLabels": len(labels),
    "eligibleSingleForms": len(single),
    "reviewed": len(output),
}
(root / "corpus/nist-computing-counts.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
print(report)
