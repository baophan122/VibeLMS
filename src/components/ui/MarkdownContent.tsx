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

function renderInlineNodes(
  nodes: readonly MdInlineNode[],
  cursor: MarkCursor | null,
  keyPrefix: string,
): ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-i${idx}`;
    switch (node.type) {
      case "text":
        return cursor ? (
          <Fragment key={key}>{renderMarkedLeafText(node.text, cursor, key)}</Fragment>
        ) : (
          <Fragment key={key}>{node.text}</Fragment>
        );
      case "strong":
        return <strong key={key}>{renderInlineNodes(node.children, cursor, key)}</strong>;
      case "em":
        return <em key={key}>{renderInlineNodes(node.children, cursor, key)}</em>;
      case "del":
        return <del key={key}>{renderInlineNodes(node.children, cursor, key)}</del>;
      case "code":
        return (
          <code key={key}>
            {cursor ? renderMarkedLeafText(node.text, cursor, key) : node.text}
          </code>
        );
      case "link":
        return (
          <a key={key} href={node.href} target="_blank" rel="noopener noreferrer" className="vibe-link underline">
            {renderInlineNodes(node.children, cursor, key)}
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
            {renderInlineNodes(item.children, cursor, itemKey)}
            {item.subLists.map((sub, si) =>
              renderListBlock(sub, cursor, `${itemKey}-sub${si}`),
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
  keyPrefix: string,
): ReactNode[] {
  return blocks.map((block, idx) => {
    const key = `${keyPrefix}-b${idx}`;
    switch (block.type) {
      case "heading": {
        const content = renderInlineNodes(block.children, cursor, key);
        if (block.level === 1) return <h1 key={key}>{content}</h1>;
        if (block.level === 2) return <h2 key={key}>{content}</h2>;
        if (block.level === 3) return <h3 key={key}>{content}</h3>;
        return <h4 key={key}>{content}</h4>;
      }
      case "paragraph":
        return <p key={key}>{renderInlineNodes(block.children, cursor, key)}</p>;
      case "list":
        return renderListBlock(block, cursor, key);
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
                      {renderInlineNodes(cell, cursor, `${key}-th${ci}`)}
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
                        {renderInlineNodes(cell, cursor, `${key}-td${ri}-${ci}`)}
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
            {renderBlockNodes(block.blocks, cursor, `${key}-q`)}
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
 * prompts/options/instructions and optional passage highlighting marks with
 * exact DOM character offset preservation.
 */
export function MarkdownContent({
  content,
  inline = false,
  className = "",
  markConfig,
}: {
  content: string | null | undefined;
  inline?: boolean;
  className?: string;
  markConfig?: MarkdownMarkConfig;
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

  if (inline && inlineNodes) {
    return (
      <span className={className ? `vibe-markdown-inline ${className}` : "vibe-markdown-inline"}>
        {renderInlineNodes(inlineNodes, null, "in")}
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
      {renderBlockNodes(blockNodes, cursor, "md")}
    </div>
  );
}
