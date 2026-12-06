# LazyWords privacy notice

Development distribution. Updated December 6, 2026.

## Site access

LazyWords asks for access to individual websites when you authorize them. It processes the focused, supported editor in the top-level page or in a visible, focused supported editor in a same-origin iframe. Learning and autocorrect are limited to the top-level page. Sensitive fields, private browsing, and unsupported editors are skipped. You can pause a site or revoke its permission from **Websites**.

Automatic website access requests are off by default. If enabled, the optional browser tabs permission lets LazyWords identify the active website and show a browser-managed request. LazyWords stores a bounded list of recent request origins in extension session memory to avoid repeated requests. It keeps no page addresses, titles, or ordered navigation history. Each site still needs browser approval. Turning this setting off clears the request state and removes the optional tabs permission.

## Processing and storage

- Completion and optional autocorrection run locally. The extension uses the active prefix and limited preceding words in memory to rank suggestions.
- The separately enabled Google Docs preview checks a bounded word prefix and neighboring characters from the active Braille caret when that mode is available. The fallback uses a short prefix from trusted keys after Ctrl+End. Neither mode reads the entire document, uses your system clipboard, or learns from Docs.
- Next-word practice in Settings uses text entered in its own panel. Practice learning starts off and records examples only when you choose to record them. The draft and practice counts stay in memory and clear when you leave the panel.
- Session-only learning keeps bounded word counts in memory and clears them when you leave the editor.
- Saved learning starts off. If enabled, it stores counts for known words and bounded site totals on your device. Recognized chat pages and websites excluded under **Websites** contribute no observations. No sentences, chronological typing history, or timestamps are retained.
- Custom words, their protection settings, and your preferences remain in local extension storage. The extension does not upload typed text or synchronize learning records.

## Controls

Use **Privacy** to disable saved learning, clear learned data, or reset all extension data and site access. **General** exports preferences, and **Dictionary** exports custom words. Those exports exclude saved word observations and browsing permissions. Uninstalling the extension removes its local extension storage.
