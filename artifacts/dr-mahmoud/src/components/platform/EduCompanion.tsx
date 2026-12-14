import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Sparkles, X } from "lucide-react";

interface EduCompanionProps {
  studentName: string;
  activeTab: string;
  unresolvedMistakesCount: number;
  isHidden?: boolean;
  onNavigateTab: (tab: string) => void;
}

interface EduTipConfig {
  mood: string;
  message: string;
  actionLabel?: string;
  actionTab?: string;
  smilePath: string;
}

const EDU_MINIMIZED_KEY = "drelmahdy_edu_minimized_v1";
const EDU_SEEN_TABS_KEY = "drelmahdy_edu_seen_tabs_v1";

function readSeenTabs(): Set<string> {
  try {
    const raw = window.localStorage.getItem(EDU_SEEN_TABS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveSeenTab(tab: string) {
  try {
    const next = readSeenTabs();
    next.add(tab);
    window.localStorage.setItem(EDU_SEEN_TABS_KEY, JSON.stringify(Array.from(next)));
  } catch {
    // ignore storage errors
  }
}

function getFirstName(fullName: string): string {
  const clean = String(fullName || "").trim();
  if (!clean) return "يا بطل";
  const first = clean.split(/\s+/)[0];
  return first || "يا بطل";
}

export function EduCompanion({
  studentName,
  activeTab,
  unresolvedMistakesCount,
  isHidden = false,
  onNavigateTab,
}: EduCompanionProps) {
  const [busyInActivity, setBusyInActivity] = useState(false);
  const [userMuted, setUserMuted] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(EDU_MINIMIZED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [bubbleOpen, setBubbleOpen] = useState<boolean>(() => {
    try {
      if (window.localStorage.getItem(EDU_MINIMIZED_KEY) === "1") return false;
      return !readSeenTabs().has(activeTab);
    } catch {
      return false;
    }
  });

  // Auto-hide smoothly whenever student enters an active exam or live game
  useEffect(() => {
    const onBusy = (ev: Event) => {
      const detail = (ev as CustomEvent<{ busy?: boolean }>).detail;
      setBusyInActivity(Boolean(detail?.busy));
    };
    window.addEventListener("edu:busy", onBusy);
    return () => window.removeEventListener("edu:busy", onBusy);
  }, []);

  // Auto-show once per newly visited tab (unless user muted إيدو)
  useEffect(() => {
    if (userMuted) {
      setBubbleOpen(false);
      return;
    }
    const seen = readSeenTabs();
    if (!seen.has(activeTab)) {
      setBubbleOpen(true);
      saveSeenTab(activeTab);
    } else {
      setBubbleOpen(false);
    }
  }, [activeTab, userMuted]);

  const firstName = useMemo(() => getFirstName(studentName), [studentName]);

  const tip = useMemo<EduTipConfig>(() => {
    switch (activeTab) {
      case "dashboard":
        return {
          mood: "أهلاً بك",
          message:
            unresolvedMistakesCount > 0
              ? `أهلاً يا ${firstName}! أنا إيدو مرشدك هنا — تقدر تبدأ «التقييم الشامل» لخطة مذاكرة يوم بيوم، أو تقفّل الـ ${unresolvedMistakesCount} غلطات اللي في ركن غلطاتي.`
              : `أهلاً يا ${firstName}! أنا إيدو مرشدك في المنصة — جرّب «التقييم الشامل وخطة المذاكرة» عشان تعرف مستواك الحقيقي في الـ 4 وحدات!`,
          actionLabel: "افتح التقييم الشامل",
          actionTab: "diagnostic",
          smilePath: "M 43 49 Q 50 55 57 49",
        };
      case "diagnostic":
        return {
          mood: "بوصلة مستواك",
          message:
            "اختار التقييم الشامل (70 سؤال) أو تقييم وحدة واحدة — كل إجابة بتتحفظ أوتوماتيك عشان تقدر ترتاح وتكمل، وبعدها أجهزلك خطة مذاكرة يوم بيوم!",
          smilePath: "M 42 48 Q 50 55 58 48",
        };
      case "duels":
        return {
          mood: "وقت الحماس",
          message:
            "جاهز للتحدي؟ العب «تحدي النهارده» أو اعمل غرفة 1 ضد 1 مع صاحبك — وأول ما تبدأ الجولة أنا بختفي خالص عشان ما أشتّتكش!",
          actionLabel: "راجع غلطاتك",
          actionTab: unresolvedMistakesCount > 0 ? "mistakes" : undefined,
          smilePath: "M 41 48 Q 50 56 59 48",
        };
      case "kholasa":
        return {
          mood: "مذاكرة ذكية",
          message:
            "أسرع طريقة تذاكر بيها هنا: بص على الخريطة الذهنية 3 دقايق، وبعدها قلّب بطاقات المراجعة وحل أسئلة تقييمات الوزارة!",
          actionLabel: "جرّب ساحة الألعاب",
          actionTab: "duels",
          smilePath: "M 43 49 Q 50 54 57 49",
        };
      case "mistakes":
        return {
          mood: "تقفيل الأخطاء",
          message:
            unresolvedMistakesCount > 0
              ? `عندك ${unresolvedMistakesCount} ${unresolvedMistakesCount === 1 ? "غلطة" : "غلطات"} — كل سؤال تحله صح هنا بيتشال أوتوماتيك من قايمتك عشان متغلطش فيه في الامتحان!`
              : "عاش يا بطل! ركن غلطاتي فاضي تماماً — جرب تتحدى نفسك في التقييم الشامل أو ساحة الألعاب.",
          actionLabel: unresolvedMistakesCount === 0 ? "افتح ساحة الألعاب" : undefined,
          actionTab: unresolvedMistakesCount === 0 ? "duels" : undefined,
          smilePath: "M 43 49 Q 50 55 57 49",
        };
      case "lessons":
        return {
          mood: "شرح مركّز",
          message:
            "بعد ما تخلص الفيديو، ادخل على «الزتونة» راجع الخريطة الذهنية وبعدها جولة سريعة في الألعاب عشان المعلومة تثبت 100%.",
          actionLabel: "افتح الزتونة",
          actionTab: "kholasa",
          smilePath: "M 43 49 Q 50 54 57 49",
        };
      case "question-search":
        return {
          mood: "بحث سريع",
          message:
            "تقدر تكتب أي كلمة من السؤال أو تصوّره بالكاميرا وهجيبلك الإجابة الصح والشرح من بنك المنصة في ثوانٍ!",
          smilePath: "M 43 49 Q 50 54 57 49",
        };
      case "quizzes":
      case "homework":
      case "essay-exams":
      case "self-assessment":
        return {
          mood: "تركيز وهدوء",
          message:
            "اقرأ كل سؤال بهدوء — أي سؤال تغلط فيه بيتحفظ تلقائياً في «ركن غلطاتي» مع الشرح عشان تراجعه بسهولة بعدين.",
          actionLabel: "ركن غلطاتي",
          actionTab: "mistakes",
          smilePath: "M 43 49 Q 50 53 57 49",
        };
      default:
        return {
          mood: "مرشدك إيدو",
          message: `محتاج مساعدة يا ${firstName}؟ تقدر تبدأ «التقييم الشامل» عشان تعرف أضعف دروسك وتظبط خطة مذاكرتك!`,
          actionLabel: "التقييم الشامل",
          actionTab: "diagnostic",
          smilePath: "M 43 49 Q 50 54 57 49",
        };
    }
  }, [activeTab, firstName, unresolvedMistakesCount]);

  if (isHidden || busyInActivity) {
    return null;
  }

  const handleDismissBubble = () => {
    setBubbleOpen(false);
    saveSeenTab(activeTab);
  };

  const handleToggleMute = () => {
    const next = !userMuted;
    setUserMuted(next);
    if (next) setBubbleOpen(false);
    try {
      window.localStorage.setItem(EDU_MINIMIZED_KEY, next ? "1" : "0");
    } catch {
      // ignore
    }
  };

  const handleAvatarClick = () => {
    if (userMuted) {
      setUserMuted(false);
      try {
        window.localStorage.setItem(EDU_MINIMIZED_KEY, "0");
      } catch {
        // ignore
      }
      setBubbleOpen(true);
      return;
    }
    setBubbleOpen((v) => !v);
  };

  return (
    <div
      dir="rtl"
      className="fixed bottom-[76px] lg:bottom-5 left-3 lg:left-5 z-40 pointer-events-none flex items-end gap-2.5 max-w-[calc(100vw-24px)] print:hidden"
    >
      {/* Interactive Floating Avatar («إيدو») */}
      <motion.button
        type="button"
        onClick={handleAvatarClick}
        animate={{ y: [0, -5, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
        aria-label="إيدو — مرشدك الذكي في المنصة"
        title="إيدو — اضغط لإظهار أو إخفاء النصيحة"
        className="pointer-events-auto relative h-[64px] w-[58px] sm:h-[72px] sm:w-[66px] shrink-0 grid place-items-center cursor-pointer focus:outline-none group"
      >
        {/* Unread subtle dot when bubble is closed and not muted */}
        {!bubbleOpen && !userMuted && (
          <span className="absolute top-0.5 right-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-background animate-pulse z-10" />
        )}
        <svg viewBox="0 0 100 110" className="w-full h-full drop-shadow-md transition-transform group-hover:scale-105">
          <defs>
            <linearGradient id="eduBodyGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#4F46E5" />
            </linearGradient>
            <linearGradient id="eduVisorGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0F172A" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>
          </defs>
          <ellipse cx="50" cy="103" rx="22" ry="4.5" fill="#2563EB" opacity="0.22" />
          <line x1="50" y1="18" x2="50" y2="10" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
          <circle cx="50" cy="8" r="5" fill="#38BDF8" />
          <rect x="20" y="18" width="60" height="46" rx="18" fill="url(#eduBodyGrad)" />
          <rect x="13" y="33" width="7" height="16" rx="3.5" fill="#38BDF8" />
          <rect x="80" y="33" width="7" height="16" rx="3.5" fill="#38BDF8" />
          <rect x="27" y="26" width="46" height="30" rx="11" fill="url(#eduVisorGrad)" />
          <circle cx="40" cy="40" r="4.6" fill="#38BDF8" />
          <circle cx="60" cy="40" r="4.6" fill="#38BDF8" />
          <circle cx="41.5" cy="38.5" r="1.5" fill="#FFFFFF" />
          <circle cx="61.5" cy="38.5" r="1.5" fill="#FFFFFF" />
          <path d={tip.smilePath} fill="none" stroke="#34D399" strokeWidth="2.6" strokeLinecap="round" />
          <rect x="30" y="67" width="40" height="27" rx="12" fill="url(#eduBodyGrad)" />
          <rect x="40" y="75" width="20" height="10" rx="5" fill="#0F172A" opacity="0.55" />
          <circle cx="50" cy="80" r="3" fill="#34D399" />
          <path d="M 70 72 Q 86 64 89 52" fill="none" stroke="#38BDF8" strokeWidth="6" strokeLinecap="round" />
          <path d="M 30 72 Q 19 78 21 86" fill="none" stroke="#60A5FA" strokeWidth="6" strokeLinecap="round" />
        </svg>
        <span className="mt-[-6px] rounded-full bg-[#1D4ED8] text-white px-2 py-0.5 text-[10px] font-black shadow-xs">
          إيدو
        </span>
      </motion.button>

      {/* Speech Bubble */}
      <AnimatePresence>
        {bubbleOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 8 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-auto w-[270px] sm:w-[310px] rounded-2xl border border-blue-200/80 dark:border-blue-500/30 bg-card/95 backdrop-blur-md p-3.5 shadow-xl shadow-slate-900/10 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Sparkles className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                <span className="text-xs font-black text-[#1D4ED8] dark:text-blue-300 truncate">
                  إيدو · {tip.mood}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  title="تصغير إيدو دايماً (تقدر تفتحه بالضغط عليه)"
                  className="h-6 px-1.5 rounded-md text-[10px] font-bold text-muted-foreground hover:text-foreground hover:bg-muted transition cursor-pointer inline-flex items-center gap-0.5"
                >
                  <ChevronDown className="h-3 w-3" />
                  صغّرني
                </button>
                <button
                  type="button"
                  onClick={handleDismissBubble}
                  aria-label="إغلاق الرسالة"
                  className="h-6 w-6 rounded-md grid place-items-center text-muted-foreground hover:text-foreground hover:bg-muted transition cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <p className="text-xs text-foreground/90 leading-relaxed">
              {tip.message}
            </p>

            <div className="flex items-center gap-2 pt-0.5">
              {tip.actionLabel && tip.actionTab && (
                <button
                  type="button"
                  onClick={() => {
                    handleDismissBubble();
                    onNavigateTab(tip.actionTab!);
                  }}
                  className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-3 py-1.5 text-[11px] font-extrabold transition cursor-pointer"
                >
                  {tip.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={handleDismissBubble}
                className="rounded-xl border border-border px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground hover:text-foreground hover:bg-muted/60 transition cursor-pointer"
              >
                فهمت ✓
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
