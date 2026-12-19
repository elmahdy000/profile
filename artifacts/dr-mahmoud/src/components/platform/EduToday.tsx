import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronDown,
  Languages,
  RotateCcw,
  Search,
  Zap,
} from "lucide-react";
import { studentApi } from "../kholasa/kholasa-api";

type Recall = {
  term: string;
  meaning: string;
  translation: string;
  lesson: string;
  unit: string;
  focused: boolean;
};
type Action = "coach" | "quiz" | "search" | "compare" | "essay" | "next";
type Props = {
  name: string;
  track?: "ar" | "en";
  today: number;
  streak: number;
  next?: string;
  launch: (a: Action) => void;
};
export function EduToday({ name, track, today, streak, next, launch }: Props) {
  const [response, set] = useState<{
    card: Recall | null;
    track: "en" | "ar";
  }>();
  const [show, reveal] = useState(false);
  const [error, say] = useState("");
  const [retry, load] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    say("");
    studentApi<{ card: Recall | null; track: "en" | "ar" }>(
      "/api/learning/edu/recall",
      { signal: controller.signal },
    )
      .then((r) => {
        if (!controller.signal.aborted) set(r);
      })
      .catch((e) => {
        if (!controller.signal.aborted) say(e.message);
      });
    return () => controller.abort();
  }, [retry]);
  const en = (response?.track ?? track) === "en",
    card = response?.card;
  const actions = [
    ["quiz", Zap, "سؤال سريع"],
    ["search", Search, "اسأل إيدو"],
    ["compare", Languages, "قارن"],
    ["essay", Brain, "سمّع وصحّح"],
  ] as const;
  return (
    <section
      dir="rtl"
      aria-label="إيدو معاك النهارده"
      className="relative mb-4 overflow-hidden rounded-3xl bg-gradient-to-bl from-[#152553] via-[#193779] to-[#096269] p-4 text-white shadow-sm sm:p-5 print:hidden"
    >
      <div className="flex items-center gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => launch("coach")}
          aria-label="افتح إيدو"
          className="flex items-center gap-3 text-start"
        >
          <svg width="52" height="54" viewBox="0 0 60 60" aria-hidden="true">
            <path d="M30 16V6" stroke="#79efe0" strokeWidth="3" />
            <circle cx="30" cy="6" r="4" fill="#fdce6d" />
            <rect x="1" y="26" width="58" height="15" rx="6" fill="#6be8df" />
            <rect x="6" y="13" width="48" height="41" rx="17" fill="#e9f6ff" />
            <rect x="11" y="19" width="38" height="27" rx="12" fill="#10244d" />
            <path
              d="M22 28v5m16-5v5"
              stroke="#82ffef"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M26 38Q30 42 34 38"
              stroke="white"
              strokeWidth="2"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
          <span>
            <b className="block text-base">إيدو معاك يا {name}</b>
            <span className="text-xs text-cyan-100">
              {track || response
                ? en
                  ? "لغات • المصطلح بالإنجليزي والشرح بالعربي"
                  : "عربي • افتكر التعريف بطريقتك"
                : "رفيق مذاكرتك"}
            </span>
          </span>
        </button>
        {track && (
          <span className="ms-auto text-xs font-bold text-cyan-50">
            {today > 0
              ? `حلّيت ${today} النهارده`
              : "لسه ما حلتش النهارده — ابدأ بسؤال سريع"}
            {streak > 0 &&
              " • " +
                (streak === 1
                  ? "أول يوم في السلسلة"
                  : streak === 2
                    ? "يومين ورا بعض"
                    : streak + " " + (streak <= 10 ? "أيام" : "يوم") + " ورا بعض")}
          </span>
        )}
      </div>
      <div className="mt-3 grid items-stretch gap-3 md:grid-cols-[1.2fr_1fr]">
        <div className="rounded-2xl bg-white/10 p-3 border border-white/15">
          {card ? (
            <>
              <div className="flex items-center gap-2 text-xs text-cyan-100">
                <BookOpen size={15} />
                {card.focused
                  ? "بطاقة اليوم من درس محتاج مراجعة"
                  : "بطاقة اليوم"}{" "}
                • {card.lesson}
              </div>
              <p className="mt-2 text-xs">تقدر تعرّف المصطلح من غير ما تبص؟</p>
              <h3 className="my-1 text-lg font-bold break-words" dir="auto">
                {card.term}
              </h3>
              {show && (
                <div
                  className="space-y-1 text-sm leading-6 my-2"
                  aria-live="polite"
                >
                  <p dir="auto">{card.meaning}</p>
                  {card.translation && card.translation !== card.meaning && (
                    <p dir="auto" className="text-cyan-100">
                      {card.translation}
                    </p>
                  )}
                </div>
              )}
              <button
                type="button"
                aria-expanded={show}
                onClick={() => reveal(!show)}
                className="inline-flex gap-2 items-center text-xs font-bold py-2 text-amber-200"
              >
                {show ? <RotateCcw size={15} /> : <ChevronDown size={15} />}
                {show ? "جرّب تفتكر تاني" : "اكشف الإجابة"}
              </button>
            </>
          ) : error ? (
            <button
              type="button"
              onClick={() => load(retry + 1)}
              className="text-start text-xs"
            >
              {error} • إعادة المحاولة
            </button>
          ) : (
            <p className="text-sm">
              {response
                ? "اختار سؤال سريع أو ابحث عن مصطلح من درسك."
                : "بجهّز بطاقة اليوم…"}
            </p>
          )}
        </div>
        <div className="flex flex-col justify-center gap-2">
          <button
            type="button"
            onClick={() => launch(next ? "next" : "coach")}
            className="flex items-center gap-2 rounded-xl bg-[#a5f4de] text-[#113a46] px-3 py-3 text-start text-sm font-black"
          >
            <CheckCircle2 size={17} />
            {next || "افتح خطة مذاكرتك"}
            <ArrowLeft className="ms-auto" size={16} />
          </button>
          <div className="grid grid-cols-2 gap-2">
            {actions.map(([key, Icon, label]) => (
              <button
                type="button"
                key={key}
                onClick={() => launch(key)}
                className="flex gap-2 items-center justify-center rounded-xl border border-white/20 hover:bg-white/15 py-2.5 text-xs font-bold"
              >
                <Icon size={15} />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
