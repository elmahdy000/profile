import { useState } from "react";
import {
  ChevronDown,
  ClipboardCheck,
  ListChecks,
  Scale,
  ShieldCheck,
  Trophy,
  UserCheck,
} from "lucide-react";
import type { PublicTournamentInfo } from "./types";

interface TournamentRulesProps {
  tournament: PublicTournamentInfo;
}

export function TournamentRules({ tournament }: TournamentRulesProps) {
  const [openKey, setOpenKey] = useState<string>("eligibility");

  const groups = [
    {
      key: "eligibility",
      title: "شروط المشاركة",
      icon: UserCheck,
      items: [
        tournament.allowExternalGuests
          ? "البطولة متاحة لطلاب المنصة وللطلاب المشاركين من خارج المنصة عبر التسجيل برقم الموبايل."
          : "البطولة مخصصة لطلاب المنصة المشتركين فقط.",
        "اكتب اسمك الحقيقي (ثنائي أو ثلاثي) ليظهر بشكل رسمي في لوحة الشرف وشهادة التتويج.",
      ],
    },
    {
      key: "auth",
      title: "التسجيل والدخول",
      icon: ClipboardCheck,
      items: [
        "سجّل برقم موبايلك المصري الصحيح، ويُمنع تكرار الرقم أو إنشاء أكثر من حساب.",
        "احتفظ برمز الأمان الشخصي (4 أرقام PIN) للدخول مرة أخرى من أي جهاز إذا انقطع الاتصال.",
        "إذا كنت طالباً مشتركاً في المنصة، ادخل بحساب المنصة مباشرة دون إنشاء حساب ضيف.",
      ],
    },
    {
      key: "questions",
      title: "نظام الأسئلة",
      icon: ListChecks,
      items: [
        `تتكون كل جولة من ${tournament.questionsPerRound} سؤالًا بواقع ${tournament.perQuestionSec} ثانية لكل سؤال.`,
        "تُحسب النتيجة بناءً على الإجابات الصحيحة وسرعة الاستجابة وفق نظام البطولة.",
      ],
    },
    {
      key: "finals",
      title: "التأهل والنهائيات",
      icon: Trophy,
      items: [
        `يتأهل أفضل ${tournament.bracketSize} طالبًا من التصفيات إلى شجرة الأدوار الإقصائية المباشرة.`,
        "احرص على الدخول في الموعد المحدد لكل جولة؛ التغيب عن المواجهة يمنح الفوز للمنافس.",
      ],
    },
    {
      key: "fairplay",
      title: "قواعد اللعب النظيف",
      icon: Scale,
      items: [
        "المنافسة فردية بالكامل؛ أي محاولة غش أو استخدام حسابات متعددة تؤدي للاستبعاد الفوري.",
        "تُحفظ الإجابات تلقائياً على السيرفر مع كل سؤال لضمان العدالة بين جميع الطلاب.",
      ],
    },
  ];

  return (
    <section
      aria-label="تعليمات وقواعد البطولة"
      className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111D35] p-5 sm:p-6 space-y-4"
    >
      <div className="flex items-center gap-2.5">
        <span className="h-8 w-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-[#FFB800] grid place-items-center shrink-0">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        </span>
        <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
          تعليمات وقواعد البطولة
        </h2>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border-t border-slate-100 dark:border-white/[0.06]">
        {groups.map((group) => {
          const Icon = group.icon;
          const isOpen = openKey === group.key;
          const panelId = `rules-panel-${group.key}`;
          return (
            <div key={group.key} className="py-1">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenKey(isOpen ? "" : group.key)}
                className="w-full min-h-[48px] py-2.5 flex items-center justify-between gap-3 text-right cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded-lg"
              >
                <span className="flex items-center gap-2.5 text-sm sm:text-base font-semibold text-slate-800 dark:text-[#F8FAFC]">
                  <Icon className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
                  {group.title}
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-slate-400 transition-transform duration-200 shrink-0 ${
                    isOpen ? "rotate-180 text-[#2563EB] dark:text-[#60A5FA]" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {isOpen && (
                <ol id={panelId} className="pb-3 pr-6 space-y-2 text-xs sm:text-sm text-slate-600 dark:text-[#B4C2D9] leading-relaxed">
                  {group.items.map((text, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="font-bold text-[#2563EB] dark:text-[#60A5FA] tabular-nums shrink-0">
                        {idx + 1}.
                      </span>
                      <span>{text}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
