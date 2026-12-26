import { useCallback, useEffect, useState } from "react";
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Crown,
  Flame,
  Medal,
  Play,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { studentApi } from "@/components/kholasa/kholasa-api";

interface SpotlightTournament {
  id: number;
  title: string;
  description: string;
  track: string;
  format: "classic" | "speed" | "accuracy";
  scopeType: string;
  scopeUnit: string | null;
  scopeLesson: string | null;
  bracketSize: number;
  questionsPerRound: number;
  perQuestionSec: number;
  roundWindowMinutes?: number;
  rewardTitle: string;
  registrationClosesAt: string;
  startsAt: string;
  status: string;
  registeredCount: number;
  maxParticipants: number;
  myRegistration: {
    registeredAt: string;
    qualifierCompleted: boolean;
    qualifierScore: number;
    seed: number | null;
    qualified: boolean;
    eliminatedRound: string | null;
  } | null;
}

interface SpotlightHofEntry {
  id: number;
  tournamentId: number;
  tournamentTitle: string;
  championTitle: string;
  totalParticipants: number;
  crownedAt: string;
  champion: { id: number; name: string } | null;
  runnerUp: { id: number; name: string } | null;
  thirdPlace: { id: number; name: string } | null;
}

interface ChampionsArenaSpotlightProps {
  onOpenArena: (tournamentId?: number | null) => void;
}

const MOTIVATION_OPEN: string[] = [
  "يلا يا بطل! الكأس مستنّي صاحب جديد — سجّل مكانك قبل ما الباب يقفل!",
  "فرصتك تثبت إنك الأسرع والأدق في الدفعة — أسئلة جديدة بدون تكرار!",
  "متسيبش اسمك بعيد عن منصة التتويج… سجّل في ثانية واحدة!",
];

const MOTIVATION_LIVE: string[] = [
  "البطولة شغالة دلوقتي لايف! ادخل حلّ وشعلل المنافسة!",
  "كل سؤال بيفرق في الترتيب… ركّز وورّينا شطارتك يا بطل!",
  "زمايلك بدأوا بالفعل — ادخل فوراً!",
];

const MOTIVATION_COMPLETED: string[] = [
  "مبروك للأبطال! اتدرّب دلوقتي وخليك أنت البطل في البطولة الجاية!",
  "المنافسة خلصت لكن المشوار مكمل… جاهز ترفع الكأس المرة الجاية؟",
];

function formatScopeShort(t: SpotlightTournament): string {
  if (t.scopeType === "lesson") {
    return [t.scopeUnit, t.scopeLesson].filter(Boolean).join(" — ") || "درس محدد";
  }
  if (t.scopeType === "unit") {
    return t.scopeUnit ? `الوحدة كاملة: ${t.scopeUnit}` : "وحدة كاملة";
  }
  return "المنهج الدراسي بالكامل";
}

function MiniCountdown({ targetIso, nowMs }: { targetIso: string; nowMs: number }) {
  const diff = Math.max(0, new Date(targetIso).getTime() - nowMs);
  if (diff <= 0) return <span className="font-black text-[#F4B740]">بتبدأ دلوقتي...</span>;
  const total = Math.floor(diff / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <span className="tabular-nums font-black text-[#F4B740]" dir="ltr">
      {d > 0 ? `${d}d ` : ""}
      {h > 0 || d > 0 ? `${pad(h)}:` : ""}
      {pad(m)}:{pad(s)}
    </span>
  );
}

export function ChampionsArenaSpotlight({ onOpenArena }: ChampionsArenaSpotlightProps) {
  const [tournaments, setTournaments] = useState<SpotlightTournament[]>([]);
  const [hof, setHof] = useState<SpotlightHofEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [quoteIdx, setQuoteIdx] = useState(0);

  const fetchSpotlight = useCallback(async () => {
    if (document.hidden) return;
    try {
      const ts = Date.now();
      const [tRes, hRes] = await Promise.all([
        studentApi<{ tournaments: SpotlightTournament[] }>(`/api/learning/tournaments?_t=${ts}`),
        studentApi<{ entries: SpotlightHofEntry[] }>(
          `/api/learning/tournaments/hall-of-fame?_t=${ts}`,
        ),
      ]);
      setTournaments(tRes.tournaments || []);
      setHof(hRes.entries || []);
    } catch {
      // keep previous snapshot silently
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void fetchSpotlight();
    const pollId = window.setInterval(() => void fetchSpotlight(), 4000);
    return () => window.clearInterval(pollId);
  }, [fetchSpotlight]);

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    const rot = window.setInterval(() => setQuoteIdx((i) => i + 1), 6500);
    return () => window.clearInterval(rot);
  }, []);

  const upcomingAndLive = tournaments.filter(
    (t) =>
      t.status === "registration_open" ||
      t.status === "registration_closed" ||
      t.status === "qualifiers" ||
      t.status === "knockout",
  );
  const primary = upcomingAndLive[0] ?? null;
  const extraTournaments = upcomingAndLive.slice(1);
  const latestHof = hof[0] ?? null;

  return (
    <div className="space-y-2" dir="rtl">
      {/* 1. PRIMARY UPCOMING / LIVE TOURNAMENT (Compact, uncluttered, trophy on right away from Eido!) */}
      {primary && (() => {
        const t = primary;
        const isLive = t.status === "qualifiers" || t.status === "knockout";
        const isRegOpen = t.status === "registration_open";
        const quote = isLive
          ? MOTIVATION_LIVE[quoteIdx % MOTIVATION_LIVE.length]
          : MOTIVATION_OPEN[quoteIdx % MOTIVATION_OPEN.length];
        const statusBadge =
          t.status === "qualifiers"
            ? { label: "دور المجموعات شغال", cls: "bg-[#FF7816] text-white" }
            : t.status === "knockout"
              ? { label: "الأدوار النهائية لايف", cls: "bg-[#FF7816] text-white" }
              : t.status === "registration_closed"
                ? { label: "بتبدأ قريب", cls: "bg-[#F4B740] text-[#0B1736]" }
                : { label: "بطولة قادمة — سجّل الآن", cls: "bg-[#16A36A] text-white" };

        const ctaLabel =
          t.status === "qualifiers" && t.myRegistration && !t.myRegistration.qualifierCompleted
            ? "ابدأ التصفيات"
            : t.status === "knockout" && t.myRegistration?.qualified
              ? "ادخل المواجهة"
              : isRegOpen && !t.myRegistration
                ? "سجّل الآن"
                : isRegOpen && t.myRegistration
                  ? "مسجّل — التفاصيل"
                  : "افتح البطولة";

        return (
          <div className="rounded-2xl bg-[#0B1736] border border-[#F4B740]/45 text-white overflow-hidden shadow-md">
            <div
              onClick={() => onOpenArena(t.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpenArena(t.id);
                }
              }}
              className="p-3.5 space-y-2.5 hover:bg-[#10214a]/80 transition-colors cursor-pointer"
            >
              {/* Trophy on RIGHT side (clear of Eido on top-left) */}
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-12 w-12 rounded-xl bg-[#081128] border border-[#F4B740]/45 overflow-hidden shrink-0 shadow-sm">
                  <img
                    src="/images/tournaments/champions-trophy.webp"
                    alt="كأس البطولة"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black ${statusBadge.cls}`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
                      {statusBadge.label}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-[#F4B740]">
                      <Medal className="h-2.5 w-2.5" /> {t.rewardTitle}
                    </span>
                  </div>
                  <h2 className="text-sm sm:text-base font-black text-white truncate">
                    {t.title}
                  </h2>
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-300 truncate">
                    <BookOpen className="h-3 w-3 text-[#F4B740] shrink-0" />
                    <span className="truncate">{formatScopeShort(t)}</span>
                  </div>
                </div>
              </div>

              {/* Compact 1-line Motivational Strip */}
              <div className="rounded-xl bg-[#1746E8]/25 border border-sky-400/25 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-bold text-sky-100">
                <Flame className="h-3.5 w-3.5 text-[#FF9E57] shrink-0" />
                <span className="truncate">{quote}</span>
              </div>

              {/* Compact Stats + CTA Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-bold text-slate-200 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3 text-[#F4B740]" />
                    {t.registeredCount}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3 text-[#16A36A]" />
                    {t.questionsPerRound}س
                  </span>
                  {!isLive && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3 text-[#FF9E57]" />
                      <MiniCountdown targetIso={t.startsAt} nowMs={nowMs} />
                    </span>
                  )}
                </div>

                <span className="inline-flex items-center gap-1 rounded-xl bg-[#FF7816] hover:bg-[#e5680f] text-white px-3 py-1.5 text-[11px] font-black shadow-sm shrink-0">
                  {t.myRegistration && isRegOpen ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <Play className="h-3 w-3" />
                  )}
                  {ctaLabel}
                  <ChevronLeft className="h-3 w-3" />
                </span>
              </div>
            </div>

            {/* Extra announced tournaments (if > 1) as compact 1-line pills */}
            {extraTournaments.length > 0 && (
              <div className="border-t border-white/10 bg-white/5 px-3.5 py-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold text-slate-300">بطولات أخرى:</span>
                {extraTournaments.map((et) => (
                  <button
                    key={et.id}
                    type="button"
                    onClick={() => onOpenArena(et.id)}
                    className="rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-0.5 text-[10px] font-black text-[#F4B740] cursor-pointer truncate max-w-[180px]"
                  >
                    {et.title}
                  </button>
                ))}
              </div>
            )}

            {/* Slim 1-line Previous Champion Ticker when an active/upcoming tournament is already shown */}
            {latestHof && (
              <button
                type="button"
                onClick={() => onOpenArena(latestHof.tournamentId)}
                className="w-full border-t border-[#F4B740]/25 bg-[#081128] hover:bg-[#0d1a3a] px-3.5 py-2 flex items-center justify-between gap-2 text-[11px] transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 min-w-0 truncate">
                  <Crown className="h-3.5 w-3.5 text-[#F4B740] shrink-0" />
                  <span className="text-slate-300 font-bold shrink-0">
                    انتهت {latestHof.tournamentTitle}:
                  </span>
                  <span className="text-[#F4B740] font-black truncate">
                    {latestHof.champion?.name ?? "—"}
                  </span>
                </span>
                <span className="text-slate-300 font-extrabold inline-flex items-center gap-0.5 shrink-0">
                  القاعة <ChevronLeft className="h-3 w-3 text-[#F4B740]" />
                </span>
              </button>
            )}
          </div>
        );
      })()}

      {/* 2. COMPLETED TOURNAMENT PODIUM (Only expanded when NO upcoming/live tournament is running!) */}
      {!primary && latestHof && (
        <div
          onClick={() => onOpenArena(latestHof.tournamentId)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onOpenArena(latestHof.tournamentId);
            }
          }}
          className="w-full text-right rounded-2xl bg-[#0B1736] hover:bg-[#10214a] border border-[#F4B740]/45 p-3.5 text-white space-y-2.5 shadow-md transition-all cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-[#081128] border border-[#F4B740]/40 overflow-hidden shrink-0">
              <img
                src="/images/tournaments/champions-trophy.webp"
                alt="منصة التتويج"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="space-y-0.5 min-w-0 flex-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F4B740]/20 border border-[#F4B740]/40 text-[#F4B740] px-2 py-0.5 text-[10px] font-black">
                <Crown className="h-3 w-3" />
                انتهت البطولة — تعرّف على الأبطال
              </span>
              <h2 className="text-sm sm:text-base font-black text-white truncate">
                {latestHof.tournamentTitle}
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded-xl bg-white/6 border border-white/10 px-2 py-1.5 min-w-0">
              <div className="text-[10px] font-bold text-slate-300 flex items-center justify-center gap-1">
                <Medal className="h-3 w-3" /> الوصيف
              </div>
              <div className="text-[11px] font-black text-white truncate mt-0.5">
                {latestHof.runnerUp?.name ?? "—"}
              </div>
            </div>
            <div className="rounded-xl bg-[#F4B740]/18 border border-[#F4B740]/50 px-2 py-1.5 min-w-0">
              <div className="text-[10px] font-black text-[#F4B740] flex items-center justify-center gap-1">
                <Crown className="h-3 w-3" /> البطل
              </div>
              <div className="text-[11px] font-black text-white truncate mt-0.5">
                {latestHof.champion?.name ?? "—"}
              </div>
            </div>
            <div className="rounded-xl bg-white/6 border border-white/10 px-2 py-1.5 min-w-0">
              <div className="text-[10px] font-bold text-slate-300 flex items-center justify-center gap-1">
                <Award className="h-3 w-3 text-[#FF9E57]" /> الثالث
              </div>
              <div className="text-[11px] font-black text-white truncate mt-0.5">
                {latestHof.thirdPlace?.name ?? "—"}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 text-[11px]">
            <span className="font-bold text-slate-200 flex items-center gap-1 truncate">
              <Sparkles className="h-3 w-3 text-[#F4B740] shrink-0" />
              <span className="truncate">{MOTIVATION_COMPLETED[quoteIdx % MOTIVATION_COMPLETED.length]}</span>
            </span>
            <span className="inline-flex items-center gap-0.5 text-[#F4B740] font-black shrink-0">
              القاعة <ChevronLeft className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>
      )}

      {/* 3. Fallback when NO upcoming/live and NO completed tournaments exist yet */}
      {loaded && !primary && !latestHof && (
        <button
          type="button"
          onClick={() => onOpenArena(null)}
          className="w-full text-right rounded-2xl bg-[#0B1736] hover:bg-[#10214a] border border-[#F4B740]/40 p-3.5 flex items-center justify-between gap-3 shadow-md transition-all cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-[#081128] border border-[#F4B740]/45 overflow-hidden shrink-0">
              <img
                src="/images/tournaments/arena-crest.webp"
                alt="ساحة الأبطال"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Trophy className="h-4 w-4 text-[#F4B740] shrink-0" />
                <p className="text-sm font-black text-white">ساحة الأبطال — البطولات</p>
              </div>
              <p className="text-[11px] text-slate-300 font-semibold truncate mt-0.5">
                اتدرّب في الألعاب دلوقتي واستعد للبطولة الجاية!
              </p>
            </div>
          </div>
          <ChevronLeft className="h-4 w-4 text-[#F4B740] shrink-0" />
        </button>
      )}

      {/* Initial loading shimmer */}
      {!loaded && (
        <button
          type="button"
          onClick={() => onOpenArena(null)}
          className="w-full text-right rounded-2xl bg-[#0B1736] border border-[#F4B740]/35 p-3.5 flex items-center justify-between gap-3 shadow-sm cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-[#081128] border border-[#F4B740]/40 overflow-hidden shrink-0">
              <img
                src="/images/tournaments/champions-trophy.webp"
                alt="ساحة الأبطال"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-black text-white">ساحة الأبطال — البطولات</p>
              <p className="text-[11px] text-slate-300 font-semibold mt-0.5">
                جاري تحميل أحدث البطولات…
              </p>
            </div>
          </div>
          <ChevronLeft className="h-4 w-4 text-[#F4B740] shrink-0" />
        </button>
      )}
    </div>
  );
}
