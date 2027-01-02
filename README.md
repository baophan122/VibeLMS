# VibeLMS

Modern English-learning LMS and **4-skill computer-delivered IELTS simulator** built with **Next.js 16 (App Router / Turbopack)**, **Amplify UI (`@aws-amplify/ui-react`)**, **Tailwind CSS v4**, **Prisma ORM v7**, **SQLite (WAL)**, **FSRS-7** spaced repetition, **Kokoro-82M** local neural TTS, **Vidstack** media playback, and **Gotenberg + PDF.js** document previews.

## Quick Start

```bash
npm install --legacy-peer-deps
npx prisma generate
npx prisma migrate dev
npm run dev
```

Open http://localhost:3000 and complete the **First-Run Administrator Setup** wizard at `/setup` to create your initial Admin account (no hardcoded demo credentials are shipped in production).

For local development with sample data, you can optionally run `npm run db:seed`.

## Scripts

- `npm run dev` — Start development server (Turbopack)
- `npm run build` — Production build
- `npm run start` — Serve production build
- `npm run typecheck` — TypeScript strict check (`tsc --noEmit`)
- `npm run lint` — ESLint
- `npm test` — Vitest unit & integration test suite (`tests/unit/`)
- `npm run test:e2e` — Playwright end-to-end smoke checks (`tests/e2e/`)
- `npm run db:reset` — Reset local SQLite database and re-seed sample data

Playwright E2E (`npm run test:e2e`) runs desktop (`chromium`) and mobile (`mobile-chromium`, `390×844`) projects and supports:

- `PLAYWRIGHT_BASE_URL` — Target server URL (default `http://127.0.0.1:3000`)
- `PLAYWRIGHT_CHANNEL` — System browser channel (`chrome` or `msedge`) to run without downloading Playwright Chromium
- `PLAYWRIGHT_ADMIN_EMAIL` / `PLAYWRIGHT_ADMIN_PASSWORD` — Admin credentials for login or automatic initial `/setup` on a fresh database

## Key Integrations

- **Local & Google Drive Storage:** Files within the Admin Console local limit stay on local disk; large videos and documents (`> 30 MB`, up to `300 MB` by default) can offload automatically to designated personal Google Drive folders via Admin Console → **LMS Controls**.
- **Document Previews:** PDFs render via `pdfjs-dist`; `.docx`, `.pptx`, and `.xlsx` files convert and cache via the self-hosted `gotenberg` sidecar in `docker-compose.yml`.
- **Pronunciation Audio:** Local UK/US neural TTS powered by Kokoro-82M ONNX (baked into the Docker image).
- **Email Verification & Recovery:** Configure SMTP variables in `.env` (see `.env.example`) and customize EN/VI templates in Admin Console.

## Upgrading to PostgreSQL & S3/R2

- **Database:** Change `provider = "sqlite"` to `"postgresql"` in `prisma/schema.prisma`, update `DATABASE_URL`, swap `@prisma/adapter-better-sqlite3` for `@prisma/adapter-pg` in `src/lib/db.ts`, and run `prisma migrate deploy`.
- **Storage:** Implement `FileStorageProvider` (`src/lib/storage/types.ts`) backed by AWS S3 / Cloudflare R2 and export it from `src/lib/storage/local.ts`.
