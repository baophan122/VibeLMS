export type MdInlineNode =
  | { type: "text"; text: string }
  | { type: "strong"; children: MdInlineNode[] }
  | { type: "em"; children: MdInlineNode[] }
  | { type: "del"; children: MdInlineNode[] }
  | { type: "code"; text: string }
  | { type: "link"; href: string; children: MdInlineNode[] }
  | { type: "break" };

export interface MdListItem {
  children: MdInlineNode[];
  subLists: MdListBlock[];
}

export interface MdListBlock {
  type: "list";
  ordered: boolean;
  start: number;
  items: MdListItem[];
}

export type MdTableAlign = "left" | "center" | "right";

export type MdBlockNode =
  | { type: "heading"; level: 1 | 2 | 3 | 4; children: MdInlineNode[] }
  | { type: "paragraph"; children: MdInlineNode[] }
  | MdListBlock
  | {
      type: "table";
      alignments: MdTableAlign[];
      headers: MdInlineNode[][];
      rows: MdInlineNode[][][];
    }
  | { type: "blockquote"; blocks: MdBlockNode[] }
  | { type: "code_block"; lang: string; code: string }
  | { type: "hr" };

const SAFE_HREF_RE = /^(?:https?:\/\/|mailto:)/i;
const HEADING_RE = /^(#{1,4})\s+(.+?)\s*#*\s*$/;
const HR_RE = /^(?:-\s*){3,}$|^(?:\*\s*){3,}$/;
const FENCE_RE = /^```([A-Za-z0-9_+-]*)\s*$/;
const UNORDERED_ITEM_RE = /^(\s*)(?:[-*+•]|–)\s+(.*)$/;
const ORDERED_ITEM_RE = /^(\s*)(\d{1,3})\.\s+(.*)$/;
const TABLE_DELIM_CELL_RE = /^:?-{3,}:?$/;
const WORD_CHAR_RE = /[A-Za-z0-9]/;

function isSafeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || !SAFE_HREF_RE.test(trimmed)) return null;
  return trimmed;
}

function pushText(nodes: MdInlineNode[], text: string) {
  if (!text) return;
  const last = nodes[nodes.length - 1];
  if (last && last.type === "text") {
    last.text += text;
  } else {
    nodes.push({ type: "text", text });
  }
}

function findClosingDelimiter(
  src: string,
  from: number,
  delim: string,
  requireWordBoundary: boolean,
): number {
  let idx = from;
  let openBold = 0;
  let openTriple = 0;

  while (idx <= src.length - delim.length) {
    if (src[idx] === "\\") {
      idx += 2;
      continue;
    }

    // Star delimiter runs (`*`, `**`, `***`) must respect run lengths so nested
    // `*italic **bold** italic*`, `*italic **bold***`, and `**bold *italic***`
    // close cleanly without splitting a `**` or `***` run mid-delimiter.
    if (delim[0] === "*" && src[idx] === "*") {
      let runEnd = idx;
      while (runEnd < src.length && src[runEnd] === "*") runEnd += 1;
      const runLen = runEnd - idx;
      const prevChar = idx > 0 ? src[idx - 1] : "";
      const nextChar = runEnd < src.length ? src[runEnd] : "";
      const canClose = Boolean(prevChar && !/\s/.test(prevChar));
      const canOpen = Boolean(nextChar && !/\s/.test(nextChar));

      if (delim === "*") {
        if (runLen === 1) {
          if (canClose) return idx;
        } else if (runLen === 2) {
          if (canClose && openBold > 0) {
            openBold -= 1;
          } else if (canOpen) {
            openBold += 1;
          }
        } else if (runLen === 3) {
          if (canClose && openTriple > 0) {
            openTriple -= 1;
          } else if (canClose && openBold > 0) {
            return runEnd - 1;
          } else if (canOpen && !canClose) {
            openTriple += 1;
          }
        }
      } else if (delim === "**") {
        if (runLen === 2) {
          if (canClose) return idx;
        } else if (runLen === 3) {
          if (canClose && openTriple > 0) {
            openTriple -= 1;
          } else if (canClose) {
            return runEnd - 2;
          } else if (canOpen) {
            openTriple += 1;
          }
        } else if (runLen > 3 && canClose) {
          return runEnd - 2;
        }
      } else if (delim === "***") {
        if (runLen >= 3 && canClose) {
          return runEnd - 3;
        }
      }

      idx = runEnd;
      continue;
    }

    if (src.startsWith(delim, idx)) {
      const prevChar = idx > 0 ? src[idx - 1] : "";
      const nextChar = idx + delim.length < src.length ? src[idx + delim.length] : "";
      // Closing delimiter must not be preceded by whitespace, and for `_` must not be followed by a word char
      if (
        prevChar &&
        !/\s/.test(prevChar) &&
        (!requireWordBoundary || !nextChar || !WORD_CHAR_RE.test(nextChar))
      ) {
        // Don't match inside a longer run of underscores (IELTS blanks like ______)
        if (delim[0] === "_" && nextChar === "_") {
          idx += 1;
          continue;
        }
        return idx;
      }
    }
    idx += 1;
  }
  return -1;
}

/**
 * Parses inline GitHub-Flavored Markdown safely into AST nodes.
 * Preserves IELTS blank markers (`___`, `______`) verbatim as literal text
 * so gap-fill prompts and Listening notes are never mangled into italics or rules.
 */
export function parseInlineMarkdown(input: string, depth = 0): MdInlineNode[] {
  if (!input) return [];
  if (depth > 8) return [{ type: "text", text: input }];

  const nodes: MdInlineNode[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    // Hard/soft line breaks preserved within paragraphs
    if (ch === "\n") {
      nodes.push({ type: "break" });
      i += 1;
      continue;
    }

    // Backslash escape for punctuation
    if (ch === "\\" && i + 1 < input.length && /[\\`*_{}[\]()#+\-.!|~>]/.test(input[i + 1])) {
      pushText(nodes, input[i + 1]);
      i += 2;
      continue;
    }

    // Preserve 3+ consecutive underscores verbatim as IELTS blank markers (______)
    if (ch === "_" && input.startsWith("___", i)) {
      let end = i;
      while (end < input.length && input[end] === "_") end += 1;
      pushText(nodes, input.slice(i, end));
      i = end;
      continue;
    }

    // Inline code (`code`)
    if (ch === "`") {
      const closeIdx = input.indexOf("`", i + 1);
      if (closeIdx > i + 1) {
        nodes.push({ type: "code", text: input.slice(i + 1, closeIdx) });
        i = closeIdx + 1;
        continue;
      }
    }

    // Safe Markdown link: [label](https://...)
    if (ch === "[") {
      const closeBracket = input.indexOf("]", i + 1);
      if (closeBracket > i + 1 && input[closeBracket + 1] === "(") {
        const closeParen = input.indexOf(")", closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          const labelRaw = input.slice(i + 1, closeBracket);
          const hrefRaw = input.slice(closeBracket + 2, closeParen);
          const safeHref = isSafeHref(hrefRaw);
          if (safeHref) {
            nodes.push({
              type: "link",
              href: safeHref,
              children: parseInlineMarkdown(labelRaw, depth + 1),
            });
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    // Bold + Italic (***text***)
    if (input.startsWith("***", i) && i + 3 < input.length && !/\s/.test(input[i + 3])) {
      const closeIdx = findClosingDelimiter(input, i + 3, "***", false);
      if (closeIdx > i + 3) {
        nodes.push({
          type: "strong",
          children: [
            {
              type: "em",
              children: parseInlineMarkdown(input.slice(i + 3, closeIdx), depth + 1),
            },
          ],
        });
        i = closeIdx + 3;
        continue;
      }
    }

    // Bold (**text**)
    if (input.startsWith("**", i) && i + 2 < input.length && !/\s/.test(input[i + 2])) {
      const closeIdx = findClosingDelimiter(input, i + 2, "**", false);
      if (closeIdx > i + 2) {
        nodes.push({
          type: "strong",
          children: parseInlineMarkdown(input.slice(i + 2, closeIdx), depth + 1),
        });
        i = closeIdx + 2;
        continue;
      }
    }

    // Bold (__text__) with strict word-boundary & non-underscore guard
    if (
      input.startsWith("__", i) &&
      i + 2 < input.length &&
      !/\s/.test(input[i + 2]) &&
      input[i + 2] !== "_" &&
      (i === 0 || !WORD_CHAR_RE.test(input[i - 1]))
    ) {
      const closeIdx = findClosingDelimiter(input, i + 2, "__", true);
      if (closeIdx > i + 2) {
        nodes.push({
          type: "strong",
          children: parseInlineMarkdown(input.slice(i + 2, closeIdx), depth + 1),
        });
        i = closeIdx + 2;
        continue;
      }
    }

    // Strikethrough (~~text~~)
    if (input.startsWith("~~", i) && i + 2 < input.length && !/\s/.test(input[i + 2])) {
      const closeIdx = findClosingDelimiter(input, i + 2, "~~", false);
      if (closeIdx > i + 2) {
        nodes.push({
          type: "del",
          children: parseInlineMarkdown(input.slice(i + 2, closeIdx), depth + 1),
        });
        i = closeIdx + 2;
        continue;
      }
    }

    // Italic (*text*)
    if (ch === "*" && i + 1 < input.length && !/\s/.test(input[i + 1]) && input[i + 1] !== "*") {
      const closeIdx = findClosingDelimiter(input, i + 1, "*", false);
      if (closeIdx > i + 1) {
        nodes.push({
          type: "em",
          children: parseInlineMarkdown(input.slice(i + 1, closeIdx), depth + 1),
        });
        i = closeIdx + 1;
        continue;
      }
    }

    // Italic (_text_) with strict word-boundary & non-underscore guard
    if (
      ch === "_" &&
      i + 1 < input.length &&
      !/\s/.test(input[i + 1]) &&
      input[i + 1] !== "_" &&
      (i === 0 || !WORD_CHAR_RE.test(input[i - 1]))
    ) {
      const closeIdx = findClosingDelimiter(input, i + 1, "_", true);
      if (closeIdx > i + 1) {
        nodes.push({
          type: "em",
          children: parseInlineMarkdown(input.slice(i + 1, closeIdx), depth + 1),
        });
        i = closeIdx + 1;
        continue;
      }
    }

    pushText(nodes, ch);
    i += 1;
  }

  return nodes;
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) trimmed = trimmed.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
      cur += "|";
      i += 1;
      continue;
    }
    if (trimmed[i] === "|") {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += trimmed[i];
  }
  cells.push(cur.trim());
  return cells;
}

function parseTableSeparator(line: string): MdTableAlign[] | null {
  if (!line.includes("|")) return null;
  const cells = splitTableRow(line);
  if (cells.length < 2) return null;
  const aligns: MdTableAlign[] = [];
  for (const rawCell of cells) {
    const c = rawCell.replace(/\s+/g, "");
    if (!TABLE_DELIM_CELL_RE.test(c)) return null;
    if (c.startsWith(":") && c.endsWith(":")) aligns.push("center");
    else if (c.endsWith(":")) aligns.push("right");
    else aligns.push("left");
  }
  return aligns;
}

function isTableStart(lines: string[], idx: number): MdTableAlign[] | null {
  if (idx + 1 >= lines.length) return null;
  if (!lines[idx].includes("|")) return null;
  const headerCells = splitTableRow(lines[idx]);
  if (headerCells.length < 2) return null;
  const sep = parseTableSeparator(lines[idx + 1]);
  if (!sep || sep.length !== headerCells.length) return null;
  return sep;
}

function parseListEntry(
  line: string,
): { indent: number; ordered: boolean; start: number; text: string } | null {
  const uMatch = line.match(UNORDERED_ITEM_RE);
  if (uMatch) {
    return {
      indent: uMatch[1].replace(/\t/g, "  ").length,
      ordered: false,
      start: 1,
      text: uMatch[2],
    };
  }
  const oMatch = line.match(ORDERED_ITEM_RE);
  if (oMatch) {
    return {
      indent: oMatch[1].replace(/\t/g, "  ").length,
      ordered: true,
      start: Number(oMatch[2]) || 1,
      text: oMatch[3],
    };
  }
  return null;
}

function parseListBlock(
  lines: string[],
  startIdx: number,
  baseIndent: number,
  ordered: boolean,
): { block: MdListBlock; nextIdx: number } {
  const items: MdListItem[] = [];
  let firstStart = 1;
  let i = startIdx;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) break;
    const entry = parseListEntry(line);
    if (!entry) break;

    if (entry.indent < baseIndent) break;

    if (entry.indent > baseIndent) {
      if (items.length === 0) break;
      const nested = parseListBlock(lines, i, entry.indent, entry.ordered);
      items[items.length - 1].subLists.push(nested.block);
      i = nested.nextIdx;
      continue;
    }

    if (entry.ordered !== ordered) break;
    if (items.length === 0) firstStart = entry.start;

    const textParts = [entry.text.trim()];
    i += 1;

    // Collect indented continuation lines (not starting a new list item)
    while (i < lines.length) {
      const nextLine = lines[i];
      if (!nextLine.trim()) break;
      if (parseListEntry(nextLine)) break;
      const leadingSpaces = (nextLine.match(/^(\s*)/)?.[1] ?? "").replace(/\t/g, "  ").length;
      if (leadingSpaces > baseIndent) {
        textParts.push(nextLine.trim());
        i += 1;
      } else {
        break;
      }
    }

    items.push({
      children: parseInlineMarkdown(textParts.join("\n")),
      subLists: [],
    });
  }

  return {
    block: { type: "list", ordered, start: firstStart, items },
    nextIdx: i,
  };
}

function isBlockBoundary(lines: string[], idx: number): boolean {
  const line = lines[idx];
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (FENCE_RE.test(trimmed)) return true;
  if (HEADING_RE.test(trimmed)) return true;
  if (HR_RE.test(trimmed)) return true;
  if (trimmed.startsWith(">")) return true;
  if (parseListEntry(line) !== null) return true;
  if (isTableStart(lines, idx) !== null) return true;
  return false;
}

/**
 * Parses GitHub-Flavored Markdown into a pure AST (safe for React rendering with zero raw HTML).
 */
export function parseMarkdownBlocks(input: string): MdBlockNode[] {
  if (!input || !input.trim()) return [];
  const lines = input.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MdBlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(FENCE_RE);
    if (fenceMatch) {
      const lang = fenceMatch[1] ?? "";
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: "code_block", lang, code: codeLines.join("\n") });
      continue;
    }

    // ATX Heading (# to ####)
    const headingMatch = trimmed.match(HEADING_RE);
    if (headingMatch) {
      const level = Math.min(4, Math.max(1, headingMatch[1].length)) as 1 | 2 | 3 | 4;
      blocks.push({
        type: "heading",
        level,
        children: parseInlineMarkdown(headingMatch[2]),
      });
      i += 1;
      continue;
    }

    // Horizontal rule (--- or ***, never ___ so IELTS blank lines stay intact)
    if (HR_RE.test(trimmed)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // Blockquote (> ...)
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const qTrimmed = lines[i].trim();
        if (qTrimmed.startsWith(">")) {
          quoteLines.push(qTrimmed.replace(/^>\s?/, ""));
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({
        type: "blockquote",
        blocks: parseMarkdownBlocks(quoteLines.join("\n")),
      });
      continue;
    }

    // GFM Table
    const tableAligns = isTableStart(lines, i);
    if (tableAligns) {
      const headerCells = splitTableRow(lines[i]).map((cell) => parseInlineMarkdown(cell));
      const rows: MdInlineNode[][][] = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = lines[i];
        if (!rowLine.trim() || !rowLine.includes("|")) break;
        const rawCells = splitTableRow(rowLine);
        const normalized: MdInlineNode[][] = [];
        for (let c = 0; c < tableAligns.length; c++) {
          normalized.push(parseInlineMarkdown(rawCells[c] ?? ""));
        }
        rows.push(normalized);
        i += 1;
      }
      blocks.push({
        type: "table",
        alignments: tableAligns,
        headers: headerCells,
        rows,
      });
      continue;
    }

    // Unordered or Ordered List
    const listEntry = parseListEntry(line);
    if (listEntry) {
      const { block, nextIdx } = parseListBlock(lines, i, listEntry.indent, listEntry.ordered);
      blocks.push(block);
      i = nextIdx;
      continue;
    }

    // Paragraph (preserves soft line breaks inside a paragraph until blank line or block boundary)
    const paraLines: string[] = [line];
    i += 1;
    while (i < lines.length && !isBlockBoundary(lines, i)) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push({
      type: "paragraph",
      children: parseInlineMarkdown(paraLines.join("\n")),
    });
  }

  return blocks;
}

/**
 * Extracts exact concatenated visible text from inline AST nodes (matches DOM Range.toString()).
 */
export function extractInlinePlainText(nodes: readonly MdInlineNode[]): string {
  let out = "";
  for (const node of nodes) {
    switch (node.type) {
      case "text":
      case "code":
        out += node.text;
        break;
      case "strong":
      case "em":
      case "del":
      case "link":
        out += extractInlinePlainText(node.children);
        break;
      case "break":
        break;
    }
  }
  return out;
}

function extractListPlainText(list: MdListBlock): string {
  let out = "";
  for (const item of list.items) {
    out += extractInlinePlainText(item.children);
    for (const sub of item.subLists) {
      out += extractListPlainText(sub);
    }
  }
  return out;
}

/**
 * Extracts exact concatenated visible text from block AST nodes in DOM render order
 * so passage highlight offsets (`preRange.toString().length`) match 1:1 with zero drift.
 */
export function extractMarkdownPlainText(blocks: readonly MdBlockNode[]): string {
  let out = "";
  for (const block of blocks) {
    switch (block.type) {
      case "heading":
      case "paragraph":
        out += extractInlinePlainText(block.children);
        break;
      case "list":
        out += extractListPlainText(block);
        break;
      case "table":
        for (const h of block.headers) out += extractInlinePlainText(h);
        for (const row of block.rows) {
          for (const cell of row) out += extractInlinePlainText(cell);
        }
        break;
      case "blockquote":
        out += extractMarkdownPlainText(block.blocks);
        break;
      case "code_block":
        out += block.code;
        break;
      case "hr":
        break;
    }
  }
  return out;
}

/**
 * Strips inline Markdown syntax into clean plain text (e.g. for native `<option>` elements).
 */
export function stripMarkdownInline(input: string): string {
  if (!input) return "";
  return extractInlinePlainText(parseInlineMarkdown(input));
}

export type MarkdownToolbarAction =
  | "bold"
  | "italic"
  | "heading"
  | "bullet"
  | "numbered"
  | "quote"
  | "table"
  | "blank";

/**
 * Applies a Markdown formatting toolbar action to a textarea selection,
 * returning the updated text and cursor selection bounds.
 */
export function applyMarkdownAction(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  action: MarkdownToolbarAction,
): { value: string; selectionStart: number; selectionEnd: number } {
  const start = Math.max(0, Math.min(value.length, selectionStart));
  const end = Math.max(start, Math.min(value.length, selectionEnd));
  const before = value.slice(0, start);
  const selected = value.slice(start, end);
  const after = value.slice(end);

  const wrap = (prefix: string, suffix: string, fallback: string) => {
    const inner = selected || fallback;
    const nextValue = `${before}${prefix}${inner}${suffix}${after}`;
    return {
      value: nextValue,
      selectionStart: start + prefix.length,
      selectionEnd: start + prefix.length + inner.length,
    };
  };

  const prefixLines = (makePrefix: (idx: number) => string, fallback: string) => {
    const content = selected || fallback;
    const formatted = content
      .split("\n")
      .map((line, idx) => `${makePrefix(idx)}${line}`)
      .join("\n");
    const needsLeadingNewline = before.length > 0 && !before.endsWith("\n");
    const leading = needsLeadingNewline ? "\n" : "";
    const nextValue = `${before}${leading}${formatted}${after}`;
    const nextStart = start + leading.length;
    return {
      value: nextValue,
      selectionStart: nextStart,
      selectionEnd: nextStart + formatted.length,
    };
  };

  switch (action) {
    case "bold":
      return wrap("**", "**", "bold text");
    case "italic":
      return wrap("*", "*", "italic text");
    case "heading":
      return prefixLines(() => "## ", "Heading");
    case "bullet":
      return prefixLines(() => "- ", "List item");
    case "numbered":
      return prefixLines((idx) => `${idx + 1}. `, "List item");
    case "quote":
      return prefixLines(() => "> ", "Quoted note");
    case "table": {
      const snippet =
        "| Column 1 | Column 2 |\n| --- | --- |\n| Item 1 | ______ |\n| Item 2 | ______ |";
      const leading = before.length === 0 ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
      const trailing = after.length === 0 || after.startsWith("\n") ? "" : "\n\n";
      const nextValue = `${before}${leading}${snippet}${trailing}${after}`;
      const cursorStart = start + leading.length + 2;
      return {
        value: nextValue,
        selectionStart: cursorStart,
        selectionEnd: cursorStart + "Column 1".length,
      };
    }
    case "blank": {
      const token = "______";
      const nextValue = `${before}${token}${after}`;
      const cursor = start + token.length;
      return {
        value: nextValue,
        selectionStart: cursor,
        selectionEnd: cursor,
      };
    }
  }
}
