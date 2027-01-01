import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Crown,
  Eye,
  Loader2,
  Radio,
  ShieldCheck,
  Swords,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export interface SpectatorPlayer {
  id: number;
  name: string;
  seed?: number | null;
  started: boolean;
  finished: boolean;
  currentIndex: number;
  score: number;
  correctCount: number;
  dots: Array<"correct" | "wrong" | "pending">;
}

export interface LiveMatchBroadcast {
  source: "duel_1v1" | "tournament";
  matchId: number;
  title: string;
  subtitle: string;
  status: string;
  winnerId: number | null;
  winReason?: string | null;
  totalQuestions: number;
  perQuestionSec?: number;
  spectatorCount: number;
  isAdminView: boolean;
  player1: SpectatorPlayer | null;
  player2: SpectatorPlayer | null;
  featuredQuestion: {
    questionNumber: number;
    prompt: string;
    lesson: string;
    options: string[];
    correctIndex: number | null;
  } | null;
}

interface LiveSpectatorModalProps {
  endpoint: string | null;
  fetcher: <T = any>(path: string) => Promise<T>;
  onClose: () => void;
}

function isEnglishPrompt(s: string): boolean {
  return /[A-Za-z]{4,}/.test(s) && !/[\u0600-\u06FF]{3,}/.test(s);
}

function isTerminalMatchStatus(status?: string | null): boolean {
  return status === "completed" || status === "void" || status === "cancelled" || status === "expired";
}

export function LiveSpectatorModal({ endpoint, fetcher, onClose }: LiveSpectatorModalProps) {
  const [data, setData] = useState<LiveMatchBroadcast | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // Keep latest fetcher & status in refs so parent re-renders NEVER reset data or flash the loader!
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const lastJsonRef = useRef<string>("");
  const statusRef = useRef<string | null>(null);
  const inFlightRef = useRef<boolean>(false);

  const load = useCallback(async (targetEndpoint: string, isInitial: boolean) => {
    if (inFlightRef.current && !isInitial) return;
    inFlightRef.current = true;
    try {
      const res = await fetcherRef.current<LiveMatchBroadcast>(targetEndpoint);
      statusRef.current = res.status;
      const serialized = JSON.stringify(res);
      // Skip React state update completely if nothing changed since last poll
      if (serialized !== lastJsonRef.current) {
        lastJsonRef.current = serialized;
        setData(res);
      }
      setErr(null);
    } catch (e) {
      // Only show fatal error screen if we don't already have valid match data on screen
      if (!lastJsonRef.current) {
        setErr(e instanceof Error ? e.message : "تعذّر تحميل البث المباشر للمباراة");
      }
    } finally {
      inFlightRef.current = false;
      if (isInitial) setLoading(false);
    }
  }, []);

  // Reset and poll ONLY when `endpoint` string actually changes
  useEffect(() => {
    if (!endpoint) {
      lastJsonRef.current = "";
      statusRef.current = null;
      setData(null);
      setErr(null);
      return;
    }

    lastJsonRef.current = "";
    statusRef.current = null;
    setLoading(true);
    setData(null);
    setErr(null);
    void load(endpoint, true);

    const timer = window.setInterval(() => {
      if (isTerminalMatchStatus(statusRef.current)) return;
      void load(endpoint, false);
    }, 2500);

    let debounceId: number | null = null;
    const onLiveEvent = () => {
      if (isTerminalMatchStatus(statusRef.current)) return;
      if (debounceId) return;
      debounceId = window.setTimeout(() => {
        debounceId = null;
        void load(endpoint, false);
      }, 150);
    };
    window.addEventListener("admin-live:event", onLiveEvent);

    let ws: WebSocket | null = null;
    if (endpoint.startsWith("/api/admin/")) {
      try {
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        ws = new WebSocket(`${protocol}//${window.location.host}/ws/admin-live`);
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(String(evt.data)) as { type?: string };
            if (msg?.type && msg.type !== "pong" && msg.type !== "duel:connected") {
              onLiveEvent();
            }
          } catch {
            // ignore
          }
        };
      } catch {
        // fallback polling remains active
      }
    }

    return () => {
      window.clearInterval(timer);
      if (debounceId) window.clearTimeout(debounceId);
      window.removeEventListener("admin-live:event", onLiveEvent);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [endpoint, load]);

  if (!endpoint) return null;

  const isLive = data ? !isTerminalMatchStatus(data.status) : false;
  const en = isEnglishPrompt(data?.featuredQuestion?.prompt || "");

  return (
    <div
      className="fixed inset-0 z-[150] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-3xl bg-[#0B1533] border border-[#F5B800]/35 text-white shadow-2xl overflow-hidden my-auto font-['Alexandria',sans-serif]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Broadcast Bar */}
        <div className="px-5 py-3.5 bg-[#081028] border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {isLive ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/20 border border-red-500/40 text-red-400 text-[11px] font-black shrink-0">
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                مباشر الآن
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F5B800]/20 border border-[#F5B800]/40 text-[#F5B800] text-[11px] font-black shrink-0">
                <Crown className="h-3.5 w-3.5" />
                انتهت المواجهة
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-300 tabular-nums">
              <Eye className="h-3.5 w-3.5 text-[#F5B800]" />
              {data?.isAdminView
                ? "شاشة مراقبة الإدارة (قراءة فقط)"
                : `وضع المتفرج (${data?.spectatorCount ?? 1}) · قراءة فقط`}
            </span>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={onClose}
            className="h-8 w-8 p-0 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 min-h-[320px]">
          {loading && !data ? (
            <div className="py-16 grid place-items-center gap-2 text-slate-300">
              <Loader2 className="h-7 w-7 animate-spin text-[#F5B800]" />
              <span className="text-xs font-bold">جاري الاتصال ببث المباراة...</span>
            </div>
          ) : err && !data ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm font-bold text-red-400">{err}</p>
              <Button onClick={onClose} variant="outline" className="rounded-xl text-slate-900">
                إغلاق
              </Button>
            </div>
          ) : data ? (
            <>
              {/* Title & Scope */}
              <div className="text-center space-y-1">
                <h3 className="text-base sm:text-lg font-black text-white">{data.title}</h3>
                {data.subtitle && (
                  <p className="text-xs font-semibold text-[#F5B800]">{data.subtitle}</p>
                )}
              </div>

              {/* Head-to-Head Live Scoreboard */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2.5 sm:gap-4">
                {[data.player1, data.player2].map((p, idx) => {
                  const isWin = p && data.winnerId === p.id;
                  const pct =
                    p && data.totalQuestions > 0
                      ? Math.round((p.currentIndex / data.totalQuestions) * 100)
                      : 0;
                  const sideEl = (
                    <div
                      key={p?.id ?? idx}
                      className={`rounded-2xl p-3.5 sm:p-4 space-y-2.5 border transition-colors duration-300 ${
                        isWin
                          ? "bg-[#10B981]/15 border-[#10B981]/60"
                          : "bg-white/6 border-white/12"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs sm:text-sm font-black truncate">
                          {p?.name ?? "BYE"}
                        </span>
                        {isWin && <Crown className="h-4 w-4 text-[#F5B800] shrink-0" />}
                      </div>

                      <div className="text-2xl sm:text-3xl font-black text-[#F5B800] tabular-nums">
                        {p?.score ?? 0}
                        <span className="text-[11px] font-bold text-slate-300 ms-1">نقطة</span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-300 tabular-nums">
                          <span>
                            {p?.finished
                              ? "أنهى الأسئلة"
                              : p?.started
                                ? `سؤال ${Math.min(data.totalQuestions, (p?.currentIndex ?? 0) + 1)}/${data.totalQuestions}`
                                : "لم يبدأ"}
                          </span>
                          <span>{p?.correctCount ?? 0} صح</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-500 ${
                              idx === 0 ? "bg-[#2563EB]" : "bg-[#10B981]"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      {/* Per-question answer dots */}
                      {p && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {p.dots.map((d, di) => (
                            <span
                              key={di}
                              className={`h-2 w-2 rounded-full transition-colors duration-300 ${
                                d === "correct"
                                  ? "bg-[#10B981]"
                                  : d === "wrong"
                                    ? "bg-red-500"
                                    : "bg-white/20"
                              }`}
                              title={`سؤال ${di + 1}`}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );

                  if (idx === 0) {
                    return [
                      sideEl,
                      <div key="vs" className="flex items-center justify-center">
                        <div className="h-10 w-10 rounded-full bg-[#2563EB] border border-[#F5B800] grid place-items-center shadow-md">
                          <Swords className="h-4 w-4 text-white" />
                        </div>
                      </div>,
                    ];
                  }
                  return sideEl;
                })}
              </div>

              {/* Read-Only Current Question Card */}
              {data.featuredQuestion && (
                <div
                  className="rounded-2xl bg-white/6 border border-white/12 p-4 space-y-3"
                  dir={en ? "ltr" : "rtl"}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-300">
                    <span className="text-[#F5B800] font-black tabular-nums">
                      {en
                        ? `Live Question #${data.featuredQuestion.questionNumber}`
                        : `السؤال الحالي #${data.featuredQuestion.questionNumber}`}
                    </span>
                    <span className="break-words text-end">{data.featuredQuestion.lesson}</span>
                  </div>
                  <p className="text-sm font-extrabold text-white leading-relaxed break-words whitespace-pre-wrap">
                    {data.featuredQuestion.prompt}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {data.featuredQuestion.options.map((opt, oi) => {
                      const isCorrectOpt =
                        data.featuredQuestion?.correctIndex !== null &&
                        data.featuredQuestion?.correctIndex === oi;
                      return (
                        <div
                          key={oi}
                          className={`rounded-xl px-3 py-2 text-xs font-bold border flex items-center justify-between gap-2 select-none transition-colors duration-300 ${
                            isCorrectOpt
                              ? "bg-[#10B981]/20 border-[#10B981]/60 text-white"
                              : "bg-white/5 border-white/10 text-slate-200"
                          }`}
                        >
                          <span className="break-words min-w-0 flex-1 leading-relaxed whitespace-pre-wrap">{opt}</span>
                          {isCorrectOpt && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981] shrink-0" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {!data.isAdminView && data.featuredQuestion.correctIndex === null && (
                    <div
                      dir="rtl"
                      className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 pt-0.5"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-[#10B981] shrink-0" />
                      الإجابة الصحيحة مخفية عن المتفرجين حتى ينتهي اللاعبان من السؤال منعاً للغش.
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
