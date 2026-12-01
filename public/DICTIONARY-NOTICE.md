# LazyWords starter vocabulary and context cues

Data revision 0.0.9. Original editorial vocabulary, ranking weights and fourteen context cues authored for LazyWords, distributed under the repository MIT license (Copyright (c) 2026 James Lee). Sources under src/prediction: common.json, engineering.json, pack-terms.json and context.ts. The original 652 terms plus 54 additions yield 706 unique terms with all seven packs enabled. General terms include Canadian spelling variants.

Weights and cues are manually authored, not measured frequencies, trained ML or calibrated probabilities. No external corpus is bundled. Data is compiled locally by Vite; no network fetch is required. A larger properly licensed statistical corpus with documented provenance remains planned.

## Wikidata technical labels

Technical concept labels and relationship metadata are sourced from Wikidata structured data under CC0 1.0. The vendored corpus/wikidata-technical.json records entity IDs and revisions. LazyWords selects concepts, assigns packs, normalizes labels and limits completions to single words. See https://www.wikidata.org/wiki/Wikidata:Data_access/en .

## Literary co-occurrence data

The offline bigram table contains aggregate word-pair counts derived from Jane Austen, Emma (1816), sourced from the NLTK Project Gutenberg mirror at https://github.com/nltk/nltk_data/tree/gh-pages/packages/corpora . The raw text is not bundled. The project separately evaluates with Lewis Carroll, Alice's Adventures in Wonderland, from the same mirror.

## Technical co-occurrence data

The technical bigram table contains aggregate word-pair counts from NASA Glenn Research Center, Beginner's Guide to Aeronautics. See corpus/technical-bigram-sources.json for the four lesson IDs and source checksums. Source: https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/ . Source-use terms: https://www.sti.nasa.gov/disclaimers/ .

## NIST computing labels

Reviewed single-word entry labels in src/prediction/nist-computing.json are from the NIST Dictionary of Algorithms and Data Structures, https://xlinux.nist.gov/dads/ . See https://xlinux.nist.gov/dads/Other/creditNotice.html for source terms. No definitions or examples are included.

## Measured English frequency bands

src/prediction/wordfreq-en-bands.json is adapted from the English frequency data in wordfreq 3.1.1, copyright 2022 Robyn Speer, https://pypi.org/project/wordfreq/3.1.1/ . LazyWords matches the data to its own dictionary order, quantizes frequencies into ranking bands and marks unmatched or very low frequencies as zero. The derived frequency data are licensed CC BY-SA 4.0. See CC-BY-SA-4.0.txt and WORDFREQ-UPSTREAM-NOTICE.md for license and upstream corpus credits, including OpenSubtitles, SUBTLEX and Google Books Ngram Viewer. See scripts/build-wordfreq-bands.py for reproduction and corpus/wordfreq-bands-counts.json for hashes.

## Wiktionary engineering terminology

src/prediction/kaikki-technical.json is adapted from English Wiktionary by its contributors, via the Kaikki/Wiktextract English topic exports. The data subset is licensed CC BY-SA 4.0. LazyWords filters senses by technical topic and quality tags, normalizes and deduplicates single-word labels, and assigns source categories and local editorial weights. No definitions, quotations or examples are bundled. For source entry attribution and contributor history, see https://en.wiktionary.org/wiki/ followed by the corresponding term. Topic exports: https://kaikki.org/dictionary/English/topics/index.html . Redistribution terms: https://en.wiktionary.org/wiki/Wiktionary:Copyrights . See CC-BY-SA-4.0.txt and corpus/kaikki-engineering-counts.json.

## Everyday context data

Aggregate word-pair and word-triple counts are generated from the English subset of the Tatoeba CC0 export, https://tatoeba.org/en/downloads . The original sentences are excluded from the extension. Source hash and deterministic split counts are in corpus/tatoeba-context-counts.json.

The offline next-word practice preview also uses bounded aggregates from that CC0 export. It trains a separate model on a deterministic split and includes no original sentences or personal writing.
