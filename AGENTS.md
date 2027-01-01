# VibeLMS Workspace Guidelines

## UI & Styling Consistency (`STYLE.md`)
- **Read and follow `STYLE.md` on every UI edit or new component.** `STYLE.md` is the mandatory design-system contract for semantic tokens, dark-safe brand text (`text-vibe-brand`, `text-vibe-secondary`, `.vibe-link`), typography, 3-tier buttons/icon-buttons, native form controls, filter pills/segmented controls, shared primitives, and banned anti-patterns.
- **Strict same-row control parity:** Every button, link-button, upload `<label>`, segmented control, and icon-button in the same action bar, card footer, modal footer, or toolbar MUST use the exact same size tier (`sm` = `2.125rem` / `12px`, `md` = `2.5rem` / `14px`, `lg` = `2.75rem` / `15px`). Pair `.vibe-btn-*-sm` / `<Button size="small">` ONLY with `.vibe-icon-btn.vibe-icon-btn-sm` (+ `.vibe-icon-btn-danger` or `.vibe-icon-btn-ghost`) — never hand-roll `h-8 w-8` icon buttons, stack `px-*`/`py-*`/`h-*`/`text-*` overrides onto `.vibe-btn-*`, or mix tiers in the same row.
- **Standardized native controls, pills & segmented toggles:** Always use `.vibe-input`, `.vibe-select`, `.vibe-textarea` (+ `.vibe-input-sm` / `.vibe-select-sm` in toolbars) for native form controls, `.vibe-pill` / `.vibe-pill-active` for filter chips, and `.vibe-segmented` (+ `.vibe-segmented-md`) / `.vibe-segmented-btn` for view/tab switchers.
- **No bare brand hexes or dark-mode leaks:** Never write bare `#1D4E89`/`#0E7490` or un-paired `bg-white`/`slate-*`/`hover:bg-red-50` classes; use `vibe-*` semantic tokens and paired `dark:` classes (see `STYLE.md` §1 & §8).
- **Prefer `.vibe-btn-*` across mixed `<button>` + `<Link>`/`<a>`/`<label>` rows** so heights, padding, icon gaps, and fonts are guaranteed identical.
- **CSS specificity guard (`src/app/globals.css`):** Keep base `.amplify-button` overrides wrapped in `:where(...)` so `.amplify-button--small` and `.amplify-button--large` are never shadowed by higher-specificity `:not(...)` base selectors (enforced by `tests/unit/style-consistency.test.ts`).
- **Strict font consistency (`STYLE.md` §2):** Never wrap localized English/Vietnamese prose words (`~30 phút`, `1 lượt làm`, `Gần nhất 7.5`, `12 thẻ`, `t.*`) inside `font-mono`. Use `font-tabular` (`Be Vietnam Pro`) for mixed word+number badges/metadata, and reserve `font-mono` strictly for bare numeric, code, timestamp, IPA, file-size, or raw-import tokens (enforced by `tests/unit/style-consistency.test.ts`).
- **Flush, non-wrapping data tables (`STYLE.md` §6):** Embed `<Table>` inside `<Card variation="outlined" padding="0" className="overflow-hidden">` with direct-child `<div className="overflow-x-auto">`, put `whitespace-nowrap` on every `<TableCell as="th">`, keep join/teacher codes in `inline-block whitespace-nowrap` bordered `<code>` pills, keep status badges side-by-side (`flex-nowrap`), and keep right-aligned table actions on a single `flex-nowrap` row with consistent `h-3.5 w-3.5` icons + compact `.vibe-icon-btn-sm.vibe-icon-btn-danger` for Delete (enforced by `tests/unit/style-consistency.test.ts`).
- **Reuse shared UI primitives** (`PageHeader`, `StatCard`, `ModalDialog`, `ConfirmDialog`, `EmptyState`, `StatusBadge`, `BandBadge`, `SkillBadge`, `CopyCodePill`, `AudienceSelector`, `VibeMediaPlayer`, `VibeZoomableImage`, `VibeDocumentViewer`) instead of inventing one-off wrappers or custom delete-confirm modals.

## UI Copy & Tone
- **Never expose technical specs, internal names, or limits in UI labels.** Do not put algorithm/library/engine names (`FSRS-7`, `PiperTTS`, `Zod`, `SQLite`, `MediaRecorder`), model filenames (`.onnx`), debug metrics (`S:x.xd`, `D:x.x`), file-size caps (`Max 30 MB per file`, `Tối đa 30 MB mỗi tệp`), or long file-extension lists in titles, subtitles, empty states, dropzones, or buttons.
- Keep user-facing copy calm and natural. Show numeric limits **only** inside Admin Console configuration inputs or inside an error message when an action is actually rejected.
- Keep English study content (IELTS passages, questions, vocabulary terms, grammar part-of-speech labels) in English.

## Localization (EN / VI)
- Put every new or edited learner-/teacher-facing label, unit (`mins`/`phút`, `skills`/`kỹ năng`, `items`/`câu`, `cards`/`thẻ`, `reviews`/`lượt ôn`), status badge, tooltip, and empty state in **both** `en` and `vi` in `src/lib/i18n/messages.ts`.
- Keep EN and VI keys in strict parity (`tests/unit/i18n.test.ts`).
- Preserve Admin Console custom sidebar labels via `resolveNavLabel()`.

## Admin-Configurable Settings
- Do not hardcode operational limits or global defaults (e.g. upload size limits, daily new-card caps, default pronunciation voice) when `SiteSetting` already stores them — read them dynamically via `getSiteSettings()`.

## Build, Database & Shell Conventions (Windows)
- Shell is PowerShell 5.1 (no `&&`/`||`). Prepend `$env:PATH = "C:\Program Files\nodejs;" + $env:PATH;` when running `node`/`npx` commands.
- Run `npx prisma generate` after `npx prisma migrate dev` so the custom client in `src/generated/prisma` updates.
- Stop any running `next start` daemon before running `prisma migrate` or `npx next build`.
- Keep `npm ci --legacy-peer-deps` in `Dockerfile`/CI and `COPY --from=build /app/src/lib ./src/lib` in `Dockerfile` so container seeding works.

## Versioning
- Automatically bump `version` in `package.json` and `package-lock.json` (both top-level and `packages[""]`) whenever making code changes (`next.config.ts` reads `pkg.version` for the footer marker):
  - **Minor changes** (bug fixes, UI refinements, small enhancements): bump by **`+0.0.1`** (`major.minor.(patch + 1)`).
  - **Major changes** (major features, architectural shifts, multi-area releases): bump by **`+0.5.0`** (add `5` to `minor` carrying `10` into `major`, and reset `patch` to `0`, e.g. `0.2.1` → `0.7.0`, `0.7.x` → `1.2.0`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
