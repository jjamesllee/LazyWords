"""Refresh reviewed Wikidata concept IDs into a local, revisioned candidate snapshot."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import unicodedata

CONCEPTS = {
    "mathematics": [
        "Q1332350",
        "Q5426803",
        "Q1126412",
        "Q1227061",
        "Q1952416",
        "Q3052356",
        "Q331348",
        "Q543956",
        "Q6086323",
        "Q840247",
        "Q864475",
        "Q575857",
        "Q5958769",
        "Q7241077",
        "Q7248328",
        "Q7631142",
        "Q118574724",
        "Q5898254",
        "Q124131888",
        "Q126372275"
    ],
    "materials": [
        "Q2782134",
        "Q2068127",
        "Q1022471",
        "Q1327527",
        "Q1533542",
        "Q249417",
        "Q2639556",
        "Q428069",
        "Q497166",
        "Q844613",
        "Q917260",
        "Q4084882",
        "Q7600125",
        "Q567502",
        "Q1807062"
    ],
    "thermodynamics": [
        "Q552456",
        "Q610090",
        "Q663290",
        "Q899364",
        "Q899784",
        "Q902806",
        "Q909337"
    ],
    "computing": [
        "Q1376168",
        "Q14524612",
        "Q2554325",
        "Q368988",
        "Q443749",
        "Q637416",
        "Q726378",
        "Q7644079",
        "Q105130724"
    ],
    "mechanical": [
        "Q17028254",
        "Q180165",
        "Q193870",
        "Q28458075",
        "Q36382449",
        "Q381448",
        "Q693104",
        "Q3870158",
        "Q864576",
        "Q55636192",
        "Q114023807",
        "Q134891362",
        "Q20098721",
        "Q352552",
        "Q921406",
        "Q18657428"
    ]
}
parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
parser.add_argument("--response", type=Path, nargs="+", help="Replay saved API responses offline")
args = parser.parse_args()

if args.response:
    entities = {}
    for path in args.response:
        entities.update(json.loads(path.read_text(encoding="utf-8"))["entities"])
else:
    entities = {}
    ids = sorted({uid for group in CONCEPTS.values() for uid in group})
    for start in range(0, len(ids), 50):
        query = urlencode({
            "action": "wbgetentities", "ids": "|".join(ids[start:start + 50]),
            "props": "info|labels|claims", "languages": "en", "format": "json",
        })
        request = Request("https://www.wikidata.org/w/api.php?" + query, headers={
            "User-Agent": "LazyWordsCorpusBuilder/0.1 (local vocabulary research)",
        })
        with urlopen(request, timeout=30) as response:
            entities.update(json.load(response)["entities"])

snapshot = []
for pack, ids in CONCEPTS.items():
    for uid in ids:
        entity = entities[uid]
        if "missing" in entity or not isinstance(entity.get("lastrevid"), int):
            raise ValueError(f"Missing revision for {uid}")
        label = entity["labels"]["en"]["value"]
        word = unicodedata.normalize("NFC", label.lower())
        relations = {}
        for prop in ("P279", "P361"):
            targets = {
                statement.get("mainsnak", {}).get("datavalue", {}).get("value", {}).get("id")
                for statement in entity.get("claims", {}).get(prop, [])
                if statement.get("rank") != "deprecated"
            }
            if targets - {None}:
                relations[prop] = sorted(targets - {None})
        snapshot.append({
            "entity": uid, "revision": entity["lastrevid"], "pack": pack, "label": label,
            "completion": word if 3 <= len(word) <= 64 and word.isalpha() else None,
            "relations": relations,
        })
args.output.write_text(json.dumps(snapshot, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
