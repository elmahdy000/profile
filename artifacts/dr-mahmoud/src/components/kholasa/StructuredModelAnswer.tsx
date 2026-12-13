import React from "react";
import { cn } from "@/lib/utils";
import { BidiStatement } from "./BidiStatement";
import { isPrimarilyEnglish, splitModelAnswerTranslation } from "./kholasa-speech";

const ABBREVIATIONS_REGEX =
  /\b(?:e\.g|i\.e|etc|vs|Dr|Mr|Mrs|Ms|Prof|No|Fig|Eq|Sec|Ch|Vol|Inc|Ltd|Co|Jr|Sr|St|U\.S|U\.K|p|pp)\./gi;

const INLINE_NUMBERED_REGEX = /(?:\s+)(?=(?:\(?\d{1,2}\)?[.)]\s+|[①②③④⑤⑥⑦⑧⑨⑩]\s*))/g;

const LEADING_MARKER_REGEX =
  /^(?:[\s•●▪▸‣◦\-–—*]+|\(?\d{1,2}\)?[.):\-]\s+|[①②③④⑤⑥⑦⑧⑨⑩]\s*)+/;

function stripLeadingMarker(line: string): string {
  return line.replace(LEADING_MARKER_REGEX, "").trim();
}

function capitalizeClauseIfNeeded(clause: string): string {
  if (!clause) return clause;
  // Only capitalize leading lowercase ASCII letter when it's an English clause split from a semicolon
  if (/^[a-z]/.test(clause) && !/^[a-z][a-zA-Z0-9_]*\s*[(=]/.test(clause)) {
    return clause.charAt(0).toUpperCase() + clause.slice(1);
  }
  return clause;
}

function mergeTinyFragments(parts: string[], minLength = 12): string[] {
  const merged: string[] = [];
  for (const raw of parts) {
    const item = raw.trim();
    if (!item) continue;
    if (merged.length > 0 && item.length < minLength) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${item}`;
    } else {
      merged.push(item);
    }
  }
  return merged;
}

/**
 * Splits a dense Model Answer into clean, readable bullet points when it contains
 * multiple lines, numbered items, semicolons, or multiple sentences.
 * Short single-sentence answers are returned as a single-element array.
 */
export function parseModelAnswerPoints(rawText?: string | null): string[] {
  if (!rawText) return [];
  const normalized = rawText.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];

  // 1. Respect explicit multi-line structure first
  if (normalized.includes("\n")) {
    const rawLines = normalized
      .split("\n")
      .map((line) => stripLeadingMarker(line))
      .filter(Boolean);
    if (rawLines.length >= 2) {
      return rawLines;
    }
  }

  // 2. Check for inline numbered points (e.g., "1) ... 2) ..." or "① ... ② ...")
  const inlineNumbered = normalized
    .split(INLINE_NUMBERED_REGEX)
    .map((part) => stripLeadingMarker(part))
    .filter(Boolean);
  if (inlineNumbered.length >= 2) {
    return mergeTinyFragments(inlineNumbered, 8);
  }

  // 3. Keep short single-paragraph definitions as a single clean line
  if (normalized.length < 85) {
    return [normalized];
  }

  // 4. Mask protected tokens (inline code, decimals, URLs/extensions, abbreviations)
  const placeholders: string[] = [];
  const mask = (match: string) => {
    const idx = placeholders.length;
    placeholders.push(match);
    return `__SMA_TOK_${idx}__`;
  };

  let safe = normalized
    .replace(/`[^`]+`/g, mask)
    .replace(/https?:\/\/\S+/gi, mask)
    .replace(/\b\d+\.\d+(?:\.\d+)?%?/g, mask)
    .replace(/\b[a-zA-Z0-9_-]+\.(?:html|css|js|ts|tsx|py|cpp|c|java|json|xml|sql|php|png|jpg|webp|svg|pdf|com|org|net|edu|gov)\b/gi, mask)
    .replace(ABBREVIATIONS_REGEX, mask);

  const unmask = (str: string) =>
    str.replace(/__SMA_TOK_(\d+)__/g, (_, i) => placeholders[Number(i)] ?? "");

  // Split by semicolons (; or Arabic ؛) and sentence boundaries (. ! ? ؟)
  const rawSegments = safe
    .split(/\s*[;؛]\s+|(?<=[.!?؟])\s+(?=[A-Z\u0600-\u06FF\u00AB"'`(])/g)
    .map((seg) => unmask(seg).trim())
    .map((seg) => stripLeadingMarker(seg))
    .map((seg) => capitalizeClauseIfNeeded(seg))
    .filter(Boolean);

  const points = mergeTinyFragments(rawSegments, 12);
  return points.length >= 2 ? points : [normalized];
}

function defaultEscapeHtml(input: string): string {
  return String(input || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Formats a Model Answer as clean inline HTML bullets (for A4 Memo Studio preview,
 * print HTML, and Word .doc export) when it splits into 2+ points; otherwise returns
 * escaped single-line HTML.
 */
export function formatModelAnswerBulletsHtml(
  text?: string | null,
  options?: {
    dir?: "rtl" | "ltr";
    bulletColor?: string;
    escapeHtml?: (value: string) => string;
  },
): string {
  const esc = options?.escapeHtml || defaultEscapeHtml;
  const raw = String(text || "").trim();
  if (!raw) return "";

  const points = parseModelAnswerPoints(raw);
  if (points.length < 2) {
    return esc(raw);
  }

  const dir = options?.dir || (isPrimarilyEnglish(raw) ? "ltr" : "rtl");
  const align = dir === "rtl" ? "right" : "left";
  const padSide = dir === "rtl" ? "padding-right" : "padding-left";
  const bulletColor = options?.bulletColor || "#16a34a";

  const itemsHtml = points
    .map(
      (pt) =>
        `<li style="margin:0.6mm 0;line-height:1.45;text-align:${align};"><span style="color:${bulletColor};font-weight:700;margin-inline-end:1.2mm;">•</span>${esc(pt)}</li>`,
    )
    .join("");

  return `<ul dir="${dir}" style="list-style:none;margin:0.8mm 0 0 0;padding:0;${padSide}:1mm;text-align:${align};">${itemsHtml}</ul>`;
}

export interface StructuredModelAnswerProps {
  text?: string | null;
  className?: string;
  itemClassName?: string;
  bulletClassName?: string;
  bulletColor?: string;
  style?: React.CSSProperties;
  dir?: "ltr" | "rtl" | "auto";
  useBidi?: boolean;
}

export function StructuredModelAnswer({
  text,
  className,
  itemClassName,
  bulletClassName = "bg-emerald-500",
  bulletColor,
  style,
  dir,
  useBidi = true,
}: StructuredModelAnswerProps) {
  if (!text || !text.trim()) return null;

  const { main: mainText, translation: translationText } = splitModelAnswerTranslation(text);
  const points = parseModelAnswerPoints(mainText);
  const resolvedDir =
    dir && dir !== "auto"
      ? dir
      : isPrimarilyEnglish(mainText)
        ? "ltr"
        : "rtl";

  const renderTranslation = () => {
    if (!translationText) return null;
    const transPoints = parseModelAnswerPoints(translationText);
    return (
      <div
        dir="rtl"
        className="mt-2 pt-2 border-t border-current/15 text-right space-y-1 text-foreground/85"
      >
        <span className="block text-[11px] font-extrabold text-[#2563EB] dark:text-blue-300">
          الترجمة العربية:
        </span>
        {transPoints.length < 2 ? (
          <div className="leading-relaxed">
            {useBidi ? <BidiStatement text={transPoints[0] || translationText} /> : transPoints[0] || translationText}
          </div>
        ) : (
          <ul className="list-none m-0 p-0 space-y-1">
            {transPoints.map((tp, tIdx) => (
              <li key={tIdx} className="flex items-start gap-2 leading-relaxed">
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-[0.58em] h-1.5 w-1.5 shrink-0 rounded-full",
                    !bulletColor && bulletClassName,
                  )}
                  style={bulletColor ? { backgroundColor: bulletColor } : undefined}
                />
                <span className="min-w-0 flex-1">
                  {useBidi ? <BidiStatement text={tp} /> : tp}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  if (points.length < 2) {
    return (
      <div className={className} style={style}>
        <div
          dir={resolvedDir}
          className={cn(
            "leading-relaxed",
            resolvedDir === "ltr" ? "text-left" : "text-right",
          )}
        >
          {useBidi ? <BidiStatement text={points[0] || mainText} /> : points[0] || mainText}
        </div>
        {renderTranslation()}
      </div>
    );
  }

  return (
    <div className={className} style={style}>
      <ul
        dir={resolvedDir}
        className={cn(
          "list-none m-0 p-0 space-y-1.5",
          resolvedDir === "ltr" ? "text-left" : "text-right",
        )}
      >
        {points.map((point, idx) => (
          <li
            key={idx}
            className={cn("flex items-start gap-2 leading-relaxed", itemClassName)}
          >
            <span
              aria-hidden="true"
              className={cn(
                "mt-[0.58em] h-1.5 w-1.5 shrink-0 rounded-full",
                !bulletColor && bulletClassName,
              )}
              style={bulletColor ? { backgroundColor: bulletColor } : undefined}
            />
            <span className="min-w-0 flex-1">
              {useBidi ? <BidiStatement text={point} /> : point}
            </span>
          </li>
        ))}
      </ul>
      {renderTranslation()}
    </div>
  );
}
