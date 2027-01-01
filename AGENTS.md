# VibeLMS Workspace Guidelines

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
