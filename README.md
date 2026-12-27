# VibeLMS

Modern English-learning LMS and **4-skill computer-delivered IELTS test simulator** built with **Next.js 16 (App Router)**, **Amplify UI (`@aws-amplify/ui-react`)**, **Tailwind CSS v4**, **Prisma ORM v7**, and **SQLite (WAL)**.

## Quick Start

```bash
npm install --legacy-peer-deps
npx prisma generate
npx prisma migrate dev --name init
npm run db:seed
npm run dev
```

Open http://localhost:3000.

## Seeded Demo Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| Teacher | `teacher@vibelms.local` | `Teacher123!` |
| Student 1 | `minh@vibelms.local` | `Student123!` |
| Student 2 | `elena@vibelms.local` | `Student123!` |
| Admin | `admin@vibelms.local` | `Admin123!` |

Demo Classroom Join Code: **`IELTS7`**

## Scripts

- `npm run dev` — Start development server (Turbopack)
- `npm run build` — Production build
- `npm run start` — Serve production build
- `npm run typecheck` — TypeScript strict check
- `npm run lint` — ESLint
- `npm test` — Vitest unit tests (`tests/unit/`)
- `npm run db:reset` — Reset SQLite database and re-seed demo data

## Upgrading to PostgreSQL & S3/R2

- **Database:** Change `provider = "sqlite"` to `"postgresql"` in `prisma/schema.prisma`, update `DATABASE_URL`, swap `@prisma/adapter-better-sqlite3` for `@prisma/adapter-pg` in `src/lib/db.ts`, and run `prisma migrate deploy`. All JSON fields are already Zod-validated `String` columns for seamless parity.
- **Storage:** Implement `FileStorageProvider` (`src/lib/storage/types.ts`) backed by AWS S3 / Cloudflare R2 and export it from `src/lib/storage/local.ts`.
