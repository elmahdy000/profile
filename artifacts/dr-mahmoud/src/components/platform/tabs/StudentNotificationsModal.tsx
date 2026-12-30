import React, { useState } from "react";
import {
  BellRing,
  BookCheck,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  MapPin,
  Sparkles,
  Trophy,
  ArrowLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StudentNotification } from "@/types/platform";
import { formatExamDayAndTime } from "@/lib/motivationMessages";

interface StudentNotificationsModalProps {
  notifications: StudentNotification[];
  onMarkOneRead: (notification: StudentNotification) => Promise<void> | void;
  onMarkAllRead: () => Promise<void> | void;
  onNavigateTab?: (tab: string) => void;
  onOpenPayment?: () => void;
}

interface ParsedPodiumWinner {
  rank: 1 | 2 | 3;
  name: string;
  pointsLabel: string;
}

function isChampionPodiumNotification(item: StudentNotification): boolean {
  const t = String(item.type || "").toLowerCase();
  const ttl = String(item.title || "");
  return t === "tournament_champion_announced" || ttl.includes("تتويج أبطال");
}

function formatArabicDayMonth(iso?: string | null): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      timeZone: "Africa/Cairo",
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function parseChampionPodium(item: StudentNotification): {
  cleanTitle: string;
  subtitle: string;
  winners: ParsedPodiumWinner[];
  footerHint: string;
} {
  const cleanTitle =
    String(item.title || "تتويج أبطال البطولة")
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
      .trim() || "تتويج أبطال البطولة";

  const msg = String(item.message || "");
  const introMatch = msg.match(/^([^🥇1]+!)/);
  const subtitle = (introMatch ? introMatch[1] : `ألف مبروك لأبطال البطولة!`)
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .trim();

  const winners: ParsedPodiumWinner[] = [];
  const patterns: Array<{ rank: 1 | 2 | 3; rx: RegExp }> = [
    { rank: 1, rx: /(?:البطل|المركز الأول)\s*:\s*([^()·\n]+?)\s*(?:\(([^)]+)\))?(?=\s*(?:·|🥈|الوصيف|\n|$))/ },
    { rank: 2, rx: /(?:الوصيف|المركز الثاني)\s*:\s*([^()·\n]+?)\s*(?:\(([^)]+)\))?(?=\s*(?:·|🥉|المركز الثالث|\n|$))/ },
    { rank: 3, rx: /(?:المركز الثالث|الثالث)\s*:\s*([^()·.\n]+?)\s*(?:\(([^)]+)\))?(?=\s*(?:·|\.|\n|$))/ },
  ];

  for (const { rank, rx } of patterns) {
    const m = msg.match(rx);
    if (m && m[1]?.trim()) {
      winners.push({
        rank,
        name: m[1].trim(),
        pointsLabel: (m[2] || "").trim(),
      });
    }
  }

  return {
    cleanTitle,
    subtitle,
    winners,
    footerHint: "ادخل قاعة الأبطال وشاهد التتويج والشهادات!",
  };
}

function PodiumMedalBadge({ rank }: { rank: 1 | 2 | 3 }) {
  const palette =
    rank === 1
      ? { outer: "#F5B82E", inner: "#FDE68A", stroke: "#B7791F", text: "#78350F" }
      : rank === 2
        ? { outer: "#CBD5E1", inner: "#F1F5F9", stroke: "#64748B", text: "#1E293B" }
        : { outer: "#D97706", inner: "#FCD34D", stroke: "#92400E", text: "#451A03" };

  return (
    <svg width="36" height="40" viewBox="0 0 36 40" className="shrink-0" aria-hidden="true">
      {/* Blue ribbons */}
      <polygon points="12,26 7,38 13,35 16,39 17,27" fill="#1746E8" />
      <polygon points="24,26 29,38 23,35 20,39 19,27" fill="#0D36C4" />
      {/* Medal disc */}
      <circle cx="18" cy="16" r="13.5" fill={palette.outer} stroke={palette.stroke} strokeWidth="1.5" />
      <circle cx="18" cy="16" r="10" fill={palette.inner} stroke={palette.stroke} strokeWidth="1" opacity="0.9" />
      {/* Rank number */}
      <text
        x="18"
        y="20.5"
        textAnchor="middle"
        fill={palette.text}
        fontSize="13"
        fontWeight="900"
        fontFamily="Cairo, sans-serif"
      >
        {rank}
      </text>
    </svg>
  );
}

function getNotificationStyle(type?: string | null, title?: string) {
  const t = (type || "").toLowerCase();
  const ttl = (title || "").toLowerCase();
  if (t === "payment_reminder" || ttl.includes("اشتراك الشهر")) {
    return {
      icon: Clock,
      badge: "تذكير سداد الشهر",
      color: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25",
      actionLabel: "دفع / تفعيل الاشتراك",
      targetTab: "__open_payment__",
    };
  }
  if (t === "tournament_guide" || ttl.includes("ساحة الأبطال") || ttl.includes("كأس التفوق")) {
    return {
      icon: Trophy,
      badge: "كأس التفوق — ساحة الأبطال",
      color: "bg-[#F4B740]/20 text-[#F4B740] border-[#F4B740]/45",
      actionLabel: "افتح ساحة الأبطال دلوقتي",
      targetTab: "duels",
      isTrophyHero: true,
    };
  }
  if (t === "next_session" || t === "next-session" || ttl.includes("الحصة الجاية") || ttl.includes("الحصه الجايه")) {
    return {
      icon: CalendarDays,
      badge: "الحصة الجاية",
      color: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
      actionLabel: "افتح الحصة الجاية دلوقتي",
      targetTab: "next-session",
    };
  }
  if (t.includes("homework") || ttl.includes("واجب")) {
    return {
      icon: BookCheck,
      badge: "واجب منزلي",
      color: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
      actionLabel: "افتح الواجب دلوقتي",
      targetTab: "homework",
    };
  }
  if (t.includes("quiz") || ttl.includes("اختبار") || ttl.includes("امتحان")) {
    return {
      icon: ClipboardCheck,
      badge: "اختبار جديد",
      color: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
      actionLabel: "افتح الاختبارات دلوقتي",
      targetTab: "quizzes",
    };
  }
  if (t === "daily_absence_warning") {
    return {
      icon: MapPin,
      badge: "حضور المنصة",
      color: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
      actionLabel: null,
      targetTab: null,
    };
  }
  if (t.includes("attendance") || ttl.includes("حضور") || ttl.includes("غياب")) {
    return {
      icon: MapPin,
      badge: "حضور السنتر",
      color: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
      actionLabel: null,
      targetTab: null,
    };
  }
  if (t.includes("payment") || ttl.includes("اشتراك") || ttl.includes("دفع")) {
    return {
      icon: CreditCard,
      badge: "الاشتراك",
      color: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
      actionLabel: "افتح حسابي",
      targetTab: "profile",
    };
  }
  return {
    icon: Sparkles,
    badge: "تنبيه مهم",
    color: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
    actionLabel: null,
    targetTab: null,
  };
}

export function StudentNotificationsModal({
  notifications,
  onMarkOneRead,
  onMarkAllRead,
  onNavigateTab,
  onOpenPayment,
}: StudentNotificationsModalProps) {
  const [busyId, setBusyId] = useState<number | "all" | null>(null);

  const unreadList = notifications.filter(
    (n) =>
      !n.readAt &&
      n.type !== "daily_absence_warning" &&
      !String(n.type || "").startsWith("duel"),
  );
  if (unreadList.length === 0) return null;

  const handleAckOne = async (
    item: StudentNotification,
    goTab?: string | null,
    openTournamentsArena = false,
  ) => {
    setBusyId(item.id);
    try {
      await onMarkOneRead(item);
      if (goTab && onNavigateTab) {
        if (openTournamentsArena && typeof window !== "undefined") {
          (window as any).__pendingDuelsSubview = "tournaments";
        }
        onNavigateTab(goTab);
        if (openTournamentsArena && typeof window !== "undefined") {
          window.setTimeout(() => {
            window.dispatchEvent(
              new CustomEvent("duels:navigate", { detail: { subview: "tournaments" } }),
            );
          }, 180);
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleAckAll = async () => {
    setBusyId("all");
    try {
      await onMarkAllRead();
    } finally {
      setBusyId(null);
    }
  };

  const renderChampionPodiumCard = (item: StudentNotification, standalone: boolean) => {
    const parsed = parseChampionPodium(item);
    const dateLabel = formatArabicDayMonth(item.createdAt);
    const isBusy = busyId === item.id || busyId === "all";

    return (
      <div
        key={item.id}
        className={`bg-white text-[#0B1736] rounded-[28px] p-5 sm:p-7 space-y-5 text-right ${
          standalone ? "w-full max-w-[460px] shadow-2xl border border-slate-100" : "border border-slate-200 shadow-md"
        }`}
        dir="rtl"
      >
        {/* Top Meta Bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[#1746E8] font-black text-sm">
            <BellRing className="h-5 w-5" />
            <span>تنبيه مهم</span>
          </div>
          {dateLabel && (
            <span className="text-xs sm:text-sm font-semibold text-slate-500">{dateLabel}</span>
          )}
        </div>

        {/* Hero Title + 3D Trophy Split */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex-1 min-w-0 space-y-2">
            <h3 className="text-2xl sm:text-[27px] font-black text-[#0B1736] leading-snug">
              {parsed.cleanTitle}
            </h3>
            <p className="text-xs sm:text-sm font-bold text-slate-600 leading-relaxed">
              {parsed.subtitle}
            </p>
          </div>
          <div className="w-28 h-28 sm:w-32 sm:h-32 shrink-0 flex items-center justify-center">
            <img
              src="/images/tournaments/notif-white-trophy.webp"
              alt="كأس البطولة"
              className="w-full h-full object-contain"
            />
          </div>
        </div>

        {/* 3-Row Winners Podium Card */}
        {parsed.winners.length > 0 ? (
          <div className="rounded-2xl border border-slate-200/90 overflow-hidden divide-y divide-slate-100">
            {parsed.winners.map((w) => (
              <div
                key={w.rank}
                className={`px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                  w.rank === 1 ? "bg-[#FDF6E4]" : "bg-white"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <PodiumMedalBadge rank={w.rank} />
                  <span className="text-sm sm:text-base font-black text-[#0B1736] truncate">
                    {w.name}
                  </span>
                </div>
                {w.pointsLabel && (
                  <span className="text-sm sm:text-base font-black text-[#0B1736] tabular-nums shrink-0">
                    {w.pointsLabel}
                  </span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 text-xs sm:text-sm font-bold text-slate-700 leading-relaxed whitespace-pre-line">
            {item.message}
          </div>
        )}

        {/* Callout line */}
        <p className="text-center text-xs sm:text-sm font-bold text-slate-700">
          {parsed.footerHint}
        </p>

        {/* Bottom 2 Equal Action Buttons */}
        <div className="grid grid-cols-2 gap-3 pt-0.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleAckOne(item)}
            className="h-12 rounded-2xl bg-[#0D47E1] hover:bg-[#0939ba] text-white text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 shadow-md transition cursor-pointer disabled:opacity-60"
          >
            <Check className="h-4 w-4 stroke-[3]" />
            <span>فهمت، تم الاطلاع</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleAckOne(item, "duels", true)}
            className="h-12 rounded-2xl bg-white hover:bg-blue-50 border-2 border-[#0D47E1] text-[#0D47E1] text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60"
          >
            <span>قاعة الأبطال</span>
            <ArrowLeft className="h-4 w-4 stroke-[2.5]" />
          </button>
        </div>
      </div>
    );
  };

  // Standalone crisp white Podium Modal when the only unread notification is the Championship Announcement!
  if (unreadList.length === 1 && isChampionPodiumNotification(unreadList[0])) {
    return (
      <div
        className="fixed inset-0 z-[130] flex items-center justify-center bg-[#06122E]/75 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-150"
        dir="rtl"
      >
        {renderChampionPodiumCard(unreadList[0], true)}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150"
      dir="rtl"
    >
      <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl sm:rounded-3xl border border-border/80 bg-card shadow-2xl overflow-hidden text-right">
        {/* Minimal Clean Header */}
        <div className="shrink-0 border-b border-border/60 bg-muted/25 px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
              <BellRing className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-foreground tracking-tight flex items-center gap-2">
                <span>إشعارات جديدة</span>
                <span className="rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 px-2 py-0.5 text-[11px] font-black font-mono">
                  {unreadList.length}
                </span>
              </h3>
              <p className="text-[11px] text-muted-foreground font-medium">
                اقرأ الإشعار واضغط «فهمت ✓» للمتابعة
              </p>
            </div>
          </div>
        </div>

        {/* Unread Cards List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {unreadList.map((item) => {
            if (isChampionPodiumNotification(item)) {
              return renderChampionPodiumCard(item, false);
            }

            const meta = getNotificationStyle(item.type, item.title);
            const Icon = meta.icon;
            const timeInfo = formatExamDayAndTime(item.createdAt);
            const isBusy = busyId === item.id || busyId === "all";
            const isTrophyHero = "isTrophyHero" in meta && Boolean(meta.isTrophyHero);

            if (isTrophyHero) {
              return (
                <div
                  key={item.id}
                  className="rounded-3xl border-2 border-[#F4B740]/55 bg-[#0B1736] text-white p-4 sm:p-5 shadow-xl space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F4B740]/20 border border-[#F4B740]/45 px-2.5 py-0.5 text-[10px] font-black text-[#F4B740]">
                        <Trophy className="h-3 w-3 shrink-0" />
                        {meta.badge}
                      </span>
                      <h4 className="text-base font-black text-white leading-snug">
                        {item.title}
                      </h4>
                      {timeInfo && (
                        <span className="block text-[10px] font-bold text-slate-300">
                          {timeInfo.fullLabel}
                        </span>
                      )}
                    </div>
                    <div className="h-20 w-20 rounded-2xl bg-[#081128] border border-[#F4B740]/45 overflow-hidden shrink-0 shadow-lg">
                      <img
                        src="/images/tournaments/champions-trophy.webp"
                        alt="كأس التفوق"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    {(() => {
                      const lines = String(item.message || "")
                        .split(/\r?\n/)
                        .map((l) => l.trim())
                        .filter(Boolean);
                      const intro = lines[0] ?? "";
                      const outro =
                        lines.length > 1 && !/^\d+\./.test(lines[lines.length - 1])
                          ? lines[lines.length - 1]
                          : "";
                      const steps: Array<{ num: string; title: string; body: string }> = [];
                      for (let i = 1; i < lines.length - (outro ? 1 : 0); i++) {
                        const m = lines[i].match(/^(\d+)\.\s*(.+)$/);
                        if (m) {
                          steps.push({ num: m[1], title: m[2], body: "" });
                        } else if (steps.length > 0) {
                          steps[steps.length - 1].body = steps[steps.length - 1].body
                            ? `${steps[steps.length - 1].body} ${lines[i]}`
                            : lines[i];
                        }
                      }
                      if (steps.length === 0) {
                        return (
                          <div className="rounded-2xl bg-white/8 border border-white/15 p-3.5 text-xs sm:text-[13px] font-semibold text-slate-100 leading-relaxed whitespace-pre-line">
                            {item.message}
                          </div>
                        );
                      }
                      return (
                        <>
                          {intro && (
                            <p className="text-xs font-extrabold text-[#F4B740] px-1">
                              {intro}
                            </p>
                          )}
                          <div className="space-y-1.5">
                            {steps.map((st) => (
                              <div
                                key={st.num}
                                className="rounded-xl bg-white/8 border border-white/12 px-3 py-2 flex items-start gap-2.5"
                              >
                                <span className="h-5 w-5 rounded-full bg-[#F4B740] text-[#0B1736] text-[11px] font-black grid place-items-center shrink-0 mt-0.5 tabular-nums">
                                  {st.num}
                                </span>
                                <div className="min-w-0 flex-1 text-xs leading-relaxed">
                                  <span className="font-black text-white">{st.title} </span>
                                  {st.body && (
                                    <span className="font-medium text-slate-200">{st.body}</span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                          {outro && (
                            <div className="rounded-xl bg-[#16A36A]/20 border border-[#16A36A]/40 px-3 py-2 text-xs font-black text-[#4ADE80]">
                              {outro}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                    {meta.actionLabel && meta.targetTab && onNavigateTab && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => void handleAckOne(item, meta.targetTab, true)}
                        className="h-10 px-4 rounded-xl bg-[#FF7816] hover:bg-[#e5680f] text-white text-xs font-black cursor-pointer flex items-center gap-1.5 shadow-md"
                      >
                        <Trophy className="h-4 w-4" />
                        <span>{meta.actionLabel}</span>
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => void handleAckOne(item)}
                      className="h-10 px-4 rounded-xl border-white/25 bg-white/10 hover:bg-white/20 text-white text-xs font-black cursor-pointer flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#16A36A]" />
                      <span>فهمت ✓</span>
                    </Button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-border/80 bg-background p-4 sm:p-4.5 shadow-[0_6px_20px_-10px_rgba(15,23,42,0.1)] space-y-2.5"
              >
                <div className="flex items-start gap-2.5">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${meta.color}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${meta.color}`}>
                        {meta.badge}
                      </span>
                      {timeInfo && (
                        <span className="text-[11px] font-medium text-muted-foreground shrink-0">
                          {timeInfo.fullLabel}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-extrabold text-foreground mt-1 leading-snug">
                      {item.title}
                    </h4>
                  </div>
                </div>

                <p className="text-xs sm:text-[13px] font-medium text-muted-foreground leading-relaxed pr-11 whitespace-pre-line">
                  {item.message}
                </p>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1 pr-11">
                  {meta.actionLabel && meta.targetTab === "__open_payment__" && onOpenPayment && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => {
                        void handleAckOne(item);
                        onOpenPayment();
                      }}
                      className="h-8 px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
                    >
                      <span>{meta.actionLabel}</span>
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {meta.actionLabel && meta.targetTab && meta.targetTab !== "__open_payment__" && onNavigateTab && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleAckOne(item, meta.targetTab)}
                      className="h-8 px-4 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
                    >
                      <span>{meta.actionLabel}</span>
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant={meta.actionLabel ? "outline" : "default"}
                    disabled={isBusy}
                    onClick={() => void handleAckOne(item)}
                    className={`h-8 px-4 rounded-full text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                      !meta.actionLabel
                        ? "bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white"
                        : ""
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>فهمت ✓</span>
                  </Button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        {unreadList.length > 1 && (
          <div className="shrink-0 border-t border-border/60 bg-muted/20 px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted-foreground">
              {unreadList.length} إشعارات غير مقروءة
            </span>
            <Button
              type="button"
              disabled={busyId !== null}
              onClick={() => void handleAckAll()}
              className="h-9 px-4 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
            >
              <CheckCheck className="h-4 w-4" />
              <span>تأكيد قراءة الكل ({unreadList.length}) ✓</span>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
