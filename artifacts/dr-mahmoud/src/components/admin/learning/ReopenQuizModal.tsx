import React, { useEffect, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

export interface ReopenQuizTarget {
  id: number;
  title: string;
  openHours?: number | null;
  availableUntil?: string | null;
  durationMinutes?: number | null;
  maxAttempts?: number | null;
}

export interface ReopenQuizResult {
  quizId: number;
  openHours: number | null;
  availableUntil: string | null;
  grantedCount: number;
  notifiedCount: number;
  skipped100Count: number;
}

interface ReopenPreviewData {
  quizId: number;
  title: string;
  currentOpenHours: number | null;
  currentAvailableUntil: string | null;
  durationMinutes: number | null;
  maxAttempts: number | null;
  attemptersBelow100Count: number;
  perfectScore100Count: number;
  unattemptedEligibleCount: number;
}

interface ReopenQuizModalProps {
  quiz: ReopenQuizTarget | null;
  isOpen: boolean;
  onClose: () => void;
  onReopened?: (result: ReopenQuizResult) => void;
}

const HOUR_PRESETS = [
  { label: "6 ساعات", hours: 6 },
  { label: "12 ساعة", hours: 12 },
  { label: "24 ساعة", hours: 24 },
  { label: "48 ساعة", hours: 48 },
  { label: "72 ساعة", hours: 72 },
];

export function ReopenQuizModal({ quiz, isOpen, onClose, onReopened }: ReopenQuizModalProps) {
  const { toast } = useToast();
  const [hoursInput, setHoursInput] = useState<string>("24");
  const [unlimitedWindow, setUnlimitedWindow] = useState<boolean>(false);
  const [extraAttempts, setExtraAttempts] = useState<number>(1);
  const [notifyBelow100, setNotifyBelow100] = useState<boolean>(true);
  const [includeUnattempted, setIncludeUnattempted] = useState<boolean>(true);
  const [customMessage, setCustomMessage] = useState<string>("");
  const [preview, setPreview] = useState<ReopenPreviewData | null>(null);
  const [loadingPreview, setLoadingPreview] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen || !quiz?.id) return;
    setHoursInput(quiz.openHours && quiz.openHours > 0 ? String(quiz.openHours) : "24");
    setUnlimitedWindow(false);
    setExtraAttempts(1);
    setNotifyBelow100(true);
    setIncludeUnattempted(true);
    setCustomMessage("");
    setPreview(null);

    let cancelled = false;
    setLoadingPreview(true);
    fetch(`/api/admin/learning/quizzes/${quiz.id}/reopen-preview`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setPreview(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, quiz?.id]);

  if (!isOpen || !quiz) return null;

  const parsedHours = unlimitedWindow
    ? null
    : Math.max(1, Math.min(720, Math.round(Number(hoursInput) || 0)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlimitedWindow && (!Number.isFinite(Number(hoursInput)) || Number(hoursInput) < 1 || Number(hoursInput) > 720)) {
      toast({
        variant: "destructive",
        description: "يرجى إدخال عدد ساعات صحيح بين 1 و 720 ساعة أو اختيار مفتوح دائماً.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/learning/quizzes/${quiz.id}/reopen-attempt`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          openHours: parsedHours,
          extraAttempts,
          notifyBelow100,
          includeUnattempted,
          customMessage: customMessage.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "تعذر فتح المحاولة الثانية للاختبار");
      }

      toast({
        title: "تم فتح المحاولة وإرسال الإشعارات بنجاح 🔁",
        description: `تم منح +${extraAttempts} محاولة لـ ${data.grantedCount ?? 0} طالب أقل من 100%، وإرسال الإشعار إلى ${data.notifiedCount ?? 0} طالب${data.skipped100Count ? ` (استُبعد ${data.skipped100Count} طالب حاصل على 100%)` : ""}.`,
      });

      onReopened?.({
        quizId: quiz.id,
        openHours: data.openHours ?? parsedHours,
        availableUntil: data.availableUntil ?? null,
        grantedCount: data.grantedCount ?? 0,
        notifiedCount: data.notifiedCount ?? 0,
        skipped100Count: data.skipped100Count ?? 0,
      });
      onClose();
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "تعذر فتح المحاولة",
        description: err?.message || "حدث خطأ غير متوقع",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const expectedNotifiedCount = preview
    ? preview.attemptersBelow100Count + (includeUnattempted ? preview.unattemptedEligibleCount : 0)
    : null;

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150"
      dir="rtl"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-3xl border border-slate-200 dark:border-slate-800 bg-card dark:bg-[#0A101D] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4 bg-gradient-to-l from-indigo-500/10 via-blue-500/5 to-transparent">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-2xl bg-indigo-600 text-white grid place-items-center shrink-0 shadow-sm">
              <RefreshCw className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-foreground">
                فتح محاولة ثانية للامتحان بالساعات
              </h3>
              <p className="text-xs font-bold text-muted-foreground truncate">{quiz.title}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-xl text-muted-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Live Audience Preview */}
          <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-black text-indigo-900 dark:text-indigo-200">
              <span className="flex items-center gap-1.5">
                <Users className="h-4 w-4 text-indigo-600" />
                معاينة الطلاب المستهدفين الآن
              </span>
              {loadingPreview && <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />}
            </div>

            {preview ? (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-background/90 border border-border/80 p-2">
                  <div className="text-base font-black text-indigo-600 tabular-nums">
                    {preview.attemptersBelow100Count}
                  </div>
                  <div className="text-[10px] font-bold text-muted-foreground leading-tight mt-0.5">
                    امتحنوا وأقل من 100%
                  </div>
                </div>
                <div className="rounded-xl bg-background/90 border border-border/80 p-2">
                  <div className="text-base font-black text-blue-600 tabular-nums">
                    {preview.unattemptedEligibleCount}
                  </div>
                  <div className="text-[10px] font-bold text-muted-foreground leading-tight mt-0.5">
                    مستحقون لم يمتحنوا
                  </div>
                </div>
                <div className="rounded-xl bg-background/90 border border-emerald-500/30 p-2">
                  <div className="text-base font-black text-emerald-600 tabular-nums">
                    {preview.perfectScore100Count}
                  </div>
                  <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 leading-tight mt-0.5">
                    حصلوا على 100% (مستبعدون)
                  </div>
                </div>
              </div>
            ) : (
              !loadingPreview && (
                <p className="text-[11px] font-semibold text-muted-foreground">
                  سيتم فتح محاولة إضافية لكل طالب لم يصل إلى 100% وإشعاره تلقائياً.
                </p>
              )
            )}
          </div>

          {/* Open Hours Picker */}
          <div className="space-y-2">
            <label className="text-xs font-black text-foreground flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-blue-600" />
              مدة إتاحة الامتحان بدءاً من الآن (بالساعات):
            </label>

            <div className="flex flex-wrap gap-1.5">
              {HOUR_PRESETS.map((preset) => {
                const active = !unlimitedWindow && Number(hoursInput) === preset.hours;
                return (
                  <button
                    key={preset.hours}
                    type="button"
                    onClick={() => {
                      setUnlimitedWindow(false);
                      setHoursInput(String(preset.hours));
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      active
                        ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                        : "bg-muted/40 text-foreground border-border hover:border-blue-400"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setUnlimitedWindow(true)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                  unlimitedWindow
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                    : "bg-muted/40 text-foreground border-border hover:border-emerald-400"
                }`}
              >
                مفتوح دائماً ∞
              </button>
            </div>

            {!unlimitedWindow && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={hoursInput}
                  onChange={(e) => setHoursInput(e.target.value)}
                  className="h-9 w-28 rounded-xl border border-border bg-background px-3 text-sm font-black text-center focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  placeholder="24"
                />
                <span className="text-xs font-bold text-muted-foreground">
                  ساعة (يغلق الامتحان تلقائياً بعد انتهاء المدة)
                </span>
              </div>
            )}
          </div>

          {/* Extra Attempts Count */}
          <div className="space-y-1.5">
            <label className="text-xs font-black text-foreground flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-violet-600" />
              عدد المحاولات الإضافية الممنوحة لكل طالب أقل من 100%:
            </label>
            <div className="flex items-center gap-2">
              {[1, 2, 3].map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setExtraAttempts(cnt)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                    extraAttempts === cnt
                      ? "bg-violet-600 text-white border-violet-600 shadow-xs"
                      : "bg-muted/40 text-foreground border-border hover:border-violet-400"
                  }`}
                >
                  +{cnt} {cnt === 1 ? "محاولة" : "محاولات"}
                </button>
              ))}
            </div>
          </div>

          {/* Notifications Settings */}
          <div className="space-y-2 rounded-2xl border border-border/80 bg-muted/20 p-3.5">
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={notifyBelow100}
                onChange={(e) => setNotifyBelow100(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-indigo-600 rounded cursor-pointer"
              />
              <div className="space-y-0.5">
                <div className="text-xs font-black text-foreground flex items-center gap-1.5">
                  <BellRing className="h-3.5 w-3.5 text-amber-500" />
                  إرسال إشعار تلقائي لكل من درجته أقل من 100%
                  {expectedNotifiedCount !== null && notifyBelow100 && (
                    <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-black">
                      {expectedNotifiedCount} طالب
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-medium text-muted-foreground">
                  يصله إشعار داخل المنصة + إشعار هاتف (Web Push) فوري بفتح المحاولة والمدة المتاحة.
                </p>
              </div>
            </label>

            {notifyBelow100 && (
              <>
                <label className="flex items-center gap-2.5 cursor-pointer select-none pt-1 border-t border-border/50">
                  <input
                    type="checkbox"
                    checked={includeUnattempted}
                    onChange={(e) => setIncludeUnattempted(e.target.checked)}
                    className="h-4 w-4 accent-indigo-600 rounded cursor-pointer"
                  />
                  <span className="text-[11px] font-bold text-muted-foreground">
                    إرسال الإشعار أيضاً للطلاب المستحقين الذين لم يدخلوا الامتحان بعد (درجتهم 0%)
                  </span>
                </label>

                <input
                  type="text"
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  placeholder="نص رسالة مخصص للإشعار (اختياري — يُترك فارغاً لاستخدام الرسالة التلقائية)..."
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </>
            )}
          </div>

          {/* Highest Score Guarantee */}
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 flex items-start gap-2 text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              تحفظ المنصة وتحتسب <strong className="font-black">أعلى درجة</strong> يحصل عليها الطالب بين جميع محاولاته تلقائياً في نتيجته ولوحة الشرف والتقارير، ولن تنخفض درجته إذا أعاد المحاولة.
            </span>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={onClose}
              className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer"
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="h-9 px-5 rounded-xl text-xs font-black bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 shadow-sm cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              <span>
                تأكيد فتح المحاولة{notifyBelow100 ? " وإشعار الطلاب" : ""}
              </span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
