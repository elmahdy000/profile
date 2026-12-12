import { useState, useMemo } from "react";
import {
  BookOpen,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  HelpCircle,
  ChevronRight,
  ChevronLeft,
  Copy,
  Check,
  Search,
  BookMarked,
  Clock,
  ClipboardCheck,
  Map as MapIcon,
  KeyRound,
  ShieldAlert,
  Sparkles,
  Lightbulb,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { BidiStatement } from "./BidiStatement";
import { isPrimarilyEnglish } from "./kholasa-speech";
import type { GuidedLessonExplanation, GuidedQuickCheck, GuidedStation } from "./types";

interface KholasaGuidedExplanationViewProps {
  guide: GuidedLessonExplanation;
  onNavigateTab?: (tab: string) => void;
}

type ExtraStepType = "exam" | "glossary";

interface NavStep {
  key: string;
  num: string;
  label: string;
  station?: GuidedStation;
  extra?: ExtraStepType;
}

const OPTION_LETTERS = ["A", "B", "C", "D"];

export function KholasaGuidedExplanationView({
  guide,
  onNavigateTab,
}: KholasaGuidedExplanationViewProps) {
  const { toast } = useToast();
  const [stepIdx, setStepIdx] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [glossaryTab, setGlossaryTab] = useState<"terms" | "verbs" | "templates">("terms");
  const [glossaryQuery, setGlossaryQuery] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const isLanguages = guide.track === "languages";

  const steps = useMemo<NavStep[]>(() => {
    const list: NavStep[] = guide.stations.map((st, idx) => ({
      key: st.id || `st-${idx}`,
      num: String(idx + 1).padStart(2, "0"),
      label: st.tabLabel,
      station: st,
    }));
    if ((guide.cheatSheet && guide.cheatSheet.length > 0) || (guide.examTraps && guide.examTraps.length > 0)) {
      list.push({
        key: "__exam__",
        num: String(list.length + 1).padStart(2, "0"),
        label: "شفرة الامتحان والفخاخ",
        extra: "exam",
      });
    }
    if (
      guide.glossary &&
      ((guide.glossary.terms?.length || 0) > 0 ||
        (guide.glossary.verbs?.length || 0) > 0 ||
        (guide.glossary.templates?.length || 0) > 0)
    ) {
      list.push({
        key: "__glossary__",
        num: String(list.length + 1).padStart(2, "0"),
        label: isLanguages ? "قاموس كتابة الإجابات" : "قاموس الصياغة والكتابة",
        extra: "glossary",
      });
    }
    return list;
  }, [guide, isLanguages]);

  const safeIdx = Math.min(stepIdx, Math.max(0, steps.length - 1));
  const currentStep = steps[safeIdx];
  const glossaryStepIndex = steps.findIndex((s) => s.extra === "glossary");

  const totalQuizzes = useMemo(
    () => guide.stations.filter((st) => Boolean(st.quickCheck)).length,
    [guide.stations],
  );

  const correctQuizzes = useMemo(() => {
    let count = 0;
    guide.stations.forEach((st) => {
      if (!st.quickCheck) return;
      const picked = quizAnswers[st.id];
      if (picked !== undefined && st.quickCheck.options[picked]?.correct) {
        count += 1;
      }
    });
    return count;
  }, [guide.stations, quizAnswers]);

  const progressPct = steps.length > 0 ? Math.round(((safeIdx + 1) / steps.length) * 100) : 100;

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedKey(key);
        toast({ title: "تم النسخ بنجاح" });
        setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
      })
      .catch(() => {});
  };

  const goStep = (idx: number) => {
    setStepIdx(idx);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const renderQuickCheck = (stationId: string, qc: GuidedQuickCheck) => {
    const picked = quizAnswers[stationId];
    const answered = picked !== undefined;
    const isCorrect = answered && Boolean(qc.options[picked]?.correct);
    const isEng = Boolean(qc.isEnglish);

    return (
      <div className="rounded-2xl border border-primary/25 bg-card overflow-hidden shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 bg-primary/[0.06] border-b border-border/70">
          <span className="inline-flex items-center gap-2 text-xs font-black text-primary">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <HelpCircle className="h-3.5 w-3.5" />
            </span>
            <span>اختبر فهمك قبل ما تنقل للمحطة الجاية</span>
          </span>
          {answered && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                isCorrect
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300"
              }`}
            >
              {isCorrect ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
              {isCorrect ? "إجابة صحيحة" : "راجع الإجابة"}
            </span>
          )}
        </div>

        <div className="p-4 sm:p-5 space-y-3.5">
          <div
            dir={isEng ? "ltr" : "rtl"}
            className={`rounded-xl bg-muted/35 border border-border/70 px-4 py-3 text-sm font-extrabold leading-relaxed text-foreground ${
              isEng ? "text-left font-sans" : "text-right"
            }`}
          >
            <BidiStatement text={qc.question} />
          </div>

          {qc.hint && (
            <div className="flex items-start gap-2 text-xs font-semibold text-muted-foreground leading-relaxed" dir="rtl">
              <Lightbulb className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
              <span>
                <BidiStatement text={qc.hint} />
              </span>
            </div>
          )}

          <div className="space-y-2">
            {qc.options.map((opt, idx) => {
              const selected = answered && idx === picked;
              let stateCls = "border-border bg-background hover:border-primary/50 hover:bg-muted/30";
              let badgeCls = "bg-muted text-muted-foreground border-border";
              if (selected) {
                if (opt.correct) {
                  stateCls = "border-emerald-500 bg-emerald-500/[0.08] ring-1 ring-emerald-500/30";
                  badgeCls = "bg-emerald-600 text-white border-emerald-600";
                } else {
                  stateCls = "border-rose-500 bg-rose-500/[0.08] ring-1 ring-rose-500/30";
                  badgeCls = "bg-rose-600 text-white border-rose-600";
                }
              }
              return (
                <button
                  key={idx}
                  type="button"
                  dir={isEng ? "ltr" : "rtl"}
                  onClick={() => setQuizAnswers((prev) => ({ ...prev, [stationId]: idx }))}
                  className={`w-full px-3.5 py-3 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center gap-3 ${
                    isEng ? "text-left font-sans" : "text-right"
                  } ${stateCls}`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border text-[11px] font-black ${badgeCls}`}
                  >
                    {OPTION_LETTERS[idx] || idx + 1}
                  </span>
                  <span className="min-w-0 flex-1 leading-relaxed">
                    <BidiStatement text={opt.text} />
                  </span>
                  {selected &&
                    (opt.correct ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    ))}
                </button>
              );
            })}
          </div>

          {answered && (
            <div
              dir="rtl"
              className={`rounded-xl border p-3.5 text-xs sm:text-sm font-bold leading-relaxed ${
                isCorrect
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200"
              }`}
            >
              <BidiStatement text={isCorrect ? qc.feedbackOk : qc.feedbackNo} />
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderStationBody = (st: GuidedStation) => {
    const getCardStyle = (tone?: string) => {
      switch (tone) {
        case "success":
          return {
            wrapper: "border-border border-t-[3px] border-t-emerald-500 bg-card",
            iconWrap: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
            badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
            numBg: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
            Icon: CheckCircle2,
          };
        case "warning":
          return {
            wrapper: "border-border border-t-[3px] border-t-amber-500 bg-card",
            iconWrap: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
            badge: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
            numBg: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
            Icon: AlertTriangle,
          };
        case "error":
          return {
            wrapper: "border-border border-t-[3px] border-t-rose-500 bg-card",
            iconWrap: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
            badge: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
            numBg: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
            Icon: ShieldAlert,
          };
        case "primary":
          return {
            wrapper: "border-border border-t-[3px] border-t-primary bg-card",
            iconWrap: "bg-primary/12 text-primary",
            badge: "border-primary/30 bg-primary/10 text-primary",
            numBg: "bg-primary/12 text-primary",
            Icon: Sparkles,
          };
        default:
          return {
            wrapper: "border-border border-t-[3px] border-t-slate-400 dark:border-t-slate-600 bg-card",
            iconWrap: "bg-muted text-foreground/80",
            badge: "border-border bg-muted/60 text-muted-foreground",
            numBg: "bg-muted text-foreground/80",
            Icon: BookOpen,
          };
      }
    };

    const getCalloutStyle = (tone?: string) => {
      switch (tone) {
        case "warning":
          return {
            box: "border-amber-500/35 border-r-4 border-r-amber-500 bg-amber-500/[0.07]",
            title: "text-amber-800 dark:text-amber-300",
            Icon: AlertTriangle,
          };
        case "success":
          return {
            box: "border-emerald-500/35 border-r-4 border-r-emerald-500 bg-emerald-500/[0.07]",
            title: "text-emerald-800 dark:text-emerald-300",
            Icon: CheckCircle2,
          };
        default:
          return {
            box: "border-primary/35 border-r-4 border-r-primary bg-primary/[0.06]",
            title: "text-primary",
            Icon: Sparkles,
          };
      }
    };

    return (
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-6 shadow-xs">
        {/* Clean Aligned Station Header */}
        <div
          className={
            st.imageUrl
              ? "grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
              : "space-y-3"
          }
        >
          <div className={st.imageUrl ? "lg:col-span-7 space-y-3" : "space-y-3"}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-primary/10 text-primary text-[11px] font-black">
                {st.badge}
              </span>
            </div>

            <h2 className="text-lg sm:text-xl font-black text-foreground leading-snug text-right">
              <BidiStatement text={st.title} />
            </h2>

            {st.intro && (
              <p className="text-sm text-foreground/85 leading-8 font-medium text-right">
                <BidiStatement text={st.intro} />
              </p>
            )}

            {st.textbookQuote && (() => {
              const qDir = st.textbookQuote.dir || (isLanguages ? "ltr" : "rtl");
              return (
                <div
                  dir={qDir}
                  className={`rounded-xl border border-border bg-muted/35 p-4 text-xs sm:text-sm leading-relaxed font-semibold text-foreground ${
                    qDir === "ltr"
                      ? "border-l-4 border-l-primary text-left font-sans"
                      : "border-r-4 border-r-primary text-right"
                  }`}
                >
                  {st.textbookQuote.label && (
                    <span className="block text-[11px] font-black text-primary mb-1 uppercase tracking-wide">
                      {st.textbookQuote.label}
                    </span>
                  )}
                  <BidiStatement text={st.textbookQuote.text} />
                </div>
              );
            })()}

            {st.colloquialNote && (
              <div className="rounded-xl bg-muted/25 border border-border/70 px-4 py-3 text-xs sm:text-sm text-foreground/90 leading-7 font-medium text-right">
                <BidiStatement text={st.colloquialNote} />
              </div>
            )}
          </div>

          {st.imageUrl && (
            <div className="lg:col-span-5">
              <figure className="rounded-2xl border border-border bg-muted/20 overflow-hidden shadow-xs">
                <img
                  src={st.imageUrl}
                  alt={st.imageCaption || st.title}
                  loading="lazy"
                  className="w-full aspect-video object-cover block"
                />
                {st.imageCaption && (
                  <figcaption className="px-3.5 py-2.5 text-[11px] font-bold text-muted-foreground border-t border-border bg-card text-center">
                    {st.imageCaption}
                  </figcaption>
                )}
              </figure>
            </div>
          )}
        </div>

        {/* Structured Top-Accented Cards (Natural Top-to-Bottom Flow, Smart Bidi Per Bullet) */}
        {st.cards && st.cards.length > 0 && (
          <div
            className={`grid grid-cols-1 ${
              st.cards.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"
            } gap-4 items-start`}
          >
            {st.cards.map((card, cIdx) => {
              const style = getCardStyle(card.tone);
              const CardIcon = style.Icon;
              const isCardBodyEng = isPrimarilyEnglish(card.body);

              return (
                <div
                  key={cIdx}
                  className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 shadow-2xs ${style.wrapper}`}
                >
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${style.iconWrap}`}
                      >
                        <CardIcon className="h-4 w-4" />
                      </span>
                      <h3 className="text-sm sm:text-[15px] font-black text-foreground leading-snug text-right">
                        <BidiStatement text={card.title} />
                      </h3>
                    </div>
                    {card.badge && (
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border shrink-0 ${style.badge}`}
                      >
                        {card.badge}
                      </span>
                    )}
                  </div>

                  {/* Optional Official Textbook Box */}
                  {card.textbook && (() => {
                    const tbEng = isPrimarilyEnglish(card.textbook);
                    return (
                      <div
                        dir={tbEng ? "ltr" : "rtl"}
                        className={`rounded-xl border border-border/80 bg-muted/35 p-3 text-xs leading-6 font-semibold text-foreground/95 ${
                          tbEng
                            ? "text-left font-sans border-l-[3px] border-l-primary"
                            : "text-right border-r-[3px] border-r-primary"
                        }`}
                      >
                        <BidiStatement text={card.textbook} />
                      </div>
                    );
                  })()}

                  {/* Card Intro Body */}
                  {card.body && (
                    <p
                      dir={isCardBodyEng ? "ltr" : "rtl"}
                      className={`text-xs sm:text-sm leading-7 text-muted-foreground font-semibold ${
                        isCardBodyEng ? "text-left font-sans" : "text-right"
                      }`}
                    >
                      <BidiStatement text={card.body} />
                    </p>
                  )}

                  {/* Clean Numbered Points List — Auto LTR for English, RTL for Arabic */}
                  {card.points && card.points.length > 0 && (
                    <ul className="space-y-2 pt-2 border-t border-border/60">
                      {card.points.map((pt, pIdx) => {
                        const ptEng = isPrimarilyEnglish(pt);
                        return (
                          <li
                            key={pIdx}
                            dir={ptEng ? "ltr" : "rtl"}
                            className={`flex items-start gap-2.5 rounded-xl bg-muted/30 border border-border/50 px-3 py-2.5 text-xs sm:text-[13px] leading-relaxed font-semibold text-foreground ${
                              ptEng ? "text-left font-sans" : "text-right"
                            }`}
                          >
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-black mt-0.5 ${style.numBg}`}
                            >
                              {pIdx + 1}
                            </span>
                            <span className="min-w-0 flex-1">
                              <BidiStatement text={pt} />
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Comparison Table */}
        {st.table && st.table.rows.length > 0 && (
          <div className="overflow-x-auto rounded-2xl border border-border bg-background">
            <table className="w-full text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  {st.table.headers.map((h, hIdx) => (
                    <th
                      key={hIdx}
                      className={`px-3.5 py-3 font-black text-foreground whitespace-nowrap ${
                        st.table?.ltrColumns?.includes(hIdx) ? "text-left" : "text-right"
                      }`}
                    >
                      <BidiStatement text={h} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {st.table.rows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className={rIdx % 2 === 1 ? "bg-muted/20" : "bg-card"}
                  >
                    {row.map((cell, cIdx) => {
                      const isLtr =
                        st.table?.ltrColumns?.includes(cIdx) || isPrimarilyEnglish(cell);
                      return (
                        <td
                          key={cIdx}
                          dir={isLtr ? "ltr" : "rtl"}
                          className={`px-3.5 py-3 leading-6 align-top ${
                            isLtr
                              ? "text-left font-sans font-bold text-foreground"
                              : "text-right font-medium text-foreground/90"
                          }`}
                        >
                          <BidiStatement text={cell} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Highlight Callout */}
        {st.callout && (() => {
          const cs = getCalloutStyle(st.callout.tone);
          const CalloutIcon = cs.Icon;
          return (
            <div className={`rounded-2xl border p-4 sm:p-5 space-y-2 ${cs.box}`}>
              <div className={`flex items-center gap-2 text-xs sm:text-sm font-black ${cs.title}`}>
                <CalloutIcon className="h-4 w-4 shrink-0" />
                <span>{st.callout.title}</span>
              </div>
              <p className="text-xs sm:text-sm font-semibold leading-7 text-foreground/90 text-right">
                <BidiStatement text={st.callout.body} />
              </p>
            </div>
          );
        })()}

        {/* Quick Check */}
        {st.quickCheck && renderQuickCheck(st.id, st.quickCheck)}
      </section>
    );
  };

  const renderExamStep = () => (
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-black text-primary">
            <KeyRound className="h-4 w-4" />
            <span>المراجعة السريعة قبل الحل</span>
          </span>
          <h2 className="text-lg sm:text-xl font-black text-foreground">
            جدول شفرة الامتحان + الفخاخ المتكررة
          </h2>
        </div>
        {glossaryStepIndex >= 0 && (
          <Button
            type="button"
            size="sm"
            onClick={() => goStep(glossaryStepIndex)}
            className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
          >
            <BookMarked className="h-3.5 w-3.5" />
            {isLanguages ? "افتح قاموس كتابة الإجابات" : "افتح قاموس الصياغة"}
          </Button>
        )}
      </div>

      {guide.cheatSheet && guide.cheatSheet.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-border bg-background">
          <table className="w-full text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="px-4 py-3 text-right font-black">أول ما تشوف ده في السؤال...</th>
                <th className={`px-4 py-3 font-black ${isLanguages ? "text-left" : "text-right"}`}>
                  الإجابة الصح على طول
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {guide.cheatSheet.map((row, idx) => {
                const cueEng = isPrimarilyEnglish(row.cue);
                const ansEng = isLanguages || isPrimarilyEnglish(row.answer);
                return (
                  <tr key={idx} className={idx % 2 === 1 ? "bg-muted/20" : "bg-card"}>
                    <td
                      dir={cueEng ? "ltr" : "rtl"}
                      className={`px-4 py-3 leading-6 font-medium text-foreground/90 ${
                        cueEng ? "text-left font-sans" : "text-right"
                      }`}
                    >
                      <BidiStatement text={row.cue} />
                    </td>
                    <td
                      dir={ansEng ? "ltr" : "rtl"}
                      className={`px-4 py-3 font-black text-primary ${
                        ansEng ? "text-left font-sans" : "text-right"
                      }`}
                    >
                      <BidiStatement text={row.answer} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {guide.examTraps && guide.examTraps.length > 0 && (
        <div className="space-y-3">
          <h3 className="inline-flex items-center gap-2 text-sm font-black text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-4 w-4" />
            <span>فخاخ بتوقع الطلاب في الامتحان — خلي بالك منها:</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {guide.examTraps.map((trap, idx) => {
              const titleEng = isPrimarilyEnglish(trap.title);
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-amber-500/30 border-r-4 border-r-amber-500 bg-amber-500/[0.06] p-4 space-y-1.5"
                >
                  <div
                    dir={titleEng ? "ltr" : "rtl"}
                    className={`text-xs sm:text-sm font-black text-foreground ${
                      titleEng ? "text-left font-sans" : "text-right"
                    }`}
                  >
                    <BidiStatement text={trap.title} />
                  </div>
                  <p className="text-xs text-muted-foreground leading-6 font-semibold text-right">
                    <BidiStatement text={trap.detail} />
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );

  const renderGlossaryStep = () => {
    const g = guide.glossary;
    if (!g) return null;
    const q = glossaryQuery.trim().toLowerCase();

    const availableTabs: Array<{ id: "terms" | "verbs" | "templates"; label: string; count: number }> = [];
    if (g.terms?.length) availableTabs.push({ id: "terms", label: "المصطلحات الأساسية", count: g.terms.length });
    if (g.verbs?.length) availableTabs.push({ id: "verbs", label: "أفعال كتابة المقالي", count: g.verbs.length });
    if (g.templates?.length) availableTabs.push({ id: "templates", label: "جمل جاهزة للإجابة", count: g.templates.length });

    const activeTab = availableTabs.some((t) => t.id === glossaryTab)
      ? glossaryTab
      : availableTabs[0]?.id || "terms";

    const filteredTerms = (activeTab === "verbs" ? g.verbs || [] : g.terms || []).filter(
      (item) =>
        !q ||
        item.term.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q) ||
        (item.tip || "").toLowerCase().includes(q) ||
        (item.example || "").toLowerCase().includes(q),
    );

    const filteredTemplates = (g.templates || []).filter(
      (item) =>
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.text.toLowerCase().includes(q),
    );

    return (
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-5 shadow-xs">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-black text-primary">
            <BookMarked className="h-4 w-4" />
            <span>مساعد كتابة الإجابات المقالية</span>
          </span>
          <h2 className="text-lg sm:text-xl font-black text-foreground">
            {isLanguages ? "قاموس الكلمات والجمل الجاهزة للدرس" : "قاموس الصياغة والجمل النموذجية للدرس"}
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            استخدم الكلمات والجمل دي لما تحب تكتب إجابة مقالية منظمة وتاخد الدرجة النهائية.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap rounded-xl border border-border bg-muted/30 p-1 gap-1">
            {availableTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setGlossaryTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === t.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label} ({t.count})
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={glossaryQuery}
              onChange={(e) => setGlossaryQuery(e.target.value)}
              placeholder="ابحث بالعربي أو بالإنجليزي..."
              className="w-full h-9 pr-9 pl-3 rounded-xl border border-border bg-background text-xs font-semibold focus:outline-none focus:border-primary"
            />
          </div>
        </div>

        {activeTab === "templates" ? (
          <div className="space-y-3.5">
            {filteredTemplates.map((tpl, idx) => {
              const key = `tpl-${idx}`;
              const isEng = tpl.isEnglish ?? isLanguages;
              return (
                <div
                  key={idx}
                  className="rounded-2xl border border-border bg-muted/20 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-black text-primary">
                      <BidiStatement text={tpl.title} />
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(key, tpl.text)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-card text-[11px] font-bold hover:border-primary cursor-pointer"
                    >
                      {copiedKey === key ? (
                        <Check className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedKey === key ? "تم النسخ" : "نسخ الجملة"}</span>
                    </button>
                  </div>
                  <div
                    dir={isEng ? "ltr" : "rtl"}
                    className={`rounded-xl border border-border bg-card p-3.5 text-xs sm:text-sm font-semibold leading-relaxed ${
                      isEng
                        ? "border-l-4 border-l-primary text-left font-sans"
                        : "border-r-4 border-r-primary text-right"
                    }`}
                  >
                    <BidiStatement text={tpl.text} />
                  </div>
                </div>
              );
            })}
          </div>
        ) : filteredTerms.length === 0 ? (
          <div className="py-8 text-center text-xs font-bold text-muted-foreground">
            لا توجد نتائج مطابقة للبحث.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">
            {filteredTerms.map((item, idx) => {
              const key = `${activeTab}-${idx}`;
              const termEng = isLanguages || isPrimarilyEnglish(item.term);
              const exEng = item.example ? isPrimarilyEnglish(item.example) : isLanguages;
              return (
                <div
                  key={idx}
                  className="rounded-2xl border border-border bg-background p-4 space-y-2.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      dir={termEng ? "ltr" : "rtl"}
                      className={`text-sm font-black text-primary ${
                        termEng ? "text-left font-sans" : "text-right"
                      }`}
                    >
                      {item.term}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(key, item.term)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-card text-[11px] font-bold hover:border-primary cursor-pointer shrink-0"
                    >
                      {copiedKey === key ? (
                        <Check className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedKey === key ? "تم" : "نسخ"}</span>
                    </button>
                  </div>
                  <div className="text-xs font-extrabold text-foreground text-right">{item.meaning}</div>
                  {item.tip && (
                    <div className="text-xs text-muted-foreground leading-5 text-right">{item.tip}</div>
                  )}
                  {item.example && (
                    <div
                      dir={exEng ? "ltr" : "rtl"}
                      className={`rounded-xl border border-border/80 bg-muted/30 p-2.5 text-xs leading-5 font-medium ${
                        exEng ? "text-left font-sans" : "text-right"
                      }`}
                    >
                      <BidiStatement text={item.example} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5 text-right" dir="rtl">
      {/* Executive Compact Lesson Guide Header */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-primary text-primary-foreground">
                <BookOpen className="h-3.5 w-3.5" />
                افهم الدرس قبل ما تذاكر
              </span>
              {guide.readingMinutes && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border border-border bg-muted/40 text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" />
                  {guide.readingMinutes} دقائق
                </span>
              )}
            </div>

            {glossaryStepIndex >= 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => goStep(glossaryStepIndex)}
                className="h-8 rounded-xl text-xs font-black border-primary/40 text-primary hover:bg-primary hover:text-primary-foreground gap-1.5 cursor-pointer"
              >
                <BookMarked className="h-3.5 w-3.5" />
                {isLanguages ? "قاموس كتابة الإجابات" : "قاموس الصياغة"}
              </Button>
            )}
          </div>

          <div className="space-y-1.5">
            <h1 className="text-lg sm:text-xl font-black text-foreground text-right leading-snug">
              <BidiStatement text={guide.lessonTitle} />
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed font-medium text-right">
              <BidiStatement text={guide.lessonSubtitle} />
            </p>
          </div>

          {/* Slim Progress Track */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-muted-foreground">تقدمك في المحطات</span>
              <span className="font-black text-primary">
                المحطة {safeIdx + 1} من {steps.length}
                {totalQuizzes > 0 ? ` • ${correctQuizzes}/${totalQuizzes} فهم` : ""}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-300 rounded-full"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Clean Numbered Stepper Strip */}
        <nav className="border-t border-border bg-muted/25 px-3 sm:px-5 py-2.5 flex items-center gap-2 overflow-x-auto whitespace-nowrap">
          {steps.map((st, idx) => {
            const active = idx === safeIdx;
            const visited = idx < safeIdx;
            return (
              <button
                key={st.key}
                type="button"
                onClick={() => goStep(idx)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                  active
                    ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                    : visited
                      ? "bg-card text-foreground border-primary/35 hover:border-primary/60"
                      : "bg-card text-muted-foreground border-border hover:border-primary/40 hover:text-foreground"
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-black ${
                    active
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : visited
                        ? "bg-primary/15 text-primary"
                        : "bg-muted text-muted-foreground"
                  }`}
                >
                  {st.num}
                </span>
                <span>{st.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Active Step Body */}
      {currentStep?.station && renderStationBody(currentStep.station)}
      {currentStep?.extra === "exam" && renderExamStep()}
      {currentStep?.extra === "glossary" && renderGlossaryStep()}

      {/* Bottom Stepper Controls + Next Study Stage Links */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={safeIdx === 0}
          onClick={() => goStep(safeIdx - 1)}
          className="h-10 rounded-xl text-xs sm:text-sm font-bold gap-1.5 cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" />
          المحطة السابقة
        </Button>

        {safeIdx < steps.length - 1 ? (
          <Button
            type="button"
            size="sm"
            onClick={() => goStep(safeIdx + 1)}
            className="h-10 rounded-xl text-xs sm:text-sm font-bold gap-1.5 cursor-pointer"
          >
            المحطة التالية
            <ChevronLeft className="h-4 w-4" />
          </Button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {onNavigateTab && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onNavigateTab("definitions")}
                  className="h-10 rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5 text-primary" />
                  التعريفات
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onNavigateTab("mindmap")}
                  className="h-10 rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <MapIcon className="h-3.5 w-3.5 text-teal-500" />
                  الخريطة الذهنية
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onNavigateTab("assessments")}
                  className="h-10 rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  حل التقييمات الآن
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
