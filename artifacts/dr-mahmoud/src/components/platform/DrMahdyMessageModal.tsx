import { useEffect, useState } from "react";
import { CheckCircle2, HeartHandshake, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { studentApi } from "@/components/kholasa/kholasa-api";

const COMMITMENT_CHOICES = [
  "أنا قدّها بإذن الله وهبدأ صح",
  "هتعب أكتر وأفهم بجد بإذن الله",
  "توكلت على الله ومفيش استسهال تاني",
] as const;

export function DrMahdyMessageModal() {
  const [visible, setVisible] = useState(false);
  const [choice, setChoice] = useState("");
  const [replyText, setReplyText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    studentApi<{ pending: boolean }>("/api/learning/dr-message/status")
      .then((res) => {
        if (active && res?.pending) {
          setVisible(true);
        }
      })
      .catch(() => {
        // Silent fail so network hiccups never block the platform
      });
    return () => {
      active = false;
    };
  }, []);

  if (!visible) return null;

  const trimmedLen = replyText.trim().length;
  const canSubmit = Boolean(choice) && trimmedLen >= 3 && !submitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    try {
      setSubmitting(true);
      setError("");
      await studentApi<{ ok: boolean }>("/api/learning/dr-message/respond", {
        method: "POST",
        body: JSON.stringify({
          choice,
          replyText: replyText.trim(),
        }),
      });
      setSubmitted(true);
      setTimeout(() => setVisible(false), 1600);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إرسال ردك حالياً، حاول مرة أخرى.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 backdrop-blur-sm p-3 sm:p-4"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dr-mahdy-msg-title"
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-border bg-card text-foreground shadow-2xl">
        {/* Header — exact platform theme */}
        <div className="flex items-center justify-between gap-3 border-b border-border bg-primary/10 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
              <HeartHandshake className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 id="dr-mahdy-msg-title" className="text-sm sm:text-base font-black leading-snug text-foreground">
                رسالة من دكتور المهدي
              </h2>
              <p className="text-xs font-semibold text-muted-foreground">اقرأها بهدوء قبل ما تبدأ</p>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-700 dark:text-amber-300">
            مهمة
          </span>
        </div>

        {submitted ? (
          <div className="p-8 text-center space-y-3">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h3 className="text-base font-black text-foreground">رسالتك وصلت لدكتور المهدي!</h3>
            <p className="text-xs sm:text-sm font-semibold text-muted-foreground">
              ربنا يوفقك ويكرمك — يلا نبدأ مذاكرة بصدق!
            </p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
            {/* Message Content */}
            <div className="space-y-2.5 text-xs sm:text-[13.5px] leading-relaxed text-foreground/95">
              <p className="font-semibold text-muted-foreground">
                قبل ما تفتح درس أو تدخل أي تحدي النهارده… افتكر كلمة واحدة:
              </p>
              <p className="text-sm sm:text-base font-black text-primary">
                اتّقِ الله في عقلك، وفي أهلك، وفي مستقبلك.
              </p>
              <ul className="space-y-2 pr-4 list-disc">
                <li>
                  <span className="font-black">في عقلك:</span> متضيّعهوش في استسهال ولا غش ولا حفظ من غير فهم. اللي بتفهمه النهارده هو اللي هيفضل معاك بجد.
                </li>
                <li>
                  <span className="font-black">في أهلك:</span> فيه بيت بيتعب ويدعيلك ومستني يفرح بيك بجد… متكسّرش الفرحة دي عشان لحظة كسل.
                </li>
                <li>
                  <span className="font-black">في مستقبلك:</span> الدرجة والسكور الحقيقيين اللي في دماغك، مش الرقم اللي على الشاشة.
                </li>
              </ul>
              <p className="pt-1 font-semibold">
                محدش شايفك غير ربنا… خليك قدّ المسؤولية، صلّي على النبي وابدأ النهارده صح. خطوة واحدة بأمانة النهارده هتفرق معاك سنين قدّام.
              </p>
              <p className="text-xs font-black text-muted-foreground">— د. محمود المهدي</p>
            </div>

            {/* Mandatory Choice */}
            <div className="space-y-2 border-t border-border pt-4">
              <p className="text-xs font-black text-foreground">
                1. أكّد إنك قدّها بإذن الله <span className="text-destructive">*</span>
              </p>
              <div className="grid grid-cols-1 gap-1.5">
                {COMMITMENT_CHOICES.map((opt) => {
                  const active = choice === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setChoice(opt)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-right text-xs font-bold transition cursor-pointer ${
                        active
                          ? "border-primary bg-primary/10 text-primary ring-1 ring-primary/25"
                          : "border-border bg-muted/30 text-foreground hover:border-primary/45 hover:bg-muted/60"
                      }`}
                    >
                      <span>{opt}</span>
                      {active && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mandatory Word to Dr. Mahdy */}
            <div className="space-y-1.5">
              <label htmlFor="dr-mahdy-reply" className="block text-xs font-black text-foreground">
                2. اكتب كلمة لدكتور المهدي <span className="text-destructive">*</span>
              </label>
              <textarea
                id="dr-mahdy-reply"
                rows={3}
                maxLength={600}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="مثلاً: أوعدك يا دكتور هجتهد وأفهم بجد بإذن الله..."
                className="w-full resize-none rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                <span>اختار تأكيد واكتب كلمة (3 حروف على الأقل)</span>
                <span className="font-mono">{trimmedLen}/600</span>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-bold text-destructive">
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={!canSubmit}
              className="w-full h-11 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs sm:text-sm font-black gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  جارٍ إرسال ردّك...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  ابعت ردّي للدكتور وابدأ مذاكرة
                </>
              )}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
