# LazyWords project instructions

Before planning, implementing, reviewing, or changing LazyWords, read [PROJECT_SPEC.md](PROJECT_SPEC.md), the canonical living product and engineering specification.

- Follow its requirements, priorities, privacy boundaries, development phases and acceptance gates.
- Keep the specification synchronized with material project decisions and implementation/test progress. Update its revision, date, applicable requirements/status, and change log in the same work session.
- Do not mark features complete or supported without verification. Google Docs requires real-browser validation.
- Preserve user changes and seek approval before changing scope or publishing.
- Commit verified working milestones using the versioning convention in PROJECT_SPEC.md; keep all version metadata synchronized.
- Keep automated browser checks out of the desktop window switcher. Use a verified isolated runner with guaranteed cleanup, and use non-browser checks if window isolation is unverified.
