import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Share2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import type { ShieldItem } from "./achievements";

interface PrideStoryCardModalProps {
  open: boolean;
  onClose: () => void;
  studentName: string;
  studentGrade: string;
  avatarUrl?: string | null;
  totalPoints: number;
  solvedQuestions: number;
  accuracyPercent?: number;
  rank?: number | null;
  shield: ShieldItem | null;
}

function getInitials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ط";
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0]} ${parts[1][0]}`;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export function PrideStoryCardModal({
  open,
  onClose,
  studentName,
  studentGrade,
  avatarUrl,
  totalPoints,
  solvedQuestions,
  accuracyPercent,
  rank,
  shield,
}: PrideStoryCardModalProps) {
  const { toast } = useToast();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(false);
  const [dataUrl, setDataUrl] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const render = async () => {
      setRendering(true);
      try {
        await document.fonts?.ready?.catch(() => {});
        const canvas = canvasRef.current || document.createElement("canvas");
        canvas.width = 1080;
        canvas.height = 1920;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // 1. Background 3D brushed-gold shield & silk-ribbon medal
        try {
          const bg = await loadImage("/images/pride-shield-3d.webp");
          ctx.drawImage(bg, 0, 0, 1080, 1920);
        } catch {
          const g = ctx.createLinearGradient(0, 0, 0, 1920);
          g.addColorStop(0, "#050b18");
          g.addColorStop(0.5, "#0d1b3f");
          g.addColorStop(1, "#050b18");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 1080, 1920);
        }

        // Subtle gold inner border frame
        ctx.strokeStyle = "rgba(229, 198, 123, 0.30)";
        ctx.lineWidth = 3;
        roundRect(ctx, 30, 30, 1020, 1860, 44);
        ctx.stroke();

        ctx.direction = "rtl";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";

        // 2. Top Branding
        const badgeGrad = ctx.createLinearGradient(934, 74, 1008, 148);
        badgeGrad.addColorStop(0, "#f3dc9a");
        badgeGrad.addColorStop(0.55, "#c79a3b");
        badgeGrad.addColorStop(1, "#7c5817");
        ctx.fillStyle = badgeGrad;
        roundRect(ctx, 934, 74, 74, 74, 22);
        ctx.fill();

        ctx.fillStyle = "#0b1224";
        ctx.font = '900 38px "Cairo", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("م", 971, 113);

        ctx.textAlign = "right";
        ctx.fillStyle = "#f8fafc";
        ctx.font = '900 32px "Cairo", sans-serif';
        ctx.fillText("منصة د. محمود المهدي", 914, 98);
        ctx.fillStyle = "#e5c67b";
        ctx.font = '700 22px "Cairo", sans-serif';
        ctx.fillText("البرمجة والذكاء الاصطناعي", 914, 134);

        // Top-left Shield pill
        ctx.fillStyle = "rgba(12, 22, 46, 0.78)";
        ctx.strokeStyle = "rgba(229, 198, 123, 0.55)";
        ctx.lineWidth = 2.5;
        roundRect(ctx, 72, 82, 240, 56, 28);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = "center";
        ctx.fillStyle = "#f3dc9a";
        ctx.font = '800 23px "Cairo", sans-serif';
        ctx.fillText("درع فخر الأسبوع", 192, 112);

        // 3. Student Avatar or Initials inside the 3D Shield Recess (540, 668, r=111)
        ctx.save();
        ctx.beginPath();
        ctx.arc(540, 668, 111, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        let drewAvatar = false;
        if (avatarUrl) {
          try {
            const av = await loadImage(avatarUrl);
            ctx.drawImage(av, 429, 557, 222, 222);
            drewAvatar = true;
          } catch {
            drewAvatar = false;
          }
        }
        if (!drewAvatar) {
          const avGrad = ctx.createRadialGradient(505, 620, 12, 540, 668, 120);
          avGrad.addColorStop(0, "rgba(30, 58, 138, 0.65)");
          avGrad.addColorStop(1, "rgba(6, 12, 28, 0.94)");
          ctx.fillStyle = avGrad;
          ctx.fillRect(429, 557, 222, 222);
          ctx.fillStyle = "#f7e4ad";
          ctx.font = '900 72px "Cairo", sans-serif';
          ctx.textAlign = "center";
          ctx.fillText(getInitials(studentName), 540, 672);
        }
        ctx.restore();

        // 4. Engraved Rank or Shield Tag on 3D Gold Medal (754, 842)
        const medalLabel = rank ? `#${rank}` : shield?.badgeText || "★";
        ctx.textAlign = "center";
        ctx.direction = "ltr";
        ctx.font = '900 44px "Cairo", sans-serif';
        ctx.fillStyle = "rgba(92, 60, 10, 0.80)";
        ctx.fillText(medalLabel, 754, 844);
        ctx.direction = "rtl";

        // 5. Gold Ribbon (Shield title / Rank)
        const ribbonLabel = shield
          ? shield.title
          : rank
            ? `المركز #${rank} · بطل الأسبوع`
            : "بطل منصة د. محمود المهدي";
        ctx.font = '900 28px "Cairo", sans-serif';
        const ribbonW = Math.min(820, Math.max(430, ctx.measureText(ribbonLabel).width + 96));
        const rGrad = ctx.createLinearGradient(540 - ribbonW / 2, 1005, 540 + ribbonW / 2, 1070);
        rGrad.addColorStop(0, "#f3dc9a");
        rGrad.addColorStop(0.52, "#c79a3b");
        rGrad.addColorStop(1, "#8e671c");
        ctx.fillStyle = rGrad;
        ctx.strokeStyle = "#fff3c4";
        ctx.lineWidth = 2.5;
        roundRect(ctx, 540 - ribbonW / 2, 1002, ribbonW, 66, 33);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#0b1224";
        ctx.textAlign = "center";
        ctx.fillText(ribbonLabel, 540, 1037);

        // 6. Student Name & Grade
        ctx.fillStyle = "#ffffff";
        const displayName = studentName.length > 26 ? studentName.slice(0, 26) + "…" : studentName;
        ctx.font = displayName.length > 18 ? '900 50px "Cairo", sans-serif' : '900 62px "Cairo", sans-serif';
        ctx.fillText(displayName, 540, 1138);

        ctx.fillStyle = "#cbd5e1";
        ctx.font = '700 26px "Cairo", sans-serif';
        ctx.fillText(studentGrade || "تانية بكالوريا · البرمجة والذكاء الاصطناعي", 540, 1196);

        // 7. Glassmorphic Score Panel
        const pGrad = ctx.createLinearGradient(0, 1248, 0, 1628);
        pGrad.addColorStop(0, "rgba(16, 28, 56, 0.84)");
        pGrad.addColorStop(1, "rgba(7, 14, 30, 0.92)");
        ctx.fillStyle = pGrad;
        ctx.strokeStyle = "rgba(229, 198, 123, 0.36)";
        ctx.lineWidth = 2.5;
        roundRect(ctx, 72, 1248, 936, 380, 38);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#e5c67b";
        ctx.font = '700 26px "Cairo", sans-serif';
        ctx.fillText("إجمالي نقاطي على المنصة", 540, 1300);

        const sGrad = ctx.createLinearGradient(0, 1320, 0, 1425);
        sGrad.addColorStop(0, "#ffffff");
        sGrad.addColorStop(0.6, "#f5df9d");
        sGrad.addColorStop(1, "#c79a3b");
        ctx.fillStyle = sGrad;
        ctx.font = '900 96px "Cairo", sans-serif';
        ctx.direction = "ltr";
        ctx.fillText(Math.max(0, totalPoints).toLocaleString("en-US"), 540, 1378);
        ctx.direction = "rtl";

        // Divider
        ctx.strokeStyle = "rgba(229, 198, 123, 0.22)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(120, 1442);
        ctx.lineTo(960, 1442);
        ctx.stroke();

        // 3 Stats Tiles
        const tiles = [
          { x: 690, val: rank ? `#${rank}` : shield?.badgeText || "بطل", label: rank ? "ترتيبي" : "الدرع", color: "#f3dc9a" },
          { x: 396, val: solvedQuestions.toLocaleString("en-US"), label: "سؤال خلّصتهم", color: "#60a5fa" },
          { x: 102, val: `${Math.round(accuracyPercent ?? 90)}%`, label: "نسبة الصح", color: "#34d399" },
        ];
        for (const t of tiles) {
          ctx.fillStyle = "rgba(5, 11, 24, 0.74)";
          ctx.strokeStyle = "rgba(229, 198, 123, 0.20)";
          ctx.lineWidth = 2;
          roundRect(ctx, t.x, 1468, 286, 132, 24);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = t.color;
          ctx.font = '900 48px "Cairo", sans-serif';
          ctx.direction = "ltr";
          ctx.fillText(t.val, t.x + 143, 1518);
          ctx.direction = "rtl";

          ctx.fillStyle = "#cbd5e1";
          ctx.font = '700 22px "Cairo", sans-serif';
          ctx.fillText(t.label, t.x + 143, 1570);
        }

        // 8. Motivation quote
        ctx.fillStyle = "rgba(229, 198, 123, 0.08)";
        ctx.strokeStyle = "rgba(229, 198, 123, 0.28)";
        ctx.lineWidth = 2;
        roundRect(ctx, 72, 1662, 936, 84, 24);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#f8ecd0";
        ctx.font = '800 28px "Cairo", sans-serif';
        ctx.fillText("«عاش يا بطل! درع التميّز ده من حقك عن جدارة»", 540, 1705);

        // 9. Footer CTA bar
        ctx.fillStyle = "rgba(6, 12, 26, 0.85)";
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.lineWidth = 2;
        roundRect(ctx, 72, 1776, 936, 80, 24);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = "right";
        ctx.fillStyle = "#e2e8f0";
        ctx.font = '700 26px "Cairo", sans-serif';
        ctx.fillText("تقدر تاخد الدرع الأسبوع الجاي؟", 978, 1817);

        const uGrad = ctx.createLinearGradient(96, 1790, 356, 1842);
        uGrad.addColorStop(0, "#f3dc9a");
        uGrad.addColorStop(1, "#c79a3b");
        ctx.fillStyle = uGrad;
        roundRect(ctx, 96, 1790, 260, 52, 26);
        ctx.fill();

        ctx.textAlign = "center";
        ctx.direction = "ltr";
        ctx.fillStyle = "#0b1224";
        ctx.font = '900 26px "Cairo", sans-serif';
        ctx.fillText("drelmahdy.com", 226, 1817);

        if (!cancelled) {
          setDataUrl(canvas.toDataURL("image/png"));
        }
      } catch {
        // ignore rendering errors
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    void render();
    return () => {
      cancelled = true;
    };
  }, [open, studentName, studentGrade, avatarUrl, totalPoints, solvedQuestions, accuracyPercent, rank, shield]);

  if (!open) return null;

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `dr-mahdy-shield-${shield?.id || "pride"}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast({ title: "تم تحميل بطاقة الدرع بنجاح 🏆" });
  };

  const handleShare = async () => {
    if (!dataUrl) return;
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], "dr-mahdy-shield.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: shield ? shield.title : "درع فخر الأسبوع",
          text: `جبت ${shield ? shield.title : "درع التميّز"} على منصة د. محمود المهدي! تقدر تنافسني على drelmahdy.com 🏆`,
        });
        return;
      }
    } catch {
      // user cancelled or unsupported -> fall back to download
    }
    handleDownload();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-amber-400/30 bg-[#091224] text-white p-4 sm:p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-amber-300" />
            <h3 className="text-sm sm:text-base font-black">بطاقة درعك الجاهزة للستوري</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 grid place-items-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <canvas ref={canvasRef} className="hidden" />

        <div className="relative mx-auto w-full max-w-[270px] aspect-[9/16] rounded-2xl overflow-hidden border border-amber-300/30 bg-[#050b18] shadow-xl grid place-items-center">
          {rendering ? (
            <div className="flex flex-col items-center gap-2 text-xs font-bold text-amber-200">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span>بنجهزلك البطاقة...</span>
            </div>
          ) : dataUrl ? (
            <img src={dataUrl} alt="بطاقة درع فخر الأسبوع" className="w-full h-full object-cover" />
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            disabled={!dataUrl || rendering}
            onClick={() => void handleShare()}
            className="h-11 rounded-xl bg-gradient-to-l from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-[#0b1224] font-black text-xs gap-1.5 cursor-pointer"
          >
            <Share2 className="h-4 w-4" />
            <span>شارك ستوري</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!dataUrl || rendering}
            onClick={handleDownload}
            className="h-11 rounded-xl border-white/20 bg-white/5 hover:bg-white/10 text-white font-bold text-xs gap-1.5 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>حمّل الصورة</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
