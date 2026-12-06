# LazyWords

Offline word completion for Chrome and Opera GX. The current development build includes 157,471 distinct word forms. Production release requires live editor checks for Google Docs and representative authorized writing sites. See the [compatibility matrix](docs/compatibility.md) and [project specification](PROJECT_SPEC.md).

## Try the development build

For a packaged build, extract the development ZIP from **release**. Open the browser extensions manager, enable developer mode, and choose **Load unpacked**. Select the extracted folder that contains **manifest.json**.

To build from source, use Node.js 22.2 or newer.

    npm ci
    npm test
    npm run build

Load the generated **dist** folder. If LazyWords is already installed from that folder, reload it in the extensions manager and refresh the page where you want to type.

Authorize an individual site through the popup or **Websites**. Try typing therm in a supported field or the settings practice editor. Tab accepts the suffix, Escape dismisses it, and Alt+] / Alt+[ cycles the choices. The accept shortcut and other display preferences are under **Predictions**.

On browsers with native site access requests, enable **Suggest website access automatically** under **Websites**. After approving the optional tabs permission once, approve individual websites from the browser's site-access control. Manual authorization remains available.

For experimental Google Docs completion, choose **Enable Google Docs preview** under **Websites** and approve site access. In Docs, open **Tools → Accessibility**, turn on **screen reader support** and **Braille support**, and select **OK**. Then type normally. Tab accepts the suggestion. If Docs resets the accessibility settings after a reload, re-enable them in the menu. The end-of-document preview can also be started with Ctrl+End. [Google's accessibility instructions](https://support.google.com/docs/answer/6057417?hl=en)

- **Autocorrect** starts off. Enable it for common typo fixes after a space or comma. Ctrl+Z restores the original spelling.
- **Privacy** controls optional saved learning. It starts off and skips recognized chat pages. Use **Websites** to exclude a specific site from learning while keeping suggestions.
- **Dictionary** manages custom words and protects them from autocorrection.
- **Predictions → Letters before suggestions** sets autocomplete to start after one, two, or three letters. Choose **Save prediction settings** to apply it.
- **Predictions → Next-word prediction preview** tests whole-word guesses after a space. Optional practice learning uses only examples you explicitly record and clears when you switch settings tabs.
- **General** manages settings backup and defaults. **Statistics** shows dictionary totals and retained local typing activity. Open **Developer tools** there to check the build version and look up an exact word offline.

## Build and verify

- npm run package:dev rebuilds dist and writes an installable development ZIP to **release**. Extract it before loading the unpacked extension.
- npm run preview:ui produces standalone settings and editor previews with simulated site access.
- npm test runs manifest and unit checks. See [testing evidence](docs/testing.md) for browser fixtures and release gates.
- See the [privacy notice](public/PRIVACY.md), [dictionary sources](corpus/README.md), and [third-party notices](public/DICTIONARY-NOTICE.md) for data provenance and handling.

[Project instructions](AGENTS.md) · [Architecture decisions](docs/decisions.md) · [Google Docs feasibility](docs/google-docs-feasibility.md)
