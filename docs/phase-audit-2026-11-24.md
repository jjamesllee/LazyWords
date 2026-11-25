# LazyWords phase audit — 2026-11-24

Reviewed application v0.0.9 against PROJECT_SPEC.md revision 0.14, AGENTS.md, the saved Phase 6A requirements, source, tests, build scripts, documentation and package metadata. This is an audit, not an implementation milestone. Application behavior/dependencies were not changed. Findings below remain open unless explicitly identified as documentation corrections. No audit can guarantee absence of undiscovered faults.

## Result

The existing automated suite and builds pass, but completed implementation work must not be confused with passed release gates. Phase 0 foundation and the small starter dictionary are verified. Phases 1, 3 and 4 still lack installed-browser acceptance. Phase 5 has an escalated limitation, not Google Docs support. Phase 6 is an experimental implementation without the required statistical corpus/calibration. Phase 6A is queued, not implemented.

## Checks performed

- Node v22.23.2, npm 12.2.3; installed top-level packages match the declared pinned versions.
- npm test: all 116 Vitest tests across 19 files and both Node manifest checks passed (118 checks).
- npm run build: strict TypeScript plus popup/options/background/content production bundles passed.
- npm run preview:ui: dashboard and editor fixture bundles passed.
- git diff --check: passed for tracked changes; most project files are untracked, so this is not a full-project whitespace or provenance guarantee.
- Package, lockfile root/package entry, source manifest and generated manifest remain synchronized at 0.0.9.
- Warm lookup p95: starter 652 entries 0.0122ms / 10,000 calls; combined 706 entries with context 0.0350ms / 5,000 calls. Starter cold index 7.852ms. These Node microbenchmarks do not establish browser end-to-end latency, CPU or memory goals.
- Live npm registry audit: 4 affected development dependency packages, severity totals 2 critical / 1 high / 1 moderate. npm audit --omit=dev: 0 reported production dependency vulnerabilities. Vulnerability counts are affected packages, not distinct advisories or proof of exploitation.
- Temporary targeted Vitest probes reused the existing controller harness: aria-readonly rejection failed; hidden-page inactivity failed; synthetic-event rejection failed. Editor removal/reuse reset passed. A separate acceptance-plus-delimiter count probe failed (2 observations instead of 1). Temporary failing probes were removed after recording evidence; they are not part of the passing 118-check suite. Browser behavior for these new probes was not independently tested.

## Findings, ordered by priority

### A01 — High: vulnerable development toolchain (registry confirmed)

package.json pins Vite 6.3.6 and Vitest 3.2.4. The resolved graph includes affected @vitest/mocker and tinypool. Registry remediation suggestions are Vite 6.4.6 and Vitest 3.2.7; validate the resulting whole dependency graph and rerun audit/tests after upgrading rather than assuming two version changes fix every transitive advisory. No automatic dependency mutation was made during this review.

Examples: Vitest's critical arbitrary-file-read/execution advisory affects its listening UI/API or browser-mode scenarios; the inspected project uses vitest run and does not enable UI/API mode. Vite's WebSocket file-read advisory requires an exposed development server with WebSocket enabled. These are development-environment risks, not evidence the static extension contains a remotely exploitable server. Production-only npm audit reports zero known advisories; that is not a general security certification.

Sources: https://github.com/advisories/GHSA-5xrq-8626-4rwp and https://github.com/vitejs/vite/security/advisories/GHSA-p9ff-h696-f583 . Full registry audit also identifies Windows path/editor issues and mocker/tinypool issues.

### A02 — High release gate: real installed-browser validation remains absent

No recorded Chrome/Opera version, unpacked-extension permission lifecycle, real revocation, service-worker restart, rich-text formatting/undo, complete layout/IME or offline network-inspection matrix passes exist. DOM tests mock geometry and native insertion, so they cannot prove these gates. Google Docs remains deliberately unavailable and P0; safe local live editing was not established. No new installed-browser validation was performed in this audit. Earlier in-app fixture observations remain limited evidence with simulated authorization.

### A03 — Medium: read-only/disabled accessibility semantics inconsistent (reproduced)

src/content/adapters/editor.ts forwards native disabled/readOnly properties but omits aria-readonly/aria-disabled. A focused ordinary input marked aria-readonly=true still generated an overlay in the controller probe. The rich-text adapter already checks these attributes on its inspected tree. Apply equivalent conservative standard-field/ancestor metadata handling before any value read and test both adapters. The probe confirms a DOM capability-guard gap; it does not demonstrate native text insertion into a truly native readonly input (that property is already denied).

### A04 — Medium: accepted word can be counted twice (reproduced)

The controller and practice demo call SessionVocabulary.remember after successful Tab insertion. The next ordinary space/punctuation calls observe, which remembers that same occurrence again. Reproduction: remember('thermodynamic', index), then observe('thermodynamic ',14,'insertText',index); snapshot count is 2. This doubles the session boost for accepted occurrences relative to manually completed ones. If acceptance is intended as a distinct signal, it needs separate documented scoring; currently the map is presented as completed-word frequency. Deduplicate the occurrence across acceptance/delimiter while preserving repeated words at different positions.

### A05 — Medium: unrelated tab loads reset every active session (source confirmed)

src/background/main.ts invokes global reconcile on every tabs.onUpdated status=complete, regardless of tab. reconcile sends stop to all tabs and reinjects authorized ones; content stop clears session counts and ghosts. Loading an unrelated tab can therefore interrupt another editor's suggestion and erase its learned session counts. Worker activation also performs a global reconcile. Scope navigation handling to the affected tab and reserve global resets for settings/permission changes. No real multi-tab extension reproduction was performed.

### A06 — Medium hardening gap: hidden pages can restart work through synthetic events (DOM reproduced)

visibilitychange clears the overlay/counts but does not disable the controller or check document.visibilityState before subsequent reads/scheduling. A simulated hidden state followed by an input event still generated a suggestion. Synthetic input events are also accepted as normal input for session observation and prediction. This is within an already authorized origin, not an authorization bypass or proof of sensitive-data transmission. Hidden-page processing should be gated independently; decide and test trusted-event requirements with real typing/IME before rejecting events broadly. The practice demo lacks a visibility/pagehide session reset as well.

### A07 — Medium: whole-document observer and repeated authorization need realistic measurement (source confirmed)

A visible suggestion attaches a subtree MutationObserver to the documentElement for child, character and selected attribute changes. Unrelated clocks, feeds or dynamic page content dismiss suggestions. Each debounce also asks the service worker to read settings and browser permission again. These choices fail conservatively but can cause flicker and add async latency. Serial global reconciliation is uncoalesced; high tab/update activity queues repeated work. Lookup-only benchmarks do not measure any of these costs. Bound/scope work and measure under realistic dynamic-page and multi-tab workloads before performance sign-off.

### A08 — Medium: metadata label reads are not uniformly bounded (source confirmed)

referencedLabels has a text/node budget, but ordinary native associated labels use label.textContent directly, and attribute hints have no combined length budget. Large or nested labels can trigger large metadata reads on typing before the bounded field snapshot. Use one bounded metadata extraction path; fail closed on oversized/uncertain label structures. No latency or sensitive descendant reproduction was performed.

### A09 — Low: enabled control for inactive autocorrect (source confirmed)

The preferences UI allows Autocorrect to be enabled and persists true while no correction implementation consumes it. The explanatory note says inactive, but the checked control can imply working behavior. Disable or clearly label the unavailable control until Phase 8, and retain independent opt-in semantics.

### A10 — Low: documentation and packaging gaps

The requirements roadmap still listed Phase 6 Planned despite v0.0.9 implementation evidence; compatibility.md was labeled v0.0.8; the 0.13 changelog row was separated from its table. These documentation inconsistencies were corrected in this audit. README still uses a Phase 0 development heading and contains historical initial checks, which should be distinguished from current evidence. PRIVACY.md, extension icons, distributable ZIP and complete third-party production notices are absent; these remain Phase 11 deliverables, not current release-ready claims. Most implementation files remain untracked and no verified working milestone has been committed; preserve them and establish a reviewed milestone after browser gates pass.

## Phase assessment against the updated requirements

| Phase | Audit outcome |
|---|---|
| 0 Foundation | Build/test foundation verified; full release privacy/package deliverables deferred. |
| 1 Shell and permissions | Implementation and mocked tests pass; enable-all and installed-browser lifecycle gates outstanding; A05 identified. |
| 2 Dictionary | Small original MIT starter engine verified; broader attributable empirical frequency corpus not delivered. |
| 3 Plain fields/ghost/keys | Tests pass; conservative single-line/end-caret limitation remains; multiline standard fields and full target-browser correctness gates unmet; A03/A06 identified. |
| 4 Rich text | Conservative DOM adapter tests pass; framework adapters excluded; native formatted insertion/undo/layout unverified. |
| 5 Google Docs | Investigation/explicit escalation recorded and denial tests pass; support unavailable, P0 remains. |
| 6 Context/packs | 14 hand-authored cues, 7 packs, 706 unique terms, bounded session ranking tested; corpus/calibration and findings A04-A08 prevent broad completion claims. |
| 6A Expansion | Updated F-18/F-19 read: approximately 150k English + 50k engineering entries, overlap/category reports, reproducible licensed build, compact TS versus Rust/WASM evaluation, lazy loading and multi-tab memory/latency evidence. None implemented; 706 terms do not meet this gate. |
| 7-11 | Persistent learning, autocorrect, complete settings, optimization/browser matrix and release packaging remain future phases. |

## Recommended order

1. Patch/audit the development toolchain and rerun clean checks.
2. Fix metadata guards, occurrence counting, hidden-page lifecycle and global tab resets; retain regression tests for each confirmed fault.
3. Complete installed Chrome/Opera authorization, native insertion/undo and privacy/browser acceptance evidence.
4. Resolve/document remaining Phase 6 corpus/calibration acceptance; then execute queued Phase 6A before Phase 7, preserving its approved targets. Google Docs still requires a separately resolved P0 product/integration decision.

No cloud/account integration, corpus expansion, publishing or scope change was performed. Application version remains 0.0.9 because this session changes only audit documentation/status.
