import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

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

/** Extract JSX opening tags for the given tag names, handling multiline props and `=>` arrows. */
function extractOpeningTags(src: string, tagNames: readonly string[]): Array<{ line: number; tag: string; raw: string }> {
  const results: Array<{ line: number; tag: string; raw: string }> = [];
  const tagPattern = new RegExp(`<(${tagNames.join("|")})(?=[\\s>/])`, "g");
  let match: RegExpExecArray | null;

  while ((match = tagPattern.exec(src)) !== null) {
    const startIdx = match.index;
    const tag = match[1];
    let depth = 0;
    let quote: string | null = null;
    let endIdx = -1;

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
        } else if (ch === ">" && depth === 0) {
          endIdx = i;
          break;
        }
      }
    }

    if (endIdx !== -1) {
      const line = src.slice(0, startIdx).split(/\r?\n/).length;
      results.push({ line, tag, raw: src.slice(startIdx, endIdx + 1) });
    }
  }

  return results;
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
});
