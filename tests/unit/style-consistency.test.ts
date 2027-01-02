import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildThemeStyleCss, DEFAULT_SITE_SETTINGS } from "@/lib/settings/defaults";

const ROOT = process.cwd();

function collectTsxFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectTsxFiles(full, out);
    } else if (entry.name.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function getAllUiTsxFiles(): string[] {
  return [
    ...collectTsxFiles(path.join(ROOT, "src/components")),
    ...collectTsxFiles(path.join(ROOT, "src/app")),
  ].sort();
}

/** Replaces JSX `{/* ... *\/}` comments with same-length whitespace/newlines to preserve line numbers. */
function stripJsxComments(src: string): string {
  return src.replace(/\{\/\*[\s\S]*?\*\/\}/g, (m) => m.replace(/[^\r\n]/g, " "));
}

/** Extract JSX opening tags for the given tag names (or all JSX tags when omitted), handling multiline props and `=>` arrows. */
function extractOpeningTags(
  src: string,
  tagNames?: readonly string[],
): Array<{ line: number; tag: string; raw: string; startIdx: number; endIdx: number }> {
  const results: Array<{ line: number; tag: string; raw: string; startIdx: number; endIdx: number }> = [];
  const tagPattern = tagNames
    ? new RegExp(`<(${tagNames.join("|")})(?=[\\s>/])`, "g")
    : /<([A-Za-z][A-Za-z0-9.]*)(?=[\s>/])/g;
  let match: RegExpExecArray | null;

  while ((match = tagPattern.exec(src)) !== null) {
    const startIdx = match.index;
    const tag = match[1];
    // Skip TypeScript generic type arguments such as `useState<Foo>` or `Array<Bar>`
    if (startIdx > 0 && /[A-Za-z0-9_$]/.test(src[startIdx - 1])) {
      continue;
    }

    let depth = 0;
    let quote: string | null = null;
    let endIdx = -1;
    let hasTopLevelGenericPunct = false;

    for (let i = startIdx + tag.length + 1; i < src.length; i++) {
      const ch = src[i];
      if (quote) {
        if (ch === "\\") {
          i++;
          continue;
        }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'" || ch === "`") {
          quote = ch;
        } else if (ch === "{") {
          depth++;
        } else if (ch === "}") {
          depth = Math.max(0, depth - 1);
        } else if (depth === 0 && /[,;)\]&|+?*!%<]/.test(ch)) {
          hasTopLevelGenericPunct = true;
        } else if (ch === ">" && depth === 0) {
          endIdx = i;
          break;
        }
      }
    }

    if (endIdx !== -1 && !hasTopLevelGenericPunct) {
      const line = src.slice(0, startIdx).split(/\r?\n/).length;
      results.push({ line, tag, raw: src.slice(startIdx, endIdx + 1), startIdx, endIdx });
    }
  }

  return results;
}

/**
 * Extracts the raw value of a top-level JSX prop from an opening tag string without
 * matching attributes inside nested JSX expressions (e.g. `icon={<Icon className="..." />}`).
 */
function extractTopLevelProp(tagRaw: string, propName: string): { kind: "string" | "expr" | "bool"; value: string } | null {
  const tagNameMatch = /^<[A-Za-z][A-Za-z0-9.]*/.exec(tagRaw);
  if (!tagNameMatch) return null;

  let i = tagNameMatch[0].length;
  const end = tagRaw.endsWith("/>") ? tagRaw.length - 2 : tagRaw.length - 1;

  while (i < end) {
    while (i < end && /\s/.test(tagRaw[i])) i++;
    if (i >= end) break;

    // Skip JSX spread attribute `{...props}`
    if (tagRaw[i] === "{") {
      let depth = 1;
      let quote: string | null = null;
      i++;
      while (i < end && depth > 0) {
        const ch = tagRaw[i];
        if (quote) {
          if (ch === "\\") {
            i += 2;
            continue;
          }
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'" || ch === "`") {
          quote = ch;
        } else if (ch === "{") {
          depth++;
        } else if (ch === "}") {
          depth--;
        }
        i++;
      }
      continue;
    }

    const nameStart = i;
    while (i < end && /[A-Za-z0-9_:-]/.test(tagRaw[i])) i++;
    const name = tagRaw.slice(nameStart, i);
    if (!name) {
      i++;
      continue;
    }

    while (i < end && /\s/.test(tagRaw[i])) i++;
    if (tagRaw[i] !== "=") {
      if (name === propName) return { kind: "bool", value: "true" };
      continue;
    }
    i++; // consume '='
    while (i < end && /\s/.test(tagRaw[i])) i++;

    if (tagRaw[i] === '"' || tagRaw[i] === "'") {
      const q = tagRaw[i];
      const valStart = i + 1;
      i++;
      while (i < end && tagRaw[i] !== q) {
        if (tagRaw[i] === "\\") i++;
        i++;
      }
      const value = tagRaw.slice(valStart, i);
      i++; // consume closing quote
      if (name === propName) return { kind: "string", value };
    } else if (tagRaw[i] === "{") {
      const valStart = i + 1;
      let depth = 1;
      let quote: string | null = null;
      i++;
      while (i < end && depth > 0) {
        const ch = tagRaw[i];
        if (quote) {
          if (ch === "\\") {
            i += 2;
            continue;
          }
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'" || ch === "`") {
          quote = ch;
        } else if (ch === "{") {
          depth++;
        } else if (ch === "}") {
          depth--;
          if (depth === 0) break;
        }
        i++;
      }
      const value = tagRaw.slice(valStart, i);
      i++; // consume closing '}'
      if (name === propName) return { kind: "expr", value };
    }
  }

  return null;
}

/** Finds the balanced inner body between an opening JSX tag and its matching closing tag. */
function extractBalancedElementBody(
  src: string,
  openTag: { tag: string; endIdx: number; raw: string },
): string {
  if (openTag.raw.endsWith("/>")) return "";
  const escaped = openTag.tag.replace(/\./g, "\\.");
  const tokenRe = new RegExp(`</${escaped}\\s*>|<${escaped}(?=[\\s>/])`, "g");
  tokenRe.lastIndex = openTag.endIdx + 1;

  let depth = 1;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(src)) !== null) {
    if (match[0].startsWith("</")) {
      depth--;
      if (depth === 0) {
        return src.slice(openTag.endIdx + 1, match.index);
      }
      continue;
    }
    // Opening nested tag of same name: scan to its '>' to see if self-closing
    if (match.index > 0 && /[A-Za-z0-9_$]/.test(src[match.index - 1])) continue;
    let braceDepth = 0;
    let quote: string | null = null;
    let closeAngle = -1;
    for (let i = match.index + openTag.tag.length + 1; i < src.length; i++) {
      const ch = src[i];
      if (quote) {
        if (ch === "\\") {
          i++;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === "`") {
        quote = ch;
      } else if (ch === "{") {
        braceDepth++;
      } else if (ch === "}") {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === ">" && braceDepth === 0) {
        closeAngle = i;
        break;
      }
    }
    if (closeAngle !== -1) {
      if (src[closeAngle - 1] !== "/") {
        depth++;
      }
      tokenRe.lastIndex = closeAngle + 1;
    }
  }

  return "";
}

/** Extracts a named local function/const handler declaration body from a TSX file. */
function extractFunctionBlock(src: string, fnName: string): string {
  const escaped = fnName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const declRe = new RegExp(
    `(?:(?:async\\s+)?function\\s+${escaped}\\s*\\(|(?:const|let|var)\\s+${escaped}\\s*=)`,
  );
  const match = declRe.exec(src);
  if (!match) return "";

  const start = match.index;
  // Scan until the first balanced top-level `{ ... }` block closes (handling `useCallback((e) => { ... }, [...])`)
  let braceDepth = 0;
  let seenOpenBrace = false;
  let quote: string | null = null;

  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      const nl = src.indexOf("\n", i + 2);
      if (nl === -1) break;
      i = nl;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const close = src.indexOf("*/", i + 2);
      if (close === -1) break;
      i = close + 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
    } else if (ch === "{") {
      braceDepth++;
      seenOpenBrace = true;
    } else if (ch === "}") {
      braceDepth--;
      if (seenOpenBrace && braceDepth === 0) {
        return src.slice(start, i + 1);
      }
    }
  }
  return src.slice(start, Math.min(src.length, start + 1500));
}

describe("UI Style Consistency & Button Scale Guards (STYLE.md)", () => {
  it("documents reinforced STYLE.md primitives and mandates them in AGENTS.md", () => {
    const styleDoc = fs.readFileSync(path.join(ROOT, "STYLE.md"), "utf8");
    const agentsDoc = fs.readFileSync(path.join(ROOT, "AGENTS.md"), "utf8");

    for (const token of [
      "vibe-btn-sm",
      "vibe-btn-ghost",
      "vibe-icon-btn-sm",
      "vibe-icon-btn-ghost",
      "vibe-input",
      "vibe-select",
      "vibe-textarea",
      "vibe-pill",
      "vibe-segmented",
      "text-vibe-brand",
      "text-vibe-secondary",
      "Pre-Merge UI Consistency Checklist",
    ]) {
      expect(styleDoc).toContain(token);
    }
    expect(agentsDoc).toContain("STYLE.md");
  });

  it("wraps base .amplify-button rules in :where(...) so size='small' and size='large' are never shadowed", () => {
    const css = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
    // Regression guard: a bare `.amplify-button:not(.amplify-button--link):not(.amplify-button--menu)`
    // has specificity (0,3,0) and silently overrides `.amplify-button.amplify-button--small` (0,2,0).
    expect(css).toContain(":where(.amplify-button:not(.amplify-button--link):not(.amplify-button--menu))");
    expect(css).not.toMatch(/^\s*\.amplify-button:not\(\.amplify-button--link\):not\(\.amplify-button--menu\)\s*,?/m);
  });

  it("defines all unified button, icon-button, form, pill, segmented, and dark-safe brand primitives in globals.css", () => {
    const css = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
    const requiredSelectors = [
      "--color-vibe-brand",
      "--color-vibe-secondary",
      "--vibe-primary-text",
      "--vibe-secondary-text",
      ".vibe-link",
      ".vibe-btn-primary",
      ".vibe-btn-secondary",
      ".vibe-btn-danger",
      ".vibe-btn-ghost",
      ".vibe-btn-sm",
      ".vibe-btn-lg",
      ".vibe-icon-btn",
      ".vibe-icon-btn-sm",
      ".vibe-icon-btn-danger",
      ".vibe-icon-btn-ghost",
      ".vibe-input",
      ".vibe-select",
      ".vibe-textarea",
      ".vibe-input-sm",
      ".vibe-select-sm",
      ".vibe-pill",
      ".vibe-pill-active",
      ".vibe-segmented",
      ".vibe-segmented-md",
      ".vibe-segmented-btn",
      ".vibe-segmented-btn-active",
    ];
    for (const sel of requiredSelectors) {
      expect(css).toContain(sel);
    }

    // Ensure compact sm controls share the exact same 2.125rem (34px) desktop height
    const smIdx = css.indexOf(".vibe-btn-sm");
    const iconSmIdx = css.indexOf(".vibe-icon-btn-sm");
    const inputSmIdx = css.indexOf(".vibe-input-sm");
    const pillIdx = css.indexOf(".vibe-pill {");
    expect(smIdx).toBeGreaterThan(-1);
    expect(iconSmIdx).toBeGreaterThan(-1);
    expect(inputSmIdx).toBeGreaterThan(-1);
    expect(pillIdx).toBeGreaterThan(-1);
    expect(css.slice(smIdx, smIdx + 220)).toContain("min-height: 2.125rem");
    expect(css.slice(iconSmIdx, iconSmIdx + 120)).toContain("height: 2.125rem");
    expect(css.slice(inputSmIdx, inputSmIdx + 160)).toContain("min-height: 2.125rem");
    expect(css.slice(pillIdx, pillIdx + 240)).toContain("min-height: 2.125rem");
  });

  it("forbids stacking ad-hoc size, padding, height, or font-size overrides onto .vibe-btn-* classes", () => {
    const violations: string[] = [];
    const vibeBtnRe = /\bvibe-btn-(?:primary|secondary|danger|ghost|sm|lg)\b/;
    const sizeOverrideRe =
      /(?:^|[\s`"'])(?:!?(?:px|py|p|h|min-h)-(?:\d|\[)|!?(?:text-xs|text-sm|text-base|text-lg|text-\[\d))/;

    for (const file of getAllUiTsxFiles()) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!vibeBtnRe.test(line)) continue;
        const clsMatch = line.match(/className\s*=\s*(?:"([^"]*)"|\{`([^`]*)`\}|\{([^}]*)\})/);
        const target = clsMatch ? (clsMatch[1] || clsMatch[2] || clsMatch[3] || line) : line;
        if (sizeOverrideRe.test(target)) {
          violations.push(`${rel}:${i + 1}: ${line.trim()}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("forbids hand-rolled square icon buttons (h-7..10 w-7..10) on button/a/Link elements without .vibe-icon-btn", () => {
    const violations: string[] = [];
    const sqIconRe =
      /\b(h-(?:7|8|9|10)\s+w-(?:7|8|9|10)|w-(?:7|8|9|10)\s+h-(?:7|8|9|10)|size-(?:7|8|9|10))\b/;

    for (const file of getAllUiTsxFiles()) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");
      for (const { line, tag, raw } of extractOpeningTags(src, ["button", "a", "Link"])) {
        if (sqIconRe.test(raw) && !/\bvibe-icon-btn\b/.test(raw) && !/\baccentColor\b/.test(raw)) {
          violations.push(`${rel}:${line} <${tag}>`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("requires every .vibe-icon-btn control to declare both aria-label and title", () => {
    const violations: string[] = [];

    for (const file of getAllUiTsxFiles()) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");
      for (const { line, tag, raw } of extractOpeningTags(src, ["button", "a", "Link"])) {
        if (!/\bvibe-icon-btn\b/.test(raw)) continue;
        const hasAriaLabel = /\baria-label\s*=/.test(raw);
        const hasTitle = /\btitle\s*=/.test(raw);
        if (!hasAriaLabel || !hasTitle) {
          violations.push(`${rel}:${line} <${tag}> (aria-label=${hasAriaLabel}, title=${hasTitle})`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("forbids bare #1D4E89 / #0E7490 brand hexes in Tailwind utility classes", () => {
    const violations: string[] = [];
    const bareBrandHexRe = /(?:bg|text|border|ring|from|to|via)-\[#(?:1d4e89|0e7490)\b/i;

    for (const file of getAllUiTsxFiles()) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (bareBrandHexRe.test(lines[i])) {
          violations.push(`${rel}:${i + 1}: ${lines[i].trim()}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("keeps Materials card footer controls on a single uniform sm scale", () => {
    const materialsSrc = fs.readFileSync(
      path.join(ROOT, "src/components/materials/MaterialsClient.tsx"),
      "utf8",
    );
    expect(materialsSrc).toContain('className="vibe-btn-secondary vibe-btn-sm"');
    expect(materialsSrc).toContain('className="vibe-icon-btn vibe-icon-btn-sm"');
    expect(materialsSrc).toContain('className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"');
    expect(materialsSrc).not.toContain("h-8 w-8");
  });

  it("enforces flush card-embedded tables and non-wrapping table headers (STYLE.md §6)", () => {
    const css = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
    const styleDoc = fs.readFileSync(path.join(ROOT, "STYLE.md"), "utf8");
    expect(css).toContain(".amplify-card > .overflow-x-auto > .amplify-table");
    expect(styleDoc).toContain("Tables & Badges (Strict)");
    expect(styleDoc).toContain(".amplify-card > .overflow-x-auto > .amplify-table");

    const thViolations: string[] = [];
    const cardOverflowViolations: string[] = [];

    for (const file of getAllUiTsxFiles()) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");

      for (const { line, raw } of extractOpeningTags(src, ["TableCell"])) {
        if (/\bas\s*=\s*["']th["']/.test(raw) && !/\bwhitespace-nowrap\b/.test(raw)) {
          thViolations.push(`${rel}:${line} ${raw.replace(/\s+/g, " ")}`);
        }
      }

      if (/<Table\b/.test(src)) {
        for (const { line, raw } of extractOpeningTags(src, ["Card"])) {
          if (/\bpadding\s*=\s*["']0["']/.test(raw) && !/\boverflow-hidden\b/.test(raw)) {
            cardOverflowViolations.push(`${rel}:${line} ${raw.replace(/\s+/g, " ")}`);
          }
        }
      }
    }

    expect(thViolations).toEqual([]);
    expect(cardOverflowViolations).toEqual([]);
  });

  it("forbids wrapping localized prose strings (t.*) inside font-mono elements (STYLE.md §2)", () => {
    const violations: string[] = [];
    const monoTagRe =
      /<([A-Za-z][A-Za-z0-9]*)(?=[\s>])((?:[^>{}]|\{(?:[^{}]|\{[^{}]*\})*\})*?\bfont-mono\b(?:[^>{}]|\{(?:[^{}]|\{[^{}]*\})*\})*?)(?<!\/)>([\s\S]*?)<\/\1>/g;

    for (const file of getAllUiTsxFiles()) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");
      let match: RegExpExecArray | null;

      while ((match = monoTagRe.exec(src)) !== null) {
        const tag = match[1];
        const body = match[3];
        if (["input", "textarea", "select", "code"].includes(tag)) continue;
        // Strip nested child JSX tags so only direct children text/expressions are inspected
        const directText = body.replace(/<[^>]+>/g, " ");
        if (/\bt\./.test(directText)) {
          const line = src.slice(0, match.index).split(/\r?\n/).length;
          violations.push(
            `${rel}:${line} <${tag}> ${directText.replace(/\s+/g, " ").trim().slice(0, 120)}`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  // Guard #11: Every var(--vibe-*) referenced in globals.css must be defined in globals.css or buildThemeStyleCss()
  it("defines every var(--vibe-*) token referenced in globals.css (either in globals.css or buildThemeStyleCss)", () => {
    const rawCss = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
    const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, "");
    const themeCss = buildThemeStyleCss(DEFAULT_SITE_SETTINGS);

    const definedVars = new Set<string>();
    for (const m of css.matchAll(/(--vibe-[a-z0-9-]+)\s*:/g)) {
      definedVars.add(m[1]);
    }
    for (const m of themeCss.matchAll(/(--vibe-[a-z0-9-]+)\s*:/g)) {
      definedVars.add(m[1]);
    }

    const undefinedRefs = new Set<string>();
    for (const m of css.matchAll(/var\(\s*(--vibe-[a-z0-9-]+)\b/g)) {
      if (!definedVars.has(m[1])) {
        undefinedRefs.add(m[1]);
      }
    }

    expect(Array.from(undefinedRefs).sort()).toEqual([]);
  });

  // Guard #12: Expanded font-mono prose guard (forbid localized dates/toLocaleString inside font-mono & unconditional font-mono on StatCard)
  it("forbids localized date formatting inside font-mono elements and prevents unconditional font-mono in StatCard", () => {
    const dateViolations: string[] = [];
    const localizedDateCallRe =
      /\b(?:formatDateShort|formatDateTime|toLocaleString|toLocaleDateString|toLocaleTimeString)\s*\(/;

    for (const file of getAllUiTsxFiles()) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");
      if (!src.includes("font-mono")) continue;

      for (const openTag of extractOpeningTags(src)) {
        if (["input", "textarea", "select"].includes(openTag.tag)) continue;
        const cls = extractTopLevelProp(openTag.raw, "className");
        if (!cls || !/\bfont-mono\b/.test(cls.value)) continue;

        const body = extractBalancedElementBody(src, openTag);
        if (localizedDateCallRe.test(body)) {
          dateViolations.push(
            `${rel}:${openTag.line} <${openTag.tag}> ${body.replace(/\s+/g, " ").trim().slice(0, 120)}`,
          );
        }
      }
    }

    expect(dateViolations).toEqual([]);

    // Verify StatCard does not unconditionally hardcode font-mono on non-numeric values
    const uiSrc = fs.readFileSync(path.join(ROOT, "src/components/ui/index.tsx"), "utf8");
    const statCardStart = uiSrc.indexOf("export function StatCard(");
    expect(statCardStart).toBeGreaterThan(-1);
    const nextExportIdx = uiSrc.indexOf("\nexport function ", statCardStart + 1);
    const statCardSrc = uiSrc.slice(statCardStart, nextExportIdx === -1 ? undefined : nextExportIdx);

    for (const openTag of extractOpeningTags(statCardSrc)) {
      const cls = extractTopLevelProp(openTag.raw, "className");
      if (!cls || !/\bfont-mono\b/.test(cls.value)) continue;
      // Static className="...font-mono..." is always unconditional
      expect(cls.kind).not.toBe("string");
      // Inside a dynamic expression, font-mono must be conditionally gated (e.g. `useMono && "font-mono"` or ternary)
      expect(cls.value).toMatch(/(?:&&|\?|:)\s*["'`][^"'`]*\bfont-mono\b/);
    }
  });

  // Guard #13: Flush card-embedded <Table> guard (padding="0" + overflow-hidden + direct child .overflow-x-auto)
  it("requires every <Card> wrapping a <Table> to declare padding='0', overflow-hidden, and direct-child .overflow-x-auto", () => {
    const violations: string[] = [];

    for (const file of getAllUiTsxFiles()) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const rawSrc = fs.readFileSync(file, "utf8");
      if (!/<Table\b/.test(rawSrc)) continue;

      // Replace block comments with same-length whitespace/newlines to preserve line numbers
      const src = rawSrc.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\r\n]/g, " "));
      const tokenRe = /<\/([A-Za-z][A-Za-z0-9.]*)\s*>|<([A-Za-z][A-Za-z0-9.]*)(?=[\s>/])/g;
      const stack: Array<{ tag: string; raw: string; line: number }> = [];
      let match: RegExpExecArray | null;

      while ((match = tokenRe.exec(src)) !== null) {
        if (match[1]) {
          for (let k = stack.length - 1; k >= 0; k--) {
            if (stack[k].tag === match[1]) {
              stack.length = k;
              break;
            }
          }
          continue;
        }

        const startIdx = match.index;
        const tag = match[2];
        if (startIdx > 0 && /[A-Za-z0-9_$]/.test(src[startIdx - 1])) continue;

        let depth = 0;
        let quote: string | null = null;
        let endIdx = -1;
        let invalidJsx = false;

        for (let i = startIdx + tag.length + 1; i < src.length; i++) {
          const ch = src[i];
          if (quote) {
            if (ch === "\\") {
              i++;
              continue;
            }
            if (ch === quote) quote = null;
          } else if (ch === '"' || ch === "'" || ch === "`") {
            quote = ch;
          } else if (ch === "{") {
            depth++;
          } else if (ch === "}") {
            depth = Math.max(0, depth - 1);
          } else if (depth === 0 && /[,;)\]&|+?*!%<]/.test(ch)) {
            invalidJsx = true;
            break;
          } else if (ch === ">" && depth === 0) {
            endIdx = i;
            break;
          }
        }

        if (invalidJsx || endIdx === -1) continue;

        const raw = src.slice(startIdx, endIdx + 1);
        const selfClosing = raw.endsWith("/>");
        const line = src.slice(0, startIdx).split(/\r?\n/).length;

        if (tag === "Table") {
          let cardIdx = -1;
          for (let k = stack.length - 1; k >= 0; k--) {
            if (stack[k].tag === "Card") {
              cardIdx = k;
              break;
            }
          }
          if (cardIdx !== -1) {
            const card = stack[cardIdx];
            const cardPadding = extractTopLevelProp(card.raw, "padding");
            const cardClass = extractTopLevelProp(card.raw, "className");
            const parent = stack[stack.length - 1];
            const grandParent = stack[stack.length - 2];
            const parentClass = parent ? extractTopLevelProp(parent.raw, "className") : null;

            const hasZeroPadding = cardPadding !== null && cardPadding.value.trim() === "0";
            const hasOverflowHidden = Boolean(cardClass && /\boverflow-hidden\b/.test(cardClass.value));
            const parentHasOverflowX = Boolean(parentClass && /\boverflow-x-auto\b/.test(parentClass.value));
            const isDirectChildOfCard = grandParent === card;

            if (!hasZeroPadding || !hasOverflowHidden || !parentHasOverflowX || !isDirectChildOfCard) {
              violations.push(
                `${rel}:${line} <Table> inside <Card>:${card.line} (padding0=${hasZeroPadding}, overflowHidden=${hasOverflowHidden}, parentOverflowX=${parentHasOverflowX}, directChild=${isDirectChildOfCard})`,
              );
            }
          }
        }

        if (!selfClosing) {
          stack.push({ tag, raw, line });
        }
        tokenRe.lastIndex = endIdx + 1;
      }
    }

    expect(violations).toEqual([]);
  });

  // Guard #14: Dark-mode unpaired tinted-text guard
  it("requires dark:text-* pairings on tinted text-(emerald|amber|red|rose|blue|purple|orange)-(600|700|800) classes", () => {
    const violations: string[] = [];
    const tintedTextRe =
      /(?<![:\w-])text-(?:emerald|amber|red|rose|blue|purple|orange)-(?:600|700|800)\b/;

    for (const file of getAllUiTsxFiles()) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");

      for (const { line, tag, raw } of extractOpeningTags(src)) {
        const cls = extractTopLevelProp(raw, "className");
        if (!cls) continue;
        if (!tintedTextRe.test(cls.value)) continue;
        if (/\bdark:text-/.test(cls.value)) continue;
        // Allow intentional light-only white surfaces (print/QR/diagram containers) without dark:bg-*
        if (/(?<![:\w-])bg-white\b/.test(cls.value) && !/\bdark:bg-/.test(cls.value)) continue;

        violations.push(`${rel}:${line} <${tag}> ${cls.value.replace(/\s+/g, " ").trim().slice(0, 120)}`);
      }
    }

    expect(violations).toEqual([]);
  });

  // Guard #15: Multiline vibe-btn-* / vibe-icon-btn* override guard via extractOpeningTags()
  it("forbids multiline size/padding/font overrides on .vibe-btn-* and .vibe-icon-btn* elements", () => {
    const violations: string[] = [];
    const vibeBtnRe = /\bvibe-btn-(?:primary|secondary|danger|ghost|sm|lg)\b/;
    const vibeIconBtnRe = /\bvibe-icon-btn(?:-(?:sm|danger|ghost))?\b/;
    const sizeOverrideRe =
      /(?:^|[\s`"'])(?:!?(?:px|py|p|h|min-h)-(?:\d|\[)|!?(?:text-xs|text-sm|text-base|text-lg|text-\[\d))/;
    const iconWidthOverrideRe = /(?:^|[\s`"'])!?(?:w|size)-(?:\d|\[)/;

    for (const file of getAllUiTsxFiles()) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");
      if (!src.includes("vibe-btn-") && !src.includes("vibe-icon-btn")) continue;

      for (const { line, tag, raw } of extractOpeningTags(src)) {
        const cls = extractTopLevelProp(raw, "className");
        if (!cls) continue;
        const isVibeBtn = vibeBtnRe.test(cls.value);
        const isVibeIconBtn = vibeIconBtnRe.test(cls.value);
        if (!isVibeBtn && !isVibeIconBtn) continue;

        const hasSizeOverride = sizeOverrideRe.test(cls.value);
        const hasIconWidthOverride = isVibeIconBtn && iconWidthOverrideRe.test(cls.value);
        if (hasSizeOverride || hasIconWidthOverride) {
          violations.push(
            `${rel}:${line} <${tag}> ${cls.value.replace(/\s+/g, " ").trim().slice(0, 140)}`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  // Guard #16: IME-safe Enter keydown guard on <input>/<textarea>
  it("requires IME composition guards (isComposing / 229) on input/textarea Enter keydown handlers", () => {
    const violations: string[] = [];
    const enterCheckRe = /(?:\.key\s*===?\s*["']Enter["']|case\s+["']Enter["']\s*:)/g;

    for (const file of getAllUiTsxFiles()) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");
      if (!src.includes("onKeyDown")) continue;

      for (const { line, tag, raw } of extractOpeningTags(src, [
        "input",
        "textarea",
        "TextField",
        "TextAreaField",
      ])) {
        const kdProp = extractTopLevelProp(raw, "onKeyDown");
        if (!kdProp) continue;

        const expr = kdProp.value.trim();
        let body = expr;
        if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(expr)) {
          body = extractFunctionBlock(src, expr) || expr;
        } else if (!enterCheckRe.test(expr)) {
          // Inline arrow delegating to a local helper: e.g. `(e) => handleSearchKeyDown(e)`
          const delegateMatch = expr.match(/=>\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/);
          if (delegateMatch) {
            body = extractFunctionBlock(src, delegateMatch[1]) || expr;
          }
        }
        enterCheckRe.lastIndex = 0;

        let hasPlainEnter = false;
        let m: RegExpExecArray | null;
        while ((m = enterCheckRe.exec(body)) !== null) {
          const lineStart = Math.max(
            body.lastIndexOf("\n", m.index),
            body.lastIndexOf(";", m.index),
            body.lastIndexOf("{", m.index),
          );
          const nextBoundary = body.slice(m.index, m.index + 80).search(/[{;\n]/);
          const condEnd = nextBoundary === -1 ? m.index + 80 : m.index + nextBoundary;
          const conditionWindow = body.slice(Math.max(0, lineStart), condEnd);
          if (!/\b(?:ctrlKey|metaKey)\b/.test(conditionWindow)) {
            hasPlainEnter = true;
            break;
          }
        }

        if (hasPlainEnter && !/(?:isComposing|\b229\b|isImeComposing)/.test(body)) {
          violations.push(
            `${rel}:${line} <${tag}> onKeyDown={${expr.replace(/\s+/g, " ").slice(0, 100)}}`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  // Guard #17: ARIA slider keyboard support & .vibe-segmented button ARIA state guard
  it("requires role='slider' elements to declare tabIndex & onKeyDown, and .vibe-segmented buttons to declare aria-pressed or role='tab'+aria-selected", () => {
    const sliderViolations: string[] = [];
    const segmentedViolations: string[] = [];

    for (const file of getAllUiTsxFiles()) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");
      const checkSlider = src.includes("slider");
      const checkSegmented = src.includes("vibe-segmented-btn");
      if (!checkSlider && !checkSegmented) continue;

      for (const { line, tag, raw } of extractOpeningTags(src)) {
        if (checkSlider) {
          const roleProp = extractTopLevelProp(raw, "role");
          if (roleProp && /^["']?slider["']?$/.test(roleProp.value.trim())) {
            const hasTabIndex = extractTopLevelProp(raw, "tabIndex") !== null;
            const hasKeyDown = extractTopLevelProp(raw, "onKeyDown") !== null;
            if (!hasTabIndex || !hasKeyDown) {
              sliderViolations.push(
                `${rel}:${line} <${tag} role="slider"> (tabIndex=${hasTabIndex}, onKeyDown=${hasKeyDown})`,
              );
            }
          }
        }

        if (checkSegmented && tag === "button") {
          const cls = extractTopLevelProp(raw, "className");
          if (!cls || !/\bvibe-segmented-btn\b/.test(cls.value)) continue;
          const hasAriaPressed = extractTopLevelProp(raw, "aria-pressed") !== null;
          const roleProp = extractTopLevelProp(raw, "role");
          const isTab = Boolean(roleProp && /^["']?tab["']?$/.test(roleProp.value.trim()));
          const hasAriaSelected = extractTopLevelProp(raw, "aria-selected") !== null;
          if (!hasAriaPressed && !(isTab && hasAriaSelected)) {
            segmentedViolations.push(
              `${rel}:${line} <button> ${raw.replace(/\s+/g, " ").slice(0, 120)}`,
            );
          }
        }
      }
    }

    expect(sliderViolations).toEqual([]);
    expect(segmentedViolations).toEqual([]);
  });

  // Guard #18: Next.js route boundary existence guard
  it("provides localized App Router error and not-found route boundaries", () => {
    const requiredBoundaries = [
      "src/app/not-found.tsx",
      "src/app/(app)/error.tsx",
      "src/app/global-error.tsx",
    ];
    for (const relPath of requiredBoundaries) {
      const fullPath = path.join(ROOT, relPath);
      expect(fs.existsSync(fullPath), `Missing route boundary: ${relPath}`).toBe(true);
    }
  });

  // Guard #19: Mobile CSS specificity guard for 40px tap targets
  it("keeps high-specificity mobile tap-target selectors inside @media (max-width: 639px) in globals.css", () => {
    const rawCss = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
    const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, "");

    const mediaRe = /@media\s*\(\s*max-width\s*:\s*639px\s*\)\s*\{/g;
    const mobileBodies: string[] = [];
    let match: RegExpExecArray | null;

    while ((match = mediaRe.exec(css)) !== null) {
      let depth = 1;
      const bodyStart = match.index + match[0].length;
      for (let i = bodyStart; i < css.length; i++) {
        if (css[i] === "{") depth++;
        else if (css[i] === "}") {
          depth--;
          if (depth === 0) {
            mobileBodies.push(css.slice(bodyStart, i));
            break;
          }
        }
      }
    }

    expect(mobileBodies.length).toBeGreaterThan(0);
    const mobileCss = mobileBodies.join("\n");

    // Extract top-level `selectors { declarations }` blocks inside @media (max-width: 639px)
    const rules: Array<{ selectors: string; body: string }> = [];
    const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
    let ruleMatch: RegExpExecArray | null;
    while ((ruleMatch = ruleRe.exec(mobileCss)) !== null) {
      rules.push({ selectors: ruleMatch[1], body: ruleMatch[2] });
    }

    const smallBtnRule = rules.find((r) =>
      /\.amplify-button\.amplify-button--small\b/.test(r.selectors),
    );
    const segmentedMdRule = rules.find((r) =>
      /\.vibe-segmented-md\s+\.vibe-segmented-btn\b/.test(r.selectors),
    );

    expect(
      smallBtnRule,
      "Expected @media (max-width: 639px) to include `.amplify-button.amplify-button--small` so it matches desktop (0,2,0) specificity",
    ).toBeDefined();
    expect(smallBtnRule?.body).toMatch(/min-height\s*:\s*2\.5rem/);

    expect(
      segmentedMdRule,
      "Expected @media (max-width: 639px) to include `.vibe-segmented-md .vibe-segmented-btn` so it matches desktop (0,2,0) specificity",
    ).toBeDefined();
    expect(segmentedMdRule?.body).toMatch(/min-height\s*:\s*2\.5rem/);
  });

  // Guard #20: WAI-ARIA role="tablist" keyboard navigation guard
  it('requires every role="tablist" element under src/ to declare onKeyDown for keyboard navigation', () => {
    const violations: string[] = [];
    const allSrcTsxFiles = collectTsxFiles(path.join(ROOT, "src")).sort();

    for (const file of allSrcTsxFiles) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");
      if (!src.includes("tablist")) continue;

      for (const { line, tag, raw } of extractOpeningTags(src)) {
        const roleProp = extractTopLevelProp(raw, "role");
        if (!roleProp || !/^["']?tablist["']?$/.test(roleProp.value.trim())) continue;
        const hasKeyDown = extractTopLevelProp(raw, "onKeyDown") !== null;
        if (!hasKeyDown) {
          violations.push(`${rel}:${line} <${tag} role="tablist"> missing onKeyDown`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  // Guard #21: <label> association & JSX <img> alt + decoding="async" accessibility guard
  it('requires every <label> to declare htmlFor (with matching id) or wrap a form control, and every <img> to declare alt and decoding="async"', () => {
    const labelViolations: string[] = [];
    const imgViolations: string[] = [];
    const allSrcTsxFiles = collectTsxFiles(path.join(ROOT, "src")).sort();
    const formControlRe =
      /<(?:input|select|textarea|TextField|SelectField|TextAreaField|SwitchField|PasswordField)(?=[\s>/])/;

    for (const file of allSrcTsxFiles) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const rawSrc = fs.readFileSync(file, "utf8");
      const cleanSrc = stripJsxComments(rawSrc);

      const hasLabel = cleanSrc.includes("<label");
      const hasImg = cleanSrc.includes("<img");
      if (!hasLabel && !hasImg) continue;

      if (hasLabel) {
        const allTags = extractOpeningTags(cleanSrc);
        const literalIds = new Set<string>();
        const identIds = new Set<string>();

        for (const t of allTags) {
          const idProp = extractTopLevelProp(t.raw, "id");
          if (!idProp) continue;
          if (idProp.kind === "string") {
            literalIds.add(idProp.value.trim());
          } else if (idProp.kind === "expr") {
            const expr = idProp.value.trim();
            const strLit = /^["']([^"']+)["']$/.exec(expr);
            if (strLit) {
              literalIds.add(strLit[1].trim());
            } else if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(expr)) {
              identIds.add(expr);
            }
          }
        }

        for (const openTag of extractOpeningTags(cleanSrc, ["label"])) {
          const htmlFor = extractTopLevelProp(openTag.raw, "htmlFor");
          if (htmlFor) {
            if (htmlFor.kind === "string") {
              const targetId = htmlFor.value.trim();
              if (!targetId || !literalIds.has(targetId)) {
                labelViolations.push(
                  `${rel}:${openTag.line} <label htmlFor="${targetId}"> has no matching id="${targetId}"`,
                );
              }
            } else if (htmlFor.kind === "expr") {
              const expr = htmlFor.value.trim();
              if (!expr) {
                labelViolations.push(`${rel}:${openTag.line} <label> has empty htmlFor`);
              } else {
                const strLit = /^["']([^"']+)["']$/.exec(expr);
                if (strLit) {
                  if (!literalIds.has(strLit[1].trim())) {
                    labelViolations.push(
                      `${rel}:${openTag.line} <label htmlFor={${expr}}> has no matching id`,
                    );
                  }
                } else if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(expr)) {
                  if (!identIds.has(expr)) {
                    labelViolations.push(
                      `${rel}:${openTag.line} <label htmlFor={${expr}}> has no matching id={${expr}}`,
                    );
                  }
                }
              }
            }
          } else {
            const body = extractBalancedElementBody(cleanSrc, openTag);
            if (!formControlRe.test(body)) {
              labelViolations.push(
                `${rel}:${openTag.line} <label> missing htmlFor and does not wrap a form control`,
              );
            }
          }
        }
      }

      if (hasImg) {
        for (const openTag of extractOpeningTags(cleanSrc, ["img"])) {
          const altProp = extractTopLevelProp(openTag.raw, "alt");
          const decodingProp = extractTopLevelProp(openTag.raw, "decoding");
          const hasAlt = altProp !== null;
          const hasAsyncDecoding = Boolean(
            decodingProp && /^["']?async["']?$/.test(decodingProp.value.trim()),
          );
          if (!hasAlt || !hasAsyncDecoding) {
            imgViolations.push(
              `${rel}:${openTag.line} <img> (alt=${hasAlt}, decodingAsync=${hasAsyncDecoding})`,
            );
          }
        }
      }
    }

    expect(labelViolations).toEqual([]);
    expect(imgViolations).toEqual([]);
  });

  // Guard #23: <form> button explicit type= & stateful .vibe-pill-active / .vibe-annot-active ARIA guard
  it('requires every <button> inside <form> to declare type= and every stateful .vibe-pill-active/.vibe-annot-active button to declare ARIA state', () => {
    const formButtonViolations: string[] = [];
    const pillAriaViolations: string[] = [];
    const allSrcTsxFiles = collectTsxFiles(path.join(ROOT, "src")).sort();

    for (const file of allSrcTsxFiles) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const cleanSrc = stripJsxComments(fs.readFileSync(file, "utf8"));

      if (cleanSrc.includes("<form")) {
        for (const formTag of extractOpeningTags(cleanSrc, ["form"])) {
          const formBody = extractBalancedElementBody(cleanSrc, formTag);
          if (!formBody.includes("<button")) continue;
          for (const btnTag of extractOpeningTags(formBody, ["button"])) {
            const typeProp = extractTopLevelProp(btnTag.raw, "type");
            if (!typeProp) {
              const absLine = formTag.line + btnTag.line - 1;
              formButtonViolations.push(`${rel}:${absLine} <button> inside <form> missing type=`);
            }
          }
        }
      }

      if (cleanSrc.includes("vibe-pill-active") || cleanSrc.includes("vibe-annot-active")) {
        for (const btnTag of extractOpeningTags(cleanSrc, ["button"])) {
          const cls = extractTopLevelProp(btnTag.raw, "className");
          if (!cls || !/\b(?:vibe-pill-active|vibe-annot-active)\b/.test(cls.value)) continue;

          const hasAriaPressed = extractTopLevelProp(btnTag.raw, "aria-pressed") !== null;
          const hasAriaExpanded = extractTopLevelProp(btnTag.raw, "aria-expanded") !== null;
          const hasAriaBusy = extractTopLevelProp(btnTag.raw, "aria-busy") !== null;
          const roleProp = extractTopLevelProp(btnTag.raw, "role");
          const isTab = Boolean(roleProp && /^["']?tab["']?$/.test(roleProp.value.trim()));
          const hasAriaSelected = extractTopLevelProp(btnTag.raw, "aria-selected") !== null;

          if (!hasAriaPressed && !hasAriaExpanded && !hasAriaBusy && !(isTab && hasAriaSelected)) {
            pillAriaViolations.push(
              `${rel}:${btnTag.line} <button> ${btnTag.raw.replace(/\s+/g, " ").slice(0, 120)}`,
            );
          }
        }
      }
    }

    expect(formButtonViolations).toEqual([]);
    expect(pillAriaViolations).toEqual([]);
  });

  // Guard #24: Dark-safe --vibe-focus-ring token & .vibe-icon-btn cascade guard
  it("defines --vibe-focus-ring in light and dark modes, uses it in focus rules, and forbids .vibe-icon-btn+.vibe-brand-bg or focus-visible:ring-vibe-primary", () => {
    const rawCss = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
    const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, "");

    const lightHtmlMatch = /\bhtml\s*\{([^{}]*)\}/.exec(css);
    expect(lightHtmlMatch, "Expected light-mode html { ... } block in globals.css").not.toBeNull();
    expect(lightHtmlMatch?.[1]).toMatch(/--vibe-focus-ring\s*:/);

    const darkHtmlMatch = /html\[data-amplify-color-mode=["']dark["']\]\s*\{([^{}]*)\}/.exec(css);
    expect(
      darkHtmlMatch,
      'Expected dark-mode html[data-amplify-color-mode="dark"] { ... } block in globals.css',
    ).not.toBeNull();
    expect(darkHtmlMatch?.[1]).toMatch(/--vibe-focus-ring\s*:/);

    const focusVisibleMatch = /:focus-visible\s*\{([^{}]*)\}/.exec(css);
    expect(focusVisibleMatch, "Expected :focus-visible rule in globals.css").not.toBeNull();
    expect(focusVisibleMatch?.[1]).toContain("var(--vibe-focus-ring");

    const vibeInputFocusMatch = /\.vibe-input:focus[^{]*\{([^{}]*)\}/.exec(css);
    expect(vibeInputFocusMatch, "Expected .vibe-input:focus rule in globals.css").not.toBeNull();
    expect(vibeInputFocusMatch?.[1]).toContain("var(--vibe-focus-ring");

    expect(css).toContain(".vibe-icon-btn-primary");

    const iconBrandViolations: string[] = [];
    const focusPrimaryViolations: string[] = [];
    const allSrcTsxFiles = collectTsxFiles(path.join(ROOT, "src")).sort();

    for (const file of allSrcTsxFiles) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const cleanSrc = stripJsxComments(fs.readFileSync(file, "utf8"));

      if (cleanSrc.includes("vibe-icon-btn")) {
        for (const { line, tag, raw } of extractOpeningTags(cleanSrc)) {
          const cls = extractTopLevelProp(raw, "className");
          if (!cls) continue;
          if (/\bvibe-icon-btn\b/.test(cls.value) && /\b(?:vibe-brand-bg|bg-vibe-primary)\b/.test(cls.value)) {
            iconBrandViolations.push(
              `${rel}:${line} <${tag}> ${cls.value.replace(/\s+/g, " ").trim().slice(0, 120)}`,
            );
          }
        }
      }

      if (cleanSrc.includes("focus-visible:ring-vibe-primary")) {
        const lines = cleanSrc.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          if (/\bfocus-visible:ring-vibe-primary\b/.test(lines[i])) {
            focusPrimaryViolations.push(`${rel}:${i + 1}: ${lines[i].trim()}`);
          }
        }
      }
    }

    expect(iconBrandViolations).toEqual([]);
    expect(focusPrimaryViolations).toEqual([]);
  });

  // Guard #25: Dark-mode native input/select/textarea :focus border-color cascade guard
  it('ensures dark-mode .vibe-input/.vibe-select/.vibe-textarea base rules do not shadow :focus border-color in globals.css', () => {
    const rawCss = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");
    const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, "");

    const rules: Array<{ selectors: string[]; body: string; index: number }> = [];
    const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
    let match: RegExpExecArray | null;
    while ((match = ruleRe.exec(css)) !== null) {
      const selectors = match[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      rules.push({ selectors, body: match[2], index: match.index });
    }

    const controls = ["vibe-input", "vibe-select", "vibe-textarea"] as const;
    for (const ctrl of controls) {
      const darkBaseRe = new RegExp(
        `\\[data-amplify-color-mode=["']dark["']\\]\\s*\\.${ctrl}$`,
      );
      const sharedFocusRe = new RegExp(`^\\.${ctrl}:focus$`);
      const darkFocusRe = new RegExp(
        `\\[data-amplify-color-mode=["']dark["']\\]\\s*\\.${ctrl}:focus$`,
      );

      let lastDarkBaseIdx = -1;
      let lastSharedFocusIdx = -1;
      let lastDarkFocusIdx = -1;

      for (const r of rules) {
        const setsBorderColor = /\bborder-color\s*:/.test(r.body);
        const setsFocusRingBorder = /\bborder-color\s*:[^;]*var\(\s*--vibe-focus-ring\b/.test(
          r.body,
        );

        if (setsBorderColor && r.selectors.some((sel) => darkBaseRe.test(sel))) {
          lastDarkBaseIdx = r.index;
        }
        if (setsFocusRingBorder && r.selectors.some((sel) => sharedFocusRe.test(sel))) {
          lastSharedFocusIdx = r.index;
        }
        if (setsFocusRingBorder && r.selectors.some((sel) => darkFocusRe.test(sel))) {
          lastDarkFocusIdx = r.index;
        }
      }

      expect(
        lastDarkBaseIdx,
        `Expected dark-mode base rule for .${ctrl} in src/app/globals.css`,
      ).toBeGreaterThan(-1);

      const darkBaseBeforeFocus = lastSharedFocusIdx > lastDarkBaseIdx;
      const explicitDarkFocusAfterBase = lastDarkFocusIdx > lastDarkBaseIdx;
      expect(
        darkBaseBeforeFocus || explicitDarkFocusAfterBase,
        `Dark-mode base rule for .${ctrl} shadows :focus border-color in src/app/globals.css. Place dark base rules before .${ctrl}:focus or add an explicit [data-amplify-color-mode="dark"] .${ctrl}:focus rule setting border-color: var(--vibe-focus-ring, ...) after it.`,
      ).toBe(true);
    }
  });
});
