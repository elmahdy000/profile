import { useEffect, useRef } from "react";
import { Award, Download, Sparkles, Volume2, X } from "lucide-react";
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

interface ChampionshipCertificateModalProps {
  data: CertificateData | null;
  onClose: () => void;
}

const RANK_META: Record<1 | 2 | 3, { badge: string; titleAr: string; accent: string }> = {
  1: { badge: "المركز الأول — بطل البطولة 🏆", titleAr: "بطل البطولة المتوّج", accent: "#F4B740" },
  2: { badge: "المركز الثاني — الوصيف 🥈", titleAr: "وصيف البطولة المتميز", accent: "#E2E8F0" },
  3: { badge: "المركز الثالث 🥉", titleAr: "صاحب المركز الثالث", accent: "#F59E0B" },
};

function renderCertificateCanvas(canvas: HTMLCanvasElement, data: CertificateData): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const W = 1600;
  const H = 1130;
  canvas.width = W;
  canvas.height = H;

  const meta = RANK_META[data.rank];

  // 1. Deep Navy Executive Background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#071026");
  bg.addColorStop(0.5, "#0B1736");
  bg.addColorStop(1, "#060D20");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle radial gold glow behind center
  const glow = ctx.createRadialGradient(W / 2, H / 2 - 40, 40, W / 2, H / 2 - 40, 620);
  glow.addColorStop(0, "rgba(244, 183, 64, 0.14)");
  glow.addColorStop(1, "rgba(244, 183, 64, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 2. Double Gold Ornate Frame
  ctx.strokeStyle = "#F4B740";
  ctx.lineWidth = 6;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  ctx.strokeStyle = "rgba(244, 183, 64, 0.45)";
  ctx.lineWidth = 2;
  ctx.strokeRect(54, 54, W - 108, H - 108);

  // Corner gold accents
  const corners = [
    [36, 36, 1, 1],
    [W - 36, 36, -1, 1],
    [36, H - 36, 1, -1],
    [W - 36, H - 36, -1, -1],
  ];
  ctx.fillStyle = "#F4B740";
  for (const [cx, cy, dx, dy] of corners) {
    ctx.fillRect(cx - (dx < 0 ? 28 : 0), cy - (dy < 0 ? 8 : 0), 28, 8);
    ctx.fillRect(cx - (dx < 0 ? 8 : 0), cy - (dy < 0 ? 28 : 0), 8, 28);
  }

  ctx.textAlign = "center";
  ctx.direction = "rtl";

  // 3. Header Platform Title
  ctx.fillStyle = "#F4B740";
  ctx.font = "900 30px Alexandria, Cairo, sans-serif";
  ctx.fillText("منصة د. محمود المهدي التعليمية — ساحة الأبطال", W / 2, 130);

  // Divider line
  ctx.strokeStyle = "rgba(244, 183, 64, 0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 260, 155);
  ctx.lineTo(W / 2 + 260, 155);
  ctx.stroke();

  // 4. Certificate Heading
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 58px Alexandria, Cairo, sans-serif";
  ctx.fillText("شهادة تفوّق وتكريم", W / 2, 245);

  ctx.fillStyle = meta.accent;
  ctx.font = "800 32px Alexandria, Cairo, sans-serif";
  ctx.fillText(meta.badge, W / 2, 310);

  // 5. Presentation Text
  ctx.fillStyle = "#CBD5E1";
  ctx.font = "600 28px Alexandria, Cairo, sans-serif";
  ctx.fillText("تشهد إدارة المنصة بكل فخر واعتزاز بتفوّق الطالب / الطالبة", W / 2, 395);

  // 6. Winner Name Highlight Box
  ctx.fillStyle = "rgba(244, 183, 64, 0.08)";
  ctx.fillRect(240, 435, W - 480, 125);
  ctx.strokeStyle = "rgba(244, 183, 64, 0.55)";
  ctx.lineWidth = 2;
  ctx.strokeRect(240, 435, W - 480, 125);

  ctx.fillStyle = "#F4B740";
  ctx.font = "900 56px Alexandria, Cairo, sans-serif";
  ctx.fillText(data.studentName, W / 2, 515);

  // 7. Achievement Description
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "700 30px Alexandria, Cairo, sans-serif";
  ctx.fillText(
    `لحصوله على لقب «${meta.titleAr}» (${data.rewardTitle}) في ${data.tournamentTitle}`,
    W / 2,
    635,
  );

  ctx.fillStyle = "#94A3B8";
  ctx.font = "600 24px Alexandria, Cairo, sans-serif";
  ctx.fillText(
    `وسط منافسة شريفة بمشاركة ${data.totalParticipants} طالب وطالبة${data.scopeLabel ? ` · ${data.scopeLabel}` : ""}`,
    W / 2,
    690,
  );

  // 8. Gold Seal & Signature Row
  const dateFormatted = (() => {
    try {
      return new Intl.DateTimeFormat("ar-EG", {
        timeZone: "Africa/Cairo",
        year: "numeric",
        month: "long",
        day: "numeric",
      }).format(new Date(data.crownedAt));
    } catch {
      return "2026";
    }
  })();

  // Left: Date
  ctx.fillStyle = "#94A3B8";
  ctx.font = "700 22px Alexandria, Cairo, sans-serif";
  ctx.fillText("تاريخ التتويج", 330, 880);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 26px Alexandria, Cairo, sans-serif";
  ctx.fillText(dateFormatted, 330, 925);

  // Center: Gold Seal Circle
  ctx.beginPath();
  ctx.arc(W / 2, 900, 68, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(244, 183, 64, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "#F4B740";
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = "#F4B740";
  ctx.font = "900 26px Alexandria, Cairo, sans-serif";
  ctx.fillText(`#${data.rank}`, W / 2, 895);
  ctx.font = "800 18px Alexandria, Cairo, sans-serif";
  ctx.fillText("معتمد رسمياً", W / 2, 928);

  // Right: Dr. Mahmoud Signature
  ctx.fillStyle = "#94A3B8";
  ctx.font = "700 22px Alexandria, Cairo, sans-serif";
  ctx.fillText("اعتماد وتوقيع", W - 330, 880);
  ctx.fillStyle = "#F4B740";
  ctx.font = "900 28px Alexandria, Cairo, sans-serif";
  ctx.fillText("د. محمود المهدي", W - 330, 925);
  ctx.fillStyle = "#CBD5E1";
  ctx.font = "600 18px Alexandria, Cairo, sans-serif";
  ctx.fillText("أستاذ البرمجة والذكاء الاصطناعي", W - 330, 960);
}

export function ChampionshipCertificateModal({
  data,
  onClose,
}: ChampionshipCertificateModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!data || !canvasRef.current) return;
    renderCertificateCanvas(canvasRef.current, data);
    fireVictoryConfetti();
    playVictorySound(true, "zagharouta");
  }, [data]);

  if (!data) return null;

  const handleDownload = () => {
    if (!canvasRef.current) return;
    renderCertificateCanvas(canvasRef.current, data);
    const link = document.createElement("a");
    link.download = `شهادة_${data.studentName.replace(/\s+/g, "_")}_المركز_${data.rank}.png`;
    link.href = canvasRef.current.toDataURL("image/png");
    link.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="max-w-4xl w-full rounded-3xl bg-[#0B1736] border border-[#F4B740]/50 p-4 sm:p-6 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#F4B740] font-black text-sm sm:text-base">
            <Award className="h-5 w-5" />
            <span>شهادة التتويج الرسمية — {data.studentName}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/10 hover:bg-white/20 p-2 text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-2xl overflow-hidden border border-[#F4B740]/40 bg-[#060D20]">
          <canvas ref={canvasRef} className="w-full h-auto block" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              fireVictoryConfetti();
              playVictorySound(true, "zagharouta");
            }}
            className="rounded-xl border-[#F4B740]/50 bg-[#F4B740]/10 hover:bg-[#F4B740]/20 text-[#F4B740] font-black gap-2 cursor-pointer"
          >
            <Volume2 className="h-4 w-4" />
            <Sparkles className="h-4 w-4" />
            تشغيل الزغاريد والاحتفال
          </Button>

          <Button
            type="button"
            onClick={handleDownload}
            className="rounded-xl bg-[#F4B740] hover:bg-[#e5a830] text-[#0B1736] font-black gap-2 px-5 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            تحميل الشهادة (PNG عالية الجودة)
          </Button>
        </div>
      </div>
    </div>
  );
}
