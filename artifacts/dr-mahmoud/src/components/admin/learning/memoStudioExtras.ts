// Publication-grade extras for A4 Memo & Exam Studio:
// - Curated Arabic & bilingual Google Fonts + print stylesheet
// - Deterministic Model A / Model B shuffler (questions + MCQ options)
// - Auto A4 Cover Page, Auto Table of Contents (with real page numbers)
// - Exam Meta Bar, Bubble Sheet (OMR) paginated generator, Watermark & QR helper

export const MEMO_GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Alexandria:wght@400;600;700;800&family=Almarai:wght@400;700;800&family=Amiri:wght@400;700&family=Cairo:wght@400;600;700;800&family=El+Messiri:wght@600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Noto+Naskh+Arabic:wght@400;600;700&family=Readex+Pro:wght@400;600;700&family=Tajawal:wght@400;500;700;800&display=swap";

export const PREMIUM_FONT_OPTIONS = [
  {
    value: "'IBM Plex Sans Arabic', 'Cairo', 'Tahoma', sans-serif",
    label: "IBM Plex Arabic — الأفضل للبرمجة والذكاء الاصطناعي ⭐",
    wordFamily: "Cairo, Tahoma, Arial, sans-serif",
    category: "تقني وتعليمي",
  },
  {
    value: "'Noto Naskh Arabic', 'Amiri', 'Tahoma', serif",
    label: "نسخ جوجل — Noto Naskh (الأفضل للطباعة والكتب)",
    wordFamily: "Simplified Arabic, Traditional Arabic, serif",
    category: "كتب وطباعة",
  },
  {
    value: "'Cairo', 'Tahoma', sans-serif",
    label: "كايرو — Cairo (واضح ومتوازن)",
    wordFamily: "Cairo, Tahoma, Arial, sans-serif",
    category: "عصري",
  },
  {
    value: "'Alexandria', 'Cairo', sans-serif",
    label: "الإسكندرية — Alexandria (هندسي فخم)",
    wordFamily: "Cairo, Segoe UI, Arial, sans-serif",
    category: "عصري",
  },
  {
    value: "'Tajawal', 'Cairo', sans-serif",
    label: "تجول — Tajawal (ممتاز للعمودين والكثافة العالية)",
    wordFamily: "Tahoma, Arial, sans-serif",
    category: "عصري",
  },
  {
    value: "'Almarai', 'Cairo', sans-serif",
    label: "المراعي — Almarai (نظيف وسريع للامتحانات)",
    wordFamily: "Tahoma, Arial, sans-serif",
    category: "امتحانات",
  },
  {
    value: "'Readex Pro', 'Cairo', sans-serif",
    label: "ريدكس برو — Readex Pro (مريح للعين في القراءة)",
    wordFamily: "Segoe UI, Tahoma, Arial, sans-serif",
    category: "قراءة",
  },
  {
    value: "'Amiri', 'Noto Naskh Arabic', serif",
    label: "أميري — Amiri (فخم بطابع مطبعة بولاق)",
    wordFamily: "Traditional Arabic, Simplified Arabic, serif",
    category: "كتب وطباعة",
  },
  {
    value: "'El Messiri', 'Cairo', sans-serif",
    label: "المسيري — El Messiri (أنيق ومميز للمذكرات)",
    wordFamily: "Cairo, Tahoma, Arial, sans-serif",
    category: "مميز",
  },
  {
    value: "'Tahoma', 'Segoe UI', 'Arial', sans-serif",
    label: "تاهوما — Tahoma (كلاسيكي ممتاز لبرنامج Word)",
    wordFamily: "Tahoma, Segoe UI, Arial, sans-serif",
    category: "كلاسيكي",
  },
  {
    value: "'Sakkal Majalla', 'Noto Naskh Arabic', serif",
    label: "صقل مجلة — Sakkal Majalla (أنيق للمقالات)",
    wordFamily: "Sakkal Majalla, Simplified Arabic, serif",
    category: "كلاسيكي",
  },
  {
    value: "'Times New Roman', 'Simplified Arabic', serif",
    label: "رسمي كلاسيكي — Times / Simplified Arabic",
    wordFamily: "Times New Roman, Simplified Arabic, serif",
    category: "كلاسيكي",
  },
] as const;

export function ensureMemoGoogleFontsLoaded() {
  if (typeof document === "undefined") return;
  const id = "memo-studio-google-fonts";
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = MEMO_GOOGLE_FONTS_URL;
  document.head.appendChild(link);
}

// Deterministic seeded PRNG for reproducible Model A / Model B shuffling
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(arr: T[], seed: number): T[] {
  const copy = [...arr];
  const rand = mulberry32(seed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const esc = (s: string) =>
  String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export interface CoverPageOptions {
  title: string;
  subtitle: string;
  stageText: string;
  academicYear: string;
  contactText: string;
  accentColor: string;
  softTint: string;
  borderColor: string;
  isRtl: boolean;
  totalQuestions: number;
  mcqCount: number;
  tfCount: number;
  essayCount: number;
  unitList: Array<{ unit: string; lessonCount: number; questionCount: number }>;
  qrDataUrl?: string;
  qrUrl?: string;
  modelBadge?: string;
}

export function buildCoverPageHtml(opts: CoverPageOptions): string {
  const dir = opts.isRtl ? "rtl" : "ltr";
  const unitsHtml = opts.unitList
    .slice(0, 8)
    .map(
      (u) => `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:3mm;padding:2mm 3mm;border-bottom:1px dashed ${opts.borderColor};font-size:9.2pt;">
        <span style="font-weight:700;color:#0f172a;">◆ ${esc(u.unit)}</span>
        <span style="font-size:8.2pt;font-weight:700;color:${opts.accentColor};white-space:nowrap;">${u.questionCount} ${opts.isRtl ? "سؤال" : "Qs"}</span>
      </div>`,
    )
    .join("");

  const statsPills = [
    opts.totalQuestions > 0 ? `${opts.totalQuestions} ${opts.isRtl ? "سؤال إجمالي" : "Total Qs"}` : "",
    opts.mcqCount > 0 ? `${opts.mcqCount} ${opts.isRtl ? "اختيار من متعدد" : "MCQ"}` : "",
    opts.tfCount > 0 ? `${opts.tfCount} ${opts.isRtl ? "صح وخطأ" : "True/False"}` : "",
    opts.essayCount > 0 ? `${opts.essayCount} ${opts.isRtl ? "مقالي" : "Essay"}` : "",
  ]
    .filter(Boolean)
    .map(
      (txt) =>
        `<span style="display:inline-block;padding:1.4mm 3.5mm;border-radius:999px;background:#ffffff;border:1px solid ${opts.borderColor};font-size:8.5pt;font-weight:700;color:${opts.accentColor};">${esc(txt)}</span>`,
    )
    .join("");

  return `
    <div style="box-sizing:border-box;width:100%;height:100%;display:flex;flex-direction:column;justify-content:space-between;border:2px solid ${opts.accentColor};border-radius:3mm;padding:9mm;position:relative;direction:${dir};background:#ffffff;">
      <div style="position:absolute;inset:2.2mm;border:0.6px solid ${opts.borderColor};border-radius:2mm;pointer-events:none;"></div>

      <!-- Top Header Strip -->
      <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1.5px solid ${opts.accentColor};padding-bottom:3.5mm;position:relative;z-index:1;">
        <div>
          <div style="font-size:10.5pt;font-weight:800;color:${opts.accentColor};">${opts.isRtl ? "د. محمود المهدي" : "Dr. Mahmoud Elmahdy"}</div>
          <div style="font-size:8.5pt;font-weight:600;color:#475569;">${opts.isRtl ? "الحاسب الآلي والبرمجة والذكاء الاصطناعي" : "Computer Science, Programming & AI"}</div>
        </div>
        <div style="text-align:${opts.isRtl ? "left" : "right"};">
          ${opts.modelBadge ? `<div style="display:inline-block;padding:1mm 3.5mm;border-radius:1.5mm;background:${opts.accentColor};color:#ffffff;font-size:9pt;font-weight:800;margin-bottom:1mm;">${esc(opts.modelBadge)}</div>` : ""}
          <div style="font-size:8.5pt;font-weight:700;color:#334155;">${esc(opts.academicYear)}</div>
        </div>
      </div>

      <!-- Center Hero -->
      <div style="text-align:center;padding:8mm 4mm;position:relative;z-index:1;">
        ${opts.stageText ? `<div style="display:inline-block;padding:1.6mm 5mm;border-radius:999px;background:${opts.softTint};border:1px solid ${opts.borderColor};color:${opts.accentColor};font-size:9.5pt;font-weight:800;margin-bottom:5mm;">${esc(opts.stageText)}</div>` : ""}
        <div style="font-family:'El Messiri','Cairo',sans-serif;font-size:25pt;font-weight:800;line-height:1.35;color:#0f172a;margin-bottom:3.5mm;">
          ${esc(opts.title)}
        </div>
        ${opts.subtitle ? `<div style="font-size:11.5pt;font-weight:600;color:#475569;line-height:1.5;max-width:140mm;margin:0 auto 6mm;">${esc(opts.subtitle)}</div>` : ""}
        <div style="width:42mm;height:1.2mm;background:${opts.accentColor};border-radius:999px;margin:0 auto 6mm;"></div>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:2.2mm;">${statsPills}</div>
      </div>

      <!-- Units / Topics Summary Box -->
      ${
        unitsHtml
          ? `<div style="background:${opts.softTint};border:1px solid ${opts.borderColor};border-radius:2.5mm;padding:4mm 5mm;position:relative;z-index:1;">
               <div style="font-size:9.5pt;font-weight:800;color:${opts.accentColor};margin-bottom:2mm;">${opts.isRtl ? "محتويات المذكرة:" : "Included Curriculum:"}</div>
               <div>${unitsHtml}</div>
             </div>`
          : `<div></div>`
      }

      <!-- Bottom Brand + QR Code -->
      <div style="display:flex;align-items:center;justify-content:space-between;gap:4mm;border-top:1.5px solid ${opts.borderColor};padding-top:4mm;position:relative;z-index:1;">
        <div>
          <div style="font-size:9.5pt;font-weight:800;color:#0f172a;">${opts.isRtl ? "إعداد: د. محمود المهدي" : "Prepared by: Dr. Mahmoud Elmahdy"}</div>
          ${opts.contactText ? `<div style="font-size:8.5pt;font-weight:600;color:#475569;margin-top:0.8mm;">${esc(opts.contactText)}</div>` : ""}
          ${opts.qrUrl ? `<div style="font-size:8pt;font-weight:700;color:${opts.accentColor};margin-top:0.6mm;direction:ltr;text-align:${opts.isRtl ? "right" : "left"};">${esc(opts.qrUrl)}</div>` : ""}
        </div>
        ${
          opts.qrDataUrl
            ? `<div style="display:flex;align-items:center;gap:2.5mm;background:#ffffff;border:1px solid ${opts.borderColor};border-radius:2mm;padding:1.8mm 2.5mm;">
                 <div style="text-align:${opts.isRtl ? "left" : "right"};font-size:7.6pt;font-weight:700;color:#334155;line-height:1.35;">
                   <div>${opts.isRtl ? "امسح الكود" : "Scan QR"}</div>
                   <div style="color:${opts.accentColor};">${opts.isRtl ? "للدخول على المنصة" : "Visit Platform"}</div>
                 </div>
                 <img src="${opts.qrDataUrl}" alt="QR" style="width:17mm;height:17mm;display:block;" />
               </div>`
            : ""
        }
      </div>
    </div>
  `;
}

export interface TocEntry {
  title: string;
  count: number;
  pageNumber: number;
}

/**
 * Safely renders mixed Arabic/English titles such as
 * "الوحدة الأولى: الذكاء الاصطناعي (Unit 1: AI) — Lesson 1-1: How AI Works"
 * without BiDi reordering or splitting English phrases across the dash.
 */
export function formatBidiSectionTitleHtml(raw: string, stacked = false): string {
  const text = (raw || "").trim();
  const sepIdx = text.indexOf(" — ");
  if (sepIdx === -1) {
    return `<span dir="auto" style="unicode-bidi:isolate;">${esc(text)}</span>`;
  }
  const unitPart = text.slice(0, sepIdx).trim();
  const lessonPart = text.slice(sepIdx + 3).trim();
  if (stacked) {
    return `<span style="display:flex;flex-direction:column;gap:0.6mm;min-width:0;"><span dir="auto" style="unicode-bidi:isolate;font-size:0.8em;font-weight:700;opacity:0.82;">${esc(unitPart)}</span><span dir="auto" style="unicode-bidi:isolate;font-weight:800;">${esc(lessonPart)}</span></span>`;
  }
  return `<span dir="auto" style="unicode-bidi:isolate;">${esc(unitPart)}</span> <span style="opacity:0.6;margin:0 1.2mm;">|</span> <span dir="auto" style="unicode-bidi:isolate;">${esc(lessonPart)}</span>`;
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;
const LATIN_CHAR_RE = /[A-Za-z]/;

/**
 * Renders multi-line text with per-line RTL/LTR direction isolation so
 * mixed Arabic translations and English answers/explanations never flip.
 */
export function renderBidiLinesHtml(
  text: string,
  defaultDir: "rtl" | "ltr" = "ltr",
  escapeFn: (s: string) => string = esc,
): string {
  const raw = String(text || "").replace(/\r\n/g, "\n").trim();
  if (!raw) return "";
  return raw
    .split("\n")
    .map((line) => {
      const ln = line.trim();
      if (!ln) return `<div style="height:0.8mm;"></div>`;
      const arCnt = (ln.match(/[\u0600-\u06FF]/g) || []).length;
      const enCnt = (ln.match(/[A-Za-z]/g) || []).length;
      const dir: "rtl" | "ltr" =
        arCnt === 0 && enCnt === 0
          ? defaultDir
          : arCnt >= 3 || (arCnt > 0 && arCnt >= enCnt * 0.4) || (ARABIC_CHAR_RE.test(ln) && !LATIN_CHAR_RE.test(ln))
            ? "rtl"
            : "ltr";
      const align = dir === "rtl" ? "right" : "left";
      return `<div dir="${dir}" style="direction:${dir};text-align:${align};unicode-bidi:isolate;">${escapeFn(ln)}</div>`;
    })
    .join("");
}

export function buildTocPageHtml(opts: {
  entries: TocEntry[];
  accentColor: string;
  softTint: string;
  borderColor: string;
  isRtl: boolean;
  title: string;
}): string {
  const dir = opts.isRtl ? "rtl" : "ltr";
  const rows = opts.entries
    .map(
      (entry, i) => `
      <div style="display:flex;align-items:center;gap:2.5mm;padding:2.2mm 2mm;border-bottom:1px dotted #cbd5e1;font-size:9.4pt;">
        <span style="display:inline-flex;align-items:center;justify-content:center;width:6mm;height:6mm;border-radius:1.2mm;background:${opts.softTint};color:${opts.accentColor};font-size:8.2pt;font-weight:800;flex-shrink:0;">${i + 1}</span>
        <span style="font-weight:700;color:#0f172a;flex:1;min-width:0;line-height:1.35;">${formatBidiSectionTitleHtml(entry.title, true)}</span>
        <span style="font-size:8.2pt;font-weight:600;color:#64748b;white-space:nowrap;">(${entry.count} ${opts.isRtl ? "سؤال" : "Qs"})</span>
        <span style="font-weight:800;color:${opts.accentColor};min-width:14mm;text-align:${opts.isRtl ? "left" : "right"};white-space:nowrap;">${opts.isRtl ? "ص" : "p."} ${entry.pageNumber}</span>
      </div>`,
    )
    .join("");

  return `
    <div style="direction:${dir};width:100%;box-sizing:border-box;">
      <div style="padding:3mm 4mm;background:${opts.softTint};border-${opts.isRtl ? "right" : "left"}:3.5px solid ${opts.accentColor};border-radius:1.5mm;margin-bottom:4mm;">
        <div style="font-size:12pt;font-weight:800;color:${opts.accentColor};">${opts.isRtl ? "فهرس المحتويات" : "Table of Contents"}</div>
        <div style="font-size:8.4pt;font-weight:600;color:#475569;margin-top:0.5mm;">${esc(opts.title)}</div>
      </div>
      <div>${rows}</div>
    </div>
  `;
}

export function buildExamMetaBarHtml(opts: {
  durationText: string;
  totalScore: number;
  questionCount: number;
  accentColor: string;
  softTint: string;
  borderColor: string;
  isRtl: boolean;
  modelBadge?: string;
}): string {
  const dir = opts.isRtl ? "rtl" : "ltr";
  return `
    <div style="direction:${dir};display:grid;grid-template-columns:repeat(4, minmax(0, 1fr));gap:2mm;padding:1.8mm 2.5mm;margin-bottom:2.8mm;background:${opts.softTint};border:1px solid ${opts.borderColor};border-radius:1.5mm;font-size:8.2pt;color:#0f172a;box-sizing:border-box;">
      <div><strong>${opts.isRtl ? "الزمن:" : "Time:"}</strong> ${esc(opts.durationText || (opts.isRtl ? "45 دقيقة" : "45 min"))}</div>
      <div><strong>${opts.isRtl ? "عدد الأسئلة:" : "Questions:"}</strong> ${opts.questionCount}</div>
      <div><strong>${opts.isRtl ? "الدرجة الكلية:" : "Total Score:"}</strong> ${opts.totalScore} ${opts.isRtl ? "درجة" : "pts"}</div>
      <div style="text-align:${opts.isRtl ? "left" : "right"};font-weight:800;color:${opts.accentColor};">${opts.modelBadge ? esc(opts.modelBadge) : opts.isRtl ? "الدرجة: [ &nbsp; / " + opts.totalScore + " ]" : "Score: [ &nbsp; / " + opts.totalScore + " ]"}</div>
    </div>
  `;
}

// Paginated Bubble Sheet (OMR) pages — 60 questions per A4 page (3 columns × 20 rows) so it NEVER overflows footer
export function buildBubbleSheetPagesHtml(opts: {
  questionNumbers: Array<{ qNumber: number; isTrueFalse: boolean }>;
  isRtl: boolean;
  accentColor: string;
  softTint: string;
  borderColor: string;
  title: string;
  modelBadge?: string;
}): string[] {
  if (opts.questionNumbers.length === 0) return [];
  const dir = opts.isRtl ? "rtl" : "ltr";
  const PER_PAGE = 60; // 3 columns × 20 rows fits comfortably in ~200mm
  const pages: string[] = [];

  for (let start = 0; start < opts.questionNumbers.length; start += PER_PAGE) {
    const chunk = opts.questionNumbers.slice(start, start + PER_PAGE);
    const isCont = start > 0;

    const cells = chunk
      .map((item) => {
        const letters = item.isTrueFalse
          ? opts.isRtl
            ? ["✓", "✗"]
            : ["T", "F"]
          : opts.isRtl
            ? ["أ", "ب", "ج", "د"]
            : ["A", "B", "C", "D"];
        const circles = letters
          .map(
            (l) =>
              `<span style="display:inline-flex;align-items:center;justify-content:center;width:5.4mm;height:5.4mm;border-radius:999px;border:1.1px solid #334155;font-size:7.6pt;font-weight:700;color:#334155;line-height:1;">${l}</span>`,
          )
          .join("");
        return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:1.5mm;padding:1.2mm 2mm;border:1px solid #e2e8f0;border-radius:1mm;background:#ffffff;">
            <strong style="font-size:8.2pt;color:${opts.accentColor};min-width:6.5mm;font-family:Tahoma,Arial,sans-serif;">${item.qNumber}.</strong>
            <div style="display:flex;align-items:center;gap:1.6mm;">${circles}</div>
          </div>`;
      })
      .join("");

    const headerBanner = `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:2.5mm 3.5mm;background:${opts.softTint};border:1px solid ${opts.borderColor};border-${opts.isRtl ? "right" : "left"}:3.5px solid ${opts.accentColor};border-radius:1.5mm;margin-bottom:3mm;">
        <div>
          <div style="font-size:10.5pt;font-weight:800;color:${opts.accentColor};">${opts.isRtl ? (isCont ? "ورقة إجابة البابل شيت (تابع)" : "ورقة إجابة البابل شيت (Bubble Sheet)") : isCont ? "Answer Bubble Sheet (Continued)" : "Answer Bubble Sheet (OMR)"}</div>
          <div style="font-size:7.8pt;color:#475569;margin-top:0.5mm;">${opts.isRtl ? "ظلّل الدائرة المقابلة للإجابة الصحيحة بالكامل بقلم رصاص أو جاف أزرق" : "Completely shade the circle matching the correct answer"}</div>
        </div>
        ${opts.modelBadge ? `<span style="padding:1mm 3mm;border-radius:1.2mm;background:${opts.accentColor};color:#fff;font-size:8.5pt;font-weight:800;">${esc(opts.modelBadge)}</span>` : ""}
      </div>
    `;

    const studentBox = !isCont
      ? `<div style="display:grid;grid-template-columns:1.6fr 1fr 1fr;gap:2.5mm;padding:2mm 3mm;border:1px solid #cbd5e1;border-radius:1.5mm;margin-bottom:3mm;font-size:8.3pt;font-weight:700;color:#0f172a;">
           <div>${opts.isRtl ? "الاسم:" : "Name:"} <span style="display:inline-block;width:34mm;border-bottom:1px dotted #64748b;"></span></div>
           <div>${opts.isRtl ? "الكود / المجموعة:" : "Code:"} <span style="display:inline-block;width:20mm;border-bottom:1px dotted #64748b;"></span></div>
           <div>${opts.isRtl ? "الدرجة: [ &nbsp; / &nbsp; ]" : "Score: [ &nbsp; / &nbsp; ]"}</div>
         </div>`
      : "";

    pages.push(`
      <div style="direction:${dir};width:100%;box-sizing:border-box;">
        ${headerBanner}
        ${studentBox}
        <div style="display:grid;grid-template-columns:repeat(3, minmax(0, 1fr));gap:1.6mm;">${cells}</div>
      </div>
    `);
  }

  return pages;
}

export interface WatermarkLayerOptions {
  type?: "text" | "logo" | "both";
  text?: string;
  logoUrl?: string;
  opacity?: number;
  logoSizeMm?: number;
}

export function buildWatermarkLayerHtml(opts: WatermarkLayerOptions): string {
  const mode = opts.type || "text";
  const safeOpacity = Math.max(0.02, Math.min(0.20, opts.opacity ?? 0.08));
  const safeSize = Math.max(40, Math.min(155, opts.logoSizeMm || 95));
  const cleanText = (opts.text || "").trim();
  const rawLogo = (opts.logoUrl || "").trim();
  // Use the pre-processed true-RGBA transparent watermark when the default dark-bg logo is selected
  const cleanLogo = rawLogo === "/logo.webp" ? "/logo-watermark.webp" : rawLogo;
  const isTransparentAsset = cleanLogo === "/logo-watermark.webp";

  const circularLogoHtml = `
    <div style="width:${safeSize}mm;height:${safeSize}mm;border-radius:50%;overflow:hidden;opacity:${safeOpacity};flex-shrink:0;">
      <img src="${esc(cleanLogo)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;user-select:none;${isTransparentAsset ? "" : "filter:grayscale(100%) contrast(90%);"}transform:scale(1.02);" />
    </div>
  `;

  if (mode === "logo" && cleanLogo) {
    return `
      <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;overflow:hidden;z-index:0;">
        ${circularLogoHtml}
      </div>
    `;
  }

  if (mode === "both" && cleanLogo) {
    return `
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4mm;pointer-events:none;overflow:hidden;z-index:0;">
        ${circularLogoHtml}
        ${cleanText ? `<div style="font-size:18pt;font-weight:800;color:#0f172a;opacity:${safeOpacity};white-space:nowrap;user-select:none;letter-spacing:0.4mm;">${esc(cleanText)}</div>` : ""}
      </div>
    `;
  }

  if (!cleanText) return "";
  return `
    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;overflow:hidden;z-index:0;">
      <div style="transform:rotate(-32deg);font-size:28pt;font-weight:800;color:#0f172a;opacity:${safeOpacity};white-space:nowrap;user-select:none;letter-spacing:0.5mm;">
        ${esc(cleanText)}
      </div>
    </div>
  `;
}

// ── Per-Lesson Definitions (رفع / جلب تعريفات كل درس قبل أسئلته) ───────────────
export interface LessonDefinitionItem {
  term: string;
  definition: string;
  translation?: string;
}

export function parseDefinitionsText(raw: string): LessonDefinitionItem[] {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return [];

  // 1. Try JSON array or object { definitions / keyConcepts / items }
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      const list: unknown[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.definitions)
          ? parsed.definitions
          : Array.isArray(parsed?.keyConcepts)
            ? parsed.keyConcepts
            : Array.isArray(parsed?.items)
              ? parsed.items
              : [];
      const out: LessonDefinitionItem[] = [];
      for (const item of list) {
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        const term = String(rec.term ?? rec.title ?? rec.name ?? rec.concept ?? "").trim();
        const definition = String(rec.definition ?? rec.description ?? rec.meaning ?? rec.answer ?? "").trim();
        const translation = rec.translation ? String(rec.translation).trim() : undefined;
        if (term || definition) {
          out.push({ term: term || "تعريف", definition: definition || term, translation });
        }
      }
      if (out.length > 0) return out;
    } catch {
      // Fall through to plain text parser
    }
  }

  // 2. Plain text / Markdown lines: "المصطلح: التعريف" or "Term - Definition"
  const out: LessonDefinitionItem[] = [];
  for (const rawLine of trimmed.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    // Strip leading bullets or numbering ("- ", "* ", "• ", "1. ", "1) ")
    line = line.replace(/^(?:[-*•●◆▪]+|\d+[\.\)\-])\s*/, "").replace(/\*\*/g, "").trim();
    if (!line) continue;

    // Split on first ":" or "—" or " - "
    const colonIdx = line.indexOf(":");
    const dashMatch = line.match(/\s+[—–\-]\s+/);
    let term = "";
    let def = "";
    if (colonIdx > 0 && colonIdx < 120) {
      term = line.slice(0, colonIdx).trim();
      def = line.slice(colonIdx + 1).trim();
    } else if (dashMatch && dashMatch.index !== undefined && dashMatch.index > 0 && dashMatch.index < 120) {
      term = line.slice(0, dashMatch.index).trim();
      def = line.slice(dashMatch.index + dashMatch[0].length).trim();
    } else {
      term = line;
      def = "";
    }
    if (term) {
      out.push({ term, definition: def });
    }
  }
  return out;
}

export function buildLessonDefHeaderHtml(opts: {
  lessonTitle: string;
  count: number;
  accentColor: string;
  softTint: string;
  borderColor: string;
  isRtl: boolean;
}): string {
  const dir = opts.isRtl ? "rtl" : "ltr";
  const align = opts.isRtl ? "right" : "left";
  return `<div style="break-after:avoid;page-break-after:avoid;margin-top:1.5mm;margin-bottom:1.6mm;padding:1.5mm 2.8mm;background:${opts.softTint};border:1px solid ${opts.borderColor};border-${opts.isRtl ? "right" : "left"}:3px solid ${opts.accentColor};border-radius:1.2mm;display:flex;align-items:center;justify-content:space-between;gap:2mm;direction:${dir};text-align:${align};box-sizing:border-box;">
    <span style="font-size:0.92em;font-weight:800;color:${opts.accentColor};">${opts.isRtl ? "📖 أهم تعريفات ومفاهيم الدرس:" : "📖 Key Definitions & Concepts:"} ${esc(opts.lessonTitle)}</span>
    <span style="font-size:0.78em;font-weight:700;color:#475569;white-space:nowrap;">(${opts.count} ${opts.isRtl ? "تعريف" : "terms"})</span>
  </div>`;
}

export function buildLessonDefRowHtml(opts: {
  item: LessonDefinitionItem;
  index: number;
  accentColor: string;
  borderColor: string;
  isRtl: boolean;
  showTranslation: boolean;
}): string {
  const isAr = /[\u0600-\u06FF]/.test(opts.item.term + " " + opts.item.definition);
  const dir = isAr ? "rtl" : "ltr";
  const align = isAr ? "right" : "left";
  return `<div style="break-inside:avoid;page-break-inside:avoid;margin-bottom:1.4mm;padding:1.3mm 2.4mm;border-bottom:1px dashed ${opts.borderColor};border-${isAr ? "right" : "left"}:2px solid ${opts.accentColor}66;background:#ffffff;direction:${dir};text-align:${align};box-sizing:border-box;width:100%;">
    <div style="line-height:1.5;overflow-wrap:anywhere;">
      <strong style="color:${opts.accentColor};font-weight:800;">${opts.index}. ${esc(opts.item.term)}${opts.item.definition ? ":" : ""}</strong>
      ${opts.item.definition ? `<span style="color:#1e293b;font-weight:500;"> ${esc(opts.item.definition)}</span>` : ""}
    </div>
    ${opts.showTranslation && opts.item.translation ? `<div style="margin-top:0.6mm;font-size:0.86em;color:#475569;direction:rtl;text-align:right;">${esc(opts.item.translation)}</div>` : ""}
  </div>`;
}

export function buildEssayAnswerSpaceHtml(opts: {
  lines: number;
  style?: "box_lines" | "lined" | "open_box";
  isArabic: boolean;
  accentColor: string;
  softTint: string;
  borderColor: string;
  showPoints?: boolean;
  points?: number;
}): string {
  const safeLines = Math.max(1, Math.min(10, Math.round(opts.lines || 4)));
  const dir = opts.isArabic ? "rtl" : "ltr";
  const align = opts.isArabic ? "right" : "left";
  const label = opts.isArabic ? "مساحة إجابة الطالب" : "Student Answer";
  const scoreBox = opts.showPoints
    ? `<span style="font-size:0.74em;font-weight:700;color:#475569;">${opts.isArabic ? `الدرجة: [ &nbsp;&nbsp; / ${opts.points || 1} ]` : `Score: [ &nbsp;&nbsp; / ${opts.points || 1} ]`}</span>`
    : "";

  if (opts.style === "lined") {
    return `<div style="margin-top:2.2mm;margin-bottom:1mm;padding:0.5mm 0;width:100%;direction:${dir};text-align:${align};box-sizing:border-box;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:0.6mm;">
        <span style="font-size:0.76em;font-weight:800;color:${opts.accentColor};">✍️ ${label}:</span>
        ${scoreBox}
      </div>
      ${Array.from({ length: safeLines })
        .map(() => `<div style="border-bottom:1px dashed #94a3b8;width:100%;height:5.6mm;"></div>`)
        .join("")}
    </div>`;
  }

  const linesHtml =
    opts.style === "open_box"
      ? `<div style="height:${safeLines * 5.8}mm;width:100%;"></div>`
      : Array.from({ length: safeLines })
          .map(() => `<div style="border-bottom:1px dashed #cbd5e1;width:100%;height:5.8mm;"></div>`)
          .join("");

  return `<div style="break-inside:avoid;page-break-inside:avoid;margin-top:2.2mm;margin-bottom:0.8mm;border:1.1px solid ${opts.borderColor};border-${opts.isArabic ? "right" : "left"}:3px solid ${opts.accentColor};border-radius:1.6mm;background:rgba(248,250,252,0.68);padding:1.6mm 2.8mm 2.2mm;width:100%;box-sizing:border-box;direction:${dir};text-align:${align};">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:2mm;padding-bottom:1mm;border-bottom:1px solid ${opts.borderColor};margin-bottom:0.6mm;">
      <span style="font-size:0.78em;font-weight:800;color:${opts.accentColor};">✍️ ${label}</span>
      ${scoreBox}
    </div>
    <div style="display:flex;flex-direction:column;width:100%;">${linesHtml}</div>
  </div>`;
}

export type TasmeeStyle = "write_def" | "write_term" | "mixed";

export function buildTasmeeHeaderHtml(opts: {
  title: string;
  count: number;
  style: TasmeeStyle;
  accentColor: string;
  softTint: string;
  borderColor: string;
  isRtl: boolean;
}): string {
  const dir = opts.isRtl ? "rtl" : "ltr";
  const align = opts.isRtl ? "right" : "left";
  const promptSubtitle =
    opts.style === "write_term"
      ? opts.isRtl
        ? "اكتب المصطلح العلمي الدال على كل عبارة مما يلي:"
        : "Write the scientific term matching each statement:"
      : opts.style === "write_def"
        ? opts.isRtl
          ? "عرّف المصطلحات والمفاهيم التالية بدقة:"
          : "Define each of the following terms & concepts:"
        : opts.isRtl
          ? "أجب عن فقرات التسميع الآتية (اكتب المصطلح أو عرّفه):"
          : "Complete the recitation items below (term or definition):";

  return `<div style="break-after:avoid;page-break-after:avoid;margin-top:2.2mm;margin-bottom:1.8mm;padding:2mm 3mm;background:${opts.softTint};border:1.2px solid ${opts.accentColor};border-${opts.isRtl ? "right" : "left"}:4px solid ${opts.accentColor};border-radius:1.6mm;direction:${dir};text-align:${align};box-sizing:border-box;">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:2mm;">
      <span style="font-size:0.96em;font-weight:800;color:${opts.accentColor};">📝 ${esc(opts.title)}</span>
      <span style="font-size:0.78em;font-weight:800;color:${opts.accentColor};background:#ffffff;border:1px solid ${opts.borderColor};padding:0.4mm 2mm;border-radius:999px;white-space:nowrap;">${opts.count} ${opts.isRtl ? "نقاط تسميع" : "items"}</span>
    </div>
    <div style="margin-top:0.7mm;font-size:0.84em;font-weight:700;color:#334155;">${esc(promptSubtitle)}</div>
  </div>`;
}

export function buildTasmeeRowHtml(opts: {
  item: LessonDefinitionItem;
  index: number;
  style: TasmeeStyle;
  accentColor: string;
  borderColor: string;
  showAnswers: boolean;
  showTranslation: boolean;
  linesPerDef?: number;
}): string {
  const mode: "write_def" | "write_term" =
    opts.style === "mixed" ? (opts.index % 2 === 1 ? "write_term" : "write_def") : opts.style;
  const textSample = `${opts.item.term || ""} ${opts.item.definition || ""}`;
  const isAr = /[\u0600-\u06FF]/.test(textSample);
  const dir = isAr ? "rtl" : "ltr";
  const align = isAr ? "right" : "left";
  const linesCount = Math.max(1, Math.min(4, opts.linesPerDef ?? 2));

  if (mode === "write_term" && opts.item.definition) {
    const defIsAr = /[\u0600-\u06FF]/.test(opts.item.definition);
    const defDir = defIsAr ? "rtl" : "ltr";
    const defAlign = defIsAr ? "right" : "left";
    const termAnswerHtml = opts.showAnswers
      ? `<span style="color:#15803d;font-weight:800;padding:0.3mm 2mm;background:#f0fdf4;border:1px solid #86efac;border-radius:1mm;">${esc(opts.item.term)}</span>`
      : `<span style="display:inline-block;min-width:46mm;border-bottom:1.2px dashed #64748b;height:4.2mm;vertical-align:bottom;"></span>`;

    return `<div style="break-inside:avoid;page-break-inside:avoid;margin-bottom:1.6mm;padding:1.6mm 2.6mm;border:1px solid ${opts.borderColor};border-${defIsAr ? "right" : "left"}:2.5px solid ${opts.accentColor};border-radius:1.4mm;background:#ffffff;direction:${defDir};text-align:${defAlign};box-sizing:border-box;width:100%;">
      <div style="display:flex;align-items:baseline;gap:1.8mm;line-height:1.5;overflow-wrap:anywhere;">
        <span style="font-weight:800;color:${opts.accentColor};flex-shrink:0;">${opts.index}.</span>
        <span style="font-weight:600;color:#0f172a;flex:1;">${esc(opts.item.definition)}</span>
      </div>
      ${opts.showTranslation && opts.item.translation ? `<div style="margin-top:0.5mm;font-size:0.84em;color:#475569;direction:rtl;text-align:right;">${esc(opts.item.translation)}</div>` : ""}
      <div style="margin-top:1.4mm;display:flex;align-items:center;gap:2mm;font-size:0.88em;font-weight:700;color:#334155;">
        <span>${defIsAr ? "المصطلح:" : "Term:"}</span>
        ${termAnswerHtml}
      </div>
    </div>`;
  }

  // mode === "write_def"
  return `<div style="break-inside:avoid;page-break-inside:avoid;margin-bottom:1.6mm;padding:1.6mm 2.6mm;border:1px solid ${opts.borderColor};border-${isAr ? "right" : "left"}:2.5px solid ${opts.accentColor};border-radius:1.4mm;background:#ffffff;direction:${dir};text-align:${align};box-sizing:border-box;width:100%;">
    <div style="display:flex;align-items:baseline;gap:1.8mm;line-height:1.5;overflow-wrap:anywhere;">
      <span style="font-weight:800;color:${opts.accentColor};flex-shrink:0;">${opts.index}.</span>
      <span style="font-weight:800;color:#0f172a;">${isAr ? `عرّف: ${esc(opts.item.term)}` : `Define: ${esc(opts.item.term)}`}</span>
    </div>
    ${opts.showTranslation && opts.item.translation ? `<div style="margin-top:0.5mm;font-size:0.84em;color:#475569;direction:rtl;text-align:right;">${esc(opts.item.translation)}</div>` : ""}
    ${
      opts.showAnswers && opts.item.definition
        ? `<div style="margin-top:1mm;padding:0.8mm 2mm;background:#f0fdf4;border-${isAr ? "right" : "left"}:2px solid #16a34a;font-size:0.88em;color:#166534;"><strong>${isAr ? "التعريف:" : "Definition:"}</strong> ${esc(opts.item.definition)}</div>`
        : `<div style="margin-top:0.8mm;display:flex;flex-direction:column;width:100%;">
            ${Array.from({ length: linesCount })
              .map(() => `<div style="border-bottom:1px dashed #94a3b8;width:100%;height:5.4mm;"></div>`)
              .join("")}
          </div>`
    }
  </div>`;
}
