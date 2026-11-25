# Canadian English corpus evaluation

Source: English Speller Database release rel-2026.02.25, Kevin Atkinson and contributors. The complete upstream copyright and permission text is in [the packaged ESDB copyright notice](../public/ESDB-Copyright.txt). Keep it alongside any copies of the generated word lists and in supporting documentation.

Archive: https://codeload.github.com/en-wl/wordlist/tar.gz/refs/tags/rel-2026.02.25
SHA-256: 74e7cc3e9e03e609c1c74bb7e8862fcd988cdd64768dcbee4611581b7e633852.

Extract the archive under corpus/sources. From the extracted directory run python -X utf8 combine.py create-db lazywords-scowl.db. Then from the LazyWords root run:

    python scripts/export-esdb.py corpus/sources/wordlist-rel-2026.02.25 corpus

The exporter compares Canadian spelling and region at tiers 60, 70, and 80. It folds case, normalizes Unicode to NFC, excludes upstream flagged entries and unsupported shapes, and deduplicates after normalization. Phrases and hyphenated forms are counted separately. Tier 70 is exported as editable candidate JSON for review. ESDB tiers are selection bands, not observed frequency scores. Further ranking and editorial checks are required before shipping.


| ESDB tier | Single forms | Hyphenated forms | Phrases |
|---|---:|---:|---:|
| 60 | 88,898 | 2,354 | 8,138 |
| 70 | 140,483 | 4,126 | 21,454 |
| 80 | 214,779 | 4,128 | 21,465 |

Tier 70 is 9,517 short of 150,000 single forms before editorial review. Tier 80 offers candidates for a selective supplement. Counts describe normalized shapes and can include proper nouns or other entries requiring curation. Verified sorted uniqueness, count parity and Canadian examples colour, colours, centre and centres. The candidate JSON is outside the extension build. Engineering corpus acquisition and ranking remain pending.

v0.0.12 uses tier 60 for its first general vocabulary expansion. Run python scripts/build-english.py after exporting the tiers. The build keeps 447 distinct starter words and selects 49,553 additional alphabetic forms, preferring shorter forms and then alphabetical order. It excludes current technical pack terms from additions so a disabled pack cannot be restored via the expansion. All new forms have fallback weight 40. ESDB tier and length are coverage heuristics rather than measured frequencies. The engine preserves the starter ranking and searches the sorted expansion by binary search to fill remaining choices. The upstream copyright notice is copied into the extension package. Session boosts still apply to the starter and technical vocabulary.

v0.0.17 promotes that, than and thank to the editorial list and regenerates the expansion to keep 50,000 unique general forms. This addresses the reported tha ordering. Other equal-weight expansion prefixes still use alphabetical fallback.

### v0.0.18 ranking

Run the ESDB export command with --ranking-tiers to generate tier 35 and 50 exports, then run the English build script. The sorted expansion now carries a parallel string with one tier digit per word. Of 49,550 expansion forms, 24,321 are in tier 35, 17,551 are in tier 50 but not 35, and 7,678 are only in tier 60. The lookup keeps the highest ranked three matches within the prefix range, with alphabetical ties. Editorial entries and context boosts continue to contribute. The tiers reflect spelling-list commonness and do not supply empirical probabilities or a proper-name exclusion. The 50,000 general and 50,260 combined counts are unchanged.

v0.0.19 exports tier 80 and selects 150,000 general forms across starter and ESDB tiers. Run the regular ESDB export and --ranking-tiers, then scripts/build-english.py. The bands are 38,216 tier 35, 31,601 first seen at 50, 18,046 at 60, 51,505 at 70 and 10,182 at 80, plus 450 editorial entries.
