import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Loader2, MessageSquareHeart, Send, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PublicReviewItem {
  id: number;
  reviewerName: string;
  reviewerRole: string;
  rating: number;
  comment: string;
  likedTag: string | null;
  createdAt: string;
}

interface PublicReviewsResponse {
  totalCount: number;
  avgRating: number;
  distribution: Record<number, number>;
  reviews: PublicReviewItem[];
}

const QUICK_TAGS = [
  "الشرح والزتونة",
  "ساحة الألعاب والتحدي",
  "التقييم الشامل وخطة المذاكرة",
  "سهولة الاستخدام",
  "اقتراح تحسين",
];

const RATING_LABELS: Record<number, string> = {
  1: "محتاج تحسين كبير — قولنا إيه اللي ضايقك بصراحة",
  2: "متوسط — إيه اللي ناقص في رأيك؟",
  3: "كويس — بس ممكن يبقى أحسن في إيه؟",
  4: "ممتاز جداً — إيه أكتر حاجة عجبتك؟",
  5: "رائع! شاركنا رأيك بصراحة عشان نستمر ⭐",
};

function roleLabel(role: string): string {
  if (role === "student") return "طالب بالمنصة";
  if (role === "parent") return "ولي أمر";
  return "زائر";
}

export function PlatformReviewModal({
  open,
  onClose,
  defaultName = "",
  defaultRole = "visitor",
  onSubmitted,
}: {
  open: boolean;
  onClose: () => void;
  defaultName?: string;
  defaultRole?: "visitor" | "student" | "parent";
  onSubmitted?: (review: PublicReviewItem) => void;
}) {
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [reviewerName, setReviewerName] = useState(defaultName);
  const [reviewerRole, setReviewerRole] = useState<"visitor" | "student" | "parent">(defaultRole);
  const [likedTag, setLikedTag] = useState<string>("");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (defaultName && !reviewerName) setReviewerName(defaultName);
  }, [defaultName, reviewerName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (comment.trim().length < 3) {
      setError("اكتب رأيك بصراحة (على الأقل 3 حروف).");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/platform-reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating,
          reviewerName: reviewerName.trim() || "زائر",
          reviewerRole,
          likedTag: likedTag || undefined,
          comment: comment.trim(),
          pagePath: typeof window !== "undefined" ? window.location.pathname : "/",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "تعذر إرسال التقييم حاليًا.");
        return;
      }
      setSubmitted(true);
      if (data.review && onSubmitted) onSubmitted(data.review);
    } catch {
      setError("تعذر الاتصال بالسيرفر، حاول مرة أخرى.");
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    setSubmitted(false);
    setComment("");
    setLikedTag("");
    setError(null);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-xs grid place-items-center p-4"
          onClick={resetAndClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 10 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-border bg-card shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="bg-gradient-to-l from-[#2563EB] to-indigo-700 px-5 py-4 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-white/15 grid place-items-center shrink-0">
                  <MessageSquareHeart className="h-5 w-5 text-amber-300" />
                </div>
                <div>
                  <h3 className="text-base font-black">قيّم المنصة وقول رأيك بصراحة</h3>
                  <p className="text-[11px] text-white/85">رأيك الصريح بيساعدنا نطوّر المنصة للأحسن دائماً</p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
                aria-label="إغلاق"
                className="h-8 w-8 rounded-lg bg-white/15 hover:bg-white/25 grid place-items-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submitted ? (
              <div className="p-7 text-center space-y-4">
                <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 grid place-items-center">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-lg font-black text-foreground">شكراً لصراحتك وتقييمك!</h4>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    تقييمك وصل بنجاح وهيساعدنا نخلي المنصة أفضل لكل الطلاب والزوار.
                  </p>
                </div>
                <Button onClick={resetAndClose} className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold px-6 cursor-pointer">
                  إغلاق
                </Button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
                {/* Interactive 5 Stars */}
                <div className="text-center space-y-2">
                  <div className="flex items-center justify-center gap-1.5" dir="ltr">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = (hoverRating || rating) >= star;
                      return (
                        <button
                          key={star}
                          type="button"
                          onMouseEnter={() => setHoverRating(star)}
                          onMouseLeave={() => setHoverRating(0)}
                          onClick={() => setRating(star)}
                          aria-label={`تقييم ${star} نجوم`}
                          className="p-1 transition-transform hover:scale-110 cursor-pointer"
                        >
                          <Star
                            className={`h-8 w-8 transition-colors ${
                              active ? "fill-amber-400 text-amber-400" : "text-muted-foreground/35"
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs font-bold text-[#1D4ED8] dark:text-blue-300">
                    {RATING_LABELS[hoverRating || rating]}
                  </p>
                </div>

                {/* Role & Optional Name */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                      اسمك (اختياري — تقدر تسيبه فاضي)
                    </label>
                    <input
                      type="text"
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="زائر"
                      maxLength={60}
                      className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-muted-foreground mb-1">صفتك</label>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: "visitor", label: "زائر" },
                          { id: "student", label: "طالب" },
                          { id: "parent", label: "ولي أمر" },
                        ] as const
                      ).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setReviewerRole(r.id)}
                          className={`h-9 rounded-xl text-[11px] font-extrabold border transition cursor-pointer ${
                            reviewerRole === r.id
                              ? "bg-[#2563EB] text-white border-[#2563EB]"
                              : "bg-background text-muted-foreground border-border hover:bg-muted"
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Quick Focus Tags */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-muted-foreground">
                    إيه أكتر حاجة لفتت انتباهك؟ (اختياري)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setLikedTag((prev) => (prev === tag ? "" : tag))}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold border transition cursor-pointer ${
                          likedTag === tag
                            ? "bg-blue-50 dark:bg-blue-500/20 text-[#1D4ED8] dark:text-blue-300 border-[#2563EB]"
                            : "bg-muted/50 text-muted-foreground border-transparent hover:border-border"
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Honest Comment */}
                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                    رأيك بصراحة أو اقتراحك للتطوير *
                  </label>
                  <textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    rows={3}
                    maxLength={800}
                    required
                    placeholder="اكتب رأيك بصراحة تامة — إيه اللي عجبك وإيه اللي تحب نطوّره في المنصة؟"
                    className="w-full rounded-xl border border-border bg-background p-3 text-xs font-medium leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 resize-none"
                  />
                </div>

                {error && (
                  <p className="text-xs font-bold text-rose-600 bg-rose-50 dark:bg-rose-500/10 rounded-xl px-3 py-2">
                    {error}
                  </p>
                )}

                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-sm gap-2 cursor-pointer"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  إرسال تقييمي بصراحة
                </Button>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/** Public Homepage Reviews Showcase + Floating Quick-Rate Pill */
export function PublicPlatformReviewsSection() {
  const [data, setData] = useState<PublicReviewsResponse | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/platform-reviews");
      if (res.ok) setData((await res.json()) as PublicReviewsResponse);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      {/* Section embedded on Public Homepage */}
      <section id="platform-reviews" dir="rtl" className="py-14 px-4 sm:px-6 max-w-6xl mx-auto">
        <div className="rounded-3xl border border-border/80 bg-card/90 p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 px-3 py-1 text-xs font-black">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                آراء الزوار والطلاب بكل صراحة
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-foreground">
                إيه رأيك في المنصة؟ شاركنا بصراحة!
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground">
                أي زائر أو طالب أو ولي أمر يقدر يقيّم المنصة ويكتب رأيه أو اقتراحه فوراً بدون تسجيل.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {data && data.totalCount > 0 && (
                <div className="rounded-2xl bg-muted/60 border border-border/70 px-4 py-2.5 flex items-center gap-2.5">
                  <span className="text-2xl font-black text-foreground">{data.avgRating}</span>
                  <div>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`h-3.5 w-3.5 ${
                            s <= Math.round(data.avgRating)
                              ? "fill-amber-400 text-amber-400"
                              : "text-muted-foreground/30"
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-[11px] font-bold text-muted-foreground">{data.totalCount} تقييم حقيقي</p>
                  </div>
                </div>
              )}
              <Button
                onClick={() => setModalOpen(true)}
                className="rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-sm h-12 px-6 gap-2 shadow-md shadow-blue-600/20 cursor-pointer"
              >
                <Star className="h-4 w-4 fill-amber-300 text-amber-300" />
                قيّم المنصة الآن
              </Button>
            </div>
          </div>

          {data && data.reviews.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-2">
              {data.reviews.slice(0, 6).map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-2xl border border-border/70 bg-background p-4 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`h-3.5 w-3.5 ${
                              s <= rev.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/25"
                            }`}
                          />
                        ))}
                      </div>
                      {rev.likedTag && (
                        <span className="rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 px-2 py-0.5 text-[10px] font-bold">
                          {rev.likedTag}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed">«{rev.comment}»</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-border/50 text-[11px]">
                    <span className="font-extrabold text-foreground">{rev.reviewerName}</span>
                    <span className="text-muted-foreground font-semibold">{roleLabel(rev.reviewerRole)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Non-intrusive Floating Quick-Rate Pill for Any Visitor */}
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        className="fixed bottom-5 left-5 z-40 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-4 py-2.5 text-xs font-black shadow-lg shadow-blue-600/30 flex items-center gap-1.5 transition hover:scale-105 cursor-pointer print:hidden"
      >
        <Star className="h-4 w-4 fill-amber-300 text-amber-300" />
        قيّم المنصة بصراحة
      </button>

      <PlatformReviewModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmitted={() => void load()}
      />
    </>
  );
}
