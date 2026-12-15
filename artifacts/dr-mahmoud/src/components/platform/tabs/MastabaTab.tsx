import { useEffect, useMemo, useState } from "react";
import {
  Headphones,
  Play,
  Pause,
  BookOpen,
  FileText,
  Search,
  CheckCircle2,
  Loader2,
  Sparkles,
  Volume2,
  Clock,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { studentApi } from "@/components/kholasa/kholasa-api";
import { BidiStatement } from "@/components/kholasa/BidiStatement";
import { renderUnitTitleWithIsolatedEnglish } from "./SelfAssessmentTab";

export interface MastabaLessonItem {
  id: number;
  unit: string;
  lesson: string;
  lessonOrder: number;
  audioUrl: string | null;
  durationSec: number | null;
  script: string | null;
  coveredQuestions: number | null;
  voice: string;
}

interface MastabaResponse {
  track: "ar" | "en";
  totalCount: number;
  readyCount: number;
  items: MastabaLessonItem[];
}

interface MastabaTabProps {
  studentName: string;
  onOpenKholasaLesson: (unit: string, lesson: string) => void;
}

const LISTENED_STORAGE_KEY = "drelmahdy_zatoona_listened_v1";

function loadListenedIds(): number[] {
  try {
    const raw = localStorage.getItem(LISTENED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(Number).filter(Number.isFinite) : [];
  } catch {
    return [];
  }
}

function formatDuration(sec: number | null): string {
  if (!sec || !Number.isFinite(sec)) return "3–5 د";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")} د`;
}

export function MastabaTab({ studentName, onOpenKholasaLesson }: MastabaTabProps) {
  const [data, setData] = useState<MastabaResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedUnit, setSelectedUnit] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [expandedScriptId, setExpandedScriptId] = useState<number | null>(null);
  const [listenedIds, setListenedIds] = useState<number[]>(() => loadListenedIds());

  // Sync active playing lesson with Edu's global audio player
  const [activeAudio, setActiveAudio] = useState<{ id: number; playing: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    studentApi<MastabaResponse>("/api/learning/edu/mastaba")
      .then((res) => {
        if (!alive) return;
        setData(res);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : "تعذر تحميل قعدة المصطبة");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onPlayerState = (e: Event) => {
      const detail = (e as CustomEvent<{ id: number | null; playing: boolean }>).detail;
      if (!detail || detail.id === null) {
        setActiveAudio(null);
      } else {
        setActiveAudio({ id: detail.id, playing: Boolean(detail.playing) });
      }
    };
    const onListenedUpdated = () => {
      setListenedIds(loadListenedIds());
    };
    window.addEventListener("edu:zatoona-state", onPlayerState);
    window.addEventListener("edu:zatoona-listened", onListenedUpdated);
    // Ask Edu to broadcast current playback state if already playing
    window.dispatchEvent(new Event("edu:zatoona-query-state"));
    return () => {
      window.removeEventListener("edu:zatoona-state", onPlayerState);
      window.removeEventListener("edu:zatoona-listened", onListenedUpdated);
    };
  }, []);

  const units = useMemo(() => {
    if (!data?.items) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of data.items) {
      if (item.unit && !seen.has(item.unit)) {
        seen.add(item.unit);
        list.push(item.unit);
      }
    }
    return list;
  }, [data]);

  const filteredItems = useMemo(() => {
    if (!data?.items) return [];
    const q = query.trim().toLowerCase();
    return data.items.filter((item) => {
      if (selectedUnit !== "all" && item.unit !== selectedUnit) return false;
      if (!q) return true;
      return (
        item.lesson.toLowerCase().includes(q) ||
        item.unit.toLowerCase().includes(q) ||
        (item.script || "").toLowerCase().includes(q)
      );
    });
  }, [data, selectedUnit, query]);

  const groupedByUnit = useMemo(() => {
    const map = new Map<string, MastabaLessonItem[]>();
    for (const item of filteredItems) {
      const arr = map.get(item.unit) || [];
      arr.push(item);
      map.set(item.unit, arr);
    }
    return Array.from(map.entries());
  }, [filteredItems]);

  const listenedReadyCount = useMemo(() => {
    if (!data?.items) return 0;
    const set = new Set(listenedIds);
    return data.items.filter((i) => i.audioUrl && set.has(i.id)).length;
  }, [data, listenedIds]);

  const handlePlayToggle = (item: MastabaLessonItem) => {
    if (!item.audioUrl) return;
    if (activeAudio?.id === item.id) {
      window.dispatchEvent(new Event("edu:zatoona-toggle"));
      return;
    }
    window.dispatchEvent(
      new CustomEvent("edu:play-zatoona", {
        detail: {
          id: item.id,
          unit: item.unit,
          lesson: item.lesson,
          audioUrl: item.audioUrl,
          durationSec: item.durationSec,
          script: item.script,
        },
      }),
    );
  };

  if (loading) {
    return (
      <div className="grid place-items-center py-20" dir="rtl">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
          <p className="text-sm font-bold">جاري تجهيز قعدة المصطبة مع إيدو...</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center space-y-2" dir="rtl">
        <p className="text-sm font-black text-destructive">حصلت مشكلة في تحميل قعدة المصطبة</p>
        <p className="text-xs text-muted-foreground">{error}</p>
      </div>
    );
  }

  const firstName = String(studentName || "").trim().split(/\s+/)[0] || "يا بطل";
  const progressPct = data.readyCount > 0 ? Math.round((listenedReadyCount / data.readyCount) * 100) : 0;

  return (
    <div className="space-y-5 max-w-5xl mx-auto pb-10 text-right" dir="rtl">
      {/* Hero Header */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-[#1E3A8A] via-[#1D4ED8] to-[#2563EB] p-5 sm:p-7 text-white shadow-lg shadow-blue-600/15">
        <div className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-amber-400/15 blur-3xl" />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 backdrop-blur-xs border border-white/20 px-3 py-1 text-[11px] font-black text-amber-200">
              <Headphones className="h-3.5 w-3.5" />
              قعدة المصطبة · بصوت إيدو
            </div>
            <h1 className="text-xl sm:text-2xl font-black leading-snug">
              اقعد يا {firstName} واسمع «الزتونة» لكل درس في 4 دقايق 🎙️
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/95 leading-relaxed">
              شرح بالعامية المصرية الحماسية لامم كل مصطلح وتريكة وفخ صح وغلط من بنك الأسئلة — شغّل أي درس وكمّل تصفّح المنصة وإيدو هيشرحلك في الخلفية!
            </p>
          </div>

          <div className="shrink-0 rounded-2xl bg-white/12 backdrop-blur-xs border border-white/20 p-3.5 min-w-[175px] space-y-2">
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="text-blue-100">الزتونة الجاهزة</span>
              <span className="text-amber-300">
                {data.readyCount} / {data.totalCount}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="text-blue-100">اللي سمعته</span>
              <span className="text-emerald-300">
                {listenedReadyCount} درس ({progressPct}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-amber-300 to-emerald-400 transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Search + Unit Filters */}
      <div className="rounded-2xl border border-border bg-card p-3.5 space-y-3">
        <div className="relative">
          <Search className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم الدرس أو كلمة جوه الزتونة..."
            className="w-full h-10 rounded-xl border border-border bg-background pr-9 pl-3 text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedUnit("all")}
            className={`rounded-xl px-3 py-1.5 text-xs font-extrabold border transition cursor-pointer ${
              selectedUnit === "all"
                ? "bg-[#2563EB] text-white border-[#2563EB]"
                : "bg-background text-muted-foreground border-border hover:bg-muted"
            }`}
          >
            كل الوحدات ({data.items.length})
          </button>
          {units.map((u, idx) => (
            <button
              key={u}
              type="button"
              onClick={() => setSelectedUnit(u)}
              className={`rounded-xl px-3 py-1.5 text-xs font-extrabold border transition cursor-pointer ${
                selectedUnit === u
                  ? "bg-[#2563EB] text-white border-[#2563EB]"
                  : "bg-background text-muted-foreground border-border hover:bg-muted"
              }`}
            >
              الوحدة {idx + 1}
            </button>
          ))}
        </div>
      </div>

      {/* Lessons Grouped by Unit */}
      {groupedByUnit.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-10 text-center space-y-2">
          <Headphones className="h-8 w-8 mx-auto text-muted-foreground opacity-60" />
          <p className="text-sm font-bold text-muted-foreground">مفيش دروس مطابقة للبحث ده.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {groupedByUnit.map(([unitTitle, unitItems]) => (
            <section key={unitTitle} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <h2 className="text-sm sm:text-base font-black text-foreground">
                  {renderUnitTitleWithIsolatedEnglish(unitTitle)}
                </h2>
                <span className="text-[11px] font-bold text-muted-foreground shrink-0">
                  {unitItems.filter((i) => i.audioUrl).length} / {unitItems.length} جاهز
                </span>
              </div>

              <div className="grid gap-3">
                {unitItems.map((item) => {
                  const isPlayingThis = activeAudio?.id === item.id && activeAudio.playing;
                  const isLoadedThis = activeAudio?.id === item.id;
                  const isListened = listenedIds.includes(item.id);
                  const isScriptOpen = expandedScriptId === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border transition-all bg-card p-4 space-y-3 ${
                        isLoadedThis
                          ? "border-[#2563EB] ring-2 ring-[#2563EB]/15 shadow-md"
                          : "border-border hover:border-blue-300 dark:hover:border-blue-500/40"
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-black">
                              <Sparkles className="h-3 w-3" />
                              الزتونة الصوتية
                            </span>
                            {item.audioUrl ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 px-2 py-0.5 text-[10px] font-bold">
                                <Clock className="h-3 w-3" />
                                {formatDuration(item.durationSec)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-muted text-muted-foreground px-2 py-0.5 text-[10px] font-bold">
                                جاري تجهيز الريكورد...
                              </span>
                            )}
                            {item.coveredQuestions && item.coveredQuestions > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[10px] font-bold">
                                شامل {item.coveredQuestions} سؤال
                              </span>
                            )}
                            {isListened && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-300/60 px-2 py-0.5 text-[10px] font-black">
                                <CheckCircle2 className="h-3 w-3" />
                                سمعتها
                              </span>
                            )}
                          </div>

                          <h3 className="text-sm sm:text-base font-black text-foreground leading-snug">
                            <BidiStatement text={item.lesson} />
                          </h3>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={!item.audioUrl}
                            onClick={() => handlePlayToggle(item)}
                            className={`h-10 px-4 rounded-xl text-xs font-black inline-flex items-center gap-2 transition cursor-pointer ${
                              !item.audioUrl
                                ? "bg-muted text-muted-foreground cursor-not-allowed"
                                : isPlayingThis
                                ? "bg-amber-500 hover:bg-amber-600 text-white shadow-sm"
                                : "bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-sm shadow-blue-600/20"
                            }`}
                          >
                            {isPlayingThis ? (
                              <>
                                <Pause className="h-4 w-4" />
                                إيقاف مؤقت
                              </>
                            ) : (
                              <>
                                <Play className="h-4 w-4 fill-current" />
                                {isLoadedThis ? "كمّل الزتونة" : "اسمع الزتونة"}
                              </>
                            )}
                          </button>

                          {item.script && (
                            <button
                              type="button"
                              onClick={() => setExpandedScriptId(isScriptOpen ? null : item.id)}
                              className="h-10 px-3 rounded-xl border border-border bg-background hover:bg-muted text-xs font-extrabold text-foreground inline-flex items-center gap-1.5 transition cursor-pointer"
                            >
                              <FileText className="h-3.5 w-3.5 text-[#2563EB]" />
                              السكريبت
                              {isScriptOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onOpenKholasaLesson(item.unit, item.lesson)}
                            className="h-10 px-3 rounded-xl border border-emerald-300/70 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 hover:bg-emerald-100/70 text-emerald-800 dark:text-emerald-300 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            ملخص الدرس
                          </button>
                        </div>
                      </div>

                      {isLoadedThis && (
                        <div className="rounded-xl bg-blue-50/80 dark:bg-blue-500/10 border border-blue-200/80 dark:border-blue-500/30 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                          <span className="font-extrabold text-[#1D4ED8] dark:text-blue-300 flex items-center gap-1.5">
                            <Volume2 className={`h-4 w-4 ${isPlayingThis ? "animate-pulse" : ""}`} />
                            {isPlayingThis
                              ? "إيدو بيشرحلك الزتونة دلوقتي — تقدر تتنقل في المنصة والصوت هيفضل شغال!"
                              : "الزتونة متوقفة مؤقتاً عند إيدو"}
                          </span>
                        </div>
                      )}

                      {isScriptOpen && item.script && (
                        <div className="rounded-xl border border-border/80 bg-muted/30 p-3.5 text-xs sm:text-[13px] leading-8 text-foreground/90 whitespace-pre-line">
                          {item.script}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
