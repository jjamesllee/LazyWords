# Browser and editor compatibility

Status 2026-12-06, v0.10.36. The development extension was tested in disposable Edge, Opera GX and Chrome for Testing profiles. Test-only grants are distinct from the standard browser consent flow. Fresh Chrome and Opera GX runs passed Writebox Text and Visual, WordCounter, the public rich-text sandbox, and same-origin iframe completion and Undo before the Settings-only model update.

| Target | Status |
|---|---|
| Chrome | Chrome for Testing 158.0.8127.88 tested installed with exact development build for startup and reset, and a fixture pregrant for live settings, autocomplete, autocorrect and generic rich text. The synthetic two-tab activation and resize regression passed on the inactive desktop. Native manual approval and revocation passed for a local test origin. |
| Opera / Opera GX | Opera GX 139.0.6053.63 tested with fixture-scoped access for personalization, plain-field autocorrect and generic rich text. The synthetic two-tab activation and resize regression passed on the inactive desktop. Opera GX 140.0.6074.73 passed native manual approval and revocation for the local test origin. Standard Opera remains untested. |
| Google Docs | Opt-in preview with automatic suggestions via Docs screen reader and Braille support. The live fixture checks end-of-draft and interior acceptance, right-hand preservation, mid-word suppression, and native Undo. The Ctrl+End fallback passed live pause, resume and opt-out in both browsers. Fresh signed-out profiles passed automatic completion after explicitly enabling both settings through Tools. Both signed-out profiles lost the accessibility settings after reload. Automatic completion and exact Undo recovered after re-enabling them in both browsers. Signed-in persistence and the wider format and layout matrix remain open. Full compatibility remains a release gate. See [Google Docs evidence](google-docs-feasibility.md). |
| WordCounter | Chrome passed live draft-end and interior acceptance before punctuation and exact Undo. Opera GX 140.0.6074.73 passed five fresh isolated runs after preserving pending suggestions through initial pageshow. Earlier runs were intermittent. Tests used a 1200 × 800 viewport and a test-only exact host grant. The standard permission prompt was outside this test. |
| Standard inputs and textareas | Completion and native Undo verified at draft ends, before existing words, paragraphs and sentence punctuation, and on supported wrapped and scrolled lines with fixed or browser-default line spacing, including wrapped lines with Latin accents. Horizontally scrolled single-line inputs use the flyout without inline ghost text. Both target browsers passed completion and exact Undo. The native textarea limit is 16,384 characters. Native controls inside open shadow roots are supported in the tested generic fixtures. Completion and native Undo also passed for same-origin iframe inputs in Chrome and Opera GX. Refresh a page if its frames were already open when you approved the site. Plain-field autocorrect was verified independently in Opera GX, Edge and Chrome for Testing. |
| Public rich-text sandbox | Chrome and Opera GX applied a suffix at an italic caret beside punctuation and restored the exact original HTML with Undo. Test-only exact host grant and disposable local state. [ContentEditable sandbox](https://edg2s.github.io/content-editable-sandbox/) |
| Generic contenteditable | Experimental native block and semantic textbox adapter. Directly editable headings and quotes passed completion and Undo in both target browsers. Chrome for Testing and Opera GX accepted a completion at an italic caret after a bold span and restored the exact original markup with Undo. A formatted ordered-list item in an editor containing a heading, unordered list and block quote also passed completion and exact Undo in both browsers. Flyout-only completion before a separately formatted sentence preserves surrounding markup. A supported formatted editor also passed completion and exact Undo inside a same-origin iframe. Broader layouts and site-specific editors remain open. |
| Writebox | Text and Visual completion for tem and exact Undo passed in Chrome and Opera GX. The two observed editor roots use a 650 ms minimum delay to separate Undo groups. |
| ProseMirror/Tiptap, Quill, Lexical, Slate, Notion | Recognized framework editors remain excluded outside the scoped Writebox exception. |

See [architecture decisions](decisions.md) for the Google Docs investigation. Add browser versions, dates, exact test steps and results as testing proceeds.

Automatic access requests are opt-in under **Websites**. Chrome for Testing and Opera GX accepted registration and cancellation of an exact test-origin request without granting access, opening a window, or activating a content script. The browser-managed site-access request confirmation is still a separate check. Manual consent passed using the actual permission dialogs on a private desktop. Manual authorization remains available. [Chrome permissions API](https://developer.chrome.com/docs/extensions/reference/api/permissions#method-addHostAccessRequest)

Local in-app browser preview: plain/contenteditable visual join, compact horizontal flyout, cycling/Tab and native plain-input undo observed on 2026-11-24. Engine version not recorded; consent was simulated. This evidence does not mark Chrome/Opera installation, real site consent or formatted-text undo as verified.

Phase audit: [2026-11-24 report](phase-audit-2026-11-24.md). See the [latest test evidence](testing.md) for individual fixture outcomes and remaining release gates.

## Production acceptance

| Experience | Required evidence |
|---|---|
| Google Docs editing | Validate a local editor contract, then pass the dedicated Google Docs gate in a disposable document. Verify caret placement, formatted text, typing during layout changes, acceptance, undo, and consent changes. |
| Other authorized writing sites | Exercise representative plain-text and rich-text editors in the installed target browsers. Check site consent, already-open and new pages, pause and revocation, independent feature settings, and the authorized-site privacy exclusions. |
| Packaging | Build and unpack the audited archive. Verify notices, manifest permissions and icon assets. Complete the actual browser consent and compatibility matrix before tagging a production version. |

## Store submission handoff

The development ZIP is the candidate for installation testing. Finish signed-in Google Docs reload checks and the remaining foreground performance and layout checks before tagging a production ZIP. The store listing should describe supported standard fields and the Google Docs preview with its accessibility setup. Keep the site compatibility table available to testers.

For submission, publish the privacy notice at a public URL and record permission purposes. Storage keeps settings and optional local learning. Active tab identifies the current site in the popup. Scripting runs the local editor integration on approved sites. Optional tabs access supports automatic permission requests, and optional host access is requested per site. Production tagging and store submission require the completed release gates.
