# VibeLMS UI & Style System (`STYLE.md`)

This document is the **single source of truth** for visual consistency across VibeLMS. Every page, modal, card, form, toolbar, table, and interactive control MUST follow these tokens, sizing tiers, shared primitives, and banned anti-pattern rules.

---

## 1. Design Tokens, Brand Colors & Dark Mode

Always use semantic tokens defined in `src/app/globals.css` rather than raw hex colors (`#1D4E89`, `#0E7490`) or raw `slate-*` / `bg-white` classes so **Light Mode**, **Dark Mode** (`[data-amplify-color-mode="dark"]`), and **Admin Console custom brand themes** work automatically with WCAG AA contrast.

| Role | Tailwind Class / CSS Utility | Usage |
| :--- | :--- | :--- |
| Page canvas | `bg-vibe-canvas` | App shell background, nested recessed panels |
| Card / modal surface | `bg-vibe-surface`, `.vibe-card`, Amplify `<Card variation="outlined">` | Primary content containers, modals, headers |
| Subtle hover / muted fill | `bg-vibe-muted` | Hover backgrounds, progress tracks, subtle chips |
| Primary text | `text-vibe-ink` | Headings, card titles, active values |
| Secondary text | `text-vibe-sub` | Descriptions, metadata, inactive tabs/controls |
| Muted / helper text | `text-vibe-dim` | Timestamps, byte sizes, keyboard hints, placeholders |
| Standard border | `border-vibe-border` | Card edges, dividers, table rules |
| Strong border | `border-vibe-border-strong` | Inputs, selects, interactive control outlines |
| Brand fill (solid) | `.vibe-brand-bg`, `bg-vibe-primary`, `border-vibe-primary` | Solid brand buttons, active pills, solid brand accents |
| Brand text (dark-safe) | `text-vibe-brand`, `.vibe-link` | Text links, icons, and labels in brand primary (auto-lightened in dark mode) |
| Focus ring (dark-safe) | `--vibe-focus-ring`, `focus-visible:ring-vibe-brand`, `border-vibe-brand` | `:focus-visible` outlines and `.vibe-input:focus`/`.vibe-select:focus`/`.vibe-textarea:focus` rings (light navy in Light Mode, auto-lightened `--vibe-primary-text` in Dark Mode; Guard #24) |
| Brand soft tint | `.vibe-nav-active`, `var(--vibe-primary-soft)` | Active sidebar items, selected mode cards, unread tint |
| Secondary accent | `bg-vibe-teal`, `text-vibe-secondary` | Eyebrows, IELTS Practice accents, secondary callouts (`text-vibe-secondary` auto-lightens in dark mode) |
| Native progress bar | `.vibe-progress` (with `--progress-bar-fill`) | Semantic native `<progress>` bar with RTL and `prefers-reduced-motion` support |
| List virtualization | `.vibe-cv-item` | Long card/row feeds (`content-visibility: auto; contain-intrinsic-size: auto 120px`) |
| Route skeleton shimmer | `.vibe-skeleton` | Loading placeholders with `prefers-reduced-motion` fallback |
| Annotation categories | `.vibe-annot-*`, `.vibe-annot-active` | Dark-safe WCAG AA inline grading & writing/speaking annotation highlights and chips |
| Border radius | `var(--vibe-radius, 0.875rem)` | Cards & modals; buttons and inputs ALWAYS use `0.5rem` (`rounded-lg`) |

### Dark-Mode & White-Surface Rules
1. **No bare brand hexes or undefined CSS tokens:** Never write `text-[#1D4E89]`, `bg-[#1D4E89]`, `border-[#1D4E89]`, `text-[#0E7490]`, etc. Use `text-vibe-brand`, `.vibe-link`, `text-vibe-secondary`, `.vibe-brand-bg`, `bg-vibe-primary`, `border-vibe-primary`, or `var(--vibe-primary, #1D4E89)` / `var(--vibe-secondary, #0E7490)` for inline `style={{}}` props (e.g., `StatCard accentColor`). Every `var(--vibe-*)` referenced in `globals.css` must be defined in `globals.css` or `buildThemeStyleCss()` (Guard #11).
2. **Paired semantic tints (Guard #14):** Every custom tinted surface, badge, or callout (`emerald`, `amber`, `red`, `rose`, `blue`, `purple`, `orange`) MUST include paired `dark:bg-*`, `dark:border-*`, `dark:text-*`, and (if interactive) `dark:hover:bg-*` classes with WCAG AA contrast.
3. **Dark-safe focus rings & dark input focus cascade (Guards #24–#25):** Always rely on `--vibe-focus-ring` (built into global `:focus-visible` and `.vibe-input:focus`) or `focus-visible:ring-vibe-brand` / `border-vibe-brand` — never write `focus-visible:ring-vibe-primary`, which fails dark-mode contrast (`2.11:1`). In `src/app/globals.css`, never let `[data-amplify-color-mode="dark"] .vibe-{input,select,textarea}` shadow `.vibe-{input,select,textarea}:focus` `border-color` (place dark base rules before `:focus` or declare an explicit `[data-amplify-color-mode="dark"] .vibe-{input,select,textarea}:focus` rule setting `border-color: var(--vibe-focus-ring, ...)` after the dark base rule; Guard #25).
4. **No un-paired `bg-white` or `slate-*`:** Replace `bg-white`, `border-slate-200`, `text-slate-600`, `hover:bg-slate-100` with `bg-vibe-surface`, `border-vibe-border-strong` (or `border-vibe-border`), `text-vibe-sub`, `hover:bg-vibe-muted`.
5. **Intentional `bg-white` exceptions (allowed only here):** Print/PDF stylesheets (`@media print`), PDF canvas pages, QR code containers, transparent brand logo/favicon thumbnails, IELTS chart/diagram `<img>` frames, and rendered email-template HTML previews.

---

## 2. Typography Scale & Font Consistency (Strict)

- **UI, Prose & Mixed Word+Number Metadata:** Always use `var(--font-sans)` (`Be Vietnam Pro`). Do not mix serif fonts into UI or IELTS passages (`.prose-reading` uses `--font-sans` with `line-height: 1.78`). Whenever localized words appear alongside digits (e.g., `~30 phút`, `1 lượt làm`, `Gần nhất 7.5`, `12 thẻ`, `3 học viên`, `Câu 1 / 10`), use **`font-tabular`** (in `Be Vietnam Pro`) — **NEVER** wrap localized words (`t.*`) inside `font-mono` (enforced by `tests/unit/style-consistency.test.ts`).
- **Monospace (`font-mono font-tabular`) — Bare Technical Tokens Only:** Reserve `font-mono` strictly for standalone numeric/technical values without localized prose: join/invite/teacher codes (`ENG-LYB2`), standalone band scores (`7.5`), bare counts/ratios/percentages (`12/40`, `85%`), digital timers & media timestamps (`01:24`, `29:45`), bare file sizes (`35.9 MB`), IPA strings (`/mɪt/`), error digests, version badges, and raw structured import `<textarea>` fields. Never wrap localized date formatting (`formatDateShort`, `formatDateTime`, `toLocale*String`) inside `font-mono` (Guard #12). `StatCard` uses smart numeric auto-detection (`STAT_NUMERIC_VALUE_RE` + optional `monoValue?: boolean`) so textual KPI values render in `Be Vietnam Pro` while numeric KPIs stay tabular monospace (Guard #12). If a pill pairs a localized label with a number (e.g., `Gần nhất 7.5`), keep the outer pill in `font-tabular` (`Be Vietnam Pro`) and apply `font-mono` only to the inner numeric `<span>`.
- **Brand Logo (`BrandMark`):** Standard logo tile tiers are `sm` = `40px` (`h-10 w-10 rounded-xl`), `md` = `48px` (`h-12 w-12 rounded-xl`, sidebar/preview), and `lg` = `56px` (`h-14 w-14 rounded-2xl`, auth screens), using `object-contain` without excess inner padding so wide wordmarks stay crisp and legible.
- **Hierarchy:**
  - Page title: `<PageHeader>` (`text-xl font-extrabold tracking-tight text-vibe-ink sm:text-2xl`) with uppercase eyebrow (`text-[11px] sm:text-xs font-bold uppercase tracking-wider text-vibe-secondary`).
  - Section heading: Amplify `<Heading level={4} className="font-bold">` or `text-base font-extrabold text-vibe-ink`.
  - Card title: Amplify `<Heading level={5} className="font-bold">` or `text-base font-extrabold leading-snug text-vibe-ink`.
  - Completion / modal hero heading: Amplify `<Heading level={4} className="font-bold">` consistently across all summary/completion states.
  - Body / descriptions: `text-sm text-vibe-sub` (or `text-xs text-vibe-sub` inside dense cards).

---

## 3. Unified Button, Icon-Button, Pill & Segmented-Control System (Strict)

All interactive buttons, button-styled `<Link>` / `<a>` / `<label>` elements, icon buttons, filter pills, and segmented toggles MUST use the standardized primitives in `src/app/globals.css`.

### 3.1 Button Size Tiers (Desktop `>= 640px`)

| Tier | Height | Padding | Font | Icon Size | Classes / Props | Where to Use |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`sm`** (Compact) | `2.125rem` (`34px`) | `0.375rem 0.75rem` | `0.75rem` (`12px`) `font-semibold` | `h-3.5 w-3.5` | `<Button size="small">`, `.vibe-btn-{primary\|secondary\|danger\|ghost}.vibe-btn-sm`, `.vibe-icon-btn.vibe-icon-btn-sm` | Card footers, table rows, inline toolbars, top header utilities, compact banners |
| **`md`** (Default) | `2.5rem` (`40px`) | `0.5rem 1rem` | `0.875rem` (`14px`) `font-semibold` | `h-4 w-4` | `<Button>`, `.vibe-btn-{primary\|secondary\|danger\|ghost}`, `.vibe-icon-btn` | `PageHeader` actions, modal footers (Submit/Cancel), form submissions |
| **`lg`** (Hero / CTA) | `2.75rem` (`44px`) | `0.625rem 1.25rem` | `0.9375rem` (`15px`) `font-semibold` | `h-4 w-4` | `<Button size="large">`, `.vibe-btn-{primary\|secondary}.vibe-btn-lg` | Exam/Practice start CTAs, landing hero CTAs |

### 3.2 Button Variants
- **Primary:** `.vibe-btn-primary` or `<Button variation="primary">` — main action in a section/modal.
- **Secondary:** `.vibe-btn-secondary` or `<Button>` (default) — standard outlined action.
- **Danger:** `.vibe-btn-danger` or `<Button variation="destructive">` — destructive text+icon actions (dark mode handled automatically).
- **Ghost:** `.vibe-btn-ghost` — borderless subtle action (e.g., header text links, low-emphasis toolbar actions) with exact 3-tier height parity.

### 3.3 Square Icon Buttons
- Standard (`40px × 40px`): `.vibe-icon-btn`
- Compact (`34px × 34px` desktop, `40px × 40px` mobile): `.vibe-icon-btn.vibe-icon-btn-sm`
- Solid primary modifier (play/confirm primary icon triggers): add `.vibe-icon-btn-primary` — **never** combine `.vibe-icon-btn` with `.vibe-brand-bg` or `bg-vibe-primary` (the base `.vibe-icon-btn:hover` cascade overrides `.vibe-brand-bg` in Light Mode; Guard #24)
- Destructive modifier (delete/reset): add `.vibe-icon-btn-danger`
- Borderless/ghost modifier (modal close, inline dismiss, compact media/annotation icons): add `.vibe-icon-btn-ghost`
- **Accessibility rule:** Every icon-only button MUST have BOTH `aria-label` AND `title`.

### 3.4 Filter Pills, Segmented Controls & Interactive ARIA Contracts
- **Filter Pills** (status, skill, tag, or category filters):
  - Use `.vibe-pill` (inactive) and `.vibe-pill.vibe-pill-active` (active).
  - Height matches `sm` (`2.125rem` desktop, auto-expands to `2.5rem` on `< 640px`).
  - **ARIA contract (Guard #23):** Every stateful toggle/filter `<button>` referencing `vibe-pill-active` or `vibe-annot-active` MUST declare `aria-pressed` (or `role="tab"` + `aria-selected`).
- **Segmented Controls / Inline Tab Bars** (view switchers like Calendar/List, Upcoming/Past, Locale EN/VI, study modes, builder tabs):
  - Container: `.vibe-segmented` (outer height `2.125rem` matching `sm` controls) or `.vibe-segmented.vibe-segmented-md` (outer height `2.5rem` when placed next to `md` buttons such as in `PageHeader` or top-level Admin tabs).
  - Items: `.vibe-segmented-btn` (inactive) and `.vibe-segmented-btn.vibe-segmented-btn-active` (active).
  - **ARIA & keyboard contract (Guards #17 & #20):** Every `.vibe-segmented-btn` `<button>` MUST declare `aria-pressed` (toggle group) OR `role="tab"` + `aria-selected` + roving `tabIndex` inside a `role="tablist"` container wired to `handleTabListKeyDown()` from `src/lib/ui/tablist.ts`.
- **Custom Sliders (Guard #17):** Every `role="slider"` element MUST declare `tabIndex` and `onKeyDown` (arrow/Home/End keyboard control).
- **Inline Text Links:** Use `.vibe-link` for standalone inline text links (auth footers, "Mark all read", inline navigation).

### 3.5 Mandatory Button & Row Parity Rules
1. **Same-Context Parity:** Every button, link-button, upload `<label>`, segmented toggle, and icon button in the **same action row, card footer, modal footer, or toolbar** MUST share the exact same size tier (`sm` with `sm`, `md` with `md`, `lg` with `lg`).
2. **One System Per Row:** When an action row mixes `<Link>`, `<a>`, or `<label>` (file upload) with `<button>`, use `.vibe-btn-*` across the entire row rather than mixing Amplify `<Button>` with raw `<a>`/`<label>` controls.
3. **Zero Size Overrides:** NEVER stack `px-*`, `py-*`, `h-*`, `min-h-*`, `text-xs`, `text-sm`, `!px-*`, or `!bg-*` size/chrome overrides onto `.vibe-btn-*` or `.vibe-icon-btn*`. Choose `.vibe-btn-sm`, default (`md`), or `.vibe-btn-lg` instead.
4. **No Hand-Rolled Icon Buttons:** NEVER write `inline-flex h-7 w-7`, `h-8 w-8`, `h-9 w-9`, or `h-10 w-10` on `<button>` elements. Use `.vibe-icon-btn` (+ `-sm` / `-danger` / `-ghost`).
5. **Icon Sizing Parity:** Use `h-3.5 w-3.5` inside `sm` buttons/icon-buttons, and `h-4 w-4` inside `md`/`lg` buttons/icon-buttons.
6. **CSS Specificity Guard (`globals.css`):** Base `.amplify-button` overrides MUST remain wrapped in `:where(...)` so `.amplify-button--small` and `.amplify-button--large` are never shadowed.

---

## 4. Form Controls (Amplify Fields + Native `.vibe-*` Controls)

1. **Labeled Forms & Modals:** Prefer Amplify `<TextField>`, `<PasswordField>`, `<SelectField>`, `<TextAreaField>`, and `<SwitchField>` so labels, descriptions, and focus states stay uniform.
2. **Native Controls (Search Bars, Filter Toolbars, Inline Editors):** Whenever using native `<input>`, `<select>`, or `<textarea>`, ALWAYS use the shared CSS classes in `src/app/globals.css`:
   - Default (`md`, `2.5rem` height): `.vibe-input`, `.vibe-select`, `.vibe-textarea`
   - Compact toolbar (`sm`, `2.125rem` desktop / `2.5rem` mobile): `.vibe-input.vibe-input-sm`, `.vibe-select.vibe-select-sm`
   - Never hand-roll custom border/background/radius/height strings on native controls.
3. **Search Input With Leading Icon:** Wrap in `<div className="relative min-w-0">`, position the icon with `pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-vibe-dim`, and add `pl-9` to `.vibe-input` (or `.vibe-input vibe-input-sm`).
4. **Grid Safety:** Wrap form fields inside grid/flex columns with `min-w-0` so long values/selects never cause horizontal overflow.
5. **2-Column Form Alignment:** Add `items-end` to multi-column form rows whenever fields have differing label lengths or `descriptiveText` hints.
6. **Explicit Form Button Types (Guard #23):** Every `<button>` inside a `<form>` MUST declare an explicit `type` (`type="submit"` or `type="button"`).
7. **Accessible Labeling & Images (Guard #21):** Every `<label>` MUST declare `htmlFor` (paired with a matching `id`, e.g. via `useId()`) or wrap a single form control — never render unassociated `<label>` tags. Placeholder-only native `<input>` / `<select>` / `<textarea>` controls MUST declare an explicit `aria-label`. Every JSX `<img>` MUST declare `alt` and `decoding="async"`.
8. **IME-Safe Enter Handling (Guard #16):** Every plain `Enter` `onKeyDown` handler on `<input>` / `<textarea>` MUST guard `if (e.nativeEvent.isComposing || e.keyCode === 229) return;` so Vietnamese Telex/VNI composition is never interrupted.
9. **Mobile Virtual Keyboard Hints:** Set `inputMode`, `enterKeyHint`, and `autoComplete` on forms and numeric/email/search inputs.

---

## 5. Shared Primitives (Always Reuse, Never Duplicate)

Before building new UI chrome, reuse existing shared primitives — never hand-roll duplicate modals, delete confirmations, or empty states:

| Need | Shared Component |
| :--- | :--- |
| Page title + eyebrow + subtitle + actions | `PageHeader` (`src/components/ui`) |
| Brand logo tile (`sm`/`md`/`lg`) | `BrandMark` (`src/components/ui/BrandMark`) |
| User avatar photo + initials fallback (`xs`–`2xl`) | `UserAvatar` (`src/components/ui/UserAvatar`) — never hand-roll initials `<div>`s |
| KPI metric tile (smart numeric `font-mono`) | `StatCard` (`src/components/ui`) |
| Dialog / overlay form | `ModalDialog` (`src/components/ui`) |
| Custom drawer / lightbox / floating popover stack | `pushOverlayLayer`, `popOverlayLayer`, `isTopOverlayLayer` (`src/components/ui`) — mandatory so `Escape` and body scroll-lock nest cleanly |
| `role="tablist"` keyboard navigation | `handleTabListKeyDown`, `computeNextTabIndex` (`src/lib/ui/tablist`) |
| Destructive confirmation dialog | `ConfirmDialog` (`src/components/ui`) — NEVER hand-roll delete confirm modals |
| Empty list / zero state / disabled section | `EmptyState` (`src/components/ui`) |
| Native progress bar, list virtualization & skeletons | `<progress className="vibe-progress">`, `.vibe-cv-item`, `.vibe-skeleton` (`src/app/globals.css`) |
| Status pill | `StatusBadge` (`src/components/ui`) or Amplify `<Badge size="small">` |
| IELTS band pill | `BandBadge` (`src/components/ui`) |
| Skill pill | `SkillBadge` (`src/components/ui`) |
| Copyable join/invite code pill | `CopyCodePill` (`src/components/ui`) |
| Audience picker (All / Classroom / 1-on-1 / Student / Private) | `AudienceSelector` (`src/components/ui/AudienceSelector`) |
| Audio / Video playback (with captions) | `VibeMediaPlayer` (`src/components/media/VibeMediaPlayer`) |
| Zoomable image lightbox | `VibeZoomableImage` (`src/components/media/VibeImageLightbox`) |
| PDF / Office / Text viewer | `VibeDocumentViewer` (`src/components/media/VibeDocumentViewer`) |
| Audio / Video synced transcript + subtitle upload | `SyncedTranscriptPanel` (`src/components/media/SyncedTranscriptPanel`) |
| Sentence-by-sentence listening dictation | `DictationStudioClient` (`src/components/media/DictationStudioClient`) |

---

## 6. Layout, Cards, Modal Footers & Tables

- **Page vertical rhythm:** Root page containers use `space-y-6` between major sections; internal card/modal content uses `space-y-4`.
- **Standard Card Padding:**
  - Filter toolbars: `<Card variation="outlined" padding="0.875rem">`
  - Grid / list cards: `padding="1.25rem"`
  - Detail / form / settings cards: `padding="1.5rem"` (standalone auth cards: `padding="1.75rem"`)
- **Card Footers:** `mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-3` with uniform `sm` tier actions.
- **Modal Footers:**
  - Standard modals & `ConfirmDialog`: `mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4` with uniform **`md` tier** buttons (Cancel + Primary/Destructive).
  - Split utility footers (left secondary + right actions): `justify-between`, keeping **every** button in the footer on the same tier (never mix `size="small"` and default `md` in one footer).
- **Tables & Badges (Strict):**
  - Always use Amplify `<Table>` (`TableHead`, `TableBody`, `TableRow`, `TableCell`) inside `<Card variation="outlined" padding="0" className="overflow-hidden">` with `<div className="overflow-x-auto">` as a direct child of the `<Card>` (place any card header/search bar in a `border-b border-vibe-border px-4 py-3` sibling block above the table). `globals.css` strips outer cell borders on `.amplify-card > .overflow-x-auto > .amplify-table` so sharp table corners never clip past the rounded `<Card>`.
  - Every `<TableCell as="th">` MUST include `whitespace-nowrap` (enforced by `tests/unit/style-consistency.test.ts`).
  - **Code pills in tables:** Render join/invite/teacher codes as `<code className="inline-block whitespace-nowrap rounded-md border border-vibe-border bg-vibe-canvas px-2 py-0.5 font-mono font-tabular text-xs font-bold tracking-wide text-vibe-ink">` — never an inline `<span>` that wraps mid-code at a hyphen.
  - **Status & numeric columns:** Put `whitespace-nowrap` on status cells with `flex flex-nowrap items-center gap-1.5` and `shrink-0 whitespace-nowrap` on every `<Badge size="small">`, `StatusBadge`, `BandBadge`, or `SkillBadge` so status pills stay side-by-side instead of stacking vertically. Center compact numeric count columns (`whitespace-nowrap text-center font-mono font-tabular` on both `<th>` and `<td>`).
  - **Action columns:** Right-align `<th>` (`whitespace-nowrap text-right`) and keep row actions on a single horizontal line (`flex flex-nowrap items-center justify-end gap-1.5`) using uniform `sm` controls. Give every sibling text button a `h-3.5 w-3.5` icon (never leave one action bare next to icon buttons) and use `.vibe-icon-btn.vibe-icon-btn-sm.vibe-icon-btn-danger` (with `aria-label` + `title`) for row Delete.
  - **Entity title cells:** Keep a clean 2-line hierarchy (title on line 1; subtitle + inline compact tag/badge on line 2) rather than wrapping a badge onto a middle line.

---

## 7. Mobile Responsiveness & Touch Targets (`< 640px`)

- **Minimum 40px Tap Targets & Mobile Specificity Guard (Guard #19):** Below `640px`, `.vibe-btn-*`, `.vibe-btn-sm`, `.vibe-icon-btn-sm`, `.vibe-pill`, `.vibe-input-sm`, `.vibe-select-sm`, and `.vibe-segmented` automatically expand to `min-height: 2.5rem` (`40px`). Inside `@media (max-width: 639px)` in `src/app/globals.css`, always keep compound selectors (`.amplify-button.amplify-button--small`, `.vibe-segmented-md .vibe-segmented-btn`) so `(0,2,0)` desktop rules never shadow mobile `40px` tap targets. Avoid hardcoded `h-6`, `h-7`, `h-8`, or `min-h-[30px]` interactive buttons on mobile.
- **Action Row Wrapping:** Keep button/toolbar rows `flex-wrap items-center gap-2` so narrow screens wrap cleanly without clipping.
- **Overflow Prevention:** Put `min-w-0` on flex/grid children holding inputs, selects, or truncated text; put `overflow-x-auto` on tables and horizontal tab strips.

---

## 8. Banned Anti-Patterns (Quick Reference)

| Banned Pattern | Required Replacement |
| :--- | :--- |
| `className="vibe-btn-primary px-4 py-2 text-sm"` or `vibe-btn-secondary h-8 text-xs` | `vibe-btn-primary` (`md`), `vibe-btn-primary vibe-btn-sm` (`sm`), or `vibe-btn-primary vibe-btn-lg` (`lg`) |
| `className="vibe-btn-secondary !px-2.5"` (icon-only trigger) | `vibe-icon-btn` or `vibe-icon-btn vibe-icon-btn-sm` |
| `<button className="inline-flex h-8 w-8 items-center justify-center rounded-lg border ...">` | `vibe-icon-btn vibe-icon-btn-sm` (+ `vibe-icon-btn-danger` or `vibe-icon-btn-ghost`) |
| Raw red button `border-red-200 bg-red-50 text-red-700 hover:bg-red-100` | `vibe-btn-danger` / `vibe-btn-danger vibe-btn-sm` / `vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger` |
| Mixing `<Button size="small">` + `<a className="rounded-lg px-3 py-1.5 ...">` in one row | Use `.vibe-btn-* .vibe-btn-sm` across the whole row |
| Hand-rolled native `<input className="rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 ...">` | `vibe-input` (or `vibe-input vibe-input-sm` in compact toolbars) / `vibe-select` / `vibe-textarea` |
| Hand-rolled filter chips or tab bars with ad-hoc heights/radii | `.vibe-pill` / `.vibe-pill-active` or `.vibe-segmented` (`-md`) + `.vibe-segmented-btn` (`-active`) |
| Bare hex brand colors `text-[#1D4E89]`, `bg-[#1D4E89]`, `text-[#0E7490]` | `text-vibe-brand`, `.vibe-link`, `.vibe-brand-bg`, `bg-vibe-primary`, `text-vibe-secondary` |
| `bg-white` / `border-slate-200` / `text-slate-600` without `dark:` | `bg-vibe-surface` / `border-vibe-border-strong` / `text-vibe-sub` / `hover:bg-vibe-muted` |
| Hand-rolled delete confirmation `<ModalDialog>` or inline zero-state box | `<ConfirmDialog>` and `<EmptyState>` |
| Icon-only `<button aria-label="...">` missing `title` | Always provide both `aria-label` AND `title` |
| `<Table>` inside `<Card padding="0">` without `overflow-hidden`, or `<TableCell as="th">` without `whitespace-nowrap` | `<Card variation="outlined" padding="0" className="overflow-hidden">` + direct `<div className="overflow-x-auto"><Table>` + `whitespace-nowrap` on every `th` |
| Wrapping table action rows (`flex-wrap`), bare text action beside icon actions, or inline `<span>` join codes that break mid-code | `flex-nowrap justify-end gap-1.5` with consistent `h-3.5 w-3.5` icons + `.vibe-icon-btn-sm.vibe-icon-btn-danger` for Delete, and `inline-block whitespace-nowrap` bordered `<code>` pills |
| Wrapping localized prose words (`~30 phút`, `1 lượt làm`, `Gần nhất 7.5`, `12 thẻ`) in `font-mono` | Use `font-tabular` (`Be Vietnam Pro`) on mixed word+number containers; reserve `font-mono` strictly for bare numeric/code/timestamp tokens (enforced by `tests/unit/style-consistency.test.ts`) |
| Repeating identical metadata on a card header (e.g. `1 kỹ năng` in both a left pill and right meta) or repeating the title verbatim as the subtitle | Keep card headers single-source (e.g. duration on the right, skills in chips below) and hide descriptions that duplicate the title |
| Combining `.vibe-icon-btn` with `.vibe-brand-bg` / `bg-vibe-primary` or using `focus-visible:ring-vibe-primary` | Use `.vibe-icon-btn-primary` for solid brand icon buttons and `--vibe-focus-ring` / `focus-visible:ring-vibe-brand` for focus indicators (Guard #24) |
| Unassociated `<label>` tags, placeholder-only native inputs without `aria-label`, or `<img>` missing `alt` / `decoding="async"` | Pair `<label htmlFor>` with matching `id` (or wrap 1 control), add `aria-label` on native controls, and add `alt` + `decoding="async"` on `<img>` (Guard #21) |
| `<button>` inside `<form>` without `type=`, or stateful `.vibe-pill-active` / `.vibe-annot-active` without `aria-pressed` | Declare explicit `type="button"`/`type="submit"` and `aria-pressed` (or `role="tab"` + `aria-selected`) (Guard #23) |
| Plain `Enter` `onKeyDown` without IME check, or `role="tablist"` without `onKeyDown` | Guard `e.nativeEvent.isComposing \|\| e.keyCode === 229` (Guard #16) and wire `handleTabListKeyDown()` on every `role="tablist"` (Guard #20) |
| Custom `Escape` / scroll-lock listeners bypassing overlay stacking | Register every custom drawer, lightbox, or floating popover via `pushOverlayLayer` / `isTopOverlayLayer` (`src/components/ui`) |
| Hand-rolled initials `<div>` avatars or `<div className="h-2 rounded-full">` progress bars | Use `<UserAvatar>` (`src/components/ui/UserAvatar`) and `<progress className="vibe-progress">` |

---

## 9. Copy, Localization & Route Metadata Guardrails

- Follow `AGENTS.md`: calm, natural EN + VI copy in `src/lib/i18n/messages.ts` with strict key parity (enforced by 7 automated guards in `tests/unit/i18n.test.ts`).
- Never expose engine/library/model names, raw file-extension lists, debug metrics, or non-admin numeric caps in titles, buttons, badges, dropzones, or subtitles.
- Every user-facing App Router route MUST export localized `generateMetadata` (respecting `resolveNavLabel()` for custom sidebar labels, and strictly RBAC-gated via `getCurrentUser()` + resource visibility checks on detail routes so unauthorized users never receive leaked entity titles).

---

## 10. Pre-Merge UI Consistency Checklist

Automated enforcement suites: `tests/unit/style-consistency.test.ts` (Guards #1–#21, #23–#25), `tests/unit/security-and-domain-hardening.test.ts` (Guard #22 API JSON/FormData body safety), `tests/unit/i18n.test.ts` (7 i18n/copy guards), and `tests/unit/tablist.test.ts`.

Before finishing any UI change or new component, verify:
- [ ] All buttons, links, upload labels, segmented controls, and icon buttons in the same row use the **same size tier** (`sm`, `md`, or `lg`) and never mix mismatched systems.
- [ ] Zero size/padding/font overrides (`px-*`, `py-*`, `h-*`, `min-h-*`, `text-xs`, `text-sm`, `!px-*`) are stacked onto `.vibe-btn-*` or `.vibe-icon-btn*` (single-line or multiline).
- [ ] Zero hand-rolled `h-7 w-7` / `h-8 w-8` / `h-9 w-9` icon buttons; every icon-only button uses `.vibe-icon-btn*` (`-sm`, `-primary`, `-danger`, `-ghost`), never combines `.vibe-icon-btn` with `.vibe-brand-bg`, and has both `aria-label` and `title`.
- [ ] All native `<input>`, `<select>`, `<textarea>` controls use `.vibe-input`, `.vibe-select`, `.vibe-textarea` (+ `-sm` in toolbars) with `min-w-0` wrappers, `items-end` on asymmetric 2-column rows, associated `<label htmlFor>` or `aria-label`, and IME-safe `Enter` handlers (`isComposing || keyCode === 229`).
- [ ] All `<button>`s inside `<form>` declare explicit `type=`, all stateful `.vibe-pill` / `.vibe-annot-*` / `.vibe-segmented-btn` controls declare `aria-pressed` (or `role="tab"` + `aria-selected`), every `role="tablist"` wires `handleTabListKeyDown()`, and every `role="slider"` declares `tabIndex` + `onKeyDown`.
- [ ] Delete confirmations reuse `<ConfirmDialog>`, dialogs reuse `<ModalDialog>`, custom overlays use `pushOverlayLayer`/`isTopOverlayLayer`, avatars reuse `<UserAvatar>`, logos reuse `<BrandMark>`, progress bars use `<progress className="vibe-progress">`, and empty states reuse `<EmptyState>`.
- [ ] Every JSX `<img>` declares `alt` and `decoding="async"`.
- [ ] Zero bare `#1D4E89`/`#0E7490` hexes, undefined `var(--vibe-*)` refs, `focus-visible:ring-vibe-primary`, or un-paired `bg-white`/`slate-*`/`text-(emerald|amber|red|rose|blue|purple|orange)-(600|700|800)` dark-mode leaks; both Light and Dark modes pass WCAG AA contrast with `--vibe-focus-ring`.
- [ ] Numeric scores, timers, counts, and timestamps use `font-tabular`, and `font-mono` is strictly reserved for bare numbers, codes, timestamps, IPA, or file sizes — never wrapping localized `t.*` prose words or `formatDate*`/`toLocale*` calls (`StatCard` auto-detects numeric values).
- [ ] Card-embedded `<Table>`s sit inside `<Card variation="outlined" padding="0" className="overflow-hidden">` with direct-child `<div className="overflow-x-auto">`, `whitespace-nowrap` on every `<TableCell as="th">`, single-line bordered `<code>` pills, side-by-side status badges (`flex-nowrap`), and single-row right-aligned actions (`flex-nowrap justify-end`) with consistent icons.
- [ ] Mobile viewport (`< 640px`) wraps cleanly without horizontal overflow and keeps interactive tap targets `>= 40px` (preserving compound selectors in `@media (max-width: 639px)`).
- [ ] All user-facing labels exist in both `en` and `vi` in `src/lib/i18n/messages.ts` with zero technical jargon, and every new App Router page exports localized (RBAC-gated) `generateMetadata`.
