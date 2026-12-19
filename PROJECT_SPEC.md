# LazyWords — Living Product and Engineering Specification

| Field | Value |
|---|---|
| Product | LazyWords (formerly IntelliType in the initial outline) |
| Document revision | 0.106 |
| Last updated | 2026-12-06 |
| Status | v0.10.46 development build. Phase 10 compatibility verification is in progress. Development packaging exists. Google Docs and representative live editor acceptance remain production release gates. |
| Target | Chrome and Opera/Opera GX desktop, Manifest V3 |
| Source | Original user-provided extension outline |

This file is the canonical implementation reference. Requirements are normative unless explicitly identified as proposed, exploratory, or deferred. Implementation status must be distinguished from planned functionality. No feature may be marked complete without evidence.

## 1. Product vision and scope

LazyWords is a lightweight, privacy-first, context-aware predictive typing extension. It predicts the remainder of a word while the user types, displays an unobtrusive ghost-text suffix at the caret, and accepts that suffix on demand. It can optionally correct high-confidence spelling errors and learn vocabulary locally. The primary use case is everyday and technical/academic writing, including engineering laboratory reports.

Success means fast, accurate, unobtrusive assistance across explicitly approved websites, especially Google Docs, without requiring a cloud account or internet connection after installation. Normal typing, editor formatting, accessibility, undo, and browser shortcuts must remain intact.

Non-goals for initial release: full-sentence generation, remote language-model services, replacing an editor's own spelling system, universal guaranteed compatibility, mandatory AI inference, or automatic collection of writing histories.

Priority levels: **P0** = release-critical; **P1** = high priority; **P2** = later. All requirements remain planned until verified. A later feature may not compromise earlier guarantees.

## 2. Functional requirements

### 2.1 Word completion (P0)

- F-01: Recognize the partial word immediately before the collapsed caret, respecting token boundaries, case, Unicode, and editor capability. The default minimum is three letters. Prediction settings offers one, two or three letters and preserves a previously saved higher threshold.
- F-02: Retrieve matching words and present only the remaining suffix, not duplicate the typed prefix. Example: `temp` + `erature`, `thermod` + `ynamics`, `experim` + `ent`, `manuf` + `acturing`, `effic` + `iency`.
- F-03: Render one contiguous ghost suffix at a time, with no separator/space added between prefix and suffix. Show up to three full word completions in a compact single horizontal row just below the current word; highlight the selected alternative. Use 11px flyout type, roughly 30px panel height and no numbered rows or footer; keep keyboard help in the tooltip and editor instructions. Retain up to three distinct, ranked word completions for manual cycling. Show only eligible longer words (current editorial weight floor 40), valid for the current caret/editor. Rank by local dictionary weight and deterministic alphabetical tie-break; this is not an empirical frequency/probability claim. The standalone single-choice prediction API retains its conservative ambiguity margin.
- F-03a: A complete word can still be a prefix of a longer suggestion (for example, the to then). Never suggest an empty suffix. Keep the default three-letter minimum and explicit acceptance. Balance measured frequency, editorial priorities and context on the first one to three letters. For eligible three-letter prefixes, retain an editorial alternative and preserve the established order for complete prefixes or matching personal vocabulary.
- F-04: Never insert text until acceptance. Use the existing word flyout alone when an inline suffix would cover text already to the right of the caret. Insert only the suffix as one logical undoable action; preserve selection, surrounding content, formatting, capitalization, and existing editor behavior. Optional trailing space is disabled by default.
- F-05: Recalculate on ordinary text input and Backspace. Clear on blur, selection changes, caret navigation, composition, dismissal, editor removal, permission removal, disabled state, or stale prediction.
- F-06: Avoid accidental completion in mid-word edits: suppress when right-hand context makes inserting the suffix ambiguous; never silently overwrite existing text.

| Input | Expected behavior |
|---|---|
| Tab | Accept visible, current, valid suggestion only; otherwise retain native behavior |
| Escape | Remove the visible ghost and alternatives, cancel any delayed prediction, and leave typed/accepted text unchanged. Consume plain Escape only when a suggestion is visible; preserve modified Escape and IME behavior. Stay dismissed until new input. |
| Alt+] / Alt+[ | Cycle forward/backward through up to three current word completions, wrapping without inserting. Handle only with multiple visible valid choices; preserve native behavior otherwise. |
| Continue typing / Backspace | Recompute based on updated input |
| Arrow keys | Dismiss, preserve navigation |
| Shift+Tab | Preserve normal reverse focus/navigation |
| Modifier shortcuts, Enter, mouse/touch selection | Preserve normal editor/browser behavior; clear stale suggestion as appropriate |
| IME composition, paste, dictation | Suspend during composition or unsupported input; refresh safely after committed input |

### 2.2 Context (P1)

- F-07: Use the previous one to three words when locally available and permitted. Retain contractions as single words and normalize curly apostrophes for matching. Preserve a trailing run of ordinary words after numbers or symbols, while excluding fragments of identifiers. Fall back to prefix frequency when context is unavailable.
- F-08: Prefer repeated technical vocabulary in the current writing session, e.g. `ise` → `isentropic` in thermodynamics writing. Document/session frequency is bounded and ephemeral; do not persist raw document text.
- F-09: Example contextual ranking: natural `con` → convection; results were `con` → consistent; components were `con` → connected; terms and `con` → conditions.

### 2.3 Autocorrection (P1, OFF by default)

- F-10: Independently configurable from autocomplete; correct only high-confidence misspellings after space or appropriate punctuation. Examples: `teh` → `the`, `temprature` → `temperature`, `recieve` → `receive`, `effeciency` → `efficiency`, `experiemnt` → `experiment`.
- F-11: Preserve case and delimiters; apply as one undoable operation. Ctrl+Z must restore the original spelling. Suppress repeated correction of a user-undone change.
- F-12: Exclude URLs, email addresses, equations, code, identifiers, variables, proper nouns, recognized technical terms, protected custom words, and uncertain cases. Suppress if editor cannot safely replace and undo the target word.
- F-13: Do not correct valid words based on uncertain context; prioritize precision over correction coverage. Never modify unrelated text.

### 2.4 Learning and vocabulary (P1)

- F-14: Optional local aggregate learning from completed/frequently typed words, accepted and explicitly dismissed suggestions, custom words, and per-website usage. Separate explicit rejection from ordinary abandonment.
- F-15: Persist bounded word statistics only; no full sentences, raw event logs, ordered typing histories, or complete documents. Exclude sensitive fields and private browsing. Allow learning to be disabled and cleared.
- F-16: Dictionary management: add/remove custom words; protect words from correction; import/export vocabulary with schema validation, size bounds, duplicate handling and clear error reporting.
- F-17: Ship one always-available vocabulary. Internal source categories include mechanical engineering, thermodynamics, materials science, mathematics, computer science, business/finance and general academic writing. Categories support attribution and measurement.

- F-18 (technical expansion deferred until after Phase 11): Target approximately 150,000 distinct general-English word forms, including Canadian spellings/useful inflections, plus approximately 50,000 distinct engineering/technical words and terms in one always-available vocabulary. Aim for roughly 200,000 usable entries; report normalized category, per-pack, overlap and combined unique counts without double-counting. Report single-word, hyphenated and multiword coverage separately; multiword insertion remains future scope. Do not pad counts or silently lower targets when licensed quality coverage is unavailable.
- F-18a: Every shipped vocabulary category is available whenever autocomplete is active. Retain categories as source metadata only. Existing saved category choices have no effect.
- F-19 (queued Phase 6A): Use licensed attributable sources, a reproducible corpus build and compact offline lookup with lazy loading, bounded caches and a justified multi-tab memory strategy. Evaluate compact TypeScript structures and Rust/WASM using measurements; prefer Rust/WASM when benefits justify migration. Preserve Phase 6 behavior, privacy and editor gates. Use [the saved Phase 6A prompt](docs/phase-6a-dictionary-expansion.md) when the postponed technical expansion resumes after Phase 11.
- F-20 (P0 production release): After a user authorizes a website, autocomplete must work in its ordinary writing editors. Verify Google Docs document editing and representative additional sites in installed Chrome and Opera GX. Verify suggestions, acceptance and native undo, with formatting preserved where applicable. Existing sensitive-field and private-browsing exclusions still apply. Permission alone does not satisfy this gate. Record any unverified editor or exception explicitly before release.

## 3. Website authorization and compatibility

Use explicit per-site consent, with a disabled-by-default recommended-site list. A website must be both enabled in application settings and authorized by browser permissions. No text processing before both conditions are met. Users may opt in to native browser site-access requests under Websites. The optional tabs permission identifies the active origin. Requests are exact-origin and remain non-granting until approved. Automatic requests are off by default, omit restricted/private sites, and retain only bounded origin request state for the browser session. Manual authorization remains available. Unsupported editors must fail closed without interfering with typing.

| Target | Priority | Integration plan |
|---|---|---|
| Standard HTML text fields and textareas | P0 | Universal adapters |
| Google Docs | P0 | Dedicated feasibility investigation and adapter |
| Generic rich text / contenteditable | P0 | Generic adapter |
| Gmail | P1 | Rich-text adapter |
| Outlook Web | P1 | Rich-text adapter |
| ChatGPT | P1 | Rich-text adapter |
| Notion | P1 | Rich-text adapter |
| Google Slides | P2 | Dedicated integration |
| Microsoft Word Online | P2 | Dedicated integration |
| Other rich-text frameworks | P1/P2 | Framework adapters where justified |

Google Docs is a critical feasibility risk: its canvas-oriented editing architecture may not expose the same editable DOM as ordinary websites. Investigate supported accessibility/editor interfaces early. Only declare support after real-browser tests. If safe, reliable integration is unavailable, document the limitation, disable that adapter, and seek a product decision before treating the original MVP as complete. Do not bypass website/browser restrictions or access controls.

### Permission lifecycle (P0)

- Use Manifest V3, narrowly scoped optional host permissions, and only necessary extension API permissions. Do not request unrestricted website access on installation. Verify current browser-specific API support during implementation.
- Request a normalized, explicit site origin from a user gesture when enabled. Handle refusal, revocation, disabled extensions, restricted pages, cross-origin frames, and reload requirements clearly.
- Manage content-script registration/unregistration and already-open tabs. On disable/revocation/master pause, stop processing immediately, remove overlays/listeners, discard transient state and prevent further learning.
- Support add current site, add custom domain, remove site, per-site checkbox, explicit enable-all-supported-sites opt-in, and temporary pause. Enable-all must display the actual requested origins; never silently broaden scope.
- No permission inheritance into unauthorized frames or unrelated subdomains. Native inputs and textareas in open shadow roots and same-origin iframe chains may participate within an authorized top-level page. Embedded frames support native plain and eligible generic rich-text completion. They must be focused and visible. Closed roots and rich editing inside shadow trees remain unsupported. Handle navigation, SPA transitions, tab closure, service-worker restarts, and duplicate injection idempotently.

## 4. User experience and configuration

### 4.1 Popup

Show master enable, enable current site, autocomplete, autocorrection, contextual predictions, and personal learning toggles; current-site authorization/compatibility status (supported, partial, unsupported, disabled, or unverified); and settings button. Reflect actual permission state, not just stored preference. Clearly communicate denied permissions, reload needs and disabled features. Controls must be keyboard accessible and labeled.

### 4.2 Settings dashboard

| Tab | Responsibilities |
|---|---|
| General | Master enable, behavior and defaults |
| Websites | Site authorization, add/remove, pause, compatibility |
| Predictions | Prefix, delay, opacity, accept key, context, dictionary language, trailing space |
| Autocorrect | Independent enable, exclusions and correction behavior |
| Dictionary | Custom/protected words, imports and exports |
| Statistics | Bundled and custom dictionary counts, deduplicated totals, retained site activity, and a Developer tools menu for build version and exact offline word lookup. Performance measurement remains separate. |
| Privacy | Learning controls, export/reset, deletion, privacy policy |

| Setting | Initial default |
|---|---|
| Minimum prefix | 3 characters |
| Accept shortcut | Tab |
| Ghost text opacity | 45% |
| Maximum predicted words | 1 visible ghost suffix; up to 3 alternative word completions |
| Cycle alternatives | Alt+] next; Alt+[ previous (Windows target; custom-site conflicts remain possible) |
| Dismiss | Escape; typed text is preserved |
| Language | English (Canada) |
| Suggestion delay | 50 ms |
| Context awareness | Enabled |
| Technical vocabulary | Always available alongside general English |
| Personalized learning | Enabled, clearly disclosed and controllable |
| Autocorrect | Disabled |
| Insert trailing space | Disabled |
| Site permissions | None granted by default |

Master and feature toggles must propagate to active authorized tabs. Validate settings ranges, avoid conflicting shortcuts, and define fallback defaults for corrupt or older settings. Additional languages and multiword prediction are future work. The user wants a future typing experience comparable in relevance and responsiveness to Apple predictive suggestions. Evaluate word completion, next-word suggestions and personalization on independent examples before making quality claims. Whole next-word prediction is under evaluation in the offline Settings practice preview, ahead of production release by user direction.

## 5. Engineering stack and repository organization

| Component | Proposed technology |
|---|---|
| Language | TypeScript with strict typing |
| Browser standard | Manifest V3 |
| UI | React |
| Build | Vite |
| Styling | CSS or Tailwind CSS |
| Settings | Chrome Storage API (local, not sync by default) |
| Vocabulary/statistics | IndexedDB |
| Predictions | JavaScript/TypeScript, Web Worker where appropriate |
| Unit tests | Vitest |
| Browser tests | Playwright plus manual Chrome/Opera testing |

Single shared Chromium codebase; feature-detect differences and document the tested browser versions. Package all required executable code and data locally; use no remotely hosted executable code. Verify current official extension API and store requirements at implementation time. Pin dependencies using a lockfile, establish repeatable install/build/test commands, document supported Node/package-manager versions, and keep production output separate from source.

```text
LazyWords/
  AGENTS.md
  PROJECT_SPEC.md
  README.md
  LICENSE
  PRIVACY.md
  public/
    manifest.json
    icons/
    dictionaries/
  src/
    background/
    content/
      adapters/
      detection/
      overlay/
    prediction/
      dictionary.ts
      trie.ts
      context.ts
      ranking.ts
      personalization.ts
      autocorrect.ts
    popup/
    options/
    storage/
    shared/
    workers/
  scripts/
    build-dictionary.ts
  tests/
    unit/
    integration/
    fixtures/
  docs/
    compatibility.md
    testing.md
    decisions.md
  package.json
  vite.config.ts
  tsconfig.json
  dist/                 # generated, load unpacked
```

Exact file names may evolve; record material architecture changes here. Keep source modules independent, use typed interfaces, and do not couple prediction logic to individual websites.

## 6. Architecture and data flow

```mermaid
flowchart TD
  A[Typing event] --> B[Authorization and sensitive-field check]
  B --> C[Editor adapter]
  C --> D[Bounded prefix and context]
  D --> E[Local prediction engine]
  F[Dictionary and context model] --> E
  G[Local aggregate vocabulary] --> E
  E --> H[Confidence and freshness check]
  H --> I[Ghost overlay]
  I --> J[Accept or dismiss]
  J --> K[Safe editor insertion and aggregate update]
```

| Module | Responsibility |
|---|---|
| Editor adapter | Focused element, prefix, bounded context, caret geometry, rendering, insertion/replacement, formatting and undo |
| Detection/controller | Authorization and privacy gates, adapter selection, event lifecycle, stale-response prevention, overlay cleanup |
| Prediction engine | Prefix search, context, ranking, confidence, correction, personalization |
| Storage manager | Versioned settings, site preferences, custom/protected vocabulary, bounded aggregate counts; migrations and reset |
| Background service worker | Permission and registration management, cross-tab state, settings propagation, lifecycle recovery |
| Worker (if needed) | Nonblocking prediction work; bounded request/response payloads and cancellation/freshness checks |
| Popup/options | Local settings, status, permissions, vocabulary, statistics and privacy controls |

No raw typing telemetry or background collection. Keep transient context in the active editor/session only as needed, avoid unnecessary inter-context transfers, validate extension messages, accept only authorized sender contexts, and ensure a worker restart cannot reset privacy gates. Isolate editor failures from the prediction engine. Never rely on an MV3 service worker staying alive indefinitely.

## 7. Prediction engine

### Stage A: Dictionary and prefix ranking (P0)

Bundle properly licensed English word-frequency data (including Canadian variants) and general engineering vocabulary. Use a trie or comparably efficient prefix index; e.g. `therm` retrieves thermal, thermodynamics, thermometer, thermoplastic, thermodynamic. Normalize lookup while preserving display case. Rank by general frequency, then apply enabled signals. Ship attribution, license, source version, and reproducible dictionary build; reject incompatible source licenses. No network required after install.

### Stage B: Context ranking (P1)

Use a licensed n-gram model for one to three preceding words. Example: `The ambient temp` favors temperature; context may prefer template in another sentence. Fall back gracefully when context is missing, sparse, or ambiguous. Tune on representative academic and general-writing samples.

### Stage C: Personalized ranking (P1)

Proposed initial weights (not validated):

| Signal | Weight |
|---|---:|
| Context probability | 35% |
| General frequency | 20% |
| Personal frequency | 25% |
| Current document/session frequency | 15% |
| Prior acceptance | 5% |

Normalize signals to comparable scales; reallocate weights when a signal is disabled or unavailable, and measure ranking accuracy. Confidence thresholds, tie-breaking, handling rare words, recency decay, caps/eviction, and rejection penalties must be calibrated using tests. Do not mistake a ranking score for a calibrated probability. Prefer no prediction to a poor one.

### Stage D: Optional local AI (P2, exploratory)

Investigate quantized small language models, Transformers.js, ONNX Runtime Web, and WebGPU only after the base extension is reliable. Require explicit opt-in, local processing, capability checks, bounded CPU/memory use, model licensing and a no-AI fallback. Do not introduce a mandatory large model or remote inference dependency.

## 8. Editor adapters and correctness

| Adapter | Target |
|---|---|
| InputAdapter | Supported standard HTML input fields |
| TextareaAdapter | Standard textareas |
| ContentEditableAdapter | Generic rich text |
| GoogleDocsAdapter | Google Docs, subject to feasibility |
| ProseMirrorAdapter | ProseMirror/Tiptap |
| QuillAdapter | Quill |
| LexicalAdapter | Lexical |
| SlateAdapter | Slate |

Illustrative common interface; implementation may refine types and split rendering into a shared module:

```typescript
interface EditorAdapter {
  isSupported(): boolean;
  getCurrentPrefix(): string;
  getContext(): string;
  getCaretPosition(): DOMRect | null;
  insertCompletion(text: string): boolean;
  replaceWord(original: string, replacement: string): boolean;
  showSuggestion(text: string): void;
  clearSuggestion(): void;
}
```

Require an active-editor identity, selection/caret snapshot, capability flags, and lifecycle cleanup in the final contract. Revalidate before insertion; never apply a delayed result to another editor or altered selection. Prefer editor-supported insertion paths that preserve native undo, framework state and events; disable unsupported operations. Test plain text, formatted spans, nested elements, multiline wraps, scroll containers, SPA editors, and permitted frames. Avoid modifying DOM solely to display a suggestion. Treat read-only/disabled, non-text, or unknown editor types as unsupported.

### Google Docs release gate

1. Investigate current supported accessibility/editing interfaces in Chrome and Opera before committing to an architecture.
2. Establish whether the active prefix, bounded preceding context, caret location, and safe insertion are available without violating privacy or platform restrictions.
3. Implement a dedicated adapter only if feasible; document limitations and fallback behavior.
4. Verify scrolling, zoom, multipage layout, caret navigation, varied font sizes/styles and suggestion alignment.
5. Verify acceptance modifies only the intended location, preserves text formatting, and supports native Ctrl+Z.
6. Test real documents with non-sensitive sample content in both target browsers; record browser versions, test dates and results. Do not claim support without passing these checks.

## 9. Ghost-text rendering

- Separate visual overlay; no document-content mutation until acceptance. Match font family, size, weight/style, line height, letter spacing, writing direction and alignment as applicable.
- Position immediately after caret with no generated whitespace or caret spacer. For standard fields, use an invisible typed-text run and adjacent suffix in a shared typography-matched overlay line; canvas widths only guard fit. Compute its origin from the element rectangle plus computed border/padding widths, never clientLeft plus padding (native inputs may already include padding in clientLeft). For rich text, keep native Range caret geometry. Anchor the separate completion flyout below the word, clamp it horizontally to the viewport, and suppress the panel when insufficient space remains below. Neither ghost nor flyout captures pointer events/focus.
- Position immediately after caret with correct coordinate system, scroll offsets, browser zoom, nested containers and clipping; update on relevant layout changes. Avoid overlaps and suppress when reliable placement is impossible.
- Support light/dark themes and configurable opacity; maintain readable contrast. Overlay is non-interactive, does not capture pointer events or focus, does not add text to accessibility/clipboard content, and must not obscure the caret.
- Clear synchronously when stale; avoid costly perpetual polling or layout thrashing. Keep overlay styling isolated from host websites and remove it on cleanup.

## 10. Privacy, security and data lifecycle (non-negotiable)

- Offline by default and after install; no external requests containing typed content, no telemetry by default, no remote code or credentials, no persistent full sentences/documents, and no synchronized learning data by default.
- Check authorization and sensitivity before reading editor content. Never process passwords, payment-card fields, OTP/authentication code fields, hidden fields, CSS-masked fields, or other credential/sensitive fields. Use type, autocomplete semantics and conservative editor-capability checks; skip uncertain sensitive contexts. No private/incognito processing.
- No broad keylogging, capture outside authorized active text editors, or access to unrelated page data. Keep context bounded and discard on blur/navigation/disable. Never store raw typed content in logs, exception traces, analytics or exports.
- Local settings and compact aggregate vocabulary only; define schema versions, size limits, retention/eviction, migration, validation and deletion behavior. Clear learned data independently of settings; offer complete reset and user-initiated export. Audit exports for sensitive data, document formats, and require explicit import/export interaction.
- Minimize privileges; validate messages, settings and imported data; render text safely (no dynamic HTML from input), enforce extension CSP, review dependency security and licenses, and avoid unnecessary web-accessible resources. No unnecessary permissions at install.
- Publish a privacy policy clearly stating processing, storage, permission use, learning, retention, deletion and limitations. Review release behavior against the policy and browser policies.

## 11. Performance and reliability

| Metric | Target |
|---|---|
| Dictionary lookup latency | <10 ms, warm lookup |
| End-to-end suggestion latency | <100 ms including default delay, typical typing |
| Idle CPU | Near zero |
| Dictionary data size | Preferably <20 MB |
| Phase 6A dictionary/index package goal | Aim <10 MB packaged at expanded corpus size; explain measured exceptions |
| Phase 6A dictionary/index memory goal | Aim 5-20 MB additional steady-state RAM per loaded logical instance; measure peak and multi-tab totals including JS, ArrayBuffers and WASM; not yet verified |
| Typing interruptions | None detectable |
| Cloud/API dependency | None |
| Internet after installation | Not required |

Measure cold and warm startup, response latency distributions, memory, CPU, and dictionary/build sizes on documented hardware/browser versions. Use lazy loading, indexed data, caching, debouncing, bounded queues and stale-response cancellation. No synchronous expensive computation on typing paths. Degrade gracefully under resource constraints or editor errors. Establish benchmark fixtures and thresholds before performance sign-off.

## 12. Development roadmap and acceptance gates

| Phase | Scope | Exit criteria | Status |
|---|---|---|---|
| 0 | Repository setup; Google Docs feasibility | Build/test workflow established, architecture decisions and feasibility documented | Foundation complete — lockfile present, four automated checks and production build passed; Google Docs live integration remains unverified and gated in Phase 5 |
| 1 | MV3 shell, popup, site permissions | Unpacked install, per-site consent, revoke/disable cleanup tested | In progress — popup/options, local toggles and individual site consent implemented; dynamic top-frame script registration, open-tab injection, settings/revocation cleanup and sender gates implemented; mocked lifecycle checks/build passed; real-browser verification and enable-all pending |
| 2 | Dictionary engine | Licensed data, prefix ranking tests and benchmark | Starter engine verified — 652 original MIT-licensed entries, 0.0114 ms warm p95 on 10,000 queries, 23 automated tests and build passed; broader empirical corpus pending |
| 3 | Ghost text and Tab acceptance | Standard inputs/textarea, suffix correctness, shortcuts and undo verified | In progress — isolated single-line extension demo has ghost text, Tab handling, native insertion attempt and stale-snapshot guards; experimental website input/textarea adapter added with conservative layout/sensitivity guards; Escape cancellation and three-choice cycling added; contiguous overlay and under-word flyout added; 79 automated checks/build passed; local Chrome preview verified second-line suggestion, Escape, Tab and undo; installed Edge fixture verified cycling and undo across two tabs with scoped test access; Chrome/Opera lifecycle, wrapped textarea layout and native formatting remain pending |
| 4 | Rich text | Safe generic contenteditable adapter and framework fixtures pass | In progress � metadata/tree preflight, bounded formatted-text snapshots, native Range caret geometry, stale selection guards and controller integration implemented; DOM fixtures/tests pass; recognized framework editors fail closed; real-browser insertion/formatting/undo/layout gates pending |
| 5 | Google Docs | Dedicated real-browser gate passes or limitation explicitly escalated | Opt-in preview passed live scratch Chrome and Opera GX tests for automatic suggestions using Docs Braille support, exact suffix insertion and Undo. Full editor, layout, format, and browser consent acceptance remain open. See docs/google-docs-feasibility.md. |
| 6 | Context and terminology | Context fallback/ranking and always-available technical vocabulary verified | Experimental implementation: local editorial cues, measured English frequency, literary/technical/everyday co-occurrences and bounded session ranking. 145 automated checks pass. Broader independent calibration and target-browser acceptance remain open. |
| 6A | Large offline dictionary and optimized core | Approximately 150,000 English forms plus 50,000 engineering/technical entries; licensed reproducible corpus/count reports, measured compact-index choice, lazy loading and latency/memory/package evidence; existing privacy/editor gates preserved | 150,000 general forms and 157,471 combined forms. The current Kaikki subset contributes 7,126 new technical forms. Package size is 4.36 MB and the Edge fixture has initial two-tab memory and latency measurements. The 50,000 technical-term expansion is deferred until after Phase 11 by user direction. Independent calibration and browser/performance gates remain open for the relevant later release phases. See [execution prompt](docs/phase-6a-dictionary-expansion.md). |
| 7 | Personalization | Bounded local learning, disable/reset and tests | Development implementation verified with 153 automated checks and installed Opera GX and Edge fixtures with scoped test access. Edge preserved data through a browser restart. Persistent learning is opt-in, with independent clear and custom vocabulary controls. v0.0.44 improves activity-based adaptation and validates the ranking schema separately from usage counts. Standard Chrome installation and full consent-flow acceptance remain open. |
| 8 | Autocorrection | Independent opt-in, high-confidence rules, protections, undo | Development implementation verified. Five explicit typo rules, default-off independent opt-in, sensitive-field and vocabulary protection, and native undo passed in installed Opera GX input and Edge textarea fixtures. Standard Chrome and rich-text autocorrection remain outside this verification. |
| 9 | Complete settings | All sections, persistence, import/export, accessible controls | Development settings dashboard verified. Seven keyboard-accessible sections, configurable prediction behavior, local activity, exact-origin batch permission UI, validated preferences backup and full-data reset are integrated. Actual batch consent, release privacy policy and browser performance validation remain open. |
| 10 | Optimization and compatibility | Browser matrix, latency/security/privacy checks, regression tests | In progress. Settings defers the 2.06 MB practice dictionary until Predictions opens. Trie top-three insertion avoids resorting full lists and preserves sampled rankings. Chrome for Testing and Opera GX pass formatted-fixture completion and exact undo. Edge multi-tab lifecycle passed at 73.1 ms fixture p95. The controller now preserves pending completions across resize and remeasures geometry before rendering. Worker wake retains healthy registrations. Chrome for Testing and Opera GX passed the two-tab and offline fixtures with p95 at 78.1 and 81.3 ms. Plain textarea placement supports visible scrolled lines with fixed or measured default line height, including verified soft wraps in left-to-right Latin text and common punctuation if the completion stays on the same visual line. Typing reads editor state without running prediction until the debounce. WordCounter live suggestion, Tab acceptance and native undo passed in isolated Chrome for Testing and Opera GX with a test-only exact host grant. Google Docs has an explicitly enabled preview. With the documented screen reader and Braille settings enabled in Docs, ordinary typing triggers suggestions at eligible live text boundaries without Ctrl+End. A bounded prefix and adjacent characters are read locally from the active accessible input, and the caret and boundary are rechecked before an in-memory suffix paste. The prior end-of-document fallback remains. Live scratch checks verify pause, resume and preview opt-out in the end-of-document path in Chrome and Opera GX. Fresh signed-out profiles passed automatic completion and exact Undo after explicit Tools menu setup and an empty-caret preflight. The public ContentEditable sandbox passed live completion and exact markup Undo in both target browsers. The full Google Docs release gate remains open. Real exact-origin browser consent and revocation passed in Chrome and Opera GX. Both browsers passed live Google Docs completion, formatting retention and native Undo on a wrapped bold word. The Docs preview now reads a bounded prefix across adjacent formatting spans within one accessible paragraph. Fresh Writebox Text and Visual, WordCounter, public rich-text, and same-origin iframe runs passed in both target browsers. Signed-in Docs and foreground performance remain open. |
| 11 | Packaging/documentation | Reproducible dist, ZIP, instructions, privacy policy and verified authorized-site compatibility (F-20) | Development packaging, local privacy notice and icons prepared. Promotion to 1.0.0 remains gated on installed live-site acceptance. |

Maintain a working build at each phase. Do not mark an exit gate passed without evidence. MVP consists of installable Chrome and Opera build, per-site authorization, single-word completion, ghost text, Tab acceptance, local general English/engineering vocabulary, standard fields, rich-text support, and Google Docs subject to validated feasibility (a critical requirement, not an assumed capability). Personalization, advanced context, vocabulary and correction can improve incrementally; full release includes the listed settings and verified functionality.

## 13. Test plan and release evidence

Use Vitest for deterministic engines, storage, settings, permission state, confidence and privacy guards. Use Playwright for local browser integration where supported, and manual real-browser verification in Chrome and Opera. Create a local fixture website with standard fields, textareas, disabled/readonly inputs, password/payment/OTP examples using dummy values, contenteditable, nested/scrollable editors, and representative framework editors. Test only authorized sample contexts.

| ID | Scenario | Passing behavior |
|---|---|---|
| T01 | Type `temp`, accept | `temperature` inserted once; original prefix retained |
| T02 | Type alternative word | Suggestion updates/disappears without interference |
| T03 | Esc, arrows, blur, mouse movement | Correct dismissal and native behavior |
| T04 | No suggestion, Shift+Tab, shortcut conflicts | Native focus/shortcut behavior preserved |
| T05 | Ctrl+Z after acceptance/correction | Original text restored without unrelated edits |
| T06 | Middle-of-paragraph and mid-word edits | No overlap, deletion or duplicate text |
| T07 | Switch site/tab/editor; navigation/SPA | No cross-editor stale results or duplicate handlers |
| T08 | Deny/revoke permission; toggle site/master | No unauthorized processing; immediate cleanup |
| T09 | Scroll, resize, zoom, multiline and theme | Correct overlay positioning or safe suppression |
| T10 | Bold, italic, different fonts/styles | Formatting and editor state preserved |
| T11 | Sensitive/unknown fields, incognito | No processing, prediction, or learning |
| T12 | Browser/service-worker restart | Settings persist; authorization restored correctly |
| T13 | Real Google Docs pages | All section 8 checks pass before support claim |
| T14 | Chrome and Opera/Opera GX | Install and core flows verified on recorded versions |
| T15 | Context unavailable/disabled | Dictionary-only fallback; no errors |
| T16 | Learning and custom words | Ranking changes as expected; disable/reset works |
| T17 | Import/export/malformed data | Valid round-trip, validation and safe failure |
| T18 | Autocorrect boundaries/protected tokens | Only supported high-confidence typo corrections |
| T19 | IME, paste, selection, Unicode/case | No corruption or unwanted insertion |
| T20 | Rapid typing, slow responses, worker restart | Stale results discarded; no typing lag |
| T21 | Offline network inspection | No typed content transmitted; predictions still work |
| T22 | Data/reset/security review | No raw history; deletion, minimal permissions, safe message handling |
| T23 | Performance benchmark | Section 11 targets measured and exceptions documented |
| T24 | Authorized-site autocomplete | In installed target browsers, authorize Google Docs and representative additional writing sites. Verify suggestions, acceptance and native undo in the actual editors. |

Record date, version/commit, browser version, environment, expected/actual result, outcome, known limitations, and a reproducible test or manual procedure. Track failures separately from planned tests. Add regression tests for every material bug where feasible.

## 14. Installation, packaging and distribution

Deliver complete source, locked dependencies, reproducible build, installable `dist/`, distributable extension ZIP, README with development and personal-install instructions, automated test suite and fixture site, privacy policy, third-party notices, and compatibility matrix. Include suitable extension icons, version metadata, popup/options entry points and MV3 manifest; verify the production package contains only intended runtime assets and loads without extension errors. Do not publish to a store without user approval.

Proposed personal installation workflow, to be verified against current browsers at release:

1. Build the production extension using documented package commands.
2. Chrome: open `chrome://extensions`, enable Developer mode, choose Load unpacked, select `dist/`.
3. Opera/Opera GX: open `opera://extensions`, enable Developer mode, choose Load unpacked, select `dist/`.
4. Open the popup, explicitly authorize a supported website, test completion, and review settings.

Document reload/update/uninstall, reset, browser-specific limitations and troubleshooting. Personal usage does not require store publication. Future store distribution requires policy, permissions, disclosures and packaging review against current official requirements.

## 15. Open decisions and risk register

| ID | Risk or unresolved choice | Mitigation / next decision |
|---|---|---|
| R01 | Google Docs safe editor integration | Phase 5 review documented in docs/google-docs-feasibility.md; no compliant local path validated, adapter disabled and limitation escalated. Require editable Chrome/Opera proof before support. |
| R02 | Undo and controlled rich text | Capability-based adapters, browser tests; disable unsupported operations |
| R03 | Dictionary licensing and quality | Evaluate licensed sources and document attribution/build |
| R04 | Prediction ranking/confidence | Benchmark representative writing, tune weights and thresholds |
| R05 | Browser API/version differences | Feature detect and test Chrome and Opera separately |
| R06 | Sensitive field detection gaps | Conservative exclusions; no processing in uncertain contexts |
| R07 | Overlay positioning/layout | Verify across fixtures and real sites; suppress if unsafe |
| R08 | Resource limits and learning growth | Define caps, eviction and benchmarks |
| R09 | Exact data schemas, shortcut options and pause duration | Decide during respective implementation phases; record choices |
| R10 | User-approved initial release scope if Google Docs cannot be supported | Escalate before declaring MVP complete |

## 16. Reference sources to verify during implementation

These are leads retained from the original outline, not a completed technical investigation:

- Google Workspace Updates: Google Docs canvas-based rendering update: https://workspaceupdates.googleblog.com/2021/05/Google-Docs-Canvas-Based-Rendering-Update.html
- Chrome extension documentation: https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions
- Opera extension guidance: https://help.opera.com/en/extensions/ and https://help.opera.com/en/extensions/testing/

Consult current official browser documentation when implementing compatibility, permissions, packaging, and distribution. Record verified findings and dates in the relevant project documents.

## 17. Development and maintenance rules

1. Read this entire specification before significant project work. Check current repository status and existing implementation first.
2. Treat user-approved requirements as authoritative; document assumptions and unresolved choices. Do not silently remove or narrow requirements, especially privacy, undo, authorization, and Google Docs gates.
3. Build incrementally; prioritize reliable insertion, editor compatibility, low latency, accuracy, local processing, and maintainable strict TypeScript. Avoid overengineering basic prediction.
4. Keep the specification current whenever requirements, architecture, settings, compatibility, test outcomes, scope, or roadmap status change. Update revision, date, relevant tables, and changelog in the same change as implementation. Reference test evidence and known limitations.
5. Maintain a functional build at milestones; do not stop at a scaffold or mock UI when asked to implement. Deliver an actually installable extension, tests, and instructions. Never claim unverified compatibility or completed tests.
6. Preserve existing user work and review diffs. The user authorizes milestone commits once an actually working version has passed its relevant tests. Development build versions use `0.PHASE.PATCH`, with `0.10.1` as the first numbered Phase 10 checkpoint. Reserve `1.0.0` for the full working version after the complete release gates have passed. Synchronize package.json, package-lock.json and manifest.json and use concise versioned commit messages such as `v0.10.0 — development autocomplete milestone`. Advance the middle number when the active phase advances. Start the last number at 1 for the first commit in a phase and increment it for each subsequent verified development commit. Do not describe a scaffold or pre-1.0 build as the full release, include secrets or generated build output in Git, or publish to a browser store. Remote push is a separate operation; follow user authorization.
7. This document is a living WIP, not a promise of automatic background updates. Update it as project conversations and implementation proceed.

### Current development integration boundary

Exact authorized origins only, no private browsing. Native plain and eligible generic rich-text completion can also run in visible, focused iframe chains that share the top-level origin. Google Docs, autocorrect and learning remain top-level features. The service worker registers a bundled isolated-world script and injects authorized open tabs; existing controllers stop on preference changes and worker stop messages. Content scripts ask the worker to validate sender, browser permission and preferences before reading a field. With persistent learning enabled, approved editors send a normalized, dictionary-known single word and an aggregate event type to the worker. Surrounding text, caret and document content stay in the editor context. Ordinary plain inputs and textareas allow completion before sentence punctuation followed by whitespace or the end of the field. With existing text or punctuation on the same line, show only the suggestion flyout to avoid covering that text. Left-to-right native single-line inputs can also use the flyout at a measurable horizontally scrolled caret. Native textarea snapshots are capped at 16,384 characters and native single-line input snapshots at 4,096 characters. Textareas support explicit newlines and conservatively measured soft wraps at a collapsed caret on a visible line, including before an existing newline or space. Soft wrapping uses a temporary, closed-shadow layout mirror for left-to-right Latin text and common punctuation. It measures default line height when needed. It only displays a suggestion when adding the suffix leaves the active line and caret position stable. Vertical textarea scrolling requires a fixed or reliably measured line height. Generic native contenteditable paragraphs, headings, lists, block quotes and explicitly labeled ARTICLE/SECTION textbox editors may span paragraphs, headings, lists, block quotes and inline bold/italic spans, with a collapsed text-node caret, bounded document traversal, native Range geometry and reliable LTR placement. Use the flyout alone when rich text follows the caret on the same line. Reject nested editables, sensitive/hidden/unknown trees and recognized framework editors, with an exact-origin exception for the two verified Writebox editor roots; no marker nodes or document mutations are used for measurement. Unknown autocomplete semantics, sensitive metadata, unreliable layout, right/mid-word context and unsupported editor capabilities suppress suggestions. Viewport-anchored overlays support pure two-dimensional translation of an editor or non-root ancestor. Other transform or zoom layouts remain gated. Native insertion has no direct-value fallback. Google Docs uses a separate preview action requiring exact HTTPS Docs permission and a stored opt-in. Legacy grants and automatic site requests cannot activate it. The runtime allows only editable Docs URLs and never uses the generic adapter, autocorrect, learning, or document context there. See docs/google-docs-feasibility.md; Google Docs remains P0 and the original MVP scope is unchanged. Local context cues, bounded session counts and opt-in persistent personalization are implemented. Opt-in autocorrection supports the five listed rules in verified plain-field fixtures.

The standalone preview uses the same controller with simulated authorization. A separate disposable Edge profile verified the unmodified extension starts with no site access. A fixture-only manifest copy pregranted one synthetic local origin to exercise real worker registration, pause/resume, undo and disable. These checks do not validate the browser consent dialog, revocation or the target Chrome/Opera matrix. See docs/testing.md for remaining installation, native undo, framework, revocation and layout checks. No milestone commit is claimed before the relevant browser gates pass; pre-existing uncommitted work is preserved.

When publishing is authorized, archive the preceding verified build in a separate GitHub history branch, using a sequential archive label and recording its actual build version and changes. The first proposed label is archive/v0.0.1 for build v0.0.48. Commit each verified, meaningful development change separately. Use the active version in the subject followed by what changed, for example v0.10.0 � add dictionary diagnostics. The last version component identifies the commit within its phase. Commit count follows the work, with no quota or cap per version.

## 18. Change log

| Revision | Date | Summary |
|---|---|---|
| 0.106 | 2026-12-18 | Added a real Google Docs check for flyout placement, bold suffix insertion, and Undo at 125% browser zoom. |
| 0.105 | 2026-12-18 | Updated the Docs reload fixture to identify the new document by its browser loader and verify the controller directly. Chrome passed the signed-out scratch reload check. |
| 0.104 | 2026-12-06 | Preserved ordinary ranking context after dates and symbols. Tested larger follower lists and mixed literary training as offline alternatives. |
| 0.103 | 2026-12-06 | Precomputed exact high-traffic short-prefix expansion lookups. Reduced warm lookup p95 while preserving progressive completion rankings. |
| 0.102 | 2026-12-06 | Made explicit next-word practice learning respond to changed preferences through bounded competing evidence. Practice remains local and ephemeral. |
| 0.101 | 2026-12-06 | Extended contextual frequency ranking to the default three-letter trigger with an editorial alternative. Held-out first choices improved in everyday, literary, and technical text without sacrificing technical top-three coverage. |
| 0.100 | 2026-12-06 | Balanced measured frequency with editorial priorities for one- and two-letter website completions after separate calibration and literary, everyday, and technical checks. |
| 0.99 | 2026-12-06 | Added clause-start ranking to the offline whole-word practice model. The held-out test reached 6,941 first choices out of 45,822. The model loads only when the separate preview is opened. |
| 0.98 | 2026-12-06 | Improved typed completion after contractions and widened repeated phrase coverage in offline whole-word practice. Evaluated longer and skip contexts against held-out text before selecting wider tables. |
| 0.97 | 2026-12-06 | Added a one-, two-, or three-letter autocomplete threshold and support for eligible Google Docs prefixes split across formatting spans. |
| 0.96 | 2026-12-06 | Rechecked representative writing sites in Chrome and Opera GX. Broadened the offline next-word practice model and calibrated interpolation. Held-out first-choice accuracy reached 14.1% and top-three accuracy reached 22.3%. Website next-word rollout remains gated. |
| 0.95 | 2026-12-06 | Verified wrapped bold Google Docs completion, suffix formatting, and native Undo in Chrome and Opera GX. Recorded the mixed-format prefix limitation and documented practice-only learning. |
| 0.94 | 2026-12-06 | User removed Instagram-specific planning and release acceptance. Verified real exact-origin approval, open-tab completion, Undo and revocation in Chrome and Opera GX. |
| 0.93 | 2026-12-05 | Verified Docs automatic completion and Undo after same-tab reload and manual accessibility recovery in Chrome and Opera GX. Both signed-out profiles lost the Docs settings. |
| 0.92 | 2026-12-04 | Preserved pending completions through the initial pageshow while retaining cached page restoration. Five fresh live Opera GX WordCounter runs passed. |
| 0.91 | 2026-12-04 | Reproduced intermittent live WordCounter suggestion loss in Opera GX 140. Added an interior caret assertion to distinguish missing suggestions from caret movement. |
| 0.90 | 2026-12-01 | Extended the Settings practice model to three preceding words and evaluated full technical-text continuations. Site next-word rollout remains open. |
| 0.89 | 2026-12-01 | Added an offline next-word experiment with independent evaluation and explicit in-memory learning in Settings practice. Website deployment remains gated on accuracy and coverage. |
| 0.88 | 2026-12-01 | Verified Writebox Text and Visual completion and exact Undo in Chrome and Opera GX. Writebox delays suggestions to separate ProseMirror Undo groups. |
| 0.87 | 2026-11-30 | Verified current live WordCounter interior completion and Undo in Chrome. Opera GX WordCounter repeatability and Chrome Google Docs reload remain open. |
| 0.86 | 2026-11-30 | Verified automatic Docs completion again in fresh Chrome and Opera GX after explicit accessibility setup. The scratch preflight immediately undoes one dummy character when an empty caret exposes no text anchor. |
| 0.85 | 2026-11-30 | Added flyout-only completion in horizontally scrolled ordinary single-line inputs. Chrome and Opera GX verified acceptance and exact Undo. |
| 0.84 | 2026-11-30 | Added native editable headings, quotes and lists as writing surfaces. Verified formatted completion and Undo in a public rich-text sandbox and in isolated editor fixtures. |
| 0.83 | 2026-11-30 | Verified live Google Docs pause, resume and preview opt-out at the end of a draft in Chrome and Opera GX. Automatic caret availability in fresh signed-out profiles remains open. |
| 0.82 | 2026-11-30 | Expanded the wrapped textarea mirror to Latin accents and common punctuation while retaining measurable layout checks and mixed-direction exclusions. |
| 0.81 | 2026-11-30 | Verified generic rich completion and exact markup Undo inside an authorized same-origin iframe in Chrome and Opera GX. Embedded frames remain autocomplete-only. |
| 0.80 | 2026-11-30 | Extended the native textarea limit to 16,384 characters. Verified long scrolled-draft completion and exact Undo in Chrome and Opera GX. |
| 0.79 | 2026-11-30 | Prevented ghost text from covering existing rich text. Chrome and Opera GX verified insertion before a separately formatted sentence and exact rich-text Undo. |
| 0.78 | 2026-11-30 | Measured default line spacing for supported scrolled and soft-wrapped textareas. Chrome and Opera GX verified completion and Undo with normal line height. |
| 0.77 | 2026-11-30 | Verified flyout-only completion and exact Undo before sentence punctuation in ordinary inputs and textareas in Chrome and Opera GX. Joined tokens such as hostnames remain excluded. |
| 0.76 | 2026-11-30 | Added native rich-text headings, lists and block quotes to generic editor traversal. Completion in a formatted list item and exact markup restoration with Undo passed in Chrome and Opera GX. |
| 0.75 | 2026-11-30 | Verified completion and native Undo in same-origin iframe inputs in Chrome and Opera GX, including hidden frame exclusion and pause cleanup. |
| 0.74 | 2026-11-30 | Verified automatic Docs completion before sentence punctuation in Chrome and Opera GX. Only whitespace or the end of the accessible text may follow that punctuation. |
| 0.73 | 2026-11-29 | Added automatic Google Docs suggestions when the Braille text caret is available. Installed Chrome and Opera GX passed end-of-draft and interior suffix insertion, right-hand preservation, mid-word suppression and native Undo. |
| 0.72 | 2026-11-29 | Kept the Google Docs preview active between consecutive words and added in-word Backspace plus observed caret movement checks. Verified exact rendered text and native Undo in Chrome and Opera GX on the scratch document. |
| 0.71 | 2026-11-29 | Added an opt-in dedicated Google Docs preview for end-of-document suggestions. Tested exact text, bold formatting and native Undo on the shared scratch document. Normal-position editing and full Docs production acceptance remain open. |
| 0.70 | 2026-11-29 | Added native input and textarea handling in open shadow roots, including retargeted events and same-root sensitive labels. Preserved the top-level permission gate. |
| 0.69 | 2026-11-29 | Broadened generic formatted editor support to semantic textbox roots and checked CSS masking and zero opacity before reading editor text. Verified formatting and Undo in Chrome and Opera GX. |
| 0.68 | 2026-11-29 | Enabled completion at safe boundaries inside plain drafts. Browser fixtures verified suffix-only insertion and native Undo before existing words and paragraphs. |
| 0.67 | 2026-11-29 | Added opt-in browser-managed exact-origin site access requests with manual fallback. Verified request registration, cancellation and zero access before consent in isolated Chrome and Opera GX. Foreground confirmation is still a release check. |
| 0.66 | 2026-11-29 | Verified a candidate Google Docs suffix insertion path and caret Undo on Tab 6 in Chrome and Opera GX. The browser-only probe does not establish full Google Docs support. |
| 0.65 | 2026-11-29 | Added conservative soft-wrap placement for standard textareas and reused text measurement resources. Google Docs screen-reader mode still did not expose a native text anchor in the live Tab 6 probe. |
| 0.64 | 2026-11-29 | Kept valid overlays through unrelated page mutations and added a live WordCounter regression. Confirmed the Google Docs Tab 6 input-frame boundary in an isolated profile. 206 automated checks and the development package passed. Google Docs and Instagram compatibility remain open. |
| 0.63 | 2026-11-26 | Added overlay support for translated editors and a browser regression fixture. Rechecked Google Docs accessibility routes. The editable Google Docs and Instagram release gates remain open. |
| 0.62 | 2026-11-26 | Added an offline editor shape probe and unsent-draft protocol for Instagram compatibility triage. The probe is test tooling only. Added Instagram DM learning exclusion regression coverage. Live Instagram editor results remain pending. |
| 0.61 | 2026-11-25 | Set v0.10.1 as the first numbered Phase 10 checkpoint and use the last version component as the commit sequence within each phase. |
| 0.60 | 2026-11-25 | Clarified that each verified development change gets a descriptive commit under the active build version, with no commit quota. |
| 0.59 | 2026-11-25 | Adopted phase-based development versioning and renamed the active Phase 10 build to v0.10.0. Documented the planned archive labels separately from build versions. |
| 0.58 | 2026-11-25 | v0.0.48 extends Settings Statistics with live dictionary counts, deduplicated custom totals, build version and exact local dictionary lookup. The dictionary bundle loads only when Statistics or Predictions opens. 202 automated checks and the development build passed. |
| 0.57 | 2026-11-25 | v0.0.47 preserves valid site registrations across worker wake, measures pending suggestions after resize, and separates browser fixtures onto an inactive desktop. Consolidated shared UI styles and the MIT license. Verified deterministic development packaging, icons, and a privacy notice. Added offline and scrolled textarea fixtures and removed duplicate ranking work. Live-site release gates remain open. |
| 0.56 | 2026-11-25 | Made working autocomplete on Instagram, Google Docs and other authorized writing sites an explicit production release requirement. Added installed-browser acceptance checks. No compatibility claim yet. |
| 0.55 | 2026-11-25 | v0.0.46 explicitly opens extension settings in a browser tab. Investigated reported test windows and paused automated browser launches. Live Opera window behavior remains to be verified. |
| 0.54 | 2026-11-25 | v0.0.45 limits ordinary typing to a six-point ranking signal, excludes recognized chat locations from learning, and adds exact-origin learning exclusions in Websites. Existing aggregate counters migrate into one ranking model. Phase 10 also retries controller initialization after runtime preference changes. |
| 0.53 | 2026-11-25 | v0.0.44 replaces fixed persistent boosts with adaptive per-word evidence. Explicitly selected alternatives count more, dismissals count less, and evidence ages with writing activity. Older counts seed the same scoring model. The separately versioned ranking format keeps future migrations independent of usage statistics and custom words. |
| 0.52 | 2026-11-24 | v0.0.43 lazy-loads the practice dictionary, streamlines trie construction, and extends installed compatibility evidence to Chrome for Testing and Opera GX. 178 automated checks, build/preview, and npm registry audit pass. Phase 10 release acceptance remains open. |
| 0.51 | 2026-11-24 | v0.0.42 adds seven settings sections, validated live prediction tuning and backups, capped local statistics, explicit batch authorization, and clear-data controls. Edge fixtures verified tuning, backup, reset and no initial host access. |
| 0.50 | 2026-11-24 | v0.0.41 integrates the Phase 8 opt-in plain-field autocorrect controller. The default is off, space and comma remain intact, and Ctrl+Z restores the original spelling and suppresses repeats. Installed Opera GX and Edge fixtures and 170 automated checks pass. |
| 0.49 | 2026-11-24 | Started Phase 8 with an isolated, five-rule correction engine. Checks cover exact replacement boundaries, case, valid dictionary words, and custom protections. The extension still runs v0.0.40 with autocorrection unavailable. |
| 0.48 | 2026-11-24 | Queued context-aware continuous personalization for after the production launch and completion of the planned phases. Recorded the evaluation and privacy requirements. |
| 0.47 | 2026-11-24 | v0.0.40 adds opt-in local word and site aggregates, custom words with correction protection metadata, JSON vocabulary import/export, and clear/disable controls. Phase 7 fixture verification recorded. Autocorrection and target-browser release gates remain open. |
| 0.46 | 2026-11-24 | User defers the 50,000 technical-term expansion until after Phase 11 and authorizes Phase 7 now. Existing coverage and verification gates are retained. |
| 0.45 | 2026-11-24 | v0.0.39 extends the scoped Kaikki technical corpus with mathematics, computing and applied physics, for 157,471 combined words. Records Chrome preview multiline input and installed Edge fixture lifecycle, latency and per-tab JS heap measurements. Target technical coverage and browser acceptance are still open. |
| 0.44 | 2026-11-24 | v0.0.36/37 adds filtered engineering and focused-source Wiktionary labels (1,697 new forms) and notices. v0.0.38 adds bounded Tatoeba CC0 context and a separate 500-case evaluation. The 50,000 technical target and installed-browser acceptance remain open. |
| 0.43 | 2026-11-24 | v0.0.35 supports explicit unwrapped lines in standard textareas with the existing end-caret and privacy guards. Added placement coverage for visible second lines and wrapped content suppression. |
| 0.42 | 2026-11-24 | v0.0.33 prefers lowercase-attested English over capitalized-only fallback forms. v0.0.34 adds measured unigram ranking with a corpus fingerprint and packaged source notices. Literary and technical holdouts both improve. Larger corpus and installed-browser gates remain open. |
| 0.41 | 2026-11-24 | v0.0.31 integrates 35 reviewed NIST computing labels and generalizes overlap counting. v0.0.32 separates the settings demo from the toolbar popup so the popup does not load the dictionary. |
| 0.40 | 2026-11-24 | v0.0.30 adds bounded two-word literary context. On the separate literary sample first-choice matches rose to 98/300 from 93/300, with unchanged top-three and technical sample scores. |
| 0.39 | 2026-11-24 | v0.0.29 adds block checkpoints and bounded on-demand decoding to the compact English index. Added generator parity checks and preview timing instrumentation. The installed Chrome/Opera performance gate remains open. |
| 0.38 | 2026-11-24 | v0.0.26 adds 22 unique reviewed technical forms from Wikidata relations. v0.0.27 extends ephemeral learning to the full dictionary. v0.0.28 adds a bounded technical context table and a separate NASA lesson evaluation. Preview Tab and undo verified. Target-browser installation and larger corpus gates remain open. |
| 0.37 | 2026-11-24 | v0.0.25 uses a compact string and lazily constructed offsets for the English expansion. The same Node workload showed a smaller bundle and retained heap, with slower cold and warm lookup. Corpus parity and browser gates tracked separately. |
| 0.36 | 2026-11-24 | v0.0.24 blends a bounded offline literary bigram table with editorial ranking. Held-out 300-book sample improves first choice from 70 to 93 and top three from 103 to 144. Contemporary and technical validation remain open. |
| 0.35 | 2026-11-24 | v0.0.23 removes user-facing vocabulary pack selection and ignores legacy pack preferences. All 150,288 forms are available. Added context-on and context-off ranking evaluation and recorded the Apple-style quality goal. |
| 0.34 | 2026-11-24 | v0.0.22 expands the reviewed Wikidata snapshot to 44 concepts across five technical packs, adds 22 unique runtime forms and batches revision refreshes. Combined vocabulary reaches 150,288. The technical corpus and browser acceptance remain open. |
| 0.33 | 2026-11-24 | v0.0.21 removes the WordNet vocabulary import and uses a reviewed Wikidata pilot snapshot instead. Offline runtime uses only eligible single labels. A build-time refresh tool records revisions and concept relations for comparative review. The 50,000 technical target remains open. |
| 0.32 | 2026-11-24 | v0.0.20 adds 26 reviewed WordNet 2025 single words to Materials science, Mathematics and Computer science with source notices and pack gating tests. General coverage remains 150,000 and combined coverage reaches 150,286. Larger technical sources and browser gates remain open. |
| 0.31 | 2026-11-24 | Audited pinned Open English WordNet 2025 explicit technical topic tags. Found 407 single forms across selected topics, 342 already in general English and 65 outside it before existing pack deduplication. Candidate list remains in local review. No runtime change. |
| 0.30 | 2026-11-24 | Audited the complete NASA Thesaurus CSV as a technical vocabulary candidate. Recorded checksum, descriptor and format counts and explicit hierarchy classification. Direct hierarchy yielded four single-word candidates and does not establish broad engineering coverage. No runtime change. |
| 0.29 | 2026-11-24 | v0.0.19 expands general English to 150,000 forms from pinned ESDB tiers 60/70/80 and 450 starter forms, with five ranking bands. Recorded Node benchmark and counts. Technical corpus and installed-browser gates remain open. |
| 0.28 | 2026-11-24 | v0.0.18 uses ESDB 35/50/60 commonness tiers to order expanded English suggestions and records updated lookup measurements. Corpus targets, empirical calibration and browser acceptance remain open. |
| 0.27 | 2026-11-24 | v0.0.17 gives that, than and thank explicit editorial priority for tha, adds a regression check and regenerates the 50,000-form vocabulary. Broad frequency ranking and installed-browser validation remain open. |
| 0.26 | 2026-11-24 | v0.0.16 fixes a confirmed metadata false positive for WordCounter: its Start typing placeholder matched the PIN substring guard. Keeps PIN and other sensitive field checks. Installed site verification remains pending. |
| 0.25 | 2026-11-24 | v0.0.15 checks viewport and ancestor clipping against the suggestion line instead of the full editor rectangle. Added regression coverage for tall, partly visible textareas after a WordCounter report. Installed WordCounter behavior remains unverified. |
| 0.24 | 2026-11-24 | v0.0.14 moves site authorization above background information and preferences so it is visible when the popup opens. WordCounter editor compatibility remains unverified. |
| 0.23 | 2026-11-24 | Added local installed-browser timing instrumentation for synthetic-content test fields. Verified script syntax. Browser extension installation, host authorization and measured samples remain pending. Application version remains 0.0.13. |
| 0.22 | 2026-11-24 | Added reproducible Phase 6A Node baseline for 50,000 general forms and 50,260 total forms with all packs. Recorded cold import, first lookup, warm percentiles, retained heap and bundle size. Installed browser and architecture comparison gates remain open. Application version remains 0.0.13. |
| 0.21 | 2026-11-24 | v0.0.13 allows authored context cues to promote words from the sorted general expansion. Four new cues distinguish apple from application for common app contexts. Statistical ranking and remaining Phase 6A work are open. |
| 0.20 | 2026-11-24 | v0.0.12 allows longer completions after complete words and ships 50,000 distinct general forms (447 starter, 49,553 ESDB additions) using a shared sorted fallback index. Existing technical packs retain their selection rules. |
| 0.19 | 2026-11-24 | Built pinned ESDB 2026.02.25 and exported Canadian tier 70 candidate JSON with 140,483 normalized single forms. Recorded comparative tier counts, reproduction and upstream notice. Extension vocabulary and application version are unchanged. |
| 0.18 | 2026-11-24 | Started Phase 6A corpus preparation. Added a JSON audit tool for normalized category, pack, format and overlap counts. Verified with sample entries. Reviewed candidate data sources. No expanded corpus or runtime change shipped. |
| 0.17 | 2026-11-24 | v0.0.11 moves starter vocabulary weight groups and pack membership lists to JSON under src/prediction. The 706-entry vocabulary, local ranking and trie lookup are preserved. Phase 6A corpus and runtime optimization remain queued. |
| 0.16 | 2026-11-24 | v0.0.10 updates Vite and Vitest, adds editor guards and bounded label reads, fixes double counting and cross-tab resets, narrows mutation observation and disables the inactive autocorrect control. 121 checks, production and preview builds pass. Registry audit reports zero known vulnerabilities. Installed browser and corpus gates remain open. |
| 0.15 | 2026-11-24 | Audited phases 0-6 against revision 0.14 and queued Phase 6A. Baseline 118 checks/build/preview pass; dependency audit reports four affected development packages, zero production-only advisories. Targeted probes reveal capability/session/hidden-page gaps; source review identifies global tab resets and performance/metadata risks. Recorded report and corrected Phase 6 status; no application changes or release claims. |
| 0.14 | 2026-11-24 | Planning-only update: queued user-approved Phase 6A after current Phase 6 and before Phase 7; approximately 150,000 English forms and 50,000 engineering/technical entries, compact-core/Rust-WASM evaluation, lazy loading and measured memory/latency goals. Saved execution prompt; no implementation or performance claimed. Existing Phase 6 work and application versions preserved. |
| 0.1 | 2026-11-23 | Converted the original IntelliType outline into the canonical LazyWords specification; retained full scope and added permission lifecycle, privacy gates, correctness, acceptance criteria, risk register, release evidence and maintenance rules. No extension implementation yet. |
| 0.2 | 2026-11-23 | Started Phase 0: TypeScript/React/Vite/Vitest foundation, permission-free MV3 preview, settings defaults, manifest checks and initial Google Docs documentation review. Dependency installation blocked by registry DNS; production build, lockfile and browser validation pending. See docs/decisions.md. |
| 0.3 | 2026-11-23 | Resolved mixed Node/Vitest test discovery, combined both suites under npm test, verified four tests and the production build with installed dependencies and lockfile. Recorded build evidence in docs/testing.md; real-browser compatibility remains unverified. |
| 0.4 | 2026-11-23 | Phase 1 settings preview: local feature preferences, popup/options, single-host permission request, pause, disable/removal and mocked consent lifecycle tests. No page scripts or text processing; browser lifecycle and installation remain to be validated. Ten checks and production build passed. |
| 0.5 | 2026-11-23 | Adopted a consistent pre-1.0 versioning and milestone commit convention; first usable autocomplete milestone targeted as 0.1.0. |
| 0.6 | 2026-11-23 | Clarified 1.0.0 is reserved for the full working release; all 0.x.x versions are development builds. Implemented 0.0.2 starter dictionary and prefix prediction with an offline demo. Larger licensed frequency corpus and real editor integration remain outstanding. |
| 0.7 | 2026-11-23 | v0.0.3 development build adds isolated inline ghost-text practice editor and Tab acceptance through a browser-native editing operation. Bounded prefix, freshness, selection and shortcut tests passed; real-browser verification blocked by browser-control approval timeout. No website scripts added. |
| 0.8 | 2026-11-24 | v0.0.4 adds permission-gated MV3 service worker, dynamic top-frame registration/open-tab injection, idempotent controllers, cleanup, sensitive-field exclusions, conservative standard-field ghost text and Tab acceptance, reproducible script bundles and local browser fixtures. 35 automated checks and production build passed. Browser acceptance remains unverified; Phase 1/3 stay in progress. |
| 0.9 | 2026-11-24 | User-approved Escape dismissal/cancellation and cycling through up to three ranked word completions with Alt+] / Alt+[. v0.0.5 adds Phase 4 generic rich-text adapter, bounded metadata/tree guards, native Range geometry and stale-selection checks, fail-closed framework fixtures, React/DOM controller regression tests and standalone editor test preview. 72 automated checks/build passed; browser validation stopped by computer-use URL-policy enforcement, so installation, undo, formatting and visual gates remain pending. |
| 0.10 | 2026-11-24 | v0.0.6 responds to the reported visual gap using an adjacent invisible typed-text run + ghost suffix for standard fields; adds a shared themed completion flyout below the word for website, rich-text and practice editors, current-choice highlighting, shortcut hints and viewport bounds. Five new DOM/geometry regressions pass (77 combined automated checks); production build/preview regenerated. Native browser visual/undo gates remain pending. |
| 0.11 | 2026-11-24 | v0.0.7 fixes the reproduced 12px visual gap: input clientLeft included padding which had been added twice. Use computed borders/padding for field and demo origins; restore practice-input typography/interactivity after an overlay-only CSS selector regression. Replace the flyout with a roughly 30px-high, 11px-type horizontal strip without numbered rows/footer. Local in-app browser screenshots confirm joins in plain/contenteditable samples; cycling/Tab/native plain-input undo and Escape observed with simulated consent. Added two regressions (79 combined checks); target-browser installation and full compatibility gates remain open. |
| 0.12 | 2026-11-24 | v0.0.8 carries out Phase 5 feasibility review: official API/add-on/accessibility routes checked and Google's public read-only canvas sample inspected without editing or text collection. No compliant local editor interface validated; limitation explicitly escalated as a P0 release blocker. Shared compatibility policy, accurate unavailable UI, pre-permission refusal, legacy-grant removal and independent content-start gate added. 90 automated checks, production build and settings-preview refusal verified; no Google Docs support, full phase completion or release claim. |
| 0.13 | 2026-11-24 | v0.0.9 implements experimental Phase 6 context ranking, seven independently selectable vocabulary packs (706 unique terms), and capped memory-only known-word session counts. 118 automated checks and strict production build pass. Local browser acceptance confirms contextual consistent versus dictionary-only convection. Licensed statistical corpus/calibration, installed Chrome/Opera gates and Google Docs remain pending. Optional OpenAI feasibility/cost proposal documented; no cloud integration or privacy-scope change. |

### Phase 6 implementation evidence and limits (v0.0.9)

Fourteen original hand-authored context cues use at most three previous words from a bounded 256-character segment. Ranking combines editorial base weights, cue boosts and capped session counts; these scores are not probabilities or trained machine learning. Candidates outside the cached top three may be promoted only when enabled and prefix-compatible. The unified vocabulary contains 157,471 current forms. Source categories remain internal, and the shipped engine also uses corpus-derived context counts.

Session learning remembers only known enabled words, at most 128 distinct entries and 20 observations per word, with a maximum score boost of six. A field uses session-only preferences when saved learning is off, so ordinary typing does not stack both boosts. Counts remain in content-script memory and clear on blur, editor change, pause, settings changes, page hide and undo/redo. The session-only mode never stores or sends its counts to the worker. Legacy pack IDs are ignored. Phase 7 adds the separate persistent mode below.

The licensed statistical n-gram corpus and representative ranking calibration are still outstanding, so Phase 6 is an experimental starter implementation rather than full calibrated-model acceptance. Contextual warm lookup p95 measured 0.0429ms over 5,000 lookups; this is not end-to-end browser latency. See docs/testing.md and docs/openai-option.md. Cloud inference remains outside the current local-only implementation and requires a separate product/privacy decision.

Audit evidence: [2026-11-24 phase report](docs/phase-audit-2026-11-24.md). See docs/testing.md for remediation evidence and remaining gates.

### Phase 7 persistent personalization (v0.0.40)

Persistent learning is off by default for existing and new profiles. In explicitly authorized visible top-frame editors it counts a known word entered one letter at a time and followed by a trusted typed space, a successfully accepted suggestion, or an explicitly dismissed fresh suggestion. Abandonment, cursor movement, paste, synthetic input and unfinished words do not persist. The worker rechecks site authorization and the feature setting before writing. The worker serializes writes and rejects observations from before a clear or a toggle transition. Site statistics are per-origin event totals without per-site word lists. Data is device-local; no sentences, context, caret, time, URLs with paths, ordered event histories or raw text are stored. Up to 256 learned words and 32 origins retain counts capped at 100 per type; Word eviction uses the strength of recent evidence, with an alphabetical tie break. Site eviction uses aggregate volume. Aggregates remain until cleared or evicted. Queued observations are capped at 48.

The global preference model adjusts scores independently of context awareness. Ordinary known-word typing contributes at most six ranking points. Deliberate feedback uses a separate evidence score: eight for accepting the leading choice, fourteen for accepting an alternative, and minus three for explicit dismissal. It retains bounded per-word evidence and ages older feedback every 128 qualifying observations by multiplying by 0.875 and truncating toward zero. The same cycle reduces typing evidence by one point. The applied score has diminishing returns and stays between -16 and +48. Tracking activity this way requires no clock, per-word timestamp, personal word pairs or ordered history. Existing counters seed modest starting evidence while keeping historical aggregates intact. The ranking payload has an internal schema version so future implementations can migrate independently of statistics and custom words. Turning off persistent learning pauses observation and ranking from saved counts. Clear learned data removes word and site aggregates while preserving settings and custom vocabulary. The user-managed dictionary supports 128 distinct normalized single words. Its version 1 JSON import merges duplicate spellings and preserves protection. Export includes only custom words and protection flags. Custom dictionary entries are treated as valid words by the Phase 8 correction engine, including entries flagged for protection. See docs/testing.md.

### Post-launch personalization research

Evaluate session-only next-word learning in the development practice preview. Production-wide continuous personalization remains a separate rollout after the editor release gates. Use the shipped adaptive global preferences as the baseline. Test whether one or two preceding words can help the engine learn when a person prefers a specific completion. Keep the existing offline ranker as the fallback when personal evidence is sparse. Evaluate WordNet or compact word embeddings only if they add measurable benefit over these simpler approaches.

Keep the work offline. Any persistent personal context counts require a separate opt-in, bounded storage and a clear control. Preserve the restriction against retaining sentences or ordered typing histories. Before adoption, compare first-choice and top-three matches on held-out everyday and technical examples, check adaptation when preferences change, and measure typing latency in the browser. The user moved next-word research and a local practice preview ahead of launch on 2026-12-01. Website rollout and any persistent contextual learning require separate evidence and an explicit opt-in. Phase 10 optimization and compatibility follows the development settings milestone.

### Learning coverage and exclusions (v0.0.45)

Saved learning remains opt-in on explicitly authorized websites and supported fields. Built-in chat exclusions cover known chat service hosts and obvious chat or direct-message routes. The browser evaluates the path for eligibility without retaining it. Websites offers an exact-origin learning exclusion for other sites. These exclusions prevent both session and saved observations while allowing authorized suggestions. Detection is heuristic for sites that embed chat in other pages. Existing word aggregates lack per-site attribution and cannot be selectively removed retroactively. Clear learned data remains available.

Ordinary typing uses only vetted known forms. Unrecognized typos do not seed a guessed word. The existing separate opt-in autocorrect rules remain available. Fuzzy typo attribution, contextual personal counts, and experimental word embeddings are reserved for evaluation after production release. Ordinary typing remains a small bonus even after many repetitions.
