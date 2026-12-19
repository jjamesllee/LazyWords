# Testing evidence

## Phase 0 — 2026-11-23

Environment: Windows, Node.js v22.23.2, npm 12.2.3, Vitest 3.2.4, Vite 6.3.6; extension version 0.0.1, working tree (not committed).

| Check | Command / procedure | Result |
|---|---|---|
| Manifest checks | `npm run test:manifest` (invoked by `npm test`) | 2 passed |
| Settings unit tests | `vitest run` (invoked by `npm test`) | 2 passed |
| Strict TypeScript and production bundling | `npm run build` | Passed |
| Generated manifest and popup assets | Inspect `dist/manifest.json`, `dist/popup.html`, and `dist/assets/` | Present; manifest has no host or content-script permissions |
| Chrome/Opera unpacked installation | Real-browser check | Pending |
| Google Docs live support | Dedicated compatibility gate | Pending; not claimed |

Regression fixed: Vitest included the native Node test file and reported no suite. A dedicated Vitest config limits discovery to `tests/unit/**/*.test.ts`; the top-level test script now runs both runners explicitly.

## Phase 1 — 2026-11-23

| Check | Result |
|---|---|
| Native manifest checks | 2 passed |
| Vitest settings, origin normalization, mocked permission lifecycle | 8 passed |
| TypeScript and Vite production build | Passed; popup and options HTML emitted |
| Browser permission dialogs, actual revocation and unpacked install | Pending |
| Content-script registration, cleanup, editor support | Not implemented |

Mocked lifecycle tests verify denial, exact host request, pause, external revocation state, disabling and local settings fallback. They are not evidence of real-browser permission behavior.

## Phase 2 — 2026-11-23, v0.0.2 development build

`npm test`: 23 checks passed (2 manifest, 21 Vitest). `npm run build`: passed. `npm run preview:ui`: passed. Tests cover suffix correctness, common engineering examples, case preservation, invalid/unknown prefixes, exact words, deduplication, ties, technical vocabulary toggle and prefix length. The benchmark on Windows/Node.js v22.23.2 used 10,000 repeated mixed hit/miss queries with 652 unique starter entries. Cold index construction: 10.741 ms; warm lookup p95: 0.0114 ms (<10 ms target). This does not measure browser end-to-end latency or performance with a full corpus.

## Phase 3 — 2026-11-23, v0.0.3 development build

- `npm test`: 27 checks passed (2 manifest, 25 Vitest), including four new completion/shortcut checks.
- `npm run build` and `npm run preview:ui`: passed.
- Real-browser test attempt: Opera browser-control approval timed out before interacting with the browser. No insertion, undo, layout or browser compatibility claim is made.
- Pending manual/browser test: type `The ambient temp` in the practice editor, confirm ghost suffix `erature` does not change the input, press Tab, confirm `The ambient temperature`, then Ctrl+Z and confirm the original text. Also test Escape, Shift+Tab, caret navigation, blur, long overflowing input, IME, and disabled settings.
- Scope: single-line extension-owned demo only. Textarea, in-page scripts, host permission lifecycle and rich text remain pending.

## Website integration � 2026-11-24, v0.0.4 experimental development build

- `npm test`: 35 passed (2 manifest, 33 Vitest). New tests exercise exact-origin consent, all independent runtime gates, sensitive/unknown field metadata, top-frame registration, existing-tab injection, stop-before-unregister order, pause/revocation cleanup and invalid sender rejection. Chrome APIs are mocked; these tests do not establish browser behavior.
- `npm run build`: passed, including strict TypeScript, UI bundles and self-contained IIFE `background.js`/`content.js`. Version metadata synchronized at 0.0.4.
- Browser inventory checked: Opera GX is running as a native app; no connected Chrome/Opera browser control surface or installed test-extension session was established. No browser interaction or compatibility pass is claimed.
- No verified working milestone commit: native insertion/undo and browser lifecycle gates remain outstanding, and the repository contains pre-existing uncommitted implementation files.

Required browser procedure (Chrome and Opera, record versions): load `dist/` unpacked in a test profile, serve `tests/fixtures/fields.html` at `http://localhost/fields.html` (port 80; settings intentionally reject custom ports), authorize that exact origin. Confirm no overlay/value changes before consent. Type `temp`, check visual suffix `erature`, Tab acceptance exactly once and Ctrl+Z restoration. Repeat in textarea with one short line. Test no-suggestion Tab, Shift+Tab, Escape, navigation, blur, composition, paste, selection, maxlength, overflowing/multiline values, scroll/resize/zoom, DOM removal and style changes. Password/payment/OTP/disabled/readonly/search/rich text must remain inactive. Pause, master/feature off, remove consent, externally revoke permission, reload, navigate and restart the worker; verify immediate cleanup, no further processing and no duplicate handlers. Verify offline operation and no text in storage/messages/network. Browser gates remain pending until these checks pass.

## Escape, alternatives and Phase 4 � 2026-11-24, v0.0.5 experimental development build

- `npm test`: 72 passed (2 manifest + 70 Vitest across 12 files). This adds 37 checks over v0.0.4: 5 alternative/shortcut tests, 22 rich-text/visibility/selection tests, 8 website controller tests and 2 React practice-editor tests.
- Tests verify three distinct weighted candidates, case/technical settings, weak candidate filtering, deterministic ties, bidirectional wrapping, stale/single-choice rejection, Escape cancelling delayed responses without changing text, initial Alt-key handling, selected-suffix Tab dispatch, no-value-fallback insertion failure, disabled state, composition and editor removal.
- Rich-text DOM tests exercise split bold/italic prefixes, paragraph/BR boundaries, unchanged HTML/selection during reads, native-Range capability failure, stale root/text-node/offset checks, 4096-character/element traversal bounds, sensitive/hidden/explicitly referenced label metadata before getters, noncollapsed/foreign selections, nested editables, unknown trees and fail-closed framework markers.
- `npm run build`: strict TypeScript and all production bundles passed. `npm run preview:ui`: generates self-contained `dist-preview/preview.html` and `dist-preview/editors.html`, with no extension installation or real site grants. Both generated standalone files also passed a script-initialization smoke check under jsdom. jsdom geometry, canvas measurement and native command results are mocked; native undo/formatting/alignment are not proven by this suite.
- Native browser attempt: Opera GX was identified, but Computer Use stopped before test-page interaction because it could not determine the current browser URL confidently enough to enforce policy. In-app Browser Use also blocked the file:// URL. No browser behavior/version pass or site compatibility is claimed.
- npm dependency audit after installing the pinned DOM test dependency: 4 advisories in the existing Vite/Vitest toolchain (mocker/tinypool included), none listed for jsdom. These development-tool advisories are not extension runtime dependencies; remediation remains outstanding.

Manual/native follow-up: open the standalone editor preview, type `therm`, verify `thermodynamics`, Alt+] -> `thermal`, Alt+] -> `thermodynamic`, wrap/reverse, Escape leaves `therm`, and no suggestion returns until new input. Tab must insert only the selected suffix and Ctrl+Z must restore the prefix. Repeat in formatted text across bold/italic spans; verify formatting, paragraph boundaries, scroll, wrap, zoom, no-suggestion shortcuts, IME and pause/resume. Then repeat via the actually installed extension on an explicitly authorized dummy fixture site, exercising permission denial/revocation/restart separately in Chrome and Opera. Phase 4 stays in progress until native formatting/undo/layout checks pass. No verified milestone commit is made while those gates remain open.

## Contiguous suffix and completion flyout � 2026-11-24, v0.0.6

User reported a visual gap and requested a flyout below the word. Replace canvas-offset-only field ghost rendering with adjacent inline runs: transparent actual typed text, then the suffix, sharing one typography-matched overlay line with no separator or spacer. Keep native caret Range placement for rich text. Add a shared light/dark flyout with up to three full completions, selected-row highlight and keyboard hints. Field word anchors prefer the rendered transparent-prefix Range; rich-text anchors use a native Range spanning the prefix across inline nodes. The panel clamps horizontally and is suppressed when there is insufficient room below. It cannot take focus or intercept pointer events.

Verification: full suite passed 76 checks before the final rich word-anchor improvement; the affected overlay/controller/React suites then passed all 15 tests (one additional regression), for 77 current checks in total (2 manifest + 75 Vitest). Production build and both standalone preview files regenerated. Five new tests cover contiguous prefix/suffix DOM (including fractional placement), three full flyout words/selected choice, no editor mutations/focus capture, native rich word-range anchoring without prefix duplication, and viewport/under-word placement. DOM geometry is mocked: a native-browser pixel-perfect visual or undo claim is not made. Browser-control blockers from the previous section remain unresolved. No browser support gate or verified milestone commit is claimed.

Manual follow-up: refresh `dist-preview/editors.html` or `preview.html`, type `therm`, verify the ghost reads as a single continuous word and the small flyout appears below it. Cycle with Alt+] / Alt+[, accept with Tab, and dismiss both with Escape. Check preceding text, bold/italic boundaries, fractional zoom, dark/light themes and viewport edges in both target browsers.

## Input-padding regression and compact horizontal flyout � 2026-11-24, v0.0.7

The reported gap was reproduced in the actual in-app browser at a 519px-wide viewport. Plain input: left=20px, computed border-left=1px, padding-left=12px, but native clientLeft=13px. The old origin formula added that 12px padding twice: 45px instead of 33px. For `therm`, native/rendered prefix width=43.984375px, so the ghost began at x=88.984375 instead of x=76.984375. Use computed border widths plus padding for horizontal/vertical origins. Canvas fit guards use explicit border/padding and rectangle width. Fix the practice editor's separate CSS regression: input no longer receives absolute positioning/pointer-events:none from an accidentally combined overlay selector, and input/ghost share 16px monospace typography.

Flyout: 11px text, single nowrap flex row, approximately 30px panel height, smaller padding/radius/shadow, natural candidate flex basis to keep all three sample words visible, no numbered rows/footer. Tooltip/editor instructions retain shortcut help; keyboard behavior unchanged.

Automated checks: full suite initially passed 76 of 77 Vitest tests plus both manifest checks; the new CSS test failed because the runner's import.meta.url was an HTTP URL. Corrected that test to read the known workspace CSS path; its two-test file then passed. All 79 current checks are covered (2 manifest + 77 Vitest across 14 files). The new placement regression explicitly simulates clientLeft=13 with border=1 and padding=12 and requires lineLeft=33, preventing the old 45px result. The actual stylesheet test requires a normal, interactive practice input with matching ghost typography. Existing overlay regressions now assert horizontal nowrap styling, 11px type and footer removal.

Native preview evidence (in-app browser; exact engine build not recorded, not a Chrome/Opera installation claim): localhost preview served on loopback, with simulated consent. Screenshots confirmed the visible gap before the fix and a contiguous word afterward in the plain field and a short contenteditable sample. Horizontal flyout displayed thermodynamics / thermal / thermodynamic in one row without clipping. Alt+] + Tab inserted `thermal`; Ctrl+Z restored `therm`. Escape removed the rich-text overlay (zero remaining hosts) and left `therm` unchanged. A long rich-text line suppressed safely when the suffix could not fit. Temporary local font/geometry diagnostics contained no text and were removed before final build. Installed extension consent/lifecycle, formatted rich-text undo and Chrome/Opera matrix remain unverified. No broader release gate or milestone commit is claimed.

## Phase 5 Google Docs feasibility boundary - 2026-11-24, v0.0.8

- `npm test`: 90 passed (2 manifest + 88 Vitest across 17 files). Eleven new checks cover Docs HTTP/HTTPS/trailing-dot origin denial; invalid/lookalike origin handling; refusal before permission requests or preference writes; explicit legacy grant removal; no background registration/injection/authorization with a saved Docs preference; no content listeners, text getters, keyboard interception or prediction authorization with a stale granting bridge; accurate UI capability/consent states and blocked custom-site requests.
- `npm run build`: strict TypeScript and all extension bundles passed. `npm run preview:ui`: dashboard and editor fixtures rebuilt. Package, lockfile and manifest versions are 0.0.8.
- Google public sample: the non-sensitive read-only canvas preview linked from the official 2021 announcement loaded in the in-app browser on 2026-11-24. Metadata inspection observed three canvases, zero top-level input/textarea/contenteditable elements and offscreen/transparent about:blank frame infrastructure. The browser accessibility tree exposed a hidden Document content entry. No values were read from that entry, no controls were enabled and no editing was attempted. This is preview-mode architecture evidence only; exact browser engine build was not recorded and neither target browser's editable-document gate passed.
- Official-source review and route/gate details are in [Google Docs feasibility](google-docs-feasibility.md). REST and Apps Script/add-on routes do not establish a validated local per-keystroke caret/undo contract for this extension; server execution and network/account requirements conflict with adopting them as the offline implementation. Accessibility user workflows remain a candidate investigation rather than a proven browser-extension adapter.
- The compatibility limitation is explicitly escalated. Google Docs remains a P0 original-MVP requirement, disabled in runtime and accurately unavailable in controls. Previously stored grants are not changed automatically. Dedicated permitted-interface validation and editable dummy documents in recorded Chrome/Opera versions remain required; generic fixture success does not substitute for those gates. No verified milestone commit or full feature/release completion is claimed.

Settings preview verification: after restarting the loopback server, the in-app browser displayed a distinct Google Docs unavailable label/reason and a disabled Unavailable action. Submitting the same origin through Add a website displayed the refusal message while keeping the permission state disabled. This used the fixture's simulated permission API; it did not grant a real browser permission or validate a Google Docs adapter.

## Phase 6 local ranking - 2026-11-24, v0.0.9

- npm test: 116 Vitest tests across 19 files plus 2 Node manifest checks passed (118 total). Coverage includes bounded context, all seven pack selections, disabled-term exclusion, session caps/eviction/reset, settings propagation and controller lifecycle.
- npm run build and npm run preview:ui passed strict typing and bundle generation.
- Context benchmark: 706 unique enabled terms, 5,000 warm contextual lookups, p95 0.0429ms. Not an end-to-end editor latency measurement.
- In-app browser at loopback editors.html, simulated permission bridge: typed results were con, Tab produced results were consistent. Disabled Context ranking, cleared and retyped the same phrase, Tab produced results were convection. Restored context afterward. This validates native acceptance and toggle fallback in the fixture, not extension installation or Chrome/Opera support.
- Statistical corpus licensing/calibration, target-browser extension acceptance and Google Docs remain open. No cloud calls, persisted writing or API billing introduced. No milestone commit claimed while target-browser gates remain incomplete.

## Cross-phase audit � 2026-11-24, v0.0.9

See [full report](phase-audit-2026-11-24.md). Re-ran 118 baseline checks, production build and preview successfully. New temporary probes intentionally asserted missing guards/count semantics: aria-readonly, hidden-page/synthetic input and acceptance-delimiter count checks failed; editor removal/reuse reset passed. These audit probes were removed after evidence capture and are not counted in the baseline suite. Registry audit reports four affected development packages (two critical, one high, one moderate), production-only audit zero. Source/installed-browser limitations are listed separately in the report. No runtime fixes or dependency updates performed in this review.

## Audit remediation, 2026-11-24, v0.0.10

Vite 6.4.6 and Vitest 4.1.12 installed. The install-time npm registry audit reported zero known vulnerabilities. Production and preview builds and 121 automated checks passed, including regressions for ARIA read-only and hidden pages, counting an accepted word once at its delimiter, and avoiding resets on unrelated tab navigation.

Hidden editor processing is suppressed. Synthetic input in a visible active editor remains supported pending real typing and IME validation. Mutation observation is scoped to the editor and ancestor shells. Delayed predictions still check authorization. Browser latency, installed Chrome/Opera acceptance, Google Docs editing, statistical corpus calibration and Phase 6A remain open.

### Installed-browser timing fixture

Serve tests/fixtures on loopback port 80, load the unpacked dist build into a test profile, and authorize only the loopback fixture origin. Open fields.html and type dummy prefixes into Message. Use a fresh reload for the cold trial. For warm trials, clear and retype a range of prefixes including therm, aardv and the. Record the displayed sample count and p95 after at least 30 attempts that yielded a suggestion. The fixture tracks up to 100 trusted insertText-to-overlay DOM insertion samples in memory. It excludes missing overlays from the percentile, so record those separately. This measures overlay insertion before paint and includes the default suggestion delay. It does not read or record the typed string.

Chrome executable version found: 158.0.8127.38. Opera GX is running. The connected browser surface is the in-app preview. No target profile was modified or granted host access in this run. Installed-browser timing and multi-tab memory remain unmeasured. Script syntax and tracked diff checks passed.

v0.0.29 in-app preview timing recorded eight suggestion insertion events, p95 63.4 ms, while typing tha, the and nanotrib. The fixture counts eligible events during typing, so multiple events may come from one prefix trial. Consent is simulated and measurement ends at overlay DOM insertion. This is a small smoke sample and does not exercise extension messaging, installed browser permissions or paint latency.

v0.0.34 one-time scheduled validation: 143 automated checks, production build and preview build passed. The local in-app preview accepted gui as guide with Tab and restored gui with Ctrl+Z. The wider Wikidata subclass query received HTTP 429. That query added no terms. No installed browser acceptance claim.

v0.0.35: 143 automated checks, production and preview builds pass. Placement tests cover an explicit second line and fail-closed suppression when an earlier line would wrap. Scrolled textareas and non-end carets remain outside the supported textarea layout.

### v0.0.39 verification, 2026-11-24

- 145 automated checks passed (143 Vitest and two Node manifest checks). The production and local preview builds passed. The options chunk size warning remains visible. The full unpacked folder is 4.36 MB.
- Chrome 158.0.8127.38 standalone preview: typed a short first line and then a second-line prefix, dismissed the suggestion with Escape, continued typing, accepted thermal with Tab and restored the prefix with Ctrl+Z. The preview simulates extension authorization.
- Headless Edge 158 with a disposable profile loaded the unmodified extension. The worker identified itself as LazyWords v0.0.39, and browser permission inspection returned no granted origins.
- A manifest copy pregranted only http://lazywords.test, mapped to a local fixture server. In a disposable Edge profile, real extension worker registration and editor injection remained inactive before the site was enabled. Enable, cycling, Tab and native undo passed in two open fixture tabs. Pause removed registration and suggestions, resume activated a new fixture page, and disable removed registration and suggestions. This exercised settings and content lifecycle with a pregrant. Actual per-site consent dialog, revocation, and installed Chrome and Opera remain unverified.
- Post-GC JavaScript heap increased by 11.69 MB per tab across two measured fixture tabs, about 23.37 MB combined. This excludes renderer peak, other browser memory, separate buffers, and process-level memory. In two 35-trial timing runs on a third fixture tab, no suggestions were missed. p95 to overlay insertion was 508.9 ms with default headless scheduling and 71.1 ms with browser background throttling disabled. These measurements end at DOM insertion and include the 50 ms suggestion delay. Full foreground end-to-end latency and memory gates remain open.

### Phase 7 personalization, 2026-11-24, v0.0.40

153 automated checks passed. The production and standalone preview builds passed. The packaged manifest version matches the package and lockfile, and requests no site hosts by default.

Opera GX 139.0.6053.63 and Edge 158.0.4370.33 ran the installed extension in disposable profiles with a fixture-only manifest grant. Each verified the default-off behavior, opt-in, separate typed/accepted/dismissed totals, and suppression for a bulk-inserted word, an out-of-dictionary word and a password field. Repeatedly typing thermal made it the first choice for therm after leaving the editor. A protected dummy word appeared in the practice editor and the authorized fixture. Export contained only custom words and protection flags. Import merged an additional word, removal worked, and reopening settings retained the protected word. Disabling stopped saved updates and clearing learning removed aggregates while retaining the custom dictionary. Edge closed and restarted the disposable browser profile and retained one saved typed-word count, the opt-in flag and the protected custom word.

To reproduce manually, load dist unpacked in a disposable profile and explicitly authorize the local fields fixture. Try therm with learning off, enable the persistent option in settings, type thermal followed by a space several times, leave the editor, then type therm again. Exercise Escape and Tab, attempt the same input in a password field, and use the custom word controls to add, protect, export, import and remove a dummy word. Test disable, clear and browser restart independently. The automated browser fixture used a pregrant. Standard Chrome installed personalization and real consent-dialog acceptance remain open.

### Phase 8 autocorrection, 2026-11-24, v0.0.41

170 automated checks passed. Production and preview builds passed. Disposable Edge 158.0.4370.33 (textarea) and Opera GX 139.0.6053.63 (single-line input) ran the installed extension with a fixture-only pregrant. All five rules worked with autocomplete off. The correction kept case and delimiter, and Ctrl+Z restored the original word without removing unrelated text or the delimiter. Retyping an undone typo in the same field left it unchanged. Default-off behavior, protected custom vocabulary, password exclusion and suppression of bulk-inserted text passed. Install, consent and the standard Chrome release matrix still require verification. No rich-text autocorrection is claimed.

To reproduce, authorize the local fields fixture in a disposable profile. Verify teh stays unchanged with autocorrect off. Enable autocorrect, disable autocomplete, type keep teh plus a space, press Ctrl+Z, then retry the same typo in the same field. Try check temprature with a comma and add a protected custom spelling to check its exclusion.

### Phase 9 settings, 2026-11-24, v0.0.42

178 automated checks, production build and standalone preview passed. The installed Edge fixture showed seven tabs. Keyboard navigation moved focus and selected the corresponding tab. In an authorized fixture editor, a six-letter minimum, 180 ms delay, 65% ghost opacity, Alt+Enter acceptance, and trailing space took effect without a page reload. Tab kept its normal behavior under the alternate shortcut, and undo removed the full accepted suffix and space. The preferences backup excluded the fixture origin, restored defaults, and restored the saved tuning without changing site settings. An unmodified install in a fresh profile started with zero host grants and cleared dummy preferences and custom data after explicit reset confirmation. Permission-removal failure and batch exact-origin exclusions passed unit tests. The installed tuning test used a fixture-only pregrant. Actual batch consent and revocation remain release tests.

### Phase 10 optimization and compatibility, 2026-11-24, v0.0.43

178 automated checks and production and standalone preview builds passed. The npm audit returned zero known advisories for the installed dependency tree. The production build is 4,392,844 bytes. The initial options entry dropped from 2,077 KB to 16 KB, in addition to about 197 KB of shared UI code. Chrome for Testing confirmed the separate 2,063 KB practice dictionary script is evaluated only when Predictions is opened.

Three alternating Node trials for each trie implementation measured median first lookup at 85.52 ms with the previous sort-on-each-insert path and 74.38 ms with bounded insertion. Warm p95 was 0.0405 ms and 0.0426 ms respectively. Retained Node heap was roughly 31.36 MB in both; this includes benchmark module loading and is separate from browser RAM. The benchmark compared the same 157,471 forms and produced identical everyday, literary and technical rankings. Data and individual trials are in corpus/phase10-trie-benchmark.json.

Chrome for Testing 158.0.8127.88 loaded the unmodified build with zero initial site grants and confirmed full local-data reset in a disposable profile. Fixture-scoped Chrome for Testing runs passed active preference changes, alternative shortcut and undo, plain-field autocorrect, custom word protection, and skipped sensitive fields. Chrome for Testing and Opera GX 139.0.6053.63 preserved bold and italic markup during completion and restored the exact original markup with Ctrl+Z. Both skipped the four framework-marked fixture editors. The Google Docs limitation remains open separately.

The multi-tab Chrome fixture registered the exact origin but repeatedly showed no overlay in an already-open focused textarea after enable. This blocks a new Chrome multi-tab timing claim. Single-tab fixture acceptance remains verified. Standard-browser permission dialogs, foreground multi-tab performance, and broader site acceptance remain release gates.

The equivalent final Edge two-tab fixture passed enable, cycle, native undo, pause, resume on a new page and disable. Across 35 trials with headless throttling disabled it recorded zero misses and 73.1 ms p95 to overlay insertion. Post-GC JavaScript heap increased by 11.71 MB per measured tab. The Chrome retry confirmed an isolated LazyWords execution context, correct registration and active focus in the affected fixture, so the remaining failure is beyond script registration. Full foreground latency and process memory still need verification.

### Phase 7 adaptive learning refinement, 2026-11-25, v0.0.44

183 automated checks and both builds passed. A scripted preference shift promoted there over thermodynamics after older evidence aged and the newer alternative was repeatedly chosen. The previous capped global boost still selected thermodynamics in the comparison. Retained usage counts stayed intact. Unit checks cover data migration, decay, relative feedback strengths, bounded storage, clear/disable, and preserving an unreadable future ranking payload during other settings edits.

In an installed Edge 158.0.4370.33 disposable profile with a fixture-only host grant, enabling persistent learning migrated a legacy thermal count and moved thermal into first place. Native acceptance recorded eight evidence points for the first choice and fourteen for a cycled choice. An explicit Escape dismissal removed three. Disabling loaded the baseline ranking and stopped writes. These are deterministic replay and browser integration results. Broad ranking-quality evaluation and contextual personal learning remain open.

### Learning exclusions, 2026-11-25, v0.0.45

195 automated checks passed. Unit tests cover chat routes, exact user exclusions, ordinary typing limited to six points, migration, and suggestions remaining enabled when learning is excluded. The installed browser check timed out waiting for the build after a TypeScript issue. The issue was corrected. Browser verification of the new exclusions and the Chrome open-tab lifecycle retry remain pending.

### Phase 10 browser lifecycle and Phase 11 development packaging, 2026-11-25, v0.0.47

- 200 automated checks passed. Build and standalone previews completed. The strict package allowlist contains 20 files including the manifest, local runtime modules, four icon sizes, the canonical MIT license, dictionary notices and privacy notice.
- The development ZIP is 1,347,457 bytes. Repacking the same build reproduced SHA-256 7bf134dc21db2c2991b487d84c2361c5e34b7250509398b25bd0f7df9b144071. An independent Python ZIP reader verified every entry and matched every payload to dist.
- The previously intermittent Chrome case reproduced with an authorized controller, valid active field and viable caret placement. A temporary fixture-only trace showed a resize event after the final input canceled the debounce before it fired. The app now hides existing overlays on layout changes and lets pending completions remeasure before display. The fixture injects a resize after typing in both pre-opened tabs.
- Chrome for Testing 158.0.8127.88 and Opera GX 139.0.6053.63 on private desktop fixtures passed startup without host grants, pre-opened tab enable, resize, completion, undo, pause, resume and disable. Each produced 35 timed suggestions with no misses. p95 was 79.7 ms in Chrome for Testing and 75.8 ms in Opera GX, measured to DOM insertion in headless mode with background timer throttling disabled. Foreground paint and total memory remain outside this sample.
- Both browsers preserved bold and italic content and native undo in the generic formatted fixture, learned a known word in an ordinary editor, ignored an unrecognized typo, and kept suggestions on chat and manually excluded pages without learning from them.
- The fixture grants a synthetic loopback origin only. Instagram and Google Docs editor acceptance, standard browser permission dialogs, and representative live sites remain open. The development ZIP is available for local use while those gates remain pending.

For a repeatable Windows smoke test, run npm run build, then node scripts/testing/browser-fixture.mjs followed by an absolute path to Chrome for Testing or Opera GX. Python 3 is required for the Windows launcher. A probe established that child processes start on an inactive desktop. The runner creates disposable profiles and ties process cleanup to a Windows job object, then deletes its own fixture data. It never uses the regular browser profile. The pinned Chrome for Testing 158.0.8127.88 Windows archive used here had SHA-256 fda73ca9ffc7f02c5c85165cb472152540a76a7cecd8ec11314ea781e4454109.

Primary references: https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-createdesktopw , https://learn.microsoft.com/windows/win32/api/processthreadsapi/nf-processthreadsapi-createprocessw , and https://github.com/GoogleChromeLabs/chrome-for-testing .

A repeat of the same installed fixture on both browsers confirmed that opening Settings twice reused one tab in its existing browser window. It also reproduced the two-tab and privacy checks. npm audit reported zero known advisories. Cleanup removed an identical NASA export and its verified partial copy, the Chrome test ZIP after comparing CRCs for all 305 extracted files, duplicate license copies, and a ranking-band export identical to the shipped packed bands. Source inputs still used by the corpus builders were retained.

The final v0.0.47 build passed 201 automated checks. The 1,347,576-byte ZIP reproduced SHA-256 2d0a6d7734061d099ec334195818c3f36c71dc22f391001a3866656e6b580ea2, and all 20 entries matched dist. Chrome for Testing and Opera GX passed the scoped offline, scrolled textarea and formatted undo checks. Fixture suggestion p95 was 78.1 ms in Chrome and 81.3 ms in Opera GX. The observed tab and worker issued zero HTTP requests during the offline case. Chrome missed one acceptance when the key was sent immediately after native tab activation. The fixture now lets activation settle before checking acceptance, and the rerun passed. Immediate acceptance during a layout change remains unverified.

### Translated editor layout, 2026-11-26, v0.10.3

All 205 automated checks passed. Chrome for Testing 158.0.8127.88 and Opera GX 139.0.6053.63 passed suggestion acceptance and native undo in a field under a translated parent on an inactive test desktop. Unit checks cover rejection of a scaled ancestor and a transformed document root. The browser fixture also passed offline, scroll, formatted undo and learning exclusions. Live Google Docs and Instagram remain unverified.

### Live editor compatibility, 2026-11-29, v0.10.4

206 automated checks passed and the development ZIP built. A live WordCounter failure reproduced after the site changed unrelated page nodes. The controller now retains a suggestion while the editor snapshot and viewport placement still match. It clears on stale editor state and remeasures if placement changes. Tests cover unrelated node insertion and a transition to read-only.

Use `node scripts/testing/browser-fixture.mjs <browser-executable> --wordcounter` for the live smoke test. With an exact test-only grant and 1200 × 800 test viewport, Chrome for Testing 158.0.8127.88 and Opera GX 139.0.6053.63 both showed a suggestion for `therm`, accepted it with Tab and restored the prefix with Undo. Both versions also passed the local core fixture. Opera GX had variable timing and an intermittent learning-startup timeout on repeat runs. The live Google Docs probe observed the canvas and focused input-frame boundary on Tab 6. A safe insertion and Undo test remains outstanding.

### Soft-wrapped textareas, 2026-11-29, v0.10.5

206 automated checks passed. Chrome for Testing 158.0.8127.88 and Opera GX 139.0.6053.63 both passed native Tab acceptance and Undo on a soft-wrapped line, suppression when the suffix itself would wrap, and removal of the temporary layout node. Scroll, formatted Undo, offline operation and learning exclusions passed again. In those runs the local fixture measured p95 of 71.7 ms in Chrome and 75.5 ms in Opera GX across 35 suggestions each. Foreground performance and live editor coverage remain separate release gates.

### In-draft insertion, 2026-11-29, v0.10.8

In the isolated Chrome for Testing 158.0.8127.88 and Opera GX 139.0.6053.63 fixtures, Tab inserted only the suffix before existing words in a single-line input and before a subsequent paragraph in a wrapped textarea. Native Undo restored the exact original draft. Unit tests verify selection and mid-word suppression and confirm existing right-side text is never covered by an inline ghost. Fixture p95 was 78.0 ms in Chrome and 137.1 ms in Opera GX. Live coverage and foreground timing remain open.

### Browser access and web-component editors, 2026-11-29, v0.10.10

218 automated checks passed. Isolated Chrome and Opera GX fixtures accepted a completion and restored the original text with native Undo in both a native input and a textarea inside an open shadow root. The same run passed explicit semantic rich textbox completion with markup and Undo intact, and suppressed CSS-masked fields. Chrome passed live WordCounter completion and Undo again. Both engines registered and canceled an exact-origin access request with no access before approval. The test-only copy had tab metadata permission. The browser confirmation click still needs foreground validation. Final fixture p95 was 73.4 ms in Chrome and 152.4 ms in Opera GX, with earlier Opera GX sampling at 67.9 ms. Treat Opera performance as variable rather than signed off.

### Google Docs preview, 2026-11-29, v0.10.11 and v0.10.12

220 automated checks passed. Installed Chrome for Testing 158.0.8127.88 and Opera GX 139.0.6053.63 both passed the live scratch Tab 6 preview after explicit opt-in in an isolated profile. Visual checks confirmed bold `therm`, bold `thermodynamics` after Tab, and restoration of bold `therm` after Ctrl+Z. Both browsers passed a page reload and two consecutive suggestions with an intervening Backspace. The rendered result `thermodynamics temperature` returned to `thermodynamics temp` on one Undo, and the fixture cleaned up its dummy edits and disabled the preview. Test-only host pregrant does not verify the visible permission prompt. Arbitrary caret positions and complete Docs release coverage remain open.

### Automatic Google Docs suggestions, 2026-11-29, v0.10.13

224 automated checks passed. The installed preview in Chrome for Testing and Opera GX suggested a word during normal typing after Docs Braille support was enabled. Tab completed the test prefix at the end of the draft and before an existing space and word. Undo restored the exact prefix with right-hand text intact. A mid-word edit showed no suggestion. A Chrome visual check confirmed bold formatting survived automatic completion and Undo. Signed-out Chrome lost the Docs accessibility settings on reload, so settings persistence in a signed-in browser remains unverified.

### Google Docs punctuation, 2026-11-30, v0.10.14

Chrome for Testing 158.0.8127.88 and Opera GX 139.0.6053.63 passed the isolated live Tab 6 punctuation case. Suggestions appeared before a period followed by an existing word. Tab inserted only the suffix, and native Undo preserved the period and following word. Mid-word suggestions stayed hidden. The scratch fixture cleaned up its dummy text. Unit checks reject dotted domains and unbroken token punctuation.

### Same-origin embedded fields, 2026-11-30, v0.10.15

231 automated checks passed. Isolated Chrome and Opera GX fixture runs with --plain-frames verified completion, native Undo, hidden-frame exclusion and pause cleanup in an authorized same-origin iframe. The fixture confirmed no personal learning writes from within the frame. Worker checks rejected mismatched and opaque origins and frame requests for learning or autocorrect.

### Structured rich editors, 2026-11-30, v0.10.16

232 automated checks passed. Isolated Chrome and Opera GX accepted a completion in an italicized ordered-list item with sibling items, a heading, an unordered list and a block quote. Undo restored the exact markup. The full generic browser fixtures passed in both, including lifecycle, offline typing, resize, wrapped textareas, open shadow roots and protected-field exclusions.

### Plain-field sentence punctuation, 2026-11-30, v0.10.17

238 automated checks passed. Isolated Chrome and Opera GX both inserted the suffix before an existing period while preserving the next sentence in native inputs and textareas. Undo restored the exact text. The controller tests cover flyout-only rendering and joined-token rejection. An initial Opera GX run stopped at the existing timing fixture. The full isolated retry passed.

### Default textarea line spacing, 2026-11-30, v0.10.18

238 automated checks passed. Isolated Chrome and Opera GX passed completion and Undo in vertically scrolled textareas with fixed and browser-default line height. Both passed default-height soft-wrap and wrap-boundary suppression checks. Fixture p95 on the standard input benchmark was 120.6 ms in Chrome and 89.8 ms in Opera GX. Foreground performance remains open.

### Suggestions beside existing rich text, 2026-11-30, v0.10.19

239 automated checks passed. A controller check confirmed the flyout remains visible without inline ghost text before separately formatted continuation text. Chrome and Opera GX inserted the suffix into an italic list item before a bold sentence and restored exact markup with Undo. Both full fixtures passed. Standard-input fixture p95 was 72.0 ms in Chrome and 153.6 ms in Opera GX. Foreground performance remains open.

### Longer native textarea drafts, 2026-11-30, v0.10.20

240 automated checks passed. Chrome and Opera GX both completed the last word of a scrolled draft of about 14,000 characters and restored all original text with Undo. The adapter check covers the 16,384-character ceiling and the field's own maxlength. Both full browser fixtures passed. The separate standard-input benchmark measured 73.7 ms p95 in Chrome and 105.7 ms in Opera GX.

### Formatted editors in same-origin frames, 2026-11-30, v0.10.21

240 automated checks passed. The isolated --same-origin-frames fixture verified native and formatted field completion, exact Undo, hidden-frame exclusion, no learning writes and cleanup on site pause. Chrome passed. Opera GX initially timed out on the native field and passed the full fixture on retry.

### Accented wrapped textareas, 2026-11-30, v0.10.22

All 240 checks passed. Isolated Chrome and Opera GX completed and undid edits in a wrapped draft containing café, including before an existing paragraph. The mixed-direction fixture suppressed suggestions. Both full browser fixtures passed. Standard-input timing p95 was 70.4 ms in Chrome and 72.4 ms in Opera GX.

### Live Google Docs controls, 2026-11-30, v0.10.23

Chrome and Opera GX passed the installed --docs-adapter scratch test for a visible suggestion, native Undo, pause, resume, and preview opt-out. Typing continued during both disabled states. All scratch edits were undone. The test used a fixture-only host grant. Recent automatic-path attempts could not obtain the Braille text caret and stopped before editing.

All 240 automated checks passed. An independent ZIP reader checked all 22 entries and compared bytes with dist. A second packaging run produced the same SHA-256. The npm registry audit reported zero known vulnerabilities.

### Live and native structured rich text, 2026-11-30, v0.10.24

245 automated checks passed. The isolated Chrome and Opera GX browser fixtures verified completion and exact markup Undo in directly editable headings and quotes. The public --rich-sandbox fixture accepted a suffix between formatted text and punctuation and restored exact HTML. It used a disposable profile and a test-only exact host grant.

### Horizontally scrolled inputs, 2026-11-30, v0.10.25

246 automated checks passed, including flyout-only rendering. Chrome and Opera GX used a native single-line field narrower than its value, applied a completion and restored the exact text with Undo. Both full fixtures passed. The separate standard-input fixture p95 was 72.5 ms and 145.0 ms respectively.

### Automatic Google Docs setup, 2026-11-30, v0.10.26

Chrome and Opera GX ran --docs-punctuation on approved Tab 6 in fresh signed-out profiles. The fixture explicitly enabled screen reader and Braille support through Tools, checked the text caret, and undid any preflight scratch character. Ordinary typing showed suggestions, insertion preserved punctuation and following text, mid-word edits showed no suggestion, and native Undo and final cleanup passed.

### Live WordCounter editing and Docs reload, 2026-11-30, v0.10.27

The live WordCounter fixture now checks completion before an existing period and exact Undo of the full sentence in Chrome. Opera GX timed out twice on the initial draft-end suggestion despite authorization. A separate Google Docs reload experiment recovered automatic completion in Opera GX after re-enabling accessibility settings. Chrome's isolated reload check timed out. Those reload experiment changes are excluded from the working fixture.

### Writebox completion, 2026-12-01, v0.10.28

The live --writebox fixture reproduced the missing suggestion and exposed grouped Undo on the first insertion attempt. Chrome and Opera GX passed the exact tem reproduction in Text and Visual modes with a site-specific 650 ms delay. Tab accepted the suffix and one Undo restored tem. Disposable profiles used a fixture-only exact host grant.

### Offline next-word practice, 2026-12-01, v0.10.29

The Settings practice preview predicts a whole word after a space. It displays tentative rankings separately from suggestions that passed calibration, and is loaded with the Predictions panel. It adds no model bytes to the website content script. The browser fixture confirmed the model predicts `of` after `there are a lot ` in Chrome and Opera GX before typing any part of `of`. Optional personal practice learned a phrase after six explicitly recorded examples and cleared that behavior when turned off. The browser check found no personalization record in extension storage.

The experiment uses deduplicated English clauses from the existing Tatoeba CC0 archive. A deterministic hash assigns entire clauses to training, calibration, or test. The test has 45,822 word positions and includes short words, contractions, and words outside each model's candidates. The technical check uses 180 independent NASA lesson cases previously sampled for prefix completion, so it favors longer words and is a separate diagnostic.

| Model | Everyday first choice | Everyday top three |
|---|---:|---:|
| Frequency only | 2,388 / 45,822 (5.2%) | 5,030 / 45,822 (11.0%) |
| Bigram backoff | 5,014 / 45,822 (10.9%) | 8,560 / 45,822 (18.7%) |
| Interpolated trigram | 5,582 / 45,822 (12.2%) | 9,116 / 45,822 (19.9%) |
| Trigram with sparse distributional vector neighbors | 5,574 / 45,822 (12.2%) | 9,115 / 45,822 (19.9%) |
| Small trained neural classifier with positional embeddings and 512 output words | 3,573 / 45,822 (7.8%) | 6,703 / 45,822 (14.6%) |

Three exact two-word contexts qualified on calibration using at least eight observations and a smoothed precision threshold of 80%. On the untouched test the gate offered 32 guesses, of which 25 were right. That is 78.1% precision at 0.07% coverage, with a small number of offers. The trigram returned the correct first choice on 3 of 180 technical examples and the correct word in its top three on 5. The gate offered none. The vector and neural experiments did not beat the trigram on this corpus and are excluded from the browser model.

The 152 KB model stores aggregate counts, with truncated follower lists retaining their original denominators. Python trigram evaluation averaged about 18 microseconds per word position on this machine. The neural probe used about 297 KB of float32 parameters and averaged about 21 microseconds per lookup in batches. These timings exclude browser loading, rendering and user input. No generalization or accuracy result is claimed for personal adaptation beyond the repeated-example test. Website rollout remains open.

Reproduce with `python scripts/build-next-word.py corpus/sources/tatoeba-cc0.tar.bz2`. Add `--neural` with NumPy installed to reproduce the neural probe.

- N-gram smoothing and interpolation. [Chen and Goodman](https://aclanthology.org/P96-1041/)
- Distributional word representations. The vector experiment here uses sparse count-based vectors. [Mikolov et al.](https://arxiv.org/abs/1301.3781)
- On-device neural language modeling and latency tradeoffs. [Yu et al.](https://aclanthology.org/C18-2028/)
- Decentralized keyboard learning approaches. LazyWords practice adaptation runs entirely locally. [Hard et al.](https://arxiv.org/abs/1811.03604)

### Longer next-word context, 2026-12-01, v0.10.30

The selected practice model backs off across up to three previous words. On the same 45,822 everyday positions, the fourgram model returned 5,749 correct first choices (12.5%) and 9,305 correct top-three choices (20.3%). It offered 40 confident suggestions and got 31 right (77.5% precision at 0.09% coverage). The model asset is 312 KB and stays in the lazy Settings chunk. Python lookup averaged 19 microseconds per position.

The new --technical option evaluates all 1,119 word positions after the first word in independent NASA lesson clauses, including short words. On that set frequency alone had 144 correct first choices and 195 top-three hits. The everyday trigram had 166 and 234. An experimental overlay from four separate NASA training lessons reached 189 (16.9%) and 275 (24.6%). It produced zero suggestions under the everyday confidence gate and remains a research comparison. The shared NASA parser reproduces the original prefix fixtures byte for byte.

### Opera GX WordCounter repeatability, 2026-12-04, v0.10.31

On Opera GX 140.0.6074.73, two of five fresh isolated runs passed draft-end and interior completion, surrounding text preservation and Undo. Two timed out at the interior suggestion and one at draft end. The interior caret assertion passed on the repeated interior failure. The draft-end timeout had confirmed authorization, editor focus and a collapsed caret at the end. This narrows the failure without establishing its cause.

### Initial page lifecycle, 2026-12-04, v0.10.32

A failing Opera GX WordCounter run showed a controller restart after the interior text input and before the pending suggestion. Initial pageshow no longer restarts an injected controller. Restoring a page from the back-forward cache still restarts it. The regression dispatches a late initial pageshow while a suggestion is pending. Five fresh isolated Opera GX runs passed both WordCounter boundaries and exact Undo after the change. The fixture logs bounded event metadata on failure.

### Google Docs recovery after reload, 2026-12-05, v0.10.33

The isolated --docs-auto-reload fixture confirms a new document time origin before inspecting the extension controller, so reused DevTools context IDs do not block the check. Chrome for Testing 158.0.8127.88 and Opera GX 140.0.6074.73 both reloaded Tab 6 and lost the signed-out Docs accessibility settings. After explicitly re-enabling them in Tools, both passed automatic suggestions, exact suffix insertion, preservation of right-hand text, mid-word suppression and native Undo. Scratch edits were undone. Signed-in settings persistence remains unverified.

### Native site permission, 2026-12-06, v0.10.34

The Windows --native-consent mode tested the unmodified manifest in isolated Chrome for Testing 158.0.8127.88 and Opera GX 140.0.6074.73. The actual permission prompt opened with zero current grants. The private desktop driver accepted only the exact LazyWords prompt for lazywords.test. The browser granted exactly one origin. Completion and native Undo then worked in the already-open tab. The Websites Disable control removed the actual browser grant and script registration, and suggestions stopped. The test treats automatic browser-toolbar requests separately.

### Broader whole-word practice model, 2026-12-06, v0.10.36

The updated model keeps more observed continuations and places more weight on exact recent context. The interpolation settings were selected on the calibration split. On 45,822 separate everyday positions, the new model found 6,440 first choices (14.1%) and 10,205 top-three matches (22.3%). The high-confidence gate still offered 40 guesses and got 31 right. On the 180 technical diagnostic cases, the model still got three first choices and five top-three matches, with zero high-confidence offers.

The 824 KB source asset stays in the lazy Predictions panel. The website content script continues using its existing typed-prefix ranker. Chrome and Opera GX both passed offline next-word practice and session-only learning. Run `python -B scripts/build-next-word.py corpus/sources/tatoeba-cc0.tar.bz2 --weights` to compare the calibration weights and recheck accuracy without replacing the shipped asset.

The installed v0.10.36 two-tab fixture passed in both browsers, including permission lifecycle, pause and resume, wrapped and formatted editing, shadow inputs, and sensitive-field exclusions. Offline completion produced no HTTP activity from the observed tab and worker. Across 35 timing samples per browser, suggestion p95 was 71.7 ms in Chrome and 71.1 ms in Opera GX on the isolated runner. Foreground-session measurements remain open.

Both browsers also repeated the signed-out Tab 6 reload check with this build. Docs reset its accessibility settings in each browser. Re-enabling them restored automatic suggestions, exact insertion, preservation of following text, and native Undo.

All 251 automated checks passed. The npm advisory audit reported zero vulnerabilities. The development ZIP contained the same 22 files and bytes as the build output, passed CRC checks, and returned the same SHA-256 after repackaging.

### Letter threshold and mixed formatting, 2026-12-06, v0.10.37

Chrome and Opera GX applied each saved letter threshold in the practice editor and updated autocomplete on an already-open authorized fixture tab. Both also verified completion and native Undo on a wrapped mixed-format word in the approved Docs scratch tab. All 253 automated checks passed, and the 22-file development ZIP matched the build output.

### Contraction context and broader repeated phrases, 2026-12-06, v0.10.38

Website completion now preserves contractions as single context tokens and matches straight and curly apostrophes. A small, separate set of contraction contexts improved first choices from 484 to 501 and top-three matches from 755 to 764 across 1,219 held-out completion positions. The existing everyday, literary, and technical completion totals stayed the same. The lookup bundle grew by about 14 KB and measured 0.0224 ms warm p95 in the Node workload, which now includes one- and two-letter prefixes. A broader general context table added about 228 KB for two additional first-choice hits on the 500-case everyday holdout, and remains experimental.

The whole-word practice model retains more contexts with at least two observed continuations. Against the previous 6,440 first choices and 10,205 top-three matches, it found 6,787 and 10,570 respectively out of 45,822 held-out positions (14.8% and 23.1%). High-confidence performance remained 31 correct out of 40 offers. The model grew from 824 KB to 918 KB and loads only in Settings. The independent technical diagnostic still found three first choices and five top-three matches out of 180.

Run `python -B scripts/probe-next-word.py corpus/sources/tatoeba-cc0.tar.bz2` to compare wider context tables, four- and five-word histories, a skip context, and clause-start cues. This probe reserves an additional split and trains baseline and candidates on the same remaining clauses. The wider repeated-context table improved both held-out partitions. Longer and skipped contexts offered smaller gains. Clause-start cues improved calibration by 91 first choices over the wider table and are an experimental candidate. Use `--confidence` on the regular trainer to repeat the confidence-threshold probe. Across eight thresholds, none reached the exploratory calibration lower bound of 80% precision. Neither probe changes the installed confidence gate.

To reproduce the contraction diagnostic, pass `--output` and `--contraction-holdout` with temporary file paths to `scripts/build-everyday-context.py`. Pass the resulting table and diagnostic fixture to `node --expose-gc scripts/benchmark-dictionary.mjs`. Compare against the v0.10.37 table using the same diagnostic. Production regeneration without either option preserves the existing independent everyday holdout.

Chrome and Opera GX passed offline practice and installed website completion after a curly apostrophe, including native Undo. Offline multi-tab completion and sensitive-field protections passed in both browsers. All 255 automated checks passed. The development package reproduced byte for byte.

### Clause-start prediction, 2026-12-06, v0.10.39

The practice engine adds a position-specific continuation signal when the input exposes the full beginning of a clause and one or two complete words. The matching fragment stays in Settings memory. On 45,822 held-out positions, first choices rose from 6,787 to 6,941 (15.1%), and top-three matches rose from 10,570 to 10,728 (23.4%). The high-confidence gate held at 31 correct out of 40. Evidence for broader deployment remains open.

The built practice model is in a separate roughly 1.02 MB JavaScript chunk. Chrome and Opera GX verified that opening Predictions does not request that chunk. Opening the next-word section loaded it, applied the clause-start ranking to a live phrase, and preserved session-only practice learning. All 256 automated checks passed.

### One- and two-letter autocomplete ranking, 2026-12-06, v0.10.40

Website autocomplete now blends measured word frequency with editorial priority for very short prefixes. Context, saved hints, and custom-word support remain available. The comparison selected weights on half of the everyday fixture and measured the other half plus independent literary and technical fixture sets.

| Prefix | Everyday first / top-three, 250 cases | Literary first / top-three, 300 cases | Technical first / top-three, 180 cases |
|---|---|---|---|
| 1 letter | 10 / 17 → 30 / 40 | 15 / 36 → 52 / 84 | 16 / 21 → 28 / 40 |
| 2 letters | 22 / 55 → 52 / 78 | 37 / 90 → 84 / 147 | 35 / 58 → 47 / 70 |

Run `node scripts/probe-prefix-rank.mjs` to reproduce the comparison with the archived v0.10.38 ranker and current implementation. Short-prefix warm p95 was 0.86 ms at one letter and 0.48 ms at two in the Node corpus workload. Chrome and Opera GX passed live cycling from `te` to `team`, acceptance, and native Undo in an authorized installed fixture. All 257 automated checks passed.

### Default three-letter autocomplete ranking, 2026-12-06, v0.10.41

The default threshold now gives two choices using the contextual frequency blend and reserves a distinct third choice for editorial evidence. Complete words and matching personal vocabulary preserve their established ordering. The three-letter benchmark improved everyday first choices from 73 to 96 and top-three matches from 133 to 139 out of 250. Literary first choices improved from 128 to 163 and top-three matches from 209 to 219 out of 300. Technical first choices improved from 69 to 76 out of 180, with 109 top-three matches in both builds. All 258 automated checks passed.

The whole-word research probe also tried sharing continuation evidence across small groups of pronouns, possessives, and demonstratives. Compared with clause-start ranking in the retrained probe, it changed first-choice hits by +5 and −1 across the two held-out partitions. This signal stays out of the installed predictor.

The progressive completion benchmark gives the model each consecutive prefix from three letters through the last incomplete prefix. On the 500 everyday examples, 415 reached the first choice and 471 reached the top three at some point before the word was finished. This metric assumes the user accepts once the matching choice appears and does not estimate actual user keystroke savings. Both isolated browsers passed default and editorial alternative acceptance and Undo, plus Writebox Text and Visual completion. The installed fixture p95 was 84.3 ms in Chrome and 71.2 ms in Opera GX.

### Practice adaptation and revision experiments, 2026-12-06, v0.10.42

Repeated explicit feedback now has bounded influence. After 200 matching examples, a conflicting example suppressed the old practice suggestion. Eight consecutive examples of a replacement made it the new suggestion. Chrome and Opera GX verified the change in the installed practice panel, clearing on opt-out, and absence of a personalization record in storage. All 259 automated checks passed.

- `python -B scripts/probe-revision-prediction.py corpus/sources/tatoeba-cc0.tar.bz2` measures right-hand evidence for offline completion inside a draft. Compared with its forward-only model, the bidirectional prototype improved held-out first choices from 11,077 to 11,513 out of 23,913, and from 10,881 to 11,266 out of 23,399 on a second split. Its results are for simulated interior edits. Website deployment still requires a browser evidence and bundle-cost check.
- `node scripts/probe-near-completion.mjs` tests reserving a slot for short suffixes. A one-letter reserve increased everyday top-three coverage before completion from 471 to 477 out of 500 while reducing letters available to save from 1,263 to 1,249. The current ranker retains the earlier opportunities.

### Exact short-prefix indexing and independent transfer, 2026-12-06, v0.10.43

The lookup index precomputes the existing top three measured expansion entries for 945 prefixes. It added about 10 KB compressed. On the same Node workload, lookup p95 changed from 0.98 to 0.15 ms at one letter, 0.45 to 0.11 ms at two, and 0.15 to 0.09 ms at three. Progressive completion totals stayed identical. Regenerate with `python -B scripts/build-short-prefix-index.py` after changing expansion or frequency bands. The automated suite validates every generated row against the full dictionary.

An independent transfer check used 1,000 sampled prefixes each from Chesterton, Edgeworth, and Melville books outside the project’s literary context training. Compared with v0.10.37, v0.10.43 increased first-choice accuracy at the default three-letter trigger from 35.7% to 44.3% and top-three accuracy from 58.8% to 60.8%. The sample includes 59 words absent from the installed vocabulary. Run `node scripts/benchmark-prediction-transfer.mjs` to repeat it with the local Gutenberg files.

All 260 automated checks passed. Opera GX passed the installed suite on its first run. Chrome initially missed one rich-text acceptance, then passed a fresh isolated rerun. The index changes ranking lookup for prefixes through three characters, while the missed acceptance had a six-letter prefix.

The offline learned reranker combines n-gram counts, normalized probabilities, and clause position. Its best tested form, trained as an adjustment to the baseline, returned 6,935 first choices and 10,727 top-three matches against 6,941 and 10,728 for the installed practice model. The candidate pool included the correct word on 17,550 of 45,822 test positions. Candidate coverage is the larger measured constraint here. Run `python -B scripts/probe-learned-reranker.py corpus/sources/tatoeba-cc0.tar.bz2` with NumPy to reproduce both versions. Neither changes the browser model.

### Context recovery and candidate coverage, 2026-12-06, v0.10.44

Autocomplete keeps ordinary words after a date, identifier, or symbol earlier in the current sentence. Context extraction excludes partial identifiers at the bounded read boundary and still resets at sentence punctuation and newlines.

- `python -B scripts/build-next-word.py corpus/sources/tatoeba-cc0.tar.bz2 --capacity` compares larger continuation lists for each context. The wider choice grew the model to 1.13 MB, dropped one first-choice match, and gained two top-three matches across 45,822 positions. The installed follower limit remains eight.
- `python -B scripts/probe-mixed-next-word.py corpus/sources/gutenberg corpus/sources/tatoeba-cc0.tar.bz2` compares a separate literary overlay. At 12.5% blend, the 92 KB variant increased held-out first choices from 2,934 to 2,981 out of 30,000 written positions and from 6,941 to 6,965 in conversation. A 50% blend of the larger variant helped literary text but lowered conversational first-choice accuracy. The overlays remain research variants.

Chrome and Opera GX passed contextual autocomplete after a date, acceptance and Undo, along with Writebox Text and Visual, WordCounter, and the public rich-text sandbox. The full automated suite passed 261 checks. The whole-word model regenerated to identical bytes.

### Google Docs reload and zoom, December 18, 2026

Chrome for Testing 158.0.8127.88 and Opera GX 141.0.6089.72 passed the signed-out reload check in the approved scratch tab. After re-enabling Docs accessibility, both completed the intended word, preserved following text and passed native Undo.

The v0.10.46 fixture checked horizontal alignment and placement below the caret at 125% browser zoom. Both browsers passed wrapped bold autocomplete and native Undo. The installed autocomplete suite also passed in both, with isolated fixture p95 of 70.5 ms in Chrome and 70.0 ms in Opera GX. All 261 automated checks passed, and all 23 ZIP entries matched the installed build. Signed-in and foreground checks remain open.
