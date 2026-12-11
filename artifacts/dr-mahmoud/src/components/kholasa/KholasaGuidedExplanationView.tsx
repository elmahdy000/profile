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
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { BidiStatement } from "./BidiStatement";
import type { GuidedLessonExplanation, GuidedQuickCheck, GuidedStation } from "./types";

interface KholasaGuidedExplanationViewProps {
  guide: GuidedLessonExplanation;
  onNavigateTab?: (tab: string) => void;
}

type ExtraStepType = "exam" | "glossary";

interface NavStep {
  key: string;
  label: string;
  station?: GuidedStation;
  extra?: ExtraStepType;
}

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
      label: `${String(idx + 1).padStart(2, "0")}. ${st.tabLabel}`,
      station: st,
    }));
    if ((guide.cheatSheet && guide.cheatSheet.length > 0) || (guide.examTraps && guide.examTraps.length > 0)) {
      list.push({
        key: "__exam__",
        label: `${String(list.length + 1).padStart(2, "0")}. شفرة الامتحان والفخاخ`,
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
        label: `${String(list.length + 1).padStart(2, "0")}. ${isLanguages ? "قاموس كتابة الإجابات" : "قاموس الصياغة والكتابة"}`,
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
      <div className="rounded-2xl border border-border bg-muted/25 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-black text-primary">
            <HelpCircle className="h-4 w-4 shrink-0" />
            <span>اختبر فهمك قبل ما تنقل للمحطة الجاية</span>
          </span>
          {answered && (
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                isCorrect
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
              }`}
            >
              {isCorrect ? "إجابة صحيحة" : "راجع الإجابة"}
            </span>
          )}
        </div>

        <div
          dir={isEng ? "ltr" : "rtl"}
          className={`text-sm font-extrabold leading-relaxed text-foreground ${
            isEng ? "text-left font-sans" : "text-right"
          }`}
        >
          <BidiStatement text={qc.question} />
        </div>

        {qc.hint && (
          <p className="text-xs font-semibold text-muted-foreground leading-relaxed" dir="rtl">
            <BidiStatement text={qc.hint} />
          </p>
        )}

        <div className="space-y-2">
          {qc.options.map((opt, idx) => {
            const selected = answered && idx === picked;
            let stateCls = "border-border bg-card hover:border-primary/50";
            if (selected) {
              stateCls = opt.correct
                ? "border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/30"
                : "border-rose-500 bg-rose-500/10 ring-1 ring-rose-500/30";
            }
            return (
              <button
                key={idx}
                type="button"
                dir={isEng ? "ltr" : "rtl"}
                onClick={() => setQuizAnswers((prev) => ({ ...prev, [stationId]: idx }))}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-between gap-2 ${
                  isEng ? "text-left font-sans" : "text-right"
                } ${stateCls}`}
              >
                <span className="min-w-0 flex-1">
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
            className={`rounded-xl border p-3.5 text-xs sm:text-sm font-semibold leading-relaxed ${
              isCorrect
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200"
                : "border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200"
            }`}
          >
            <BidiStatement text={isCorrect ? qc.feedbackOk : qc.feedbackNo} />
          </div>
        )}
      </div>
    );
  };

  const renderStationBody = (st: GuidedStation) => {
    const toneCardCls = (tone?: string) => {
      switch (tone) {
        case "primary":
          return "border-primary/30 bg-primary/[0.05]";
        case "success":
          return "border-emerald-500/30 bg-emerald-500/[0.06]";
        case "warning":
          return "border-amber-500/35 bg-amber-500/[0.06]";
        case "error":
          return "border-rose-500/30 bg-rose-500/[0.06]";
        default:
          return "border-border bg-muted/20";
      }
    };

    const calloutToneCls = (tone?: string) => {
      switch (tone) {
        case "warning":
          return "border-amber-500/35 bg-amber-500/10 text-amber-950 dark:text-amber-100";
        case "success":
          return "border-emerald-500/35 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100";
        default:
          return "border-primary/35 bg-primary/[0.07] text-foreground";
      }
    };

    return (
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-6 shadow-xs">
        {/* Top Split Header (Text + Optional Illustration) */}
        <div
          className={
            st.imageUrl
              ? "grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
              : "space-y-3"
          }
        >
          <div className={st.imageUrl ? "lg:col-span-7 space-y-3" : "space-y-3"}>
            <span className="inline-block text-xs font-black text-primary">
              {st.badge}
            </span>
            <h2
              dir={st.titleIsEnglish ? "ltr" : "rtl"}
              className={`text-lg sm:text-xl font-black text-foreground leading-snug ${
                st.titleIsEnglish ? "text-left font-sans" : "text-right"
              }`}
            >
              <BidiStatement text={st.title} />
            </h2>
            {st.intro && (
              <p className="text-sm text-foreground/90 leading-8 font-medium">
                <BidiStatement text={st.intro} />
              </p>
            )}
            {st.textbookQuote && (
              <div
                dir={st.textbookQuote.dir || (isLanguages ? "ltr" : "rtl")}
                className={`rounded-xl border border-border bg-muted/30 p-3.5 text-xs sm:text-sm leading-relaxed font-semibold ${
                  (st.textbookQuote.dir || (isLanguages ? "ltr" : "rtl")) === "ltr"
                    ? "border-l-4 border-l-primary text-left font-sans"
                    : "border-r-4 border-r-primary text-right"
                }`}
              >
                {st.textbookQuote.label && (
                  <strong className="block text-[11px] font-black text-primary mb-1">
                    {st.textbookQuote.label}
                  </strong>
                )}
                <BidiStatement text={st.textbookQuote.text} />
              </div>
            )}
            {st.colloquialNote && (
              <p className="text-xs sm:text-sm text-muted-foreground leading-7 font-semibold">
                <BidiStatement text={st.colloquialNote} />
              </p>
            )}
          </div>

          {st.imageUrl && (
            <div className="lg:col-span-5">
              <figure className="rounded-2xl border border-border bg-muted/20 overflow-hidden">
                <img
                  src={st.imageUrl}
                  alt={st.imageCaption || st.title}
                  loading="lazy"
                  className="w-full aspect-video object-cover block"
                />
                {st.imageCaption && (
                  <figcaption className="px-3 py-2 text-[11px] font-bold text-muted-foreground border-t border-border text-center">
                    {st.imageCaption}
                  </figcaption>
                )}
              </figure>
            </div>
          )}
        </div>

        {/* Structured Cards */}
        {st.cards && st.cards.length > 0 && (
          <div
            className={`grid grid-cols-1 ${
              st.cards.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"
            } gap-4`}
          >
            {st.cards.map((card, cIdx) => (
              <div
                key={cIdx}
                className={`rounded-2xl border p-4 sm:p-5 space-y-3 flex flex-col justify-between ${toneCardCls(
                  card.tone,
                )}`}
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-foreground">
                      <BidiStatement text={card.title} />
                    </h3>
                    {card.badge && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border border-border bg-card text-primary">
                        {card.badge}
                      </span>
                    )}
                  </div>

                  {card.textbook && (
                    <div
                      dir={isLanguages ? "ltr" : "rtl"}
                      className={`rounded-xl border border-border bg-card p-3 text-xs leading-6 font-semibold text-foreground/90 ${
                        isLanguages ? "text-left font-sans border-l-4 border-l-primary" : "text-right border-r-4 border-r-primary"
                      }`}
                    >
                      <BidiStatement text={card.textbook} />
                    </div>
                  )}

                  <p className="text-xs sm:text-sm leading-7 text-foreground/90 font-medium">
                    <BidiStatement text={card.body} />
                  </p>
                </div>

                {card.points && card.points.length > 0 && (
                  <ul className="space-y-1.5 pt-2.5 border-t border-border/70 text-xs leading-6">
                    {card.points.map((pt, pIdx) => (
                      <li key={pIdx} className="flex items-start gap-2">
                        <span className="mt-2 h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                        <span className="min-w-0 flex-1 text-foreground/90 font-semibold">
                          <BidiStatement text={pt} />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Comparison Table */}
        {st.table && st.table.rows.length > 0 && (
          <div className="overflow-x-auto rounded-2xl border border-border bg-muted/15">
            <table className="w-full text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  {st.table.headers.map((h, hIdx) => (
                    <th
                      key={hIdx}
                      className={`p-3 font-black text-foreground ${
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
                  <tr key={rIdx} className="hover:bg-muted/20 transition-colors">
                    {row.map((cell, cIdx) => {
                      const isLtr = st.table?.ltrColumns?.includes(cIdx);
                      return (
                        <td
                          key={cIdx}
                          dir={isLtr ? "ltr" : "rtl"}
                          className={`p-3 leading-6 font-medium text-foreground/90 align-top ${
                            isLtr ? "text-left font-sans font-bold" : "text-right"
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
        {st.callout && (
          <div
            className={`rounded-2xl border p-4 space-y-1.5 text-xs sm:text-sm leading-7 ${calloutToneCls(
              st.callout.tone,
            )}`}
          >
            <div className="font-black">{st.callout.title}</div>
            <p className="font-semibold">
              <BidiStatement text={st.callout.body} />
            </p>
          </div>
        )}

        {/* Quick Check */}
        {st.quickCheck && renderQuickCheck(st.id, st.quickCheck)}
      </section>
    );
  };

  const renderExamStep = () => (
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-6 shadow-xs">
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
        <div className="overflow-x-auto rounded-2xl border border-border bg-muted/15">
          <table className="w-full text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="p-3 text-right font-black">أول ما تشوف ده في السؤال...</th>
                <th className={`p-3 font-black ${isLanguages ? "text-left" : "text-right"}`}>
                  الإجابة الصح على طول
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {guide.cheatSheet.map((row, idx) => (
                <tr key={idx}>
                  <td className="p-3 leading-6 font-medium text-foreground/90">
                    <BidiStatement text={row.cue} />
                  </td>
                  <td
                    dir={isLanguages ? "ltr" : "rtl"}
                    className={`p-3 font-black text-primary ${
                      isLanguages ? "text-left font-sans" : "text-right"
                    }`}
                  >
                    <BidiStatement text={row.answer} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {guide.examTraps && guide.examTraps.length > 0 && (
        <div className="space-y-3">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-black text-amber-600 dark:text-amber-400">
            <AlertTriangle className="h-4 w-4" />
            <span>فخاخ بتوقع الطلاب في الامتحان — خلي بالك منها:</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {guide.examTraps.map((trap, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4 space-y-1.5"
              >
                <div className="text-xs sm:text-sm font-black text-foreground">
                  <BidiStatement text={trap.title} />
                </div>
                <p className="text-xs text-muted-foreground leading-6 font-semibold">
                  <BidiStatement text={trap.detail} />
                </p>
              </div>
            ))}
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
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5 shadow-xs">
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
          <div className="space-y-3">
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredTerms.map((item, idx) => {
              const key = `${activeTab}-${idx}`;
              return (
                <div
                  key={idx}
                  className="rounded-2xl border border-border bg-muted/20 p-4 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        dir={isLanguages ? "ltr" : "rtl"}
                        className={`text-sm font-black text-primary ${
                          isLanguages ? "text-left font-sans" : "text-right"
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
                    <div className="text-xs font-extrabold text-foreground">{item.meaning}</div>
                    {item.tip && (
                      <div className="text-xs text-muted-foreground leading-5">{item.tip}</div>
                    )}
                  </div>
                  {item.example && (
                    <div
                      dir={isLanguages ? "ltr" : "rtl"}
                      className={`rounded-xl border border-border bg-card p-2.5 text-xs leading-5 font-medium ${
                        isLanguages ? "text-left font-sans" : "text-right"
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
    <div className="space-y-5 text-right" dir="rtl">
      {/* Top Interactive Lesson Guide Header */}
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

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-8 space-y-1">
              <h1
                dir={isLanguages ? "ltr" : "rtl"}
                className={`text-lg sm:text-2xl font-black text-foreground ${
                  isLanguages ? "text-left font-sans" : "text-right"
                }`}
              >
                {guide.lessonTitle}
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed font-medium">
                <BidiStatement text={guide.lessonSubtitle} />
              </p>
            </div>

            <div className="lg:col-span-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-muted-foreground">تقدمك في الدرس</span>
                <span className="font-black text-primary">
                  المحطة {safeIdx + 1} من {steps.length}
                  {totalQuizzes > 0 ? ` • ${correctQuizzes}/${totalQuizzes} فهم` : ""}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-muted overflow-hidden border border-border/60">
                <div
                  className="h-full bg-primary transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Stepper Navigation Strip */}
        <nav className="border-t border-border bg-muted/25 px-3 sm:px-5 py-2.5 flex items-center gap-2 overflow-x-auto whitespace-nowrap">
          {steps.map((st, idx) => {
            const active = idx === safeIdx;
            return (
              <button
                key={st.key}
                type="button"
                onClick={() => goStep(idx)}
                className={`px-3 py-2 rounded-xl border text-xs font-extrabold transition-colors cursor-pointer ${
                  active
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card text-muted-foreground border-border hover:border-primary/40 hover:text-foreground"
                }`}
              >
                {st.label}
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
