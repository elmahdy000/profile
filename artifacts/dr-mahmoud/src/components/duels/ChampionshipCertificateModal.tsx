import { useCallback, useEffect, useRef, useState } from "react";
import { Award, Download, FileText, Palette, PencilLine, Printer, Sparkles, Volume2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fireVictoryConfetti, playVictorySound } from "./duelEffects";

export interface CertificateData {
  studentName: string;
  rank: 1 | 2 | 3;
  tournamentTitle: string;
  rewardTitle: string;
  totalParticipants: number;
  crownedAt: string;
  scopeLabel?: string;
}

type CertificateTheme = "midnight_gold" | "royal_ivory";

interface ChampionshipCertificateModalProps {
  data: CertificateData | null;
  onClose: () => void;
  allowPdfExport?: boolean;
}

const TEMPLATE_URLS: Record<CertificateTheme, string> = {
  royal_ivory: "/images/tournaments/cert-royal-ivory.webp",
  midnight_gold: "/images/tournaments/cert-midnight-gold.webp",
};

const COMMON_AR_NAMES: Record<string, string> = {
  محمد: "Mohamed",
  أحمد: "Ahmed",
  احمد: "Ahmed",
  محمود: "Mahmoud",
  يوسف: "Yousef",
  مصطفى: "Mostafa",
  مصطفي: "Mostafa",
  عبدالرحمن: "Abdelrahman",
  "عبد الرحمن": "Abdelrahman",
  عبدالله: "Abdullah",
  "عبد الله": "Abdullah",
  علي: "Ali",
  على: "Ali",
  عمر: "Omar",
  عمرو: "Amr",
  حازم: "Hazem",
  هيثم: "Haitham",
  رامز: "Ramez",
  هاني: "Hany",
  هانى: "Hany",
  سعيد: "Saeed",
  أمين: "Amin",
  امين: "Amin",
  مروان: "Marwan",
  شوقي: "Shawky",
  يحيي: "Yahia",
  يحيى: "Yahia",
  خالد: "Khaled",
  إبراهيم: "Ibrahim",
  ابراهيم: "Ibrahim",
  نور: "Nour",
  روان: "Rawan",
  نائل: "Nael",
  منى: "Mona",
  مني: "Mona",
  إسماعيل: "Ismail",
  اسماعيل: "Ismail",
  جنى: "Jana",
  جنه: "Jana",
  جنة: "Jana",
  سلمى: "Salma",
  سلمي: "Salma",
  مريم: "Mariam",
  ملك: "Malak",
  رحمة: "Rahma",
  رحمه: "Rahma",
  حنين: "Haneen",
  أسماء: "Asma",
  اسماء: "Asma",
  جودي: "Judy",
  لوجين: "Lojin",
  زينب: "Zeinab",
  السيد: "Elsayed",
  حسن: "Hassan",
  حسين: "Hussein",
  طارق: "Tarek",
  وليد: "Waleed",
  كريم: "Kareem",
  زياد: "Ziad",
  مازن: "Mazen",
  إياد: "Eyad",
  اياد: "Eyad",
  ياسين: "Yassin",
  سيف: "Seif",
};

const AR_CHAR_MAP: Record<string, string> = {
  ا: "a",
  أ: "a",
  إ: "e",
  آ: "a",
  ب: "b",
  ت: "t",
  ث: "th",
  ج: "g",
  ح: "h",
  خ: "kh",
  د: "d",
  ذ: "z",
  ر: "r",
  ز: "z",
  س: "s",
  ش: "sh",
  ص: "s",
  ض: "d",
  ط: "t",
  ظ: "z",
  ع: "a",
  غ: "gh",
  ف: "f",
  ق: "k",
  ك: "k",
  ل: "l",
  م: "m",
  ن: "n",
  ه: "h",
  ة: "a",
  و: "w",
  ي: "y",
  ى: "a",
  ئ: "e",
  ؤ: "o",
};

function toEnglishStudentName(raw: string): string {
  const cleaned = raw
    .replace(/[^\p{L}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "Distinguished Scholar";

  // Already Latin
  if (!/[\u0600-\u06FF]/.test(cleaned)) {
    return cleaned
      .split(" ")
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ""))
      .join(" ");
  }

  // Transliterate Arabic words cleanly
  return cleaned
    .split(" ")
    .map((word) => {
      if (COMMON_AR_NAMES[word]) return COMMON_AR_NAMES[word];
      const stripped = word.startsWith("ال") && word.length > 3 ? `El${word.slice(2)}` : word;
      let out = "";
      for (const ch of stripped) {
        if (/[A-Za-z]/.test(ch)) out += ch;
        else if (AR_CHAR_MAP[ch]) out += AR_CHAR_MAP[ch];
      }
      return out ? out[0].toUpperCase() + out.slice(1).toLowerCase() : "";
    })
    .filter(Boolean)
    .join(" ");
}

function toEnglishTournamentTitle(raw: string): string {
  const t = raw.trim();
  if (!/[\u0600-\u06FF]/.test(t) && t.length > 0) return t;
  if (/الأول|الاول|1/.test(t)) return "Unit I Championship";
  if (/الثاني|الثانى|2/.test(t)) return "Unit II Championship";
  if (/الثالث|3/.test(t)) return "Unit III Championship";
  if (/الرابع|4/.test(t)) return "Unit IV Championship";
  if (/الخامس|5/.test(t)) return "Unit V Championship";
  if (/المنهج|الشامل/.test(t)) return "Grand Curriculum Championship";
  return "Champions Arena Tournament";
}

const RANK_COPY: Record<
  1 | 2 | 3,
  {
    honorTitle: string;
    citationLine1: string;
    badgeLabel: string;
  }
> = {
  1: {
    honorTitle: "FIRST PLACE CHAMPION",
    citationLine1: "For extraordinary mastery, analytical speed, and competitive brilliance,",
    badgeLabel: "GRAND CHAMPION  ·  1ST PLACE",
  },
  2: {
    honorTitle: "SECOND PLACE LAUREATE",
    citationLine1: "For outstanding intellect, relentless precision, and competitive distinction,",
    badgeLabel: "SILVER LAUREATE  ·  2ND PLACE",
  },
  3: {
    honorTitle: "THIRD PLACE HONORS",
    citationLine1: "For remarkable dedication, sharp problem-solving, and competitive excellence,",
    badgeLabel: "BRONZE HONORS  ·  3RD PLACE",
  },
};

const imageCache = new Map<string, HTMLImageElement>();

function loadTemplateImage(url: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imageCache.set(url, img);
      resolve(img);
    };
    img.onerror = reject;
    img.src = url;
  });
}

function drawTaperedLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color: string,
  maxWidth = 2,
) {
  const grad = ctx.createLinearGradient(x1, y, x2, y);
  grad.addColorStop(0, "rgba(200,155,60,0)");
  grad.addColorStop(0.25, color);
  grad.addColorStop(0.75, color);
  grad.addColorStop(1, "rgba(200,155,60,0)");
  ctx.strokeStyle = grad;
  ctx.lineWidth = maxWidth;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
}

function drawFloralDivider(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  halfSpan: number,
  color: string,
) {
  const lg = ctx.createLinearGradient(cx - halfSpan, y, cx - 54, y);
  lg.addColorStop(0, "rgba(200,155,60,0)");
  lg.addColorStop(1, color);
  ctx.strokeStyle = lg;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx - halfSpan, y);
  ctx.lineTo(cx - 54, y);
  ctx.stroke();

  const rg = ctx.createLinearGradient(cx + 54, y, cx + halfSpan, y);
  rg.addColorStop(0, color);
  rg.addColorStop(1, "rgba(200,155,60,0)");
  ctx.strokeStyle = rg;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx + 54, y);
  ctx.lineTo(cx + halfSpan, y);
  ctx.stroke();

  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(cx, y - 13);
  ctx.quadraticCurveTo(cx + 7, y - 3, cx, y + 11);
  ctx.quadraticCurveTo(cx - 7, y - 3, cx, y - 13);
  ctx.fill();

  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + dir * 4, y + 2);
    ctx.quadraticCurveTo(cx + dir * 16, y - 12, cx + dir * 24, y - 2);
    ctx.quadraticCurveTo(cx + dir * 15, y + 5, cx + dir * 4, y + 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + dir * 22, y);
    ctx.bezierCurveTo(cx + dir * 31, y - 9, cx + dir * 44, y - 7, cx + dir * 46, y + 1);
    ctx.bezierCurveTo(cx + dir * 44, y + 7, cx + dir * 33, y + 7, cx + dir * 31, y + 1);
    ctx.stroke();
  }
  ctx.restore();
}

function fitTextFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  initialPx: number,
  minPx: number,
  fontTemplate: (px: number) => string,
): string {
  let px = initialPx;
  while (px > minPx) {
    const f = fontTemplate(px);
    ctx.font = f;
    if (ctx.measureText(text).width <= maxWidth) return f;
    px -= 2;
  }
  return fontTemplate(minPx);
}

async function renderCertificateCanvas(
  canvas: HTMLCanvasElement,
  data: CertificateData,
  englishName: string,
  theme: CertificateTheme,
): Promise<void> {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const W = 1600;
  const H = 1131; // Exact A4 Landscape aspect ratio (29.7 x 21.0 cm) — zero white print margins
  canvas.width = W;
  canvas.height = H;

  if (typeof document !== "undefined" && "fonts" in document) {
    try {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 900))]);
    } catch {
      // ignore font timeout
    }
  }

  let bgImg: HTMLImageElement | null = null;
  try {
    bgImg = await loadTemplateImage(TEMPLATE_URLS[theme]);
  } catch {
    bgImg = null;
  }

  if (bgImg) {
    const sw = bgImg.naturalWidth || 1600;
    const sh = bgImg.naturalHeight || 900;
    // Extend non-trophy vertical bands cleanly so A4 (1600x1131) is full-bleed with 0% trophy/medal distortion
    if (theme === "midnight_gold") {
      const topH = Math.round(sh * 0.09); // ~81px top border
      const extEnd = Math.round(sh * 0.14); // ~126px (dark sky + straight side borders)
      const topDst = 81;
      const extDst = 231 + (extEnd - topH) * (900 / sh);
      const restSrcY = extEnd;
      const restDstY = Math.round(topDst + extDst);
      ctx.drawImage(bgImg, 0, 0, sw, topH, 0, 0, W, topDst);
      ctx.drawImage(bgImg, 0, topH, sw, extEnd - topH, 0, topDst, W, restDstY - topDst);
      ctx.drawImage(bgImg, 0, restSrcY, sw, sh - restSrcY, 0, restDstY, W, H - restDstY);
    } else {
      const b1 = Math.round(sh * (80 / 900));
      const b2 = Math.round(sh * (130 / 900));
      const b3 = Math.round(sh * (770 / 900));
      const b4 = Math.round(sh * (820 / 900));
      ctx.drawImage(bgImg, 0, 0, sw, b1, 0, 0, W, 80);
      ctx.drawImage(bgImg, 0, b1, sw, b2 - b1, 0, 80, W, 165);
      ctx.drawImage(bgImg, 0, b2, sw, b3 - b2, 0, 245, W, 640);
      ctx.drawImage(bgImg, 0, b3, sw, b4 - b3, 0, 885, W, 166);
      ctx.drawImage(bgImg, 0, b4, sw, sh - b4, 0, 1051, W, 80);
    }
  } else {
    ctx.fillStyle = theme === "royal_ivory" ? "#FBF8F1" : "#080A10";
    ctx.fillRect(0, 0, W, H);
  }

  ctx.direction = "ltr";
  ctx.textAlign = "center";

  const copy = RANK_COPY[data.rank];
  const engTournament = toEnglishTournamentTitle(data.tournamentTitle);
  const formattedDate = (() => {
    try {
      return new Intl.DateTimeFormat("en-US", {
        timeZone: "Africa/Cairo",
        month: "long",
        day: "numeric",
        year: "numeric",
      }).format(new Date(data.crownedAt));
    } catch {
      return "December 2026";
    }
  })();

  const isIvory = theme === "royal_ivory";
  const cx = isIvory ? 995 : 1065;
  const maxW = isIvory ? 860 : 810;
  const yOff = 115; // Center typography vertically on 1600x1131 A4 canvas
  const gold = isIvory ? "#B5852A" : "#E5B84B";
  const primaryText = isIvory ? "#0A193D" : "#FFFFFF";
  const secondaryText = isIvory ? "#1E2F55" : "#CBD5E1";

  // 1. Academy Eyebrow
  ctx.fillStyle = gold;
  ctx.font = '700 19px "Cinzel", Georgia, serif';
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "4px";
  ctx.fillText("DR. MAHMOUD ELMAHDY ACADEMY", cx, 118 + yOff);
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "0px";
  drawTaperedLine(ctx, cx - 320, cx - 235, 111 + yOff, gold, 1.5);
  drawTaperedLine(ctx, cx + 235, cx + 320, 111 + yOff, gold, 1.5);

  // 2. Grand Roman Title: CERTIFICATE
  ctx.fillStyle = primaryText;
  ctx.font = '800 72px "Cinzel", Georgia, serif';
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "6px";
  ctx.fillText("CERTIFICATE", cx, 212 + yOff);

  // 3. Subtitle: OF CHAMPIONSHIP EXCELLENCE
  ctx.fillStyle = gold;
  ctx.font = '700 23px "Cinzel", Georgia, serif';
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "5px";
  ctx.fillText("OF CHAMPIONSHIP EXCELLENCE", cx, 256 + yOff);
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "0px";

  // 4. Rank Pill Line
  drawFloralDivider(ctx, cx, 298 + yOff, 270, gold);

  // 5. Editorial Lead-in
  ctx.fillStyle = secondaryText;
  ctx.font = 'italic 600 28px "Cormorant Garamond", Georgia, serif';
  ctx.fillText("This prestigious distinction is proudly conferred upon", cx, 355 + yOff);

  // 6. Hero Student Name
  const cleanDisplayName = englishName.trim() || toEnglishStudentName(data.studentName);
  if (isIvory) {
    ctx.fillStyle = "#081430";
  } else {
    const nameGrad = ctx.createLinearGradient(cx - 260, 395 + yOff, cx + 260, 470 + yOff);
    nameGrad.addColorStop(0, "#FDE68A");
    nameGrad.addColorStop(0.5, "#F5B93A");
    nameGrad.addColorStop(1, "#FDE68A");
    ctx.fillStyle = nameGrad;
  }
  ctx.font = fitTextFont(
    ctx,
    cleanDisplayName,
    maxW,
    78,
    38,
    (px) => `italic 700 ${px}px "Playfair Display", Georgia, serif`,
  );
  ctx.fillText(cleanDisplayName, cx, 448 + yOff);

  // 7. Divider under Name
  drawTaperedLine(ctx, cx - 320, cx + 320, 482 + yOff, gold, 1.8);

  // 8. Distinguished Citation Paragraphs
  ctx.fillStyle = secondaryText;
  ctx.font = 'italic 600 27px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(copy.citationLine1, cx, 532 + yOff);

  const line2 = `earning ${copy.honorTitle} in the ${engTournament}`;
  ctx.fillStyle = primaryText;
  ctx.font = fitTextFont(
    ctx,
    line2,
    maxW,
    30,
    21,
    (px) => `700 ${px}px "Cormorant Garamond", Georgia, serif`,
  );
  ctx.fillText(line2, cx, 574 + yOff);

  // 9. Discipline & Contenders Eyebrow
  ctx.fillStyle = gold;
  ctx.font = '700 16px "Cinzel", Georgia, serif';
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "2.5px";
  ctx.fillText(
    `PROGRAMMING & ARTIFICIAL INTELLIGENCE  ·  ${data.totalParticipants} CONTENDERS`,
    cx,
    622 + yOff,
  );
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "0px";

  // 10. Balanced Footer: Date on Left, Cursive Signature on Right
  const leftColX = cx - 220;
  const rightColX = cx + 195;

  // Date Conferred
  ctx.fillStyle = secondaryText;
  ctx.font = 'italic 600 27px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(formattedDate, leftColX, 742 + yOff);
  drawTaperedLine(ctx, leftColX - 135, leftColX + 135, 758 + yOff, gold, 1.4);
  ctx.fillStyle = gold;
  ctx.font = '700 13px "Cinzel", Georgia, serif';
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "2.5px";
  ctx.fillText("DATE CONFERRED", leftColX, 782 + yOff);
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "0px";

  // Cursive Signature: Dr. Mahmoud Elmahdy
  ctx.fillStyle = primaryText;
  ctx.font = '400 54px "Great Vibes", cursive';
  ctx.fillText("Dr. Mahmoud Elmahdy", rightColX, 744 + yOff);
  drawTaperedLine(ctx, rightColX - 175, rightColX + 175, 758 + yOff, gold, 1.4);
  ctx.fillStyle = gold;
  ctx.font = '700 13px "Cinzel", Georgia, serif';
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "2.5px";
  ctx.fillText("FOUNDER & LEAD INSTRUCTOR", rightColX, 782 + yOff);
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = "0px";
}

export function ChampionshipCertificateModal({
  data,
  onClose,
  allowPdfExport = false,
}: ChampionshipCertificateModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [theme, setTheme] = useState<CertificateTheme>("midnight_gold");
  const [englishName, setEnglishName] = useState<string>("");
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    if (data) {
      setEnglishName(toEnglishStudentName(data.studentName));
    }
  }, [data]);

  const drawNow = useCallback(async () => {
    if (!data || !canvasRef.current) return;
    setRendering(true);
    try {
      await renderCertificateCanvas(
        canvasRef.current,
        data,
        englishName || toEnglishStudentName(data.studentName),
        theme,
      );
    } finally {
      setRendering(false);
    }
  }, [data, englishName, theme]);

  useEffect(() => {
    if (!data) return;
    void drawNow();
  }, [data, drawNow]);

  useEffect(() => {
    if (!data) return;
    fireVictoryConfetti();
    playVictorySound(true, "zagharouta");
  }, [data]);

  if (!data) return null;

  const handleDownload = async () => {
    if (!canvasRef.current) return;
    const finalName = englishName || toEnglishStudentName(data.studentName);
    await renderCertificateCanvas(canvasRef.current, data, finalName, theme);
    const link = document.createElement("a");
    link.download = `Certificate_${finalName.replace(/\s+/g, "_")}_Rank_${data.rank}.png`;
    link.href = canvasRef.current.toDataURL("image/png");
    link.click();
  };

  const handleDownloadPdf = async () => {
    if (!allowPdfExport || !canvasRef.current) return;
    const finalName = englishName || toEnglishStudentName(data.studentName);
    await renderCertificateCanvas(canvasRef.current, data, finalName, theme);
    const jpegDataUrl = canvasRef.current.toDataURL("image/jpeg", 0.96);
    const base64 = jpegDataUrl.split(",")[1] || "";
    const binStr = atob(base64);
    const imgBytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) imgBytes[i] = binStr.charCodeAt(i);

    const w = canvasRef.current.width;
    const h = canvasRef.current.height;
    // Exact A4 Landscape in PDF points (297mm x 210mm)
    const ptW = "841.89";
    const ptH = "595.28";
    const contentStream = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;
    const enc = new TextEncoder();

    const parts: Uint8Array[] = [];
    const offsets: number[] = [0];
    let pos = 0;
    const pushStr = (s: string) => {
      const b = enc.encode(s);
      parts.push(b);
      pos += b.length;
    };
    const pushBytes = (b: Uint8Array) => {
      parts.push(b);
      pos += b.length;
    };

    pushStr("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");
    offsets.push(pos);
    pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
    offsets.push(pos);
    pushStr("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
    offsets.push(pos);
    pushStr(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);
    offsets.push(pos);
    pushStr(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`);
    pushBytes(imgBytes);
    pushStr("\nendstream\nendobj\n");
    offsets.push(pos);
    pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

    const xrefPos = pos;
    pushStr(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    for (let i = 1; i < offsets.length; i++) {
      pushStr(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);

    const pdfBlob = new Blob(parts as BlobPart[], { type: "application/pdf" });
    const url = URL.createObjectURL(pdfBlob);
    const link = document.createElement("a");
    link.download = `Certificate_${finalName.replace(/\s+/g, "_")}_Rank_${data.rank}.pdf`;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handlePrintA4 = async () => {
    if (!allowPdfExport || !canvasRef.current) return;
    const finalName = englishName || toEnglishStudentName(data.studentName);
    await renderCertificateCanvas(canvasRef.current, data, finalName, theme);
    const dataUrl = canvasRef.current.toDataURL("image/png");
    const win = window.open("", "_blank", "width=1100,height=780");
    if (!win) return;
    win.document.write(`<!doctype html><html><head><title>Certificate - ${finalName}</title><style>@page{size:A4 landscape;margin:0}html,body{margin:0;padding:0;width:100%;height:100%;background:${theme === "royal_ivory" ? "#FBF8F1" : "#080A10"};display:flex;align-items:center;justify-content:center}img{width:100%;height:100%;object-fit:cover;display:block}</style></head><body><img src="${dataUrl}" onload="window.print()" /></body></html>`);
    win.document.close();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="max-w-4xl w-full rounded-3xl bg-[#0B1736] border border-[#F4B740]/50 p-3.5 sm:p-5 space-y-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Compact Top Bar: Title + Editable English Name + Theme Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#F4B740] font-black text-xs sm:text-sm">
            <Award className="h-4 w-4 shrink-0" />
            <span>شهادة التتويج الدولية (English Edition)</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative flex items-center">
              <PencilLine className="h-3.5 w-3.5 text-[#F4B740] absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                dir="ltr"
                value={englishName}
                onChange={(e) => setEnglishName(e.target.value)}
                placeholder="Winner Name in English"
                className="rounded-xl bg-white/10 border border-white/20 pl-8 pr-2.5 py-1 text-xs font-bold text-white w-44 sm:w-52 focus:outline-none focus:border-[#F4B740]"
                title="تعديل كتابة الاسم بالإنجليزية في الشهادة"
              />
            </div>

            <div className="inline-flex items-center rounded-xl bg-white/10 p-1 gap-1">
              <button
                type="button"
                onClick={() => setTheme("midnight_gold")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                  theme === "midnight_gold"
                    ? "bg-[#F4B740] text-[#0B1736] shadow-xs"
                    : "text-slate-200 hover:text-white"
                }`}
              >
                <Sparkles className="h-3 w-3" />
                الذهبي الأسود
              </button>
              <button
                type="button"
                onClick={() => setTheme("royal_ivory")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                  theme === "royal_ivory"
                    ? "bg-[#FBF8F1] text-[#0B1736] shadow-xs"
                    : "text-slate-200 hover:text-white"
                }`}
              >
                <Palette className="h-3 w-3" />
                الملكي الكريمي
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-white/10 hover:bg-white/20 p-1.5 text-white cursor-pointer"
              title="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Zero-Scroll Fitted Preview */}
        <div className="rounded-2xl overflow-hidden border border-[#F4B740]/40 bg-[#060D20] flex items-center justify-center">
          <canvas
            ref={canvasRef}
            className={`max-h-[56vh] w-auto max-w-full h-auto block transition-opacity ${
              rendering ? "opacity-80" : "opacity-100"
            }`}
          />
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              fireVictoryConfetti();
              playVictorySound(true, "zagharouta");
            }}
            className="h-10 rounded-xl border-[#F4B740]/50 bg-[#F4B740]/10 hover:bg-[#F4B740]/20 text-[#F4B740] font-black gap-1.5 cursor-pointer"
          >
            <Volume2 className="h-4 w-4" />
            تشغيل الزغاريد 🎉
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {allowPdfExport && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handlePrintA4()}
                  className="h-10 rounded-xl border-white/25 bg-white/10 hover:bg-white/20 text-white font-black gap-1.5 px-4 cursor-pointer"
                >
                  <Printer className="h-4 w-4" />
                  طباعة A4 بدون حواف
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleDownloadPdf()}
                  className="h-10 rounded-xl border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-black gap-1.5 px-4 cursor-pointer"
                >
                  <FileText className="h-4 w-4" />
                  Download PDF (A4)
                </Button>
              </>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => void handleDownload()}
              className="h-10 rounded-xl bg-[#F4B740] hover:bg-[#e5a830] text-[#0B1736] font-black gap-2 px-5 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Download PNG
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
