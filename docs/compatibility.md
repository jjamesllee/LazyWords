# Browser and editor compatibility

Status 2026-12-05, v0.10.33. The development extension was tested in disposable Edge, Opera GX and Chrome for Testing profiles. Test-only grants are distinct from the standard browser consent flow.

| Target | Status |
|---|---|
| Chrome | Chrome for Testing 158.0.8127.88 tested installed with exact development build for startup and reset, and a fixture pregrant for live settings, autocomplete, autocorrect and generic rich text. The synthetic two-tab activation and resize regression passed on the inactive desktop. Standard Chrome consent flow remains open. |
| Opera / Opera GX | Opera GX 139.0.6053.63 tested with fixture-scoped access for personalization, plain-field autocorrect and generic rich text. The synthetic two-tab activation and resize regression passed on the inactive desktop. Standard Opera and actual permission prompt remain open. |
| Instagram | Exact www origin is listed in Websites. Live comments, captions, and DMs are release gates. The development build has no verified Instagram-specific editor contract. |
| Google Docs | Opt-in preview with automatic suggestions via Docs screen reader and Braille support. The live fixture checks end-of-draft and interior acceptance, right-hand preservation, mid-word suppression, and native Undo. The Ctrl+End fallback passed live pause, resume and opt-out in both browsers. Fresh signed-out profiles passed automatic completion after explicitly enabling both settings through Tools. Both signed-out profiles lost the accessibility settings after reload. Automatic completion and exact Undo recovered after re-enabling them in both browsers. Signed-in persistence and the wider format and layout matrix remain open. Full compatibility remains a release gate. See [Google Docs evidence](google-docs-feasibility.md). |
| WordCounter | Chrome passed live draft-end and interior acceptance before punctuation and exact Undo. Opera GX 140.0.6074.73 passed five fresh isolated runs after preserving pending suggestions through initial pageshow. Earlier runs were intermittent. Tests used a 1200 × 800 viewport and a test-only exact host grant. The standard permission prompt was outside this test. |
| Standard inputs and textareas | Completion and native Undo verified at draft ends, before existing words, paragraphs and sentence punctuation, and on supported wrapped and scrolled lines with fixed or browser-default line spacing, including wrapped lines with Latin accents. Horizontally scrolled single-line inputs use the flyout without inline ghost text. Both target browsers passed completion and exact Undo. The native textarea limit is 16,384 characters. Native controls inside open shadow roots are supported in the tested generic fixtures. Completion and native Undo also passed for same-origin iframe inputs in Chrome and Opera GX. Refresh a page if its frames were already open when you approved the site. Plain-field autocorrect was verified independently in Opera GX, Edge and Chrome for Testing. |
| Public rich-text sandbox | Chrome and Opera GX applied a suffix at an italic caret beside punctuation and restored the exact original HTML with Undo. Test-only exact host grant and disposable local state. [ContentEditable sandbox](https://edg2s.github.io/content-editable-sandbox/) |
| Generic contenteditable | Experimental native block and semantic textbox adapter. Directly editable headings and quotes passed completion and Undo in both target browsers. Chrome for Testing and Opera GX accepted a completion at an italic caret after a bold span and restored the exact original markup with Undo. A formatted ordered-list item in an editor containing a heading, unordered list and block quote also passed completion and exact Undo in both browsers. Flyout-only completion before a separately formatted sentence preserves surrounding markup. A supported formatted editor also passed completion and exact Undo inside a same-origin iframe. Broader layouts and site-specific editors remain open. |
| Writebox | Text and Visual completion for tem and exact Undo passed in Chrome and Opera GX. The two observed editor roots use a 650 ms minimum delay to separate Undo groups. |
| ProseMirror/Tiptap, Quill, Lexical, Slate, Notion | Recognized framework editors remain excluded outside the scoped Writebox exception. |

See [architecture decisions](decisions.md) for the Google Docs investigation. Add browser versions, dates, exact test steps and results as testing proceeds.

Automatic access requests are opt-in under **Websites**. Chrome for Testing and Opera GX accepted registration and cancellation of an exact test-origin request without granting access, opening a window, or activating a content script. The confirmation surface and actual user approval are separate foreground browser checks. Manual authorization remains available. [Chrome permissions API](https://developer.chrome.com/docs/extensions/reference/api/permissions#method-addHostAccessRequest)

Local in-app browser preview: plain/contenteditable visual join, compact horizontal flyout, cycling/Tab and native plain-input undo observed on 2026-11-24. Engine version not recorded; consent was simulated. This evidence does not mark Chrome/Opera installation, real site consent or formatted-text undo as verified.

Phase audit: [2026-11-24 report](phase-audit-2026-11-24.md). See the [latest test evidence](testing.md) for individual fixture outcomes and remaining release gates.

## Production acceptance

| Experience | Required evidence |
|---|---|
| Instagram comments, captions and DMs | Authorize the exact website in Chrome and Opera GX. In a disposable account or an approved test draft, verify completion, acceptance and native undo. Keep draft content unsubmitted. Confirm DMs provide suggestions without learning. |
| Google Docs editing | Validate a local editor contract, then pass the dedicated Google Docs gate in a disposable document. Verify caret placement, formatted text, typing during layout changes, acceptance, undo, and consent changes. |
| Other authorized writing sites | Exercise representative plain-text and rich-text editors in the installed target browsers. Check site consent, already-open and new pages, pause and revocation, independent feature settings, and the authorized-site privacy exclusions. |
| Packaging | Build and unpack the audited archive. Verify notices, manifest permissions and icon assets. Complete the actual browser consent and compatibility matrix before tagging a production version. |

### Instagram triage

Use a disposable session or an approved unsent draft. Open the LazyWords popup on the exact Instagram origin and record whether it shows authorized, paused, or disabled. In each draft surface, type `therm`, wait for the flyout, and record whether it appears. If it appears, press Tab and then Ctrl+Z. Record whether Undo restores `therm` and whether the draft remains editable. Clear the dummy text without posting or sending it.

If the flyout is missing, select the draft editor or an element inside it in the DevTools Elements panel. Run [editor-shape.js](../scripts/testing/editor-shape.js) in that console and record its returned object. It reports the field category, selected framework marker presence, and layout flags. It reads no editor text, labels, URLs, messages, or account identifiers and writes no data. Repeat per surface because results from a comment field cannot establish caption or DM compatibility. For DMs also verify the saved activity totals do not change when optional persistent learning is enabled.
