# Phase 6A - Large offline dictionary and optimized prediction core

Status: 150,000 general forms and 157,471 combined forms integrated. On 2026-11-24 the user deferred the remaining technical expansion until after Phase 11 and approved starting Phase 7. Independent calibration and target-browser profiling remain open for release. Requested 2026-11-24.

Resume the remaining corpus expansion after Phase 11. The original implementation prompt and evidence below preserve the remaining work. Follow the latest [canonical specification](../PROJECT_SPEC.md).

## Approved coverage

- Approximately **150,000 distinct general-English word forms**, including Canadian spellings and useful inflections. Rank common words above rare vocabulary; not every entry is equally common.
- Approximately **50,000 distinct engineering/technical words and terms** across source categories in one always-available vocabulary, prioritizing engineering disciplines, mathematics and computing. Unrelated business/academic entries must not inflate this target.
- Aim for roughly 200,000 usable combined entries. Report normalized English, engineering, per-pack, overlap and combined unique counts without double-counting; the union need not be exactly 200,000.
- Report single-word, hyphenated and multiword entries separately. A phrase catalog must not inflate single-word autocomplete coverage. Multiword insertion remains future scope.
- Use licensed attributable sources with versions and a reproducible build. Document frequency/curation methods; do not invent empirical frequencies, pad counts or silently lower coverage targets. Explicitly report licensing or quality gaps.

## Implementation prompt

Implement this phase after Phase 6 finishes. Read AGENTS.md, the entire latest PROJECT_SPEC.md, this plan and Phase 6 evidence first. Inspect and preserve existing work; build on Phase 6. Keep requirements, decisions and actual verification synchronized.

1. Assemble the approved corpus and reproducible source/license/count reports. Preserve Canadian spelling, Unicode, casing, sensible boundaries, deduplication and deterministic ranking. Prefer common English unless enabled context/session signals justify a technical alternative.
2. Preserve Phase 6 bounded context, dictionary-only fallback and ephemeral session ranking. Do not introduce persistent sentences, writing histories or Phase 7 learning prematurely. Deduplicate shared entries while retaining source categories for provenance. All shipped words are always available.
3. Optimize the object-heavy dictionary representation using measurements. Compare compact sorted UTF-8 prefix search with packed offsets/frequencies against compressed radix/DAWG/FST structures as appropriate. Evaluate Rust/WASM and prefer it when measured benefits justify migration. Retain necessary TypeScript browser/UI integration; a language change alone does not prove efficiency.
4. Include cold startup, binary size, decoding, string allocations, boundary crossings and retained buffers in comparisons. Use identical corpora and representative workloads. Avoid retaining duplicate raw files, parsed objects, strings and indexes.
5. Bundle executable code and required dictionary assets locally in a versioned compact format. Work offline after installation, without runtime code downloads, mandatory accounts, ML/LLM, OpenAI API, telemetry or cloud dependencies.
6. Load the base index only when needed by an enabled, authorized, supported editor. Evaluate lazy loading of the unified vocabulary. Bound caches/queues and evict unused data. Avoid a full index per page where practical; justify multi-tab sharing under MV3 restart rules without permanent service-worker assumptions or broader permissions.
7. Preserve authorization and sensitive-field gates. Transfer only bounded permitted context, never whole documents or logged writing. Discard editor context immediately on blur, navigation, removal, pause, disable or permission revocation. Document immutable dictionary cache retention separately.
8. Preserve the joined ghost suffix, compact horizontal three-choice flyout, selected highlight, Tab, Escape and existing cycling shortcuts. Retain freshness, nonempty suffix, mid-word, selection, IME, native behavior, formatting and undo guards. Existing Google Docs and browser acceptance gates remain in force.
9. Target warm lookup p95 below 10 ms, end-to-end suggestions below 100 ms including default delay, near-zero idle CPU and no typing interruptions or idle polling. Aim for dictionary/index assets below 10 MB packaged, within the broader preferably-below-20-MB specification target. Explain measured exceptions.
10. Aim for **5-20 MB additional steady-state RAM per loaded logical dictionary/index instance**, excluding browser baseline. This is a goal, not a guarantee. Measure peak loading/construction memory and multi-tab totals, including JavaScript heap, ArrayBuffers and WASM memory.
11. Publish reproducible benchmarks with corpus counts, machine/browser versions, cold startup, warm p50/p95/p99, compressed/uncompressed sizes, steady/peak memory, disabled-pack cost and multiple-tab totals. Compare architectures fairly; document failures and unmet goals honestly.
12. Add meaningful checks for corpus validation/counts/licenses, deduplication/overlap, Unicode/case, ranking, pack isolation, fallback/context/session behavior, corrupt assets, stale requests and no unauthorized loading/processing. Run relevant tests/build and available browser gates; claim only verified results.
13. Deliver integrated source/assets, attribution/notices, build instructions, benchmark evidence and updated specification/status/changelog. Synchronize application version metadata for verified implementation milestones and follow the project commit convention. Do not publish or push without authorization.

## Exit gate

- Licensed reproducible corpus reaches approximate approved targets, with transparent unique counts and any gaps explicitly resolved.
- Compact-index choice, lazy loading, cache bounds and multi-tab strategy have measurement evidence.
- Latency, package size and full memory results are recorded against the goals.
- Phase 6 behavior and privacy/editor gates are preserved; relevant checks pass.
- Specification, implementation evidence, notices and version metadata reflect the actual outcome.

Saving this plan queues future work only; it does not implement the corpus, select a final architecture, verify performance or mark Phase 6 complete.

## Corpus preparation

- [English Speller Database](https://github.com/en-wl/wordlist) is a candidate for Canadian spellings and inflected forms. Its upstream Copyright file documents BSD-compatible source terms and the combined MIT-like license. The [2026.02.25 release](https://github.com/en-wl/wordlist/releases/tag/rel-2026.02.25) is dictionary-only. Choose a pinned export and measure normalized counts before committing to a size tier.
- [NASA Thesaurus](https://www.sti.nasa.gov/nasa-thesaurus/) is a candidate for aerospace and supporting engineering terminology. Confirm redistribution terms for the exact download, classify disciplines and measure how many entries are usable single-word forms before counting them toward the target.
- [wordfreq](https://github.com/rspeer/wordfreq) is a candidate statistical unigram source. Its data carries attribution and share-alike terms. Review those terms and keep the data license distinct from application code. Unigram frequencies do not satisfy the contextual n-gram requirement.

Run node scripts/audit-corpus.mjs <corpus.json> on a candidate JSON array. Rows use word, weight, category (general, engineering or other), source, and pack (required for non-general rows). Counts fold case, normalize Unicode and deduplicate overlapping categories. Phrases and hyphenated forms are reported separately. The tool validates basic input shape and counts entries. Source and pack labels still require curation and license review. A four-row sample returned three unique forms, one general/engineering overlap and one form in each format. No external entries have been imported into the app.

## 50,000-word baseline

Run `node --expose-gc scripts/benchmark-dictionary.mjs` from the repository root. The script bundles the actual ranking module, measures its first import and lookup, warms the query set, then measures 20,000 lookups across general vocabulary, exact-word continuation, context, technical pack toggle and missing prefixes.

| Metric | Observation |
|---|---:|
| General forms | 50,000 |
| Combined forms with packs | 50,260 |
| Ranking bundle | 496,834 bytes, 141,021 bytes gzip |
| Cold module import | 41.57 ms |
| First lookup after import | 9.40 ms |
| Warm p50 / p95 / p99 | 0.00370 / 0.01000 / 0.01880 ms |
| Retained JS heap delta after import | 4,630,936 bytes |
| Retained JS heap delta after first lookup | 5,579,376 bytes |

Environment: Windows, Node v22.23.2, Intel Core i5-12500H. Heap deltas are post-GC process measurements and may include module loader overhead. They exclude browser processes and do not measure peak memory. Import timings include loading a generated module through a data URL in Node. The warm p95 meets the lookup microbenchmark goal. Installed Chrome/Opera latency, peak and multi-tab memory, disabled-pack incremental costs, and comparisons against alternative representations remain unmeasured.

### Roadmap checkpoint, v0.0.18

Implemented: 50,000 general forms, starter technical packs, authored context and session ranking, and three source-based commonness bands across the expansion. The installed WordCounter workflow has user reports and targeted regression fixes. Full Chrome/Opera lifecycle, timing and memory gates remain open.

Node benchmark after tier ranking: 20,000 warm lookups, p50/p95/p99 0.0117/0.0268/0.0830 ms, first lookup 17.91 ms, cold import 86.67 ms, post-GC heap delta after first lookup 5.92 MB, ranking bundle 546,884 bytes (153,509 gzip). This is one run using the same workload and machine as the earlier baseline. It is not an installed-browser comparison.

Remaining Phase 6A: curate approximately 150,000 general and 50,000 technical forms, use measured frequencies and representative quality checks, compare compact representations and measure installed browser latency and multi-tab memory. Phase 7 persistent local personalization follows Phase 6A.

### General vocabulary coverage, v0.0.19

The reproducible build now includes 150,000 distinct general forms and 150,260 with all existing packs. Of the English forms, 450 are starter entries and 149,550 come from the pinned Canadian ESDB export. Selection uses eligible tier 60 entries before tier 70 and then tier 80, preferring shorter words within each tier. It retains the earlier general vocabulary. Phrases, hyphenated forms and technical-pack-only imports do not contribute to the 150,000 count. Source tiers are commonness heuristics. Rare and proper forms can still appear in the expansion and need quality review.

Node baseline on the same Windows i5-12500H and Node 22.23.2: warm p50/p95/p99 0.0046/0.0119/0.0197 ms, first lookup 5.70 ms, import 115.75 ms, post-GC process heap delta 18.57 MB after first lookup. The ranking bundle is 1,893,198 bytes (468,263 gzip). These are one-run Node process measurements using a generated module URL. Browser peak and multi-tab memory, final compact format and the 50,000 technical target remain open.

### Technical source audit, 2026-11-24

Audited the [NASA STI Program Thesaurus CSV](https://www.sti.nasa.gov/nasa-thesaurus/) snapshot served with Last-Modified 2026-10-06, ETag 6ac538ba-fdc1b7, length 16,630,199 bytes. The complete file was fetched using validated ranges. See [counts and SHA-256](../corpus/nasa-thesaurus-counts.json). NASA requests source acknowledgment and publishes [terms of use](https://www.sti.nasa.gov/disclaimers/). The raw source is local under corpus/sources and no entries were bundled.

Run python scripts/audit-nasa-thesaurus.py corpus/sources/nasa-thesaurus-complete.csv corpus/nasa-thesaurus-counts.json. Results: 22,622 descriptor IDs, 6,225 single-word labels across all disciplines, 87 hyphenated forms, 12,868 phrases and 3,442 other forms. The conservative explicit broader/narrower traversal beneath selected pack roots identified 4 single words and 23 phrases plus one category marker. Several nominated roots are missing or are related-term links rather than hierarchical parents. The 4 are candidates, before existing vocabulary overlap checks. A fixture verified duplicate relation handling and alias exclusion. This method is too sparse to provide meaningful technical pack coverage on its own. Broader domain labeling and additional discipline-specific sources are needed for the 50,000 target.

### Open English WordNet technical topic audit

Downloaded the pinned [Open English WordNet 2025 XML](https://en-word.net/downloads), derived from Princeton WordNet. The upstream project identifies CC BY 4.0 and its Princeton ancestry. Preserve upstream attribution and notices if shipping a curated derivative. The local audit uses only explicit topic links and separates phrases, hyphenated terms and other shapes. It finds 407 unique single forms across the five selected packs. Of these, 342 overlap with the general corpus and 65 are outside it before comparing existing technical packs. Selected topic coverage is concentrated in mathematics and computing. Some unmatched forms are existing technical entries or unsuitable autocomplete candidates. No WordNet terms were bundled.

Reproduce with python scripts/audit-wordnet-domains.py corpus/sources/english-wordnet-2025.xml.gz corpus/wordnet-2025-domain-counts.json --general src/prediction/common.json src/prediction/expanded-english.json --candidates corpus/sources/wordnet-candidates.json. The output records release, source hash, pack counts and general overlap. The candidate list is local for editorial review.

### First curated technical addition, v0.0.20

Selected 26 forms from the 65 Open English WordNet 2025 single-word candidates outside the general corpus. Manual review excluded duplicates with existing packs, unsuitable forms and less relevant variants. The selected entries are in src/prediction/wordnet-technical.json and add 1 Materials science, 13 Mathematics and 12 Computer science entries. Source attribution and both licenses are packaged. They are excluded from general expansion generation. Combined vocabulary with all packs is 150,286; the 50,000 technical target is still open. The next source needs materially broader discipline coverage.

### Maintained technical source, v0.0.21

User requested replacing WordNet with a maintained source. The 26 WordNet imports and packaged notices were removed. Historical audit results remain as provenance. The replacement pilot uses Wikidata structured data under CC0. The vendored snapshot records eight selected entity IDs, revisions, English labels, and subclass or part-of edges. Six labels are eligible single-word completions, with shared general entries retained. Two phrases are recorded for review and excluded from completion.

Run python scripts/refresh-wikidata.py corpus/sources/wikidata-next.json to retrieve a candidate snapshot. Compare it with corpus/wikidata-technical.json, review changed labels, relations and lexical eligibility, then replace the vendored snapshot and rebuild. The script can replay saved responses via --response for repeatable extraction. Updates are build-time only. Relation edges support curation and do not establish next-word likelihood. This pilot does not satisfy the 50,000-term target. Broader topic coverage and a measured language corpus for context ranking are separate pending work.

### Wikidata pack expansion, v0.0.22

Expanded the snapshot to 44 reviewed concepts with 36 eligible unique single-word labels across Mechanical engineering, Thermodynamics, Materials science, Mathematics and Computer science. Eight multiword labels are recorded as concepts only. Five single labels overlap the general corpus and three overlap the starter packs. Twenty-eight single forms are outside both sets. The combined index now has 150,288 unique forms versus 150,266 in v0.0.21, an increase of 22. The refresh utility batches entity requests at 50 IDs and records upstream revisions for review.

Warm lookup p95 was 0.0325 ms over 20,000 Node queries on the same baseline machine. This is a local engine measurement. Ranking still uses editorial cues and dictionary commonness tiers. Browser profiling and substantial technical source expansion remain open.

### Unified vocabulary and ranking baseline, v0.0.23

The popup, settings, practice editor and fixture have no category controls. Existing saved pack preferences are ignored. Source categories remain for curation and internal comparison. All 150,288 unique forms are available when autocomplete is active, with up to three suggestions per prefix.

Run node --expose-gc scripts/benchmark-dictionary.mjs to compare top-one and top-three coverage on a small authored smoke set. With context enabled, first-choice matches rose from 2/4 to 4/4 on phrases covered by existing rules. For eight phrases outside those rules, first-choice matches stayed at 5/8 and top-three coverage at 6/8. The miss list includes apple after she packed an, thankful after i feel and template after fill in the. These are authored examples and do not measure representative real-world accuracy or Apple parity. The next ranking step is a held-out language sample and measured word co-occurrence. Next-word suggestions and persistent local learning remain later work.

### Measured context ranking, v0.0.24

Trained an offline bigram table on Jane Austen's Emma from the NLTK Project Gutenberg corpus mirror. Retained 2,042 observed pairs across 583 previous words. The builder keeps at most 12 followers per previous word and requires at least three observations. Runtime uses a capped log-count bonus, only when Context awareness is on, with the existing authored cues retaining priority. Counts are co-occurrence evidence and the scores are not calibrated probabilities.

Source: https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/gutenberg.zip . Training file austen-emma.txt SHA-256 71b0923d75fcf2f1faa897b22da8de8e2476d7478a2b22388eb58a3420e00215. Evaluation file carroll-alice.txt SHA-256 5ce9042c0d8536b072b61d4c7c4e6d70c72d9dbb5f3d816261326d9280749266. Run python scripts/build-literary-bigrams.py with those two paths in that order, then node --expose-gc scripts/benchmark-dictionary.mjs. The separate Carroll book contributes a seeded sample of 300 eligible completions. The default scoring configuration improved top-one from 70 to 93 and top-three from 103 to 144. The authored smoke cases are separately reported, and the full result is in corpus/literary-ranking-baseline.json. The small literary test does not measure contemporary messaging, engineering prose, installed browser latency or Apple parity. Modern and technical held-out evaluation and the larger engineering corpus remain open. Next-word prediction is still later work.

### Compact English representation, v0.0.25

The generator retains editable JSON and emits a versioned packed asset containing a single space-delimited string and aligned ranking digits. The runtime builds a Uint32Array of offsets on the first expansion lookup or vocabulary count. The shipped text itself still loads with the script. The lookup extracts strings only as needed and keeps the existing binary search and ranking. The pack has 149,550 expansion words and the unified dictionary retains 150,288 unique forms.

Compared the previous array with the packed implementation on the same 20,000-query Node workload. Ranking bundle fell from 1,941,810 to 1,643,378 bytes. The post-GC process heap delta after first lookup fell from 19.25 to 12.00 MB, plus a roughly 0.60 MB typed-array backing buffer in the packed version. These process measurements include module-loader overhead and do not establish browser memory. Cold module import was 101.04 versus 119.68 ms and first lookup was 4.91 versus 16.35 ms in these individual runs. Warm p95 was 0.0090 versus 0.0217 ms, within the 10 ms engine target. Retained the packed version for lower bundle and heap cost. Browser timing, asset-level lazy loading, multi-tab memory and comparable Rust/WASM measurements remain open.

### Technical coverage and context, v0.0.26 through v0.0.28

A bounded Wikidata query for direct subclasses and parts of the prior 44 reviewed concepts returned 531 rows and 35 distinct alphabetic labels. After review, 23 IDs were refreshed into the snapshot, adding 22 unique forms for a total of 150,310. Source: https://query.wikidata.org/sparql . The English Wiktionary topic audit was attempted separately and received HTTP 429, so no results from it are claimed or shipped.

Session observations now recognize expanded English as well as starter and technical terms. The same caps and cleanup apply. In-app v0.0.27 editor preview with simulated consent: nanotrib to nanotribology, i ate an app to i ate an apple, and Ctrl+Z restored i ate an app. Installed Chrome/Opera permission, timing and multi-tab gates were not exercised.

Technical ranking uses 265 bigram pairs over 138 contexts from four NASA Glenn Beginner's Guide to Aeronautics lessons. The [source hashes](../corpus/technical-bigram-sources.json) and [evaluation sources](../tests/fixtures/technical-holdout.json) record disjoint lesson selections. Retrieve each source URL into corpus/sources/nasa-<lesson>.html, run python scripts/build-technical-holdout.py and rerun the dictionary benchmark. Source credit and conditions: https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/ and https://www.sti.nasa.gov/disclaimers/ . The runtime caps the technical bonus below the literary cap and retains editorial precedence. The 180-case technical sample results were 52 first and 80 top-three with corpus signals off, 54 first and 83 top-three with literary counts, and 57 first and 88 top-three with both. In the 300-case literary sample both-tables scores matched literary-only at 93 first and 144 top-three. The evaluation is narrow and does not establish broad contemporary or technical ranking quality.

### Cold lookup checkpoint comparison, v0.0.29

Version 2 of the packed asset records a UTF-16 checkpoint every 64 words. Runtime decodes touched blocks and keeps at most 128 in a FIFO cache. This avoids constructing an offset for every word on the typing path. Same workload and data in Node: first lookup 20.49 ms with full offsets and 10.08 ms with blocks, warm p95 0.0180 and 0.0210 ms, bundle 1,653,901 and 1,670,881 bytes respectively. Post-GC heap deltas after first lookup were 12.20 and 12.35 MB and do not include the prior offset backing buffer. This is a single-run tradeoff, not browser memory evidence. Holdout rankings and unique vocabulary counts matched.

### Two-word context, v0.0.30

The literary builder emits 1,669 measured triples over 981 two-word contexts, keeping at most six followers and requiring three observations. Runtime uses the longer-context bonus only with Context awareness, retaining the stronger applicable bonus without summing corpus signals. The table adds about 33 KB of JSON. Compared with bigrams only, first-choice matches rose from 93 to 98 of 300 in the Carroll holdout, and top-three matches stayed at 144. NASA holdout scores stayed at 57 first and 88 top-three of 180. These fixed small samples are regression evidence, not broad quality calibration. Results are in corpus/trigram-ranking-baseline.json.

### Computing vocabulary and popup startup, v0.0.31 and v0.0.32

NIST DADS provides another discipline-specific source. The audit found 243 eligible single labels. Reviewed and shipped 35 new forms, bringing the unified count to 150,345. Only canonical labels were used. The script excludes definitions, aliases and unreviewed names or acronyms. Reproduce with python scripts/build-nist-computing.py corpus/sources/nist-dads-index.html. See corpus/nist-computing-counts.json for the pinned source hash. Source and terms: https://xlinux.nist.gov/dads/ and https://xlinux.nist.gov/dads/Other/creditNotice.html .

The browser toolbar popup shares controls with settings but no longer imports the settings practice editor. This avoids loading the large dictionary in the popup, while settings and authorized content retain prediction access.

### Name ordering and measured general frequency, v0.0.33 and v0.0.34

The ESDB tier-80 export records exact lowercase attestations before normalization. The dictionary retains the same word set but prefers fallback forms attested in lowercase, then uses ESDB tiers. For example, aeg now prefers aegis over the capitalized-only Aegean fallback. That alone left top-one unchanged and reduced literary top-three by one case.

The v0.0.34 build uses a quantized wordfreq 3.1.1 English frequency band for 81,306 of 149,550 expansion entries. It preserves the lowercase and case-only separation while balancing measured frequency with ESDB tier within each group. Unmatched or very rare words use zero frequency and retain an ESDB fallback. The runtime checks alignment with a dictionary fingerprint. The measured asset carries CC BY-SA 4.0 and upstream notices. To rebuild, run the ESDB exporter for tier 80, run build-english.py, then run build-wordfreq-bands.py using the pinned wordfreq wheel and Python msgpack. See corpus/wordfreq-bands-counts.json for wheel and table hashes.

Compared with the same predictor with measured frequency disabled, the literary holdout improves from 98 to 126 first-choice and 143 to 208 top-three of 300. Technical improves from 57 to 69 first-choice and 88 to 106 top-three of 180. These are regression comparisons on already-known evaluation samples, not fresh independent measurements of broad contemporary quality. Combined vocabulary remains 150,345 forms. Before Phase 7, remaining work includes substantial technical coverage, installed browser validation and broader independent context evaluation.

### Technical corpus and everyday context, v0.0.37 and v0.0.38

Four Kaikki English Wiktionary topic exports (engineering, manufacturing, metallurgy, thermodynamics) provide 20,403 raw records. Direct sense-level topic selection and conservative filters yielded 3,634 eligible distinct single words, 352 hyphenated forms, 2,671 phrases and five other forms. Only single words were considered for completion. After skipping existing general and technical entries, the unified index gains 1,697 words, reaching 152,042. Counts reflect rule-based curation and spot checks, not exhaustive per-term review. Source snapshots and hashes are recorded in corpus/kaikki-engineering-counts.json. Rebuild via scripts/build-kaikki-technical.py using the four named JSONL exports. Credits and CC BY-SA 4.0 terms are packaged. A separate EMMO 1.0.4 pilot found mostly compound ontology labels, with four potentially new plain terms in the inspected modules. No EMMO data was integrated. Continued Wikidata broad querying returned HTTP 429.

The Tatoeba CC0 sentence export supplied 41,306 normalized training clauses and 4,520 separate evaluation clauses. Exact normalized clauses are deduplicated before a deterministic hash split. The builder retains 2,682 bigram pairs and 3,527 trigram pairs with capped followers. This source includes translated and authored text, with possible similar templates across splits. The runtime uses only aggregate counts. Reproduce with python scripts/build-everyday-context.py corpus/sources/tatoeba-cc0.tar.bz2. See corpus/tatoeba-context-counts.json and corpus/everyday-ranking-baseline.json.

Compared with the same measured-frequency predictor with everyday context disabled, first-choice matches improved from 153 to 164 of 500 and top-three from 277 to 281. Literary first choice rose 126 to 128 and top-three stayed 209. Technical first choice stayed 69 and top-three rose 106 to 109. Scores are limited to the recorded samples. Warm Node p95 was 0.0215 ms in one run. The extension still predicts the current word and uses no network while typing.

### Mathematics, computing and applied physics, v0.0.39

Two additional Kaikki snapshots cover [mathematics](https://kaikki.org/dictionary/English/topics/yQ/mathematics/index.html) and [physics](https://kaikki.org/dictionary/English/topics/dC/physics/index.html). Kaikki includes parent topic labels, so the builder removes the generic mathematics label on senses also tagged computing or engineering and retains eligible specialized tags. The source set now has 48,888 raw records, 11,532 distinct eligible single words, 785 hyphenated forms, 6,262 phrases and 12 other forms. Only eligible single words can enter the extension. The single-word set overlaps the general vocabulary in 4,251 words and prior technical lists in 181, with overlap between those groups. The unique Kaikki additions total 7,126, up 5,429 since v0.0.38. The build contains 157,471 distinct word forms, including 150,000 general forms. The 7,471 outside the general list include 345 prior supplemental items, some of which are business or academic terms. They do not all count toward the engineering and technical target. The dedicated electrical-engineering download returned 404 and contributed no data.

Rebuild with scripts/build-kaikki-technical.py and the six files pinned in corpus/kaikki-engineering-counts.json. The existing everyday, literary and technical holdout scores were unchanged by the technical expansion. The [Node benchmark](../corpus/expanded-technical-baseline.json) records 0.0414 ms warm p95 and 70.02 ms first lookup in one run during local testing. The unpacked production folder is 4,362,097 bytes including notices. See [testing evidence](testing.md) for Edge measurements and limitations.
