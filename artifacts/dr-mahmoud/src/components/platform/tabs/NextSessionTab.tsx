import React, { useCallback, useEffect, useState } from "react";
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  Circle,
  Download,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  Paperclip,
  RefreshCw,
  Sparkles,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface StudentNextSessionItem {
  id: number;
  centerName: string;
  appointmentSlot: string | null;
  title: string;
  sessionDate: string | null;
  requirements: string;
  notes: string | null;
  attachmentName: string | null;
  attachmentMimeType: string | null;
  attachmentSizeBytes: number | null;
  hasAttachment: boolean;
  createdAt: string;
}

interface NextSessionsResponse {
  studentCenterName: string | null;
  studentAppointmentSlot: string | null;
  items: StudentNextSessionItem[];
}

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateAr(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("ar-EG", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

function splitRequirementLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-•*▪▫]\s*/, "").trim())
    .filter(Boolean);
}

function isPreviewableMime(mime?: string | null): boolean {
  if (!mime) return false;
  return mime === "application/pdf" || mime.startsWith("image/");
}

export function NextSessionTab() {
  const [data, setData] = useState<NextSessionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem("student_next_session_checks_v1");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/learning/next-sessions", {
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "تعذر تحميل بيانات الحصة الجاية.");
      }
      const json = (await res.json()) as NextSessionsResponse;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ أثناء التحميل.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const toggleCheck = (key: string) => {
    setCheckedMap((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem("student_next_session_checks_v1", JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const items = data?.items || [];
  const latest = items[0] || null;
  const previous = items.slice(1);

  return (
    <div className="space-y-4 sm:space-y-6 pb-12 w-full animate-in fade-in duration-200" dir="rtl">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 dark:border-[#1E2E48] bg-gradient-to-l from-indigo-500/12 via-blue-500/5 to-transparent p-4 sm:p-6 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25 shadow-xs">
              <CalendarClock className="h-6 w-6" />
            </span>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                  الحصة الجاية
                </h1>
                {data?.studentCenterName && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 px-2.5 py-0.5 text-xs font-black">
                    <Building2 className="h-3.5 w-3.5" />
                    {data.studentCenterName}
                  </span>
                )}
                {data?.studentAppointmentSlot && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2.5 py-0.5 text-[11px] font-bold">
                    <Users className="h-3 w-3" />
                    {data.studentAppointmentSlot}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 font-medium">
                هنا هتلاقي كل المطلوب تجهيزه قبل الحصة الجاية في سنترك (واجبات، مراجعة، ملازم، وملاحظات الدكتور).
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadSessions()}
            disabled={loading}
            className="gap-1.5 rounded-xl font-bold self-start sm:self-center"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            تحديث
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid place-items-center py-16 rounded-2xl border border-slate-200/80 dark:border-[#1E2E48] bg-card dark:bg-[#0A101D]">
          <div className="flex flex-col items-center gap-2.5 text-slate-500">
            <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
            <span className="text-xs font-bold">جارٍ تحميل مطلوب الحصة الجاية...</span>
          </div>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-300/70 dark:border-rose-500/40 bg-rose-50/70 dark:bg-rose-500/10 p-6 text-center space-y-3">
          <p className="text-sm font-black text-rose-700 dark:text-rose-300">{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadSessions()} className="rounded-xl font-bold">
            إعادة المحاولة
          </Button>
        </div>
      ) : !latest ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-[#1E2E48] bg-card dark:bg-[#0A101D] p-10 text-center space-y-2.5">
          <CalendarClock className="h-10 w-10 mx-auto text-indigo-500/70" />
          <h2 className="text-base font-black text-slate-900 dark:text-white">
            لا يوجد مطلوب مرفوع للحصة الجاية حتى الآن
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {data?.studentCenterName
              ? `أول ما الدكتور يرفع مطلوب الحصة الجاية لـ «${data.studentCenterName}» هيوصلك إشعار فوري وهتلاقيه هنا.`
              : "أول ما الدكتور يرفع مطلوب الحصة الجاية لسنترك هيوصلك إشعار فوري. لو لسه ما حددتش سنترك، تأكد من تحديث بيانات السنتر في حسابك."}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Featured Latest Next-Session Card */}
          {(() => {
            const lines = splitRequirementLines(latest.requirements);
            const doneCount = lines.filter((_, idx) => checkedMap[`${latest.id}:${idx}`]).length;
            return (
              <div className="rounded-2xl border-2 border-indigo-400/50 dark:border-indigo-500/40 bg-card dark:bg-[#0A101D] p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 text-white px-2.5 py-0.5 text-[11px] font-black">
                        <Sparkles className="h-3 w-3" />
                        أحدث مطلوب للحصة الجاية
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 px-2.5 py-0.5 text-[11px] font-black">
                        <Building2 className="h-3 w-3" />
                        {latest.centerName === "ALL" ? "جميع السناتر" : latest.centerName}
                      </span>
                      {latest.sessionDate && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 px-2.5 py-0.5 text-[11px] font-black">
                          <CalendarClock className="h-3 w-3" />
                          موعد الحصة: {latest.sessionDate}
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                      {latest.title}
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                      نُشر في: {formatDateAr(latest.createdAt)}
                    </p>
                  </div>

                  {lines.length > 0 && (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-1.5 text-xs font-black text-emerald-700 dark:text-emerald-300">
                      جهّزت {doneCount} / {lines.length}
                    </div>
                  )}
                </div>

                {/* Interactive Checklist */}
                <div className="space-y-2">
                  <p className="text-xs font-black text-slate-600 dark:text-slate-400">
                    المطلوب تجهيزه (اضغط على كل نقطة لتعليمها كـ «جاهز»):
                  </p>
                  <ul className="space-y-2">
                    {lines.map((line, idx) => {
                      const key = `${latest.id}:${idx}`;
                      const isDone = Boolean(checkedMap[key]);
                      return (
                        <li key={key}>
                          <button
                            type="button"
                            onClick={() => toggleCheck(key)}
                            className={`w-full text-right flex items-start gap-2.5 rounded-xl border p-3 transition cursor-pointer ${
                              isDone
                                ? "border-emerald-300/80 dark:border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-200 line-through opacity-80"
                                : "border-slate-200/80 dark:border-[#1E2E48] bg-slate-50/70 dark:bg-[#0D1726] text-slate-900 dark:text-slate-100 hover:border-indigo-400/60"
                            }`}
                          >
                            {isDone ? (
                              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                            ) : (
                              <Circle className="h-5 w-5 text-indigo-500 shrink-0 mt-0.5" />
                            )}
                            <span className="text-sm font-bold leading-relaxed">{line}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {latest.notes && (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 flex items-start gap-2 text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200">
                    <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{latest.notes}</span>
                  </div>
                )}

                {latest.hasAttachment && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {isPreviewableMime(latest.attachmentMimeType) && (
                      <a
                        href={`/api/learning/next-sessions/${latest.id}/download?preview=1`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-black transition shadow-xs"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        عرض المرفق ({latest.attachmentName || "ملف"})
                      </a>
                    )}
                    <a
                      href={`/api/learning/next-sessions/${latest.id}/download`}
                      className="inline-flex items-center gap-2 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40 px-4 py-2 text-xs font-black text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition"
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                      <span>تحميل المرفق</span>
                      {latest.attachmentSizeBytes ? (
                        <span className="opacity-75">({formatFileSize(latest.attachmentSizeBytes)})</span>
                      ) : null}
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Previous Sessions Archive */}
          {previous.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-slate-500" />
                الحصص السابقة ({previous.length})
              </h3>
              <div className="grid grid-cols-1 gap-3">
                {previous.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-slate-200/80 dark:border-[#1E2E48] bg-card dark:bg-[#0A101D] p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                          {item.title}
                        </h4>
                        {item.sessionDate && (
                          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            {item.sessionDate}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 font-semibold">
                        {formatDateAr(item.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                      {item.requirements}
                    </p>
                    {item.notes && (
                      <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                        ملاحظة: {item.notes}
                      </p>
                    )}
                    {item.hasAttachment && (
                      <a
                        href={`/api/learning/next-sessions/${item.id}/download`}
                        className="inline-flex items-center gap-1.5 text-xs font-black text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        <Download className="h-3.5 w-3.5" />
                        تحميل {item.attachmentName || "المرفق"}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
