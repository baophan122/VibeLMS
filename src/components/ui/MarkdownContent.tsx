"use client";

import { Fragment, useMemo, type ReactNode } from "react";
import { Bookmark, StickyNote } from "lucide-react";
import {
  extractMarkdownPlainText,
  parseInlineMarkdown,
  parseMarkdownBlocks,
  type MdBlockNode,
  type MdInlineNode,
  type MdListBlock,
} from "@/lib/markdown/parse-markdown";
import {
  slicePassageMarks,
  type PassageMark,
  type PassageSegment,
} from "@/lib/ielts/passage-marks";
import {
  findInlineSlotMatchesInText,
  matchPureInlineSlotMarker,
} from "@/lib/ielts/listening-layout";

export interface MarkdownMarkConfig {
  marks: PassageMark[];
  pulseMarkId?: string | null;
  onOpenMark?: (el: HTMLElement, markIds: string[]) => void;
  labels?: {
    highlight: string;
    note: string;
    bookmark: string;
  };
}

interface MarkCursor {
  offset: number;
  segments: PassageSegment[];
  segIdx: number;
  config: MarkdownMarkConfig;
}

interface InlineSlotContext {
  renderer: (markerNumber: number) => ReactNode;
  allowedNumbers?: ReadonlySet<number>;
  renderedNumbers: Set<number>;
}

const TRAILING_BLANK_RE = /(?:_{3,}|…{2,})[ \t]*$/;
const LEADING_BLANK_RE = /^[ \t]*(?:_{3,}|…{2,})/;

function advanceMarkCursor(cursor: MarkCursor | null, length: number): void {
  if (!cursor || length <= 0) return;
  cursor.offset += length;
  while (
    cursor.segIdx < cursor.segments.length &&
    cursor.segments[cursor.segIdx].end <= cursor.offset
  ) {
    cursor.segIdx += 1;
  }
}

function renderTextLeaf(
  text: string,
  cursor: MarkCursor | null,
  slotCtx: InlineSlotContext | null,
  keyPrefix: string,
): ReactNode {
  if (!text) return null;
  if (!slotCtx) {
    return cursor ? renderMarkedLeafText(text, cursor, keyPrefix) : text;
  }

  const matches = findInlineSlotMatchesInText(text, slotCtx.allowedNumbers);
  if (matches.length === 0) {
    return cursor ? renderMarkedLeafText(text, cursor, keyPrefix) : text;
  }

  const out: ReactNode[] = [];
  let pos = 0;

  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i];
    if (slotCtx.renderedNumbers.has(m.number)) continue;
    slotCtx.renderedNumbers.add(m.number);

    if (m.start > pos) {
      const before = text.slice(pos, m.start);
      out.push(
        <Fragment key={`${keyPrefix}-t${pos}`}>
          {cursor ? renderMarkedLeafText(before, cursor, `${keyPrefix}-t${pos}`) : before}
        </Fragment>,
      );
    }

    advanceMarkCursor(cursor, m.rawText.length);
    out.push(
      <span
        key={`${keyPrefix}-slot-${m.number}`}
        className="vibe-inline-note-slot-host"
        data-inline-slot-len={m.rawText.length}
      >
        {slotCtx.renderer(m.number)}
      </span>,
    );
    pos = m.end;
  }

  if (out.length === 0) {
    return cursor ? renderMarkedLeafText(text, cursor, keyPrefix) : text;
  }

  if (pos < text.length) {
    const tail = text.slice(pos);
    out.push(
      <Fragment key={`${keyPrefix}-tail`}>
        {cursor ? renderMarkedLeafText(tail, cursor, `${keyPrefix}-tail`) : tail}
      </Fragment>,
    );
  }

  return out;
}

function renderMarkedLeafText(text: string, cursor: MarkCursor, keyPrefix: string): ReactNode {
  if (!text) return null;
  const leafStart = cursor.offset;
  const leafEnd = leafStart + text.length;
  cursor.offset = leafEnd;

  const { segments, config } = cursor;
  while (cursor.segIdx < segments.length && segments[cursor.segIdx].end <= leafStart) {
    cursor.segIdx += 1;
  }

  const out: ReactNode[] = [];
  let pos = leafStart;
  let si = cursor.segIdx;

  while (pos < leafEnd && si < segments.length) {
    const seg = segments[si];
    if (seg.start >= leafEnd) break;
    const overlapStart = Math.max(pos, seg.start);
    const overlapEnd = Math.min(leafEnd, seg.end);
    if (overlapEnd > overlapStart) {
      const slice = text.slice(overlapStart - leafStart, overlapEnd - leafStart);
      if (seg.marks.length === 0) {
        out.push(<Fragment key={`${keyPrefix}-${overlapStart}`}>{slice}</Fragment>);
      } else {
        const highlighted = seg.marks.filter((m) => m.highlighted);
        const topHl = highlighted[highlighted.length - 1];
        const hasBookmark = seg.marks.some((m) => m.bookmarked);
        const hasNote = seg.marks.some((m) => Boolean(m.note));
        const isPulsing =
          config.pulseMarkId != null && seg.marks.some((m) => m.id === config.pulseMarkId);
        const classes = [
          topHl ? `ielts-hl-${topHl.color}` : "",
          hasBookmark ? "ielts-bookmark-mark" : "",
          hasNote ? "ielts-note-mark" : "",
          isPulsing ? "ielts-mark-pulse" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const segMarkIds = seg.marks.map((m) => m.id);
        const isSegmentEnd = overlapEnd === seg.end;
        const ariaText =
          seg.marks
            .map((m) =>
              [
                m.bookmarked ? (config.labels?.bookmark ?? "Bookmark") : "",
                m.note ? `${config.labels?.note ?? "Note"}: ${m.note}` : "",
              ]
                .filter(Boolean)
                .join(" · "),
            )
            .filter(Boolean)
            .join(" | ") ||
          config.labels?.highlight ||
          "Highlight";

        out.push(
          <mark
            key={`${keyPrefix}-${overlapStart}`}
            role="button"
            tabIndex={0}
            data-mark-id={segMarkIds.join(" ")}
            className={classes}
            style={!topHl ? { backgroundColor: "transparent", color: "inherit" } : undefined}
            aria-label={ariaText}
            onClick={(e) => {
              e.stopPropagation();
              const sel = window.getSelection();
              if (sel && !sel.isCollapsed) return;
              config.onOpenMark?.(e.currentTarget as HTMLElement, segMarkIds);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                config.onOpenMark?.(e.currentTarget as HTMLElement, segMarkIds);
              }
            }}
          >
            {slice}
            {hasNote && isSegmentEnd && (
              <StickyNote
                className="ml-0.5 inline h-3 w-3 align-text-top text-vibe-secondary"
                aria-hidden="true"
              />
            )}
            {hasBookmark && isSegmentEnd && (
              <Bookmark
                className="ml-0.5 inline h-3 w-3 align-text-top text-vibe-brand"
                fill="currentColor"
                aria-hidden="true"
              />
            )}
          </mark>,
        );
      }
      pos = overlapEnd;
    }
    if (seg.end <= leafEnd) {
      si += 1;
    } else {
      break;
    }
  }

  cursor.segIdx = si;
  if (pos < leafEnd) {
    out.push(<Fragment key={`${keyPrefix}-tail`}>{text.slice(pos - leafStart)}</Fragment>);
  }
  return out;
}

function extractPureStrongSlot(
  node: MdInlineNode,
  slotCtx: InlineSlotContext | null,
): { number: number; rawText: string } | null {
  if (!slotCtx || node.type !== "strong" || node.children.length !== 1) return null;
  const child = node.children[0];
  if (child.type !== "text") return null;
  const parsed = matchPureInlineSlotMarker(child.text);
  if (!parsed) return null;
  if (slotCtx.allowedNumbers && !slotCtx.allowedNumbers.has(parsed.number)) return null;
  return parsed;
}

function collectSiblingSlotNumbers(
  node: MdInlineNode,
  allowedNumbers: ReadonlySet<number> | undefined,
  out: Set<number>,
): void {
  switch (node.type) {
    case "text":
      for (const m of findInlineSlotMatchesInText(node.text, allowedNumbers)) {
        out.add(m.number);
      }
      break;
    case "strong":
    case "em":
    case "del":
      for (const child of node.children) {
        collectSiblingSlotNumbers(child, allowedNumbers, out);
      }
      break;
    case "code":
    case "link":
    case "break":
      break;
  }
}

function renderInlineNodes(
  nodes: readonly MdInlineNode[],
  cursor: MarkCursor | null,
  slotCtx: InlineSlotContext | null,
  keyPrefix: string,
): ReactNode[] {
  let plannedStrongSlots: Map<
    number,
    { number: number; rawText: string; absorbedBefore: number; absorbedAfter: number }
  > | null = null;
  let trimStartByIdx: number[] | null = null;
  let trimEndByIdx: number[] | null = null;

  if (slotCtx && nodes.length > 0) {
    const claimedInArray = new Set<number>();
    for (let idx = 0; idx < nodes.length; idx += 1) {
      const strongSlot = extractPureStrongSlot(nodes[idx], slotCtx);
      if (!strongSlot) {
        collectSiblingSlotNumbers(nodes[idx], slotCtx.allowedNumbers, claimedInArray);
        continue;
      }
      if (
        slotCtx.renderedNumbers.has(strongSlot.number) ||
        claimedInArray.has(strongSlot.number)
      ) {
        continue;
      }
      claimedInArray.add(strongSlot.number);
      if (!plannedStrongSlots) {
        plannedStrongSlots = new Map();
        trimStartByIdx = new Array<number>(nodes.length).fill(0);
        trimEndByIdx = new Array<number>(nodes.length).fill(0);
      }

      let absorbedBefore = 0;
      const prevNode = idx > 0 ? nodes[idx - 1] : null;
      if (prevNode && prevNode.type === "text" && trimStartByIdx && trimEndByIdx) {
        const availableStart = trimStartByIdx[idx - 1];
        const prevMatches = findInlineSlotMatchesInText(prevNode.text, slotCtx.allowedNumbers);
        const safeStart = Math.max(
          availableStart,
          prevMatches.length > 0 ? prevMatches[prevMatches.length - 1].end : 0,
        );
        const tailMatch = TRAILING_BLANK_RE.exec(prevNode.text.slice(safeStart));
        if (tailMatch && tailMatch[0].length > 0) {
          absorbedBefore = tailMatch[0].length;
          trimEndByIdx[idx - 1] += absorbedBefore;
        }
      }

      let absorbedAfter = 0;
      const nextNode = idx + 1 < nodes.length ? nodes[idx + 1] : null;
      if (nextNode && nextNode.type === "text" && trimStartByIdx) {
        const nextMatches = findInlineSlotMatchesInText(nextNode.text, slotCtx.allowedNumbers);
        const leadMatch = LEADING_BLANK_RE.exec(nextNode.text);
        if (
          leadMatch &&
          leadMatch[0].length > 0 &&
          (nextMatches.length === 0 || nextMatches[0].start >= leadMatch[0].length)
        ) {
          absorbedAfter = leadMatch[0].length;
          trimStartByIdx[idx + 1] = absorbedAfter;
        }
      }

      plannedStrongSlots.set(idx, {
        number: strongSlot.number,
        rawText: strongSlot.rawText,
        absorbedBefore,
        absorbedAfter,
      });
    }
  }

  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-i${idx}`;
    const plannedStrong = plannedStrongSlots?.get(idx);
    if (plannedStrong && slotCtx && !slotCtx.renderedNumbers.has(plannedStrong.number)) {
      slotCtx.renderedNumbers.add(plannedStrong.number);
      const totalRawLen =
        plannedStrong.absorbedBefore +
        plannedStrong.rawText.length +
        plannedStrong.absorbedAfter;
      advanceMarkCursor(cursor, totalRawLen);
      return (
        <span
          key={key}
          className="vibe-inline-note-slot-host"
          data-inline-slot-len={totalRawLen}
        >
          {slotCtx.renderer(plannedStrong.number)}
        </span>
      );
    }

    switch (node.type) {
      case "text": {
        const tStart = trimStartByIdx ? trimStartByIdx[idx] : 0;
        const tEnd = trimEndByIdx ? trimEndByIdx[idx] : 0;
        const effectiveText =
          tStart > 0 || tEnd > 0
            ? node.text.slice(tStart, Math.max(tStart, node.text.length - tEnd))
            : node.text;
        return (
          <Fragment key={key}>
            {renderTextLeaf(effectiveText, cursor, slotCtx, key)}
          </Fragment>
        );
      }
      case "strong":
        return (
          <strong key={key}>
            {renderInlineNodes(node.children, cursor, slotCtx, key)}
          </strong>
        );
      case "em":
        return (
          <em key={key}>
            {renderInlineNodes(node.children, cursor, slotCtx, key)}
          </em>
        );
      case "del":
        return (
          <del key={key}>
            {renderInlineNodes(node.children, cursor, slotCtx, key)}
          </del>
        );
      case "code":
        return (
          <code key={key}>
            {cursor ? renderMarkedLeafText(node.text, cursor, key) : node.text}
          </code>
        );
      case "link":
        return (
          <a key={key} href={node.href} target="_blank" rel="noopener noreferrer" className="vibe-link underline">
            {renderInlineNodes(node.children, cursor, null, key)}
          </a>
        );
      case "break":
        return <br key={key} />;
    }
  });
}

function renderListBlock(
  list: MdListBlock,
  cursor: MarkCursor | null,
  slotCtx: InlineSlotContext | null,
  keyPrefix: string,
): ReactNode {
  const Tag = list.ordered ? "ol" : "ul";
  return (
    <Tag
      key={keyPrefix}
      start={list.ordered && list.start !== 1 ? list.start : undefined}
    >
      {list.items.map((item, idx) => {
        const itemKey = `${keyPrefix}-li${idx}`;
        return (
          <li key={itemKey}>
            {renderInlineNodes(item.children, cursor, slotCtx, itemKey)}
            {item.subLists.map((sub, si) =>
              renderListBlock(sub, cursor, slotCtx, `${itemKey}-sub${si}`),
            )}
          </li>
        );
      })}
    </Tag>
  );
}

function renderBlockNodes(
  blocks: readonly MdBlockNode[],
  cursor: MarkCursor | null,
  slotCtx: InlineSlotContext | null,
  keyPrefix: string,
): ReactNode[] {
  return blocks.map((block, idx) => {
    const key = `${keyPrefix}-b${idx}`;
    switch (block.type) {
      case "heading": {
        const content = renderInlineNodes(block.children, cursor, slotCtx, key);
        if (block.level === 1) return <h1 key={key}>{content}</h1>;
        if (block.level === 2) return <h2 key={key}>{content}</h2>;
        if (block.level === 3) return <h3 key={key}>{content}</h3>;
        return <h4 key={key}>{content}</h4>;
      }
      case "paragraph":
        return <p key={key}>{renderInlineNodes(block.children, cursor, slotCtx, key)}</p>;
      case "list":
        return renderListBlock(block, cursor, slotCtx, key);
      case "table":
        return (
          <div key={key} className="vibe-md-table-wrap">
            <table>
              <thead>
                <tr>
                  {block.headers.map((cell, ci) => (
                    <th
                      key={`${key}-th${ci}`}
                      style={{ textAlign: block.alignments[ci] ?? "left" }}
                    >
                      {renderInlineNodes(cell, cursor, slotCtx, `${key}-th${ci}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, ri) => (
                  <tr key={`${key}-tr${ri}`}>
                    {row.map((cell, ci) => (
                      <td
                        key={`${key}-td${ri}-${ci}`}
                        style={{ textAlign: block.alignments[ci] ?? "left" }}
                      >
                        {renderInlineNodes(cell, cursor, slotCtx, `${key}-td${ri}-${ci}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case "blockquote":
        return (
          <blockquote key={key}>
            {renderBlockNodes(block.blocks, cursor, slotCtx, `${key}-q`)}
          </blockquote>
        );
      case "code_block":
        return (
          <pre key={key}>
            <code>{cursor ? renderMarkedLeafText(block.code, cursor, key) : block.code}</code>
          </pre>
        );
      case "hr":
        return <hr key={key} />;
    }
  });
}

/**
 * Renders safe, IELTS-aware GitHub-Flavored Markdown as pure React elements
 * (zero `dangerouslySetInnerHTML`, zero XSS risk). Supports inline mode for
 * prompts/options/instructions, optional passage highlighting marks with exact
 * DOM character offset preservation, and optional inline `[N]` blank slots for
 * interactive Listening notes & tables.
 */
export function MarkdownContent({
  content,
  inline = false,
  className = "",
  markConfig,
  inlineSlotRenderer,
  inlineSlotNumbers,
}: {
  content: string | null | undefined;
  inline?: boolean;
  className?: string;
  markConfig?: MarkdownMarkConfig;
  inlineSlotRenderer?: (markerNumber: number) => ReactNode;
  inlineSlotNumbers?: ReadonlySet<number>;
}) {
  const inlineNodes = useMemo(
    () => (inline && content ? parseInlineMarkdown(content) : null),
    [inline, content],
  );
  const blockNodes = useMemo(
    () => (!inline && content ? parseMarkdownBlocks(content) : null),
    [inline, content],
  );
  const markSegments = useMemo(() => {
    if (!markConfig || !blockNodes || markConfig.marks.length === 0) return null;
    const plain = extractMarkdownPlainText(blockNodes);
    return slicePassageMarks(plain, markConfig.marks);
  }, [markConfig, blockNodes]);

  if (!content) return null;

  const slotCtx: InlineSlotContext | null = inlineSlotRenderer
    ? {
        renderer: inlineSlotRenderer,
        allowedNumbers: inlineSlotNumbers,
        renderedNumbers: new Set<number>(),
      }
    : null;

  if (inline && inlineNodes) {
    return (
      <span className={className ? `vibe-markdown-inline ${className}` : "vibe-markdown-inline"}>
        {renderInlineNodes(inlineNodes, null, slotCtx, "in")}
      </span>
    );
  }

  if (!blockNodes || blockNodes.length === 0) return null;

  const cursor: MarkCursor | null =
    markConfig && markSegments
      ? { offset: 0, segments: markSegments, segIdx: 0, config: markConfig }
      : null;

  return (
    <div className={className ? `vibe-markdown ${className}` : "vibe-markdown"}>
      {renderBlockNodes(blockNodes, cursor, slotCtx, "md")}
    </div>
  );
}
