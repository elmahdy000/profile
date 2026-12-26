import { useCallback, useEffect, useRef, useState } from "react";
import { Award, Download, Palette, Sparkles, Volume2, X } from "lucide-react";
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

type CertificateTheme = "royal_ivory" | "midnight_gold";

interface ChampionshipCertificateModalProps {
  data: CertificateData | null;
  onClose: () => void;
}

const RANK_WORD_AR: Record<1 | 2 | 3, string> = {
  1: "المركز الأول",
  2: "المركز الثاني",
  3: "المركز الثالث",
};

const TEMPLATE_URLS: Record<CertificateTheme, string> = {
  royal_ivory: "/images/tournaments/cert-royal-ivory.webp",
  midnight_gold: "/images/tournaments/cert-midnight-gold.webp",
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

function isLatinName(text: string): boolean {
  return /[A-Za-z]/.test(text) && !/[\u0600-\u06FF]/.test(text);
}

function drawTaperedLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color: string,
  maxWidth = 2.4,
) {
  const mid = (x1 + x2) / 2;
  const grad = ctx.createLinearGradient(x1, y, x2, y);
  grad.addColorStop(0, "rgba(200,155,60,0)");
  grad.addColorStop(0.25, color);
  grad.addColorStop(0.75, color);
  grad.addColorStop(1, "rgba(200,155,60,0)");
  ctx.strokeStyle = grad;
  ctx.lineWidth = maxWidth;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(mid, y);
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
  // Left & right tapered flanking lines
  const lg = ctx.createLinearGradient(cx - halfSpan, y, cx - 58, y);
  lg.addColorStop(0, "rgba(200,155,60,0)");
  lg.addColorStop(1, color);
  ctx.strokeStyle = lg;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - halfSpan, y);
  ctx.lineTo(cx - 58, y);
  ctx.stroke();

  const rg = ctx.createLinearGradient(cx + 58, y, cx + halfSpan, y);
  rg.addColorStop(0, color);
  rg.addColorStop(1, "rgba(200,155,60,0)");
  ctx.strokeStyle = rg;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx + 58, y);
  ctx.lineTo(cx + halfSpan, y);
  ctx.stroke();

  // Center fleur ornament + side scrolls
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;

  // Center diamond / petal
  ctx.beginPath();
  ctx.moveTo(cx, y - 15);
  ctx.quadraticCurveTo(cx + 8, y - 4, cx, y + 12);
  ctx.quadraticCurveTo(cx - 8, y - 4, cx, y - 15);
  ctx.fill();

  // Side petals & curls
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + dir * 4, y + 3);
    ctx.quadraticCurveTo(cx + dir * 18, y - 14, cx + dir * 26, y - 2);
    ctx.quadraticCurveTo(cx + dir * 16, y + 6, cx + dir * 4, y + 3);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + dir * 24, y);
    ctx.bezierCurveTo(cx + dir * 34, y - 10, cx + dir * 48, y - 8, cx + dir * 50, y + 1);
    ctx.bezierCurveTo(cx + dir * 48, y + 8, cx + dir * 36, y + 8, cx + dir * 34, y + 1);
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
  theme: CertificateTheme,
): Promise<void> {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const W = 1600;
  const H = 900;
  canvas.width = W;
  canvas.height = H;

  if (typeof document !== "undefined" && "fonts" in document) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => setTimeout(r, 900)),
      ]);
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
    ctx.drawImage(bgImg, 0, 0, W, H);
  } else {
    ctx.fillStyle = theme === "royal_ivory" ? "#FBF8F1" : "#080A10";
    ctx.fillRect(0, 0, W, H);
  }

  const rankText = RANK_WORD_AR[data.rank];
  const latin = isLatinName(data.studentName);

  if (theme === "royal_ivory") {
    const cx = 995;
    const maxW = 860;
    const gold = "#B8892D";
    const navy = "#0B1B3F";

    // 1. Top </> programming emblem flanked by tapered gold lines
    ctx.save();
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.fillStyle = gold;
    ctx.font = "800 38px Cairo, monospace";
    ctx.fillText("</>", cx, 112);
    drawTaperedLine(ctx, cx - 250, cx - 55, 100, gold, 2);
    drawTaperedLine(ctx, cx + 55, cx + 250, 100, gold, 2);
    ctx.restore();

    // 2. Platform Name
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.fillStyle = navy;
    ctx.font = "800 33px Cairo, sans-serif";
    ctx.fillText("منصة د. محمود المهدي", cx, 168);

    // 3. Calligraphic Title: شهادة تتويج
    ctx.fillStyle = navy;
    ctx.font = '700 112px "Aref Ruqaa", Amiri, Cairo, serif';
    ctx.fillText("شَهَادَةُ تَتْوِيجٍ", cx, 295);

    // 4. Intro line
    ctx.fillStyle = "#16264C";
    ctx.font = "700 30px Cairo, sans-serif";
    ctx.fillText("تُمنح هذه الشهادة للطالب", cx, 382);

    // 5. Student Name
    ctx.save();
    ctx.direction = latin ? "ltr" : "rtl";
    ctx.textAlign = "center";
    ctx.fillStyle = "#081430";
    ctx.font = fitTextFont(
      ctx,
      data.studentName,
      maxW,
      latin ? 84 : 70,
      38,
      (px) =>
        latin
          ? `700 ${px}px Amiri, Georgia, "Times New Roman", serif`
          : `900 ${px}px Cairo, Amiri, sans-serif`,
    );
    ctx.fillText(data.studentName, cx, 478);
    ctx.restore();

    // 6. Ornate Gold Floral Divider
    drawFloralDivider(ctx, cx, 540, 320, gold);

    // 7. Tournament Achievement Line
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.fillStyle = navy;
    const line1 = `لفوزه بـ${rankText} في ${data.tournamentTitle}`;
    ctx.font = fitTextFont(ctx, line1, maxW, 39, 26, (px) => `800 ${px}px Cairo, sans-serif`);
    ctx.fillText(line1, cx, 616);

    // 8. Subject Line
    ctx.fillStyle = "#1E2F55";
    ctx.font = "700 32px Cairo, sans-serif";
    ctx.fillText("البرمجة والذكاء الاصطناعي", cx, 672);

    // 9. Cursive Signature: Dr / Elmahdy
    ctx.save();
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.fillStyle = "#0F1D3A";
    ctx.font = '400 66px "Great Vibes", Amiri, cursive';
    ctx.fillText("Dr / Elmahdy", cx, 782);
    drawTaperedLine(ctx, cx - 310, cx - 155, 768, gold, 1.8);
    drawTaperedLine(ctx, cx + 155, cx + 310, 768, gold, 1.8);
    ctx.restore();
  } else {
    // MIDNIGHT GOLD THEME (#04)
    const cx = 1065;
    const maxW = 800;
    const gold = "#E5B84B";

    // 1. Platform Name flanked by gold lines
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.fillStyle = "#F8FAFC";
    ctx.font = "700 30px Cairo, sans-serif";
    ctx.fillText("منصة د. محمود المهدي", cx, 138);
    drawTaperedLine(ctx, cx - 310, cx - 165, 128, gold, 1.8);
    drawTaperedLine(ctx, cx + 165, cx + 310, 128, gold, 1.8);

    // 2. Calligraphic Title
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '700 106px "Aref Ruqaa", Amiri, Cairo, serif';
    ctx.fillText("شَهَادَةُ تَتْوِيجٍ", cx, 268);

    // 3. Top Floral Divider
    drawFloralDivider(ctx, cx, 340, 280, gold);

    // 4. Shimmering Gold Student Name
    ctx.save();
    ctx.direction = latin ? "ltr" : "rtl";
    ctx.textAlign = "center";
    const nameGrad = ctx.createLinearGradient(cx - 260, 390, cx + 260, 465);
    nameGrad.addColorStop(0, "#FDE68A");
    nameGrad.addColorStop(0.5, "#F5B93A");
    nameGrad.addColorStop(1, "#FDE68A");
    ctx.fillStyle = nameGrad;
    ctx.font = fitTextFont(
      ctx,
      data.studentName,
      maxW,
      latin ? 80 : 68,
      36,
      (px) =>
        latin
          ? `italic 700 ${px}px Amiri, Georgia, serif`
          : `900 ${px}px Cairo, Amiri, sans-serif`,
    );
    ctx.fillText(data.studentName, cx, 448);
    ctx.restore();

    // 5. Tournament & Subject
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.fillStyle = "#F8FAFC";
    const line1 = `لفوزه بـ${rankText} في ${data.tournamentTitle}`;
    ctx.font = fitTextFont(ctx, line1, maxW, 36, 24, (px) => `700 ${px}px Cairo, sans-serif`);
    ctx.fillText(line1, cx, 536);

    ctx.fillStyle = "#E2E8F0";
    ctx.font = "700 31px Cairo, sans-serif";
    ctx.fillText("البرمجة والذكاء الاصطناعي", cx, 592);

    // 6. Bottom Floral Divider
    drawFloralDivider(ctx, cx, 652, 260, gold);

    // 7. Cursive Signature
    ctx.save();
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.fillStyle = "#F8FAFC";
    ctx.font = '400 64px "Great Vibes", Amiri, cursive';
    ctx.fillText("Dr / Elmahdy", cx, 756);
    ctx.restore();
  }
}

export function ChampionshipCertificateModal({
  data,
  onClose,
}: ChampionshipCertificateModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [theme, setTheme] = useState<CertificateTheme>("royal_ivory");
  const [rendering, setRendering] = useState(false);

  const drawNow = useCallback(async () => {
    if (!data || !canvasRef.current) return;
    setRendering(true);
    try {
      await renderCertificateCanvas(canvasRef.current, data, theme);
    } finally {
      setRendering(false);
    }
  }, [data, theme]);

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
    await renderCertificateCanvas(canvasRef.current, data, theme);
    const link = document.createElement("a");
    link.download = `شهادة_تتويج_${data.studentName.replace(/\s+/g, "_")}_المركز_${data.rank}.png`;
    link.href = canvasRef.current.toDataURL("image/png");
    link.click();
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
        {/* Compact Top Header + Theme Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#F4B740] font-black text-xs sm:text-sm">
            <Award className="h-4 w-4 shrink-0" />
            <span className="truncate">شهادة التتويج — {data.studentName}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex items-center rounded-xl bg-white/10 p-1 gap-1">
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
                الملكي الكلاسيكي
              </button>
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
                الذهبي الداكن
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

          <Button
            type="button"
            size="sm"
            onClick={() => void handleDownload()}
            className="h-10 rounded-xl bg-[#F4B740] hover:bg-[#e5a830] text-[#0B1736] font-black gap-2 px-5 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            تحميل الشهادة PNG
          </Button>
        </div>
      </div>
    </div>
  );
}
