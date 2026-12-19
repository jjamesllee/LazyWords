# Google Docs feasibility - Phase 5

Assessment date: 2026-11-24. Development build: 0.0.8. This is an engineering assessment, not a support claim.

The v0.10.35 checkpoint verified automatic completion on a visually wrapped bold word in signed-out Chrome and Opera GX. The inserted suffix retained bold formatting and native Undo restored the typed prefix.

The v0.10.37 preview also reads prefixes split across adjacent formatting spans in one Docs accessibility paragraph. The read stays bounded to the active word and its boundaries. Chrome and Opera GX completed a wrapped word whose last typed letter was bold, preserved bold in the inserted suffix, and restored the prefix with native Undo. The scratch edits in Tab 6 were undone. Signed-in accessibility persistence and wider layout coverage remain open.

The v0.10.33 checkpoint verifies automatic typing and Undo after reload in signed-out Chrome and Opera GX once Docs accessibility is re-enabled. The extension preview permission survived reload in the fixture. The signed-out Docs accessibility settings did not.

On December 18, the v0.10.45 reload fixture identified the new document by its browser loader and checked the preview controller directly. Chrome for Testing 158.0.8127.88 and Opera GX 141.0.6089.72 passed automatic suggestions, exact suffix insertion, preservation of following text, and native Undo in the approved Tab 6 after Docs accessibility was re-enabled. Signed-in persistence remains open.

## Finding and product impact

No permitted, local browser-extension interface has yet been validated that supplies all of the active word prefix, bounded context, pixel caret geometry, safe suffix insertion, preserved formatting and native undo in Google Docs. This does **not** prove such an integration is impossible. It means the current generic adapter must remain disabled on the entire docs.google.com origin, including internal text controls.

The limitation is explicitly escalated as a P0 release blocker. Google Docs remains in the required MVP scope. Neither this review nor the new guards declare the original MVP complete or authorize dropping that requirement. A user-approved scope decision is required before a release that omits Google Docs could be called the MVP. No cloud editing route, extra Google account access or remote processing has been added.

## Evidence and route assessment

| Candidate | Reviewed evidence | Fit for LazyWords |
|---|---|---|
| Ordinary input/contenteditable adapter | The official public canvas sample was inspected in the in-app browser: three canvas elements, no top-level input/textarea/contenteditable elements, an accessibility entry in an offscreen/transparent frame. Preview mode only; no edits attempted. | No usable editing contract established. The sample is not an editable Chrome/Opera validation and does not establish what every Docs mode exposes. |
| Google Docs REST API | Google documents document-ID-based get and atomic batch-update operations. The reviewed methods do not establish a live browser caret/selection or pixel overlay contract. | Network/account authorization required; no offline typing path. Native editor undo/formatting effects remain unverified. Do not use for continuous completion. |
| Apps Script Document service | getCursor is documented for the invoking user in a bound document; Position.insertText can insert at a semantic document position. | Apps Script runs on Google's servers. It does not provide a validated local pixel-caret/typing contract for this MV3 extension. Do not introduce this as an implicit architecture/privacy change. |
| Google Docs add-ons | Supported menus, sidebars/dialogs and document manipulation through Apps Script. Docs open/install triggers exist; the listed onEdit trigger is for Sheets cells, not Docs typing. | Useful supported integration category, but not a verified local, per-keystroke ghost-text/undo interface. |
| Accessibility/screen-reader support | Google documents navigation/editing with assistive technology and states canvas rendering preserves supported accessibility functionality. | Candidate for further permitted investigation. Accessibility support is not proof that an extension can read a stable bounded prefix, place a ghost or safely edit with native undo. Do not change user accessibility settings or rely on an undocumented hook as evidence of support. |

These fit judgments are engineering inferences from the reviewed interfaces. No result here proves a general absence of all possible Google Docs integration mechanisms.

## Browser observation

The sample is linked by Google's canvas migration announcement:

[Official public canvas sample](https://docs.google.com/document/d/1vUnn0ePU-ynArE1OdxyEHXR2G0sl74ja_st_4OOzlgE/preview).

The in-app browser loaded that preview on 2026-11-24; it added `?tab=t.0`. The page visibly rendered Google's dummy company/project sample. Inspection collected element counts, control types, frame origins/visibility and rectangles only; no document text was collected into extension messages or persisted. There were three canvas elements and no top-level editable elements. An accessibility text-entry area appeared in the browser accessibility tree, with an offscreen/transparent about:blank frame in DOM metadata. It was not used as an insertion target.

No document was edited, no account was connected, no access was requested, no accessibility setting was changed and no private user document was inspected for this investigation. Exact browser engine version was not recorded. This observation is not an installed-extension test in Chrome or Opera.

### 2026-11-26 follow-up

Google's current [screen reader guide](https://support.google.com/docs/answer/6282736?hl=en) and [braille guide](https://support.google.com/docs/answer/6057417?hl=en-EN) document user-enabled editing and cursor navigation. They do not specify a browser-extension interface for reading the active prefix, locating the rendered caret or inserting an undoable suffix. The next useful experiment is an editable dummy document in an isolated browser profile, first with default accessibility settings and then with the documented screen reader mode if the test account allows it. Compare the focus target and caret availability using metadata only. Readiness requires a bounded, editor-local interface and native undo evidence. Record unsupported conditions before making any change to Docs permissions.

### 2026-11-29 live document observation

Chrome for Testing 158.0.8127.88 and Opera GX 139.0.6053.63 opened the user-approved test document in disposable profiles. The probe selected the exact `Tab 6` entry and verified its selected state before focusing the canvas. Both browsers showed a rendered caret and moved focus into a one-pixel-high frame containing an editable input bridge. The bridge selection was collapsed and had no text node anchor, and there were no top-level textarea or contenteditable controls. This is direct evidence of a focus and caret boundary in the live editor. It does not establish a way to read the active prefix or insert a suffix safely.

The undo safety preflight could not confirm an empty undo stack, so the dummy edit was skipped and the document was left unchanged. No extension host grant was added, document text was not collected, and other document tabs were not tested. The reusable `--docs-probe` mode takes an approved test document URL from `LAZYWORDS_DEV_DOC` and performs metadata-only checks. It does not enable screen-reader support or edit text. Bounded prefix access and undoable insertion through a supported interface remain open.

The optional `--docs-screen-reader` mode repeats the Tab 6 check in a disposable browser profile and uses Google's documented shortcut to enable its Accessibility menu. Chrome verified that the menu appeared. The caret stayed in the separate input frame, and its collapsed selection still had no text node anchor. An Opera GX attempt timed out before returning comparable results. Neither trial wrote to the document or changed the user's regular browser profile. [Google's screen-reader documentation](https://support.google.com/docs/answer/6282736?hl=en)

### 2026-11-29 insertion experiment

With explicit permission to edit the scratch document, `--docs-insertion` tested the already-focused input frame in Tab 6. The normal native `insertText` command returned false and did not move the Docs caret. A trusted key moved it and exposed a trusted `keydown` in the frame, with no observed `beforeinput` or `input`. An in-memory paste event carrying `odynamics` after a typed `therm` advanced the document caret in Chrome for Testing 158.0.8127.88 and Opera GX 139.0.6053.63. One native Undo returned to the prefix caret in both browsers, and cleanup returned to the original caret. The test did not read back the document text or use the system clipboard.

This identifies a candidate insertion path for a dedicated adapter. The observed caret changes and Undo do not validate formatting, suffix-only document diffs, arbitrary caret context, or a durable app-level event contract. The next adapter experiment should track a bounded prefix from trusted keys at a verified text boundary and validate real edits and formatting before enabling a host grant. No adapter or Docs permissions ship in this checkpoint.

### 2026-11-29 installed preview

Enable **Google Docs preview** in Websites, approve the exact Docs site, then focus an editable document. Press Ctrl+End, type a space and begin a word. The preview shows the existing suggestion list and accepts only the selected suffix. It clears the typed prefix when the session is interrupted, and does not read document text or use the system clipboard. The experimental adapter uses the focused Docs input frame, its rendered caret and a plain-text paste event. Standard fields on other allowed websites keep their own adapters.

Installed Chrome for Testing and Opera GX rendered bold `therm`, changed it to bold `thermodynamics` on Tab and restored bold `therm` on Ctrl+Z on the shared scratch document's Tab 6. The isolated tests undo the dummy prefix before exit. The preview uses a deliberately bounded end-of-document workflow. Existing text at arbitrary caret positions, collaborative caret state, reliable placement across layouts, broad formatting and the full production browser matrix remain separate gates.

The follow-up v0.10.12 preview continues after accepting a completion. Typing a space opens the next word, and Backspace can edit that word while it is still tracked. Before using a typed key to update its prefix, the preview checks that the previous edit moved the visible Docs caret. Chrome and Opera GX both rendered `thermodynamics temperature` and restored `thermodynamics temp` after one Undo in the scratch test. The consecutive-word browser probe uses `--docs-continuous`.

### 2026-11-29 automatic caret preview

Google Docs screen reader support alone did not expose a native text selection anchor. With Braille support also enabled, the focused Docs input exposes a text anchor with an actual offset and characters on both sides. Users can turn both settings on under **Tools → Accessibility settings** without a keyboard shortcut. LazyWords leaves those Google Docs settings under the user's control. [Google's Braille support instructions](https://support.google.com/docs/answer/6057417?hl=en)

The preview reads a bounded local prefix and checks the word boundary again at acceptance. It rejects word continuations in the active text node or an adjacent node. The installed fixture uses `--docs-auto` and prepares the scratch line before the adapter is enabled, then tests normal typing with no activation hotkey. Tab inserts only the suffix, and Undo restores the prefix with the word to its right intact. If only the normal canvas input is available, the prior end-of-document fallback remains. Wrapped and split-format prefixes, unfamiliar caret styles, and the wider production matrix remain separate gates.

In the signed-out disposable Chrome profile, reloading Docs turned off the accessibility settings and removed the active Braille text anchor. `--docs-auto-reload` reports this before attempting any scratch edits. Persistence in a signed-in Google account was not tested. If Docs turns the settings off, re-enable them from its menu before typing.

## Implemented development boundary

On 2026-11-30, live Tab 6 checks in Chrome for Testing and Opera GX showed that pausing an active end-of-document preview clears the current suggestion and unregisters the script. Resuming restores suggestions. Turning off the preview clears a visible suggestion again. Normal typing continued during both disabled states, and the scratch edits were undone before closing the isolated profiles.

The initial shortcut-based attempts did not expose a usable Braille text caret in fresh signed-out profiles. The live fixture now opens **Tools → Accessibility**, explicitly enables screen reader and Braille support, and handles an empty scratch caret with one immediately undone dummy character. Both target browsers then passed automatic suggestion, punctuation preservation, mid-word suppression, native Undo and scratch cleanup. Settings persistence after reload, signed-in coverage, and the wider formatting and layout matrix remain open.

- One shared origin-only compatibility policy feeds popup/options, authorization and background registration. Consent and capability are displayed separately, so an old grant is never presented as working editor support.
- The dedicated preview button requests exact HTTPS Google Docs access. Generic, automatic, and batch site authorization continue to exclude Docs.
- Existing legacy grants do not activate the preview. The separately saved opt-in and browser permission are both required at runtime.
- The content controller checks the known editing URL, the saved preview flag, and the background authorization before attaching its dedicated listener. It never runs the generic adapter on Docs. Learning and autocorrect are unavailable for the preview.
- Live preview smoke tests pregrant only the exact Docs origin in an isolated profile. Normal foreground permission confirmation and the remaining production gates still need validation.

## Remaining release gate

| ID | Required evidence | Current status |
|---|---|---|
| GD-01 | Permitted editor/accessibility interface and browser-specific constraints documented | Development preview uses the Docs accessibility input. Explicit menu setup passed in fresh signed-out Chrome and Opera GX. Settings persistence and signed-in coverage remain open. |
| GD-02 | Bounded active prefix/context after consent; no collection from unrelated fields/frames | Live tests verified bounded active text with both accessibility settings enabled. The preview has no surrounding-word ranking context. |
| GD-03 | Editor/selection identity and reliable pixel caret geometry | Verified at the end of a draft and at selected interior caret positions. Wider geometry matrix remains open. |
| GD-04 | Correct alignment across scroll, zoom, multipage layout and font/style changes | Chrome and Opera GX passed flyout placement, bold insertion and Undo at 125% browser zoom on a wrapped line. Scroll, multipage layout, and a wider font and zoom matrix remain open. |
| GD-05 | Only the accepted suffix is inserted; formatting retained; Ctrl+Z restores prefix | Previously verified for a bold prefix at the draft end and for ordinary interior text with trailing punctuation. Other styles and split formatting remain open. |
| GD-06 | IME, selection, navigation, rapid input and stale responses preserve native behavior | Unverified |
| GD-07 | Pause, revocation, restart, sensitive-field and no-typed-network-data checks | Pause, resume and preview opt-out passed live in both target browsers with a fixture-only host grant. Browser permission revocation, signed-in restart and network checks remain open. |
| GD-08 | Editable dummy documents pass all gates in recorded Chrome and Opera versions | Both browsers passed scoped scratch checks. Full acceptance remains open. |

For future validation, use a disposable document containing only sample text such as `The ambient temp`, formatted variants, multiple paragraphs and dummy technical words. Confirm eligibility, then observe the prefix without logging raw text, align a suffix, accept it once, undo it and repeat the full gate. Public read-only previews and local DOM fixtures cannot substitute for an editable-document test. Do not experiment in personal lab reports or other real writing.

Phase 6 context/terminology can be developed independently, but it does not resolve this blocker or relax the original release requirements.

## Primary sources checked on 2026-11-24

- [Google Workspace canvas rendering announcement](https://workspaceupdates.googleblog.com/2021/05/Google-Docs-Canvas-Based-Rendering-Update.html) - canvas migration, extension impact and recommended supported integration categories.
- [Google Docs API requests/responses](https://developers.google.com/docs/api/concepts/request-response) - document-level methods and batch editing.
- [Apps Script Document.getCursor](https://developers.google.com/apps-script/reference/document/document#getCursor()) - invoking-user/bound-document cursor requirements.
- [Apps Script Position.insertText](https://developers.google.com/apps-script/reference/document/position#insertText(String)) - semantic-position insertion.
- [Apps Script service runtime](https://developers.google.com/apps-script/guides/services) - server execution and browser DOM limitations.
- [Extend Docs with add-ons](https://developers.google.com/workspace/add-ons/editors/docs) - supported menus, interfaces and content operations.
- [Editor add-on triggers](https://developers.google.com/workspace/add-ons/concepts/editor-triggers) - Docs open/install and Sheets-only edit-trigger distinction.
- [Google Docs screen-reader guide](https://support.google.com/docs/answer/1632201?hl=en) - supported assistive-technology user workflows.
