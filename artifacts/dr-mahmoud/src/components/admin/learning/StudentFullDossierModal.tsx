import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  History,
  Loader2,
  LogIn,
  MapPin,
  MessageCircle,
  Phone,
  Shield,
  Smartphone,
  Video,
  X,
} from "lucide-react";
import type { StudentAnalyticsItem } from "./StudentAnalyticsTab";

interface TimelineItem {
  type: "quiz" | "video" | "essay" | "daily" | "kholasa" | "login" | "attendance";
  title: string;
  detail: string;
  at: string;
  badge?: string;
  tone?: "emerald" | "blue" | "amber" | "rose" | "slate";
}

interface FullDossierData {
  profile: {
    id: number;
    name: string;
    phone: string;
    parentPhone: string | null;
    email: string | null;
    accessCode: string | null;
    avatarUrl: string | null;
    status: string;
    paymentStatus: string;
    grade: string | null;
    languageTrack: string;
    learningMode: string;
    centerName: string | null;
    appointmentSlot: string | null;
    subscriptionStartDate: string | null;
    subscriptionEndDate: string | null;
    subscriptionStatus: string | null;
    notes: string | null;
    boundDevices: number;
    maxDevices: number;
    createdAt: string;
    lastLoginAt: string | null;
    lastActiveAt: string | null;
    lastAction: string;
  };
  summary: {
    avgScore: number | null;
    quizzesCount: number;
    videosStarted: number;
    videosCompleted: number;
    watchMinutes: number;
    essaysCount: number;
    dailyChallengesCount: number;
    kholasaSolvedTotal: number;
    kholasaCorrectTotal: number;
    mistakesCount: number;
    loginsCount: number;
    attendanceCount: number;
  };
  timeline: TimelineItem[];
  quizzes: Array<{
    id: number;
    quizId: number;
    quizTitle: string;
    score: number;
    passed: boolean;
    correctCount: number | null;
    timeSpentSeconds: number;
    createdAt: string;
  }>;
  videos: Array<{
    videoId: number;
    videoTitle: string;
    progress: number;
    watchMinutes: number;
    viewCount: number;
    completed: boolean;
    updatedAt: string;
  }>;
  essays: Array<{
    id: number;
    examId: number;
    examTitle: string;
    status: string;
    adminScore: number | null;
    adminFeedback: string | null;
    submittedAt: string;
  }>;
  mistakes: Array<{
    id: number;
    lesson: string;
    prompt: string;
    wrongCount: number;
    isResolved: boolean;
    updatedAt: string;
  }>;
  loginLogs: Array<{
    id: number;
    status: string;
    ipAddress: string | null;
    deviceId: string | null;
    createdAt: string;
  }>;
  attendance: Array<{
    id: number;
    date: string;
    centerName: string | null;
    status: string;
    notes: string | null;
  }>;
}

type DossierTab = "timeline" | "exams" | "videos" | "mistakes" | "profile";

function formatDateTimeAr(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ar-EG", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDurationSec(sec: number): string {
  if (!sec || sec <= 0) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}د ${s}ث` : `${s}ث`;
}

function toWaUrl(phone: string, text: string): string {
  const clean = phone.replace(/[^\d]/g, "");
  const intl = clean.startsWith("20") ? clean : clean.startsWith("0") ? `2${clean}` : `20${clean}`;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}

function getLevelBadge(avg: number | null) {
  if (avg === null) return { label: "لم يمتحن بعد", cls: "bg-muted text-muted-foreground border-border" };
  if (avg >= 85) return { label: "ممتاز ⭐", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30" };
  if (avg >= 70) return { label: "جيد جدًا", cls: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30" };
  if (avg >= 50) return { label: "متوسط", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30" };
  return { label: "يحتاج متابعة ⚠️", cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30" };
}

export function StudentFullDossierModal({
  student,
  onClose,
}: {
  student: StudentAnalyticsItem;
  onClose: () => void;
}) {
  const [dossier, setDossier] = useState<FullDossierData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DossierTab>("timeline");
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setDossier(null);
    setActiveTab("timeline");

    fetch(`/api/admin/students/${student.id}/full-dossier`, { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) throw new Error("تعذر تحميل ملف الطالب الكامل");
        return (await res.json()) as FullDossierData;
      })
      .then((data) => {
        if (active) setDossier(data);
      })
      .catch((err) => {
        if (active) setError(err?.message || "حدث خطأ أثناء تحميل البيانات");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [student.id]);

  const avgScore = dossier?.summary.avgScore ?? (typeof student.avgScore === "number" ? student.avgScore : null);
  const level = getLevelBadge(avgScore);
  const profile = dossier?.profile;
  const summary = dossier?.summary;

  const handleCopyCode = () => {
    const code = profile?.accessCode || student.accessCode || "";
    if (!code) return;
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-xs p-2 sm:p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-3xl border border-border bg-card text-foreground shadow-2xl overflow-hidden text-right"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-border bg-muted/40">
          <div className="flex items-center gap-3 min-w-0">
            {student.avatarUrl ? (
              <img
                src={student.avatarUrl}
                alt={student.name}
                className="h-12 w-12 rounded-2xl object-cover border border-border shrink-0"
              />
            ) : (
              <span className="h-12 w-12 rounded-2xl bg-blue-500/15 text-blue-600 dark:text-blue-400 font-black text-base grid place-items-center shrink-0">
                {student.name.charAt(0)}
              </span>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-black text-foreground truncate">{student.name}</h3>
                <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${level.cls}`}>
                  {level.label}
                </span>
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                    student.paymentStatus === "paid"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {student.paymentStatus === "paid" ? "مسدد ✓" : student.paymentStatus}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5 truncate">
                {profile?.languageTrack || student.languageTrack || "عربي"} · {profile?.grade || student.grade || "—"}
                {student.centerName ? ` · ${student.centerName}` : ""} ·{" "}
                <span className="font-mono" dir="ltr">{student.phone}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {(profile?.accessCode || student.accessCode) && (
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 h-9 px-2.5 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold cursor-pointer"
                title="نسخ كود الدخول"
              >
                <Copy className="h-3.5 w-3.5" />
                <span className="font-mono">{copiedCode ? "تم النسخ ✓" : profile?.accessCode || student.accessCode}</span>
              </button>
            )}
            <a
              href={toWaUrl(student.phone, `أهلاً يا ${student.name} 👋`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">واتساب الطالب</span>
            </a>
            {(profile?.parentPhone || student.parentPhone) && (
              <a
                href={toWaUrl(
                  String(profile?.parentPhone || student.parentPhone),
                  `السلام عليكم ولي أمر الطالب/ة ${student.name} — متابعة من منصة د. محمود المهدي:`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
              >
                <Phone className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">ولي الأمر</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-9 w-9 rounded-xl border border-border bg-card hover:bg-muted grid place-items-center cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Last Login & Last Action Highlight Strip */}
        <div className="shrink-0 px-5 py-2.5 border-b border-border bg-blue-500/5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="font-bold text-muted-foreground">آخر دخول/نشاط:</span>
            <strong className="text-foreground">
              {formatDateTimeAr(profile?.lastActiveAt || student.lastActiveAt || student.lastLoginAt)}
            </strong>
          </div>
          <div className="flex items-center gap-1.5 min-w-0">
            <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="font-bold text-muted-foreground">آخر حاجة عملها:</span>
            <span className="font-black text-foreground truncate max-w-[360px]">
              {profile?.lastAction || student.lastAction || "—"}
            </span>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* 6 KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="rounded-2xl border border-border bg-muted/30 p-3">
              <span className="text-[10.5px] font-bold text-muted-foreground block">الالتزام</span>
              <strong className="text-lg font-black font-mono text-blue-600 dark:text-blue-400">
                {student.engagementScore ?? 0}%
              </strong>
            </div>
            <div className="rounded-2xl border border-border bg-muted/30 p-3">
              <span className="text-[10.5px] font-bold text-muted-foreground block">متوسط الدرجات</span>
              <strong className="text-lg font-black font-mono text-emerald-600 dark:text-emerald-400">
                {avgScore !== null ? `${avgScore}%` : "—"}
              </strong>
            </div>
            <div className="rounded-2xl border border-border bg-muted/30 p-3">
              <span className="text-[10.5px] font-bold text-muted-foreground block">الاختبارات</span>
              <strong className="text-lg font-black font-mono text-foreground">
                {summary?.quizzesCount ?? student.quizzesCount}
              </strong>
            </div>
            <div className="rounded-2xl border border-border bg-muted/30 p-3">
              <span className="text-[10.5px] font-bold text-muted-foreground block">فيديوهات (مكتمل)</span>
              <strong className="text-lg font-black font-mono text-foreground">
                {summary ? `${summary.videosCompleted}/${summary.videosStarted}` : `${student.completedVideosCount}/${student.watchedVideosCount}`}
              </strong>
            </div>
            <div className="rounded-2xl border border-border bg-muted/30 p-3">
              <span className="text-[10.5px] font-bold text-muted-foreground block">مقالي / خلاصة</span>
              <strong className="text-lg font-black font-mono text-amber-600 dark:text-amber-400">
                {summary ? `${summary.essaysCount} / ${summary.kholasaSolvedTotal}` : "…"}
              </strong>
            </div>
            <div className="rounded-2xl border border-border bg-muted/30 p-3">
              <span className="text-[10.5px] font-bold text-muted-foreground block">الأخطاء / الدخول</span>
              <strong className="text-lg font-black font-mono text-rose-600 dark:text-rose-400">
                {summary ? `${summary.mistakesCount} / ${summary.loginsCount}` : "…"}
              </strong>
            </div>
          </div>

          {/* Dossier Sub-Tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-border pb-2.5">
            {(
              [
                { id: "timeline", label: `السجل الزمني (${dossier?.timeline.length ?? "…"})`, icon: History },
                { id: "exams", label: `الاختبارات والمقالي (${(dossier?.quizzes.length ?? student.quizDetails.length) + (dossier?.essays.length ?? 0)})`, icon: Award },
                { id: "videos", label: `الفيديوهات (${dossier?.videos.length ?? student.watchDetails.length})`, icon: Video },
                { id: "mistakes", label: `الأخطاء ونقط الضعف (${dossier?.mistakes.length ?? "…"})`, icon: AlertTriangle },
                { id: "profile", label: `الدخول والبيانات (${dossier?.loginLogs.length ?? "…"})`, icon: Shield },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    activeTab === t.id
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground text-xs font-bold">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span>جاري تحميل الملف الكامل للطالب...</span>
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs font-bold text-rose-600">
              {error}
            </div>
          ) : dossier ? (
            <>
              {/* 1. Chronological Activity Timeline */}
              {activeTab === "timeline" && (
                <div className="space-y-2">
                  {dossier.timeline.length === 0 ? (
                    <p className="text-xs text-muted-foreground bg-muted/30 rounded-xl p-4 text-center">
                      لا يوجد أي نشاط مسجل لهذا الطالب حتى الآن.
                    </p>
                  ) : (
                    dossier.timeline.map((ev, i) => (
                      <div
                        key={`${ev.type}-${ev.at}-${i}`}
                        className="rounded-xl border border-border bg-background px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-foreground truncate">{ev.title}</div>
                          <div className="text-[11px] text-muted-foreground mt-0.5 flex flex-wrap items-center gap-2">
                            <span>{ev.detail}</span>
                            <span>·</span>
                            <span>{formatDateTimeAr(ev.at)}</span>
                          </div>
                        </div>
                        {ev.badge && (
                          <span
                            className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-black font-mono ${
                              ev.tone === "emerald"
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : ev.tone === "rose"
                                ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                : ev.tone === "amber"
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : ev.tone === "blue"
                                ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {ev.badge}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* 2. Quizzes & Essays */}
              {activeTab === "exams" && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
                      <Award className="h-4 w-4 text-amber-500" />
                      <span>الاختبارات والواجبات ({dossier.quizzes.length})</span>
                    </h4>
                    {dossier.quizzes.length === 0 ? (
                      <p className="text-xs text-muted-foreground bg-muted/30 rounded-xl p-3">لم يحل أي اختبار بعد.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {dossier.quizzes.map((q) => (
                          <div
                            key={q.id}
                            className="rounded-xl border border-border bg-background px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-foreground truncate">{q.quizTitle}</div>
                              <div className="text-[10.5px] text-muted-foreground">
                                {formatDateTimeAr(q.createdAt)} · المدة: {formatDurationSec(q.timeSpentSeconds)}
                              </div>
                            </div>
                            <span
                              className={`font-mono font-black px-2 py-0.5 rounded-lg shrink-0 ${
                                q.passed
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              }`}
                            >
                              {q.score}%
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
                      <FileText className="h-4 w-4 text-sky-500" />
                      <span>الامتحانات المقالية ({dossier.essays.length})</span>
                    </h4>
                    {dossier.essays.length === 0 ? (
                      <p className="text-xs text-muted-foreground bg-muted/30 rounded-xl p-3">لم يسلّم أي امتحان مقالي بعد.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {dossier.essays.map((e) => (
                          <div
                            key={e.id}
                            className="rounded-xl border border-border bg-background px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-foreground truncate">{e.examTitle}</div>
                              <div className="text-[10.5px] text-muted-foreground">
                                {formatDateTimeAr(e.submittedAt)} {e.adminFeedback ? `· ملاحظة: ${e.adminFeedback}` : ""}
                              </div>
                            </div>
                            <span className="font-mono font-black px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
                              {e.adminScore != null ? e.adminScore : e.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 3. Videos */}
              {activeTab === "videos" && (
                <div className="space-y-1.5">
                  {dossier.videos.length === 0 ? (
                    <p className="text-xs text-muted-foreground bg-muted/30 rounded-xl p-4 text-center">
                      لم يشاهد أي فيديو بعد.
                    </p>
                  ) : (
                    dossier.videos.map((v) => (
                      <div
                        key={v.videoId}
                        className="rounded-xl border border-border bg-background px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-foreground truncate">{v.videoTitle}</div>
                          <div className="text-[10.5px] text-muted-foreground">
                            آخر مشاهدة: {formatDateTimeAr(v.updatedAt)} · {v.watchMinutes} دقيقة · {v.viewCount} مرة
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="w-20 h-1.5 rounded-full bg-muted overflow-hidden">
                            <div
                              className={`h-full rounded-full ${v.completed ? "bg-emerald-600" : "bg-blue-600"}`}
                              style={{ width: `${v.progress}%` }}
                            />
                          </div>
                          <span className="font-mono font-black text-[11px]">{v.progress}%</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* 4. Mistakes & Weak Spots */}
              {activeTab === "mistakes" && (
                <div className="space-y-2">
                  {dossier.mistakes.length === 0 ? (
                    <p className="text-xs text-emerald-600 font-bold bg-emerald-500/10 rounded-xl p-4 text-center">
                      لا توجد أخطاء مسجلة في بنك أخطاء هذا الطالب ✓
                    </p>
                  ) : (
                    dossier.mistakes.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-xl border border-border bg-background px-3.5 py-2.5 space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-primary">
                            <BookOpen className="h-3.5 w-3.5" /> {m.lesson}
                          </span>
                          <span
                            className={`rounded-lg px-2 py-0.5 text-[10.5px] font-bold ${
                              m.isResolved
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            }`}
                          >
                            {m.isResolved ? "تمت مراجعته ✓" : `أخطأ ${m.wrongCount} مرة`}
                          </span>
                        </div>
                        <p className="font-bold text-foreground leading-relaxed">{m.prompt}</p>
                        <div className="text-[10px] text-muted-foreground">{formatDateTimeAr(m.updatedAt)}</div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* 5. Profile, Subscription, Devices & Login Logs */}
              {activeTab === "profile" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-2xl border border-border bg-muted/20 p-3.5 space-y-1.5">
                      <div className="font-black text-foreground flex items-center gap-1.5 mb-2">
                        <MapPin className="h-4 w-4 text-primary" /> بيانات الحساب والاشتراك
                      </div>
                      <div><span className="text-muted-foreground">الحالة:</span> <strong>{dossier.profile.status}</strong> / <strong>{dossier.profile.paymentStatus}</strong></div>
                      <div><span className="text-muted-foreground">النظام:</span> <strong>{dossier.profile.learningMode}</strong> {dossier.profile.centerName ? `(${dossier.profile.centerName})` : ""}</div>
                      <div><span className="text-muted-foreground">تاريخ التسجيل:</span> <strong>{formatDateTimeAr(dossier.profile.createdAt)}</strong></div>
                      <div><span className="text-muted-foreground">انتهاء الاشتراك:</span> <strong>{formatDateTimeAr(dossier.profile.subscriptionEndDate)}</strong></div>
                      <div>
                        <span className="text-muted-foreground inline-flex items-center gap-1"><Smartphone className="h-3.5 w-3.5" /> الأجهزة المرتبطة:</span>{" "}
                        <strong className="font-mono">{dossier.profile.boundDevices} / {dossier.profile.maxDevices}</strong>
                      </div>
                      {dossier.profile.notes && (
                        <div className="pt-1 text-amber-600 dark:text-amber-400 font-bold">ملاحظات: {dossier.profile.notes}</div>
                      )}
                    </div>

                    <div className="rounded-2xl border border-border bg-muted/20 p-3.5 space-y-1.5">
                      <div className="font-black text-foreground flex items-center gap-1.5 mb-2">
                        <Calendar className="h-4 w-4 text-emerald-500" /> حضور السنتر ({dossier.attendance.length})
                      </div>
                      {dossier.attendance.length === 0 ? (
                        <p className="text-muted-foreground">لا يوجد سجل حضور سنتر.</p>
                      ) : (
                        <div className="space-y-1 max-h-36 overflow-y-auto">
                          {dossier.attendance.map((a) => (
                            <div key={a.id} className="flex items-center justify-between gap-2 text-[11px] border-b border-border/50 pb-1">
                              <span>{a.centerName || "السنتر"} · {formatDateTimeAr(a.date)}</span>
                              <span className="font-bold text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5 inline" /> {a.status}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
                      <LogIn className="h-4 w-4 text-blue-500" />
                      <span>آخر تسجيلات الدخول ({dossier.loginLogs.length})</span>
                    </h4>
                    {dossier.loginLogs.length === 0 ? (
                      <p className="text-xs text-muted-foreground bg-muted/30 rounded-xl p-3">لا توجد سجلات دخول.</p>
                    ) : (
                      <div className="space-y-1">
                        {dossier.loginLogs.map((l) => (
                          <div
                            key={l.id}
                            className="rounded-xl border border-border bg-background px-3 py-2 flex items-center justify-between gap-2 text-[11.5px]"
                          >
                            <span className="font-bold">{formatDateTimeAr(l.createdAt)}</span>
                            <span className="font-mono text-muted-foreground" dir="ltr">
                              {l.ipAddress || "—"}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10.5px] ${
                                l.status === "failed"
                                  ? "bg-rose-500/15 text-rose-600"
                                  : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              }`}
                            >
                              {l.status === "failed" ? "فشل" : "دخول ناجح"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
