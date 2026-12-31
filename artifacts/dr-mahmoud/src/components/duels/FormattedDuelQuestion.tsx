import { BidiStatement } from "@/components/kholasa/BidiStatement";
import { ClosedShadowText } from "@/components/security/ExamAntiCheat";

interface ParsedMultiPartPrompt {
  intro: string;
  parts: Array<{ label: string; body: string }>;
  question: string;
}

/**
 * Parses real two-part / multi-case MCQ prompts from the question bank:
 * 1) Arabic/English parenthesized parts: "(أ) ... (ب) ..." or "(A) ... (B) ..." or "(1) ... (2) ..."
 * 2) Arabic quoted dual-case prompts: "الأولى «...»، والثانية «...»."
 */
function parseMultiPartPrompt(raw: string): ParsedMultiPartPrompt | null {
  const text = String(raw || "").trim();
  if (!text || text.length < 40) return null;

  // Pattern 1: Arabic quoted two-case ("الأولى «...»، والثانية «...»")
  const arQuotes = text.match(
    /^(.*?)الأولى\s*[«"]([^»"]+)[»"]\s*[،,و\s]*الثانية\s*[«"]([^»"]+)[»"]\.?\s*(.*)$/,
  );
  if (arQuotes) {
    return {
      intro: arQuotes[1].replace(/[:：]\s*$/, "").trim(),
      parts: [
        { label: "الحالة (أ)", body: arQuotes[2].trim() },
        { label: "الحالة (ب)", body: arQuotes[3].trim() },
      ],
      question: arQuotes[4].trim(),
    };
  }

  // Pattern 2: Parenthesized markers (أ)/(ب) or (A)/(B)/(C)/(D) or (1)/(2)
  const markerRegex = /\(([أبجدهـ]|[A-D]|[1-4])\)\s*/g;
  const matches = Array.from(text.matchAll(markerRegex));
  if (matches.length >= 2) {
    const firstIdx = matches[0].index ?? 0;
    const intro = text.slice(0, firstIdx).replace(/[:：]\s*$/, "").trim();
    const parts: Array<{ label: string; body: string }> = [];
    let trailingQuestion = "";

    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      const start = (m.index ?? 0) + m[0].length;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length;
      let segment = text.slice(start, end).trim();

      if (i === matches.length - 1) {
        // Extract trailing question sentence if separated by period/question mark
        const qSplit = segment.match(
          /^(.+?[.。])\s+((?:أي|ما|اختر|حدد|كيف|لماذا|هل|Which|What|Choose|Select|Identify|How|Why).+)$/i,
        );
        if (qSplit) {
          segment = qSplit[1].trim();
          trailingQuestion = qSplit[2].trim();
        }
      }

      segment = segment.replace(/[,،؛;]\s*$/, "").trim();
      if (segment) {
        parts.push({ label: m[1], body: segment });
      }
    }

    if (parts.length >= 2) {
      return { intro, parts, question: trailingQuestion };
    }
  }

  return null;
}

interface ParsedMultiPartOption {
  parts: Array<{ label?: string; body: string }>;
}

/**
 * Parses two-part MCQ options like:
 * - "الحالة (أ): الحوسبة السحابية؛ الحالة (ب): قانون مور"
 * - "Hallucination; verify every claim and source externally"
 * - "Containment limits the spread; Eradication removes the cause"
 */
function parseMultiPartOption(raw: string): ParsedMultiPartOption | null {
  const text = String(raw || "").trim();
  if (!text) return null;

  // Split by Arabic semicolon "؛" or English semicolon ";"
  const chunks = text
    .split(/\s*[؛;]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (chunks.length >= 2 && chunks.length <= 3) {
    const parts = chunks.map((chunk) => {
      const labeled = chunk.match(/^(?:الحالة\s*)?\(?([أبجدهـ]|[A-D]|[1-3])\)?\s*[:：]\s*(.+)$/);
      if (labeled) {
        return { label: labeled[1], body: labeled[2].trim() };
      }
      const wordLabel = chunk.match(/^(الأول|الأولى|الثاني|الثانية|Case\s+[A-D]|Part\s+[1-3])\s*[:：]?\s+(.+)$/i);
      if (wordLabel) {
        return { label: wordLabel[1], body: wordLabel[2].trim() };
      }
      return { body: chunk };
    });
    return { parts };
  }

  return null;
}

const PART_BADGE_COLORS = [
  "bg-[#2563EB] text-white",
  "bg-violet-600 text-white",
  "bg-emerald-600 text-white",
  "bg-amber-600 text-white",
];

const OPTION_PART_PILL_COLORS = [
  "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE] dark:bg-[#2563EB]/20 dark:text-blue-200 dark:border-[#2563EB]/40",
  "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/20 dark:text-violet-200 dark:border-violet-500/40",
  "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-200 dark:border-emerald-500/40",
];

export function FormattedDuelPrompt({
  text,
  isEn,
  className = "",
  protectedMode = true,
}: {
  text: string;
  isEn: boolean;
  className?: string;
  protectedMode?: boolean;
}) {
  const parsed = parseMultiPartPrompt(text);
  const dir = isEn ? "ltr" : "rtl";

  if (!parsed) {
    return (
      <p
        className={`text-base sm:text-lg font-extrabold text-foreground leading-relaxed select-none ${className}`}
        dir={dir}
      >
        {protectedMode ? <ClosedShadowText text={text} dir={dir} /> : <BidiStatement text={text} />}
      </p>
    );
  }

  return (
    <div className={`space-y-3 select-none ${className}`} dir={dir}>
      {parsed.intro && (
        <p className="text-xs sm:text-sm font-extrabold text-muted-foreground">
          {protectedMode ? <ClosedShadowText text={parsed.intro} dir={dir} /> : <BidiStatement text={parsed.intro} />}
        </p>
      )}

      <div className="space-y-2">
        {parsed.parts.map((part, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-border/80 bg-muted/35 dark:bg-slate-900/50 p-3 flex items-start gap-2.5"
          >
            <span
              className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-black mt-0.5 shadow-2xs ${
                PART_BADGE_COLORS[idx % PART_BADGE_COLORS.length]
              }`}
            >
              {part.label}
            </span>
            <p className="text-sm sm:text-[15px] font-bold text-foreground leading-relaxed flex-1">
              {protectedMode ? <ClosedShadowText text={part.body} dir={dir} /> : <BidiStatement text={part.body} />}
            </p>
          </div>
        ))}
      </div>

      {parsed.question && (
        <p className="text-sm sm:text-base font-black text-[#1D4ED8] dark:text-blue-300 pt-1 leading-snug">
          {protectedMode ? <ClosedShadowText text={parsed.question} dir={dir} /> : <BidiStatement text={parsed.question} />}
        </p>
      )}
    </div>
  );
}

export function FormattedDuelOption({
  text,
  isEn,
  protectedMode = true,
}: {
  text: string;
  isEn: boolean;
  protectedMode?: boolean;
}) {
  const parsed = parseMultiPartOption(text);
  const dir = isEn ? "ltr" : "rtl";

  if (!parsed) {
    return (
      <span className="text-sm font-bold leading-snug flex-1 select-none" dir={dir}>
        {protectedMode ? <ClosedShadowText text={text} dir={dir} /> : <BidiStatement text={text} />}
      </span>
    );
  }

  return (
    <div className="flex-1 space-y-1.5 select-none" dir={dir}>
      {parsed.parts.map((part, idx) => (
        <div key={idx} className="flex items-start gap-2 text-xs sm:text-sm font-bold leading-snug">
          <span
            className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-black mt-0.5 ${
              OPTION_PART_PILL_COLORS[idx % OPTION_PART_PILL_COLORS.length]
            }`}
          >
            {part.label ?? (isEn ? `${idx + 1}` : idx === 0 ? "1" : idx === 1 ? "2" : `${idx + 1}`)}
          </span>
          <span className="flex-1">
            {protectedMode ? <ClosedShadowText text={part.body} dir={dir} /> : <BidiStatement text={part.body} />}
          </span>
        </div>
      ))}
    </div>
  );
}
