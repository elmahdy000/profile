import { useState, useEffect } from "react";
import {
  AlertCircle,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Loader2,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { studentApi } from "@/components/kholasa/kholasa-api";

const button =
  "inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-500/30 bg-background/80 px-3 py-2 text-xs font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer";
const primaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-2 text-xs font-black text-white shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer";
const field =
  "w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/40";
const panel =
  "rounded-2xl border border-blue-500/25 bg-gradient-to-br from-blue-500/[0.06] via-indigo-500/[0.03] to-transparent p-4 space-y-3 text-sm";
const endpoint = "/api/admin/learning/teacher";

async function admin<T = any>(
  path: string,
  body?: unknown,
  method = body !== undefined ? "POST" : "GET",
): Promise<T> {
  const res = await fetch(endpoint + path, {
    method,
    credentials: "include",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    throw Error(data?.error || "تعذر تنفيذ الطلب. راجع صلاحيات الحساب.");
  }
  return data as T;
}

const ACCEPTED_PHOTO_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

async function photoData(blob: Blob): Promise<string> {
  const mime = blob.type.toLowerCase().split(";")[0].trim();
  if (!ACCEPTED_PHOTO_MIME.has(mime) || blob.size > 12_000_000) {
    throw Error("اختار صورة JPEG أو PNG أو WebP أصغر من ١٢ ميجابايت.");
  }
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(blob);
  } catch {
    throw Error("تعذر قراءة ملف الصورة. تأكد أن الصورة واضحة وغير تالفة.");
  }
  const canvas = document.createElement("canvas");
  let scale = Math.min(1, 1800 / Math.max(image.width, image.height));
  try {
    for (let i = 0; i < 5; i++) {
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw Error("تعذر معالجة الصورة في المتصفح.");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", 0.87);
      if (url.length <= 900_000) return url;
      scale *= 0.8;
    }
    throw Error("قصّ الصورة حول الإجابة وحاول تاني.");
  } finally {
    image.close();
  }
}

export function StudyTeacher({
  id,
  apply,
  canWrite,
  bilingual,
}: {
  bilingual: boolean;
  id: number;
  apply: (value: string) => void;
  canWrite: boolean;
}) {
  const [ask, setAsk] = useState("");
  const [language, setLanguage] = useState(bilingual ? "both" : "ar");
  const [reply, setReply] = useState<{ text: string; source?: string } | null>(null);
  const [photo, setPhoto] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function run(message: string, file?: File, clearAskOnSuccess = false) {
    setBusy(true);
    setError("");
    setReply(null);
    setCopied(false);
    try {
      const data = await studentApi<{ text: string; source?: string }>(
        "/api/learning/essay-coach/" + (file ? "photo" : "ask"),
        {
          method: "POST",
          body: JSON.stringify(
            file
              ? { photo: await photoData(file) }
              : { essayQuestionId: id, language, ask: message.trim() },
          ),
        },
      );
      if (file) {
        setPhoto(data.text);
      } else {
        setReply({ text: data.text, source: data.source });
        if (clearAskOnSuccess) setAsk("");
      }
    } catch (e) {
      setError((e as Error).message || "تعذر التواصل مع إيدو. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  const handleCopyReply = async () => {
    if (!reply?.text) return;
    try {
      await navigator.clipboard.writeText(reply.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <details className={`${panel} group`} dir="rtl">
      <summary className="flex items-center justify-between gap-2 font-black text-foreground cursor-pointer select-none list-none">
        <span className="inline-flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-600 text-white shadow-xs">
            <Bot className="h-4 w-4" />
          </span>
          <span>
            اسأل إيدو عن السؤال {canWrite ? "أو اقرأ إجابة بخط إيدك" : ""}
          </span>
        </span>
        <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>

      <div className="space-y-3 pt-2 border-t border-blue-500/15">
        <p className="text-xs text-muted-foreground leading-relaxed">
          مرجع الشرح هو نموذج السؤال في بنك المقالي. عند الطلب تُرسل رسالتك أو صورتك إلى Gemini — اخفِ اسمك وأي بيانات شخصية.
        </p>

        <div className="grid gap-2 sm:grid-cols-[200px_1fr] items-center">
          <label className="text-xs font-bold text-muted-foreground" htmlFor={`edu-lang-${id}`}>
            أسلوب ولغة الرد
          </label>
          <select
            id={`edu-lang-${id}`}
            aria-label="لغة الرد"
            className={`${field} py-2 text-xs font-bold`}
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            disabled={busy}
          >
            <option value="ar">بالمصري</option>
            <option value="both">English • شرح بالعربي</option>
            <option value="simple">شرح مبسّط</option>
            <option value="en">English</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          {["اشرح الفكرة", "اديني تلميح", "سمّعني بسؤال مشابه"].map((t) => (
            <button
              type="button"
              className={button}
              key={t}
              disabled={busy}
              onClick={() => void run(t)}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {t}
            </button>
          ))}
        </div>

        <textarea
          className={field}
          rows={2}
          placeholder="إيه اللي محتاج تفهمه في السؤال ده؟ (Ctrl+Enter للإرسال)"
          maxLength={800}
          value={ask}
          disabled={busy}
          onChange={(e) => setAsk(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && ask.trim() && !busy) {
              e.preventDefault();
              void run(ask, undefined, true);
            }
          }}
        />

        <div className="flex gap-2 flex-wrap items-center">
          <button
            type="button"
            disabled={busy || !ask.trim()}
            className={primaryButton}
            onClick={() => void run(ask, undefined, true)}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            اسأل إيدو
          </button>

          {canWrite && (
            <label className={button}>
              <Camera className="h-3.5 w-3.5" />
              قراءة صورة الإجابة
              <input
                className="sr-only"
                disabled={busy}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void run("", f);
                }}
              />
            </label>
          )}
        </div>

        {busy && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-blue-500/20 bg-background/70 px-3 py-2.5 text-xs font-bold text-blue-700 dark:text-blue-300"
          >
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>لحظة واحدة… إيدو بيجهّز الرد</span>
          </div>
        )}

        {error && !busy && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {reply && !busy && (
          <div
            role="status"
            className="rounded-xl border border-blue-500/20 bg-background/95 p-3.5 shadow-xs space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-black text-blue-700 dark:text-blue-300">
                <Bot className="h-3.5 w-3.5" />
                رد إيدو
              </span>
              <button
                type="button"
                onClick={handleCopyReply}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-muted-foreground hover:bg-muted hover:text-foreground transition cursor-pointer"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                {copied ? "تم النسخ" : "نسخ"}
              </button>
            </div>
            <div className="space-y-1.5 text-sm leading-7 text-foreground">
              {reply.text.split("\n").map((line, i) =>
                line.trim() ? (
                  <p key={i} dir="auto" className="whitespace-pre-wrap">
                    {line}
                  </p>
                ) : (
                  <div key={i} className="h-1" />
                ),
              )}
            </div>
            {reply.source && (
              <p className="text-[11px] font-semibold text-muted-foreground pt-1 border-t border-border/50">
                المصدر: {reply.source}
              </p>
            )}
          </div>
        )}

        {photo && canWrite && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                راجع النص قبل نقله لإجابتك — علامة <code className="px-1 rounded bg-background">[?]</code> معناها إن الكلمة مش واضحة.
              </p>
              <button
                type="button"
                onClick={() => setPhoto("")}
                className="p-1 rounded-lg text-muted-foreground hover:bg-background hover:text-foreground cursor-pointer"
                aria-label="إغلاق النص المستخرج"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <textarea
              className={field}
              rows={5}
              dir="auto"
              value={photo}
              onChange={(e) => setPhoto(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={primaryButton}
                disabled={busy || !photo.trim()}
                onClick={() => {
                  apply(photo);
                  setPhoto("");
                }}
              >
                <Check className="h-3.5 w-3.5" />
                إضافة النص لإجابتي
              </button>
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() => setPhoto("")}
              >
                تجاهل
              </button>
            </div>
          </div>
        )}
      </div>
    </details>
  );
}

type Policy = {
  enabled: boolean;
  ready: boolean;
  daily: number;
  style: string;
  usage: { calls: string; tokens: string; inputs: string };
  lessons: {
    lesson: string;
    students: string;
    average: string;
    attempts: string;
  }[];
};

function UsageCost({ usage }: { usage: Policy["usage"] }) {
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const inPrice = Number(input);
  const outPrice = Number(output);
  const amount =
    (Number(usage.inputs) * inPrice +
      Math.max(0, Number(usage.tokens) - Number(usage.inputs)) * outPrice) /
    1_000_000;
  const showEstimate =
    input.trim() !== "" &&
    output.trim() !== "" &&
    Number.isFinite(amount) &&
    inPrice >= 0 &&
    outPrice >= 0;

  return (
    <details className="rounded-xl border border-border/70 bg-background/60 p-3">
      <summary className="cursor-pointer text-xs font-bold text-foreground">
        تقدير تكلفة اليوم حسب تسعير حسابك
      </summary>
      <div className="grid gap-3 sm:grid-cols-2 mt-3">
        <label className="space-y-1 text-xs font-semibold text-muted-foreground">
          <span>سعر مليون رمز إدخال بالدولار</span>
          <input
            type="number"
            dir="ltr"
            min="0"
            step="any"
            placeholder="0.10"
            className={field}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        <label className="space-y-1 text-xs font-semibold text-muted-foreground">
          <span>سعر مليون رمز إخراج بالدولار</span>
          <input
            type="number"
            dir="ltr"
            min="0"
            step="any"
            placeholder="0.40"
            className={field}
            value={output}
            onChange={(e) => setOutput(e.target.value)}
          />
        </label>
      </div>
      {showEstimate && (
        <p className="mt-2.5 text-xs font-bold text-foreground">
          تقدير تقريبي:{" "}
          <span dir="ltr" className="text-blue-700 dark:text-blue-300">
            ${amount.toFixed(4)}
          </span>{" "}
          دولار قبل الخصومات، بافتراض سعر موحد للإدخال بما فيه الصور.
        </p>
      )}
    </details>
  );
}

export function TeacherSettings() {
  const [p, set] = useState<Policy>();
  const [dailyDraft, setDailyDraft] = useState("15");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [saving, save] = useState(false);

  const loadPolicy = () => {
    setLoading(true);
    setNotice(null);
    admin<Policy>("")
      .then((data) => {
        set(data);
        setDailyDraft(String(data.daily));
      })
      .catch((e) => setNotice({ kind: "err", text: (e as Error).message }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPolicy();
  }, []);

  const parsedDaily = Number(dailyDraft);
  const dailyValid = Number.isInteger(parsedDaily) && parsedDaily >= 1 && parsedDaily <= 100;

  return (
    <details className={`${panel} group`} dir="rtl">
      <summary className="flex flex-wrap items-center justify-between gap-2 font-black text-foreground cursor-pointer select-none list-none">
        <span className="inline-flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-600 text-white shadow-xs">
            <Settings2 className="h-4 w-4" />
          </span>
          <span>المدرّس الذكي • الإعدادات وتحليل التدريب</span>
        </span>
        <div className="flex items-center gap-2">
          {p && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                p.ready && p.enabled
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              }`}
            >
              {!p.ready ? "مفتاح Gemini غير مضبوط" : p.enabled ? "Gemini مفعّل" : "تقييم محلي فقط"}
            </span>
          )}
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </div>
      </summary>

      <div className="space-y-4 pt-3 border-t border-blue-500/15">
        {loading && !p && (
          <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>جارٍ تحميل إعدادات المدرّس الذكي…</span>
          </div>
        )}

        {p && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/70 px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <span>
                  {p.ready
                    ? "مفتاح Gemini مضبوط وجاهز"
                    : "مفتاح Gemini غير مضبوط — المتاح تقييم محلي تقريبي."}
                </span>
                <span className="text-muted-foreground">•</span>
                <span>طلبات اليوم: <b>{p.usage.calls}</b></span>
                <span className="text-muted-foreground">•</span>
                <span>الرموز: <b>{p.usage.tokens}</b></span>
              </div>
              <button
                type="button"
                className={button}
                disabled={loading}
                onClick={loadPolicy}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                تحديث
              </button>
            </div>

            <UsageCost usage={p.usage} />

            <div className="flex flex-wrap gap-4 items-center rounded-xl border border-border/70 bg-background/70 p-3">
              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-blue-600 rounded"
                  checked={p.enabled}
                  onChange={(e) => set({ ...p, enabled: e.target.checked })}
                />
                <span>تفعيل Gemini</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-bold">
                <span>طلبات الطالب يوميًا (1–100)</span>
                <input
                  className="w-20 border border-border rounded-lg bg-background px-2.5 py-1.5 text-center font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  type="number"
                  dir="ltr"
                  min={1}
                  max={100}
                  value={dailyDraft}
                  onChange={(e) => setDailyDraft(e.target.value)}
                />
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-bold">
                <span>صرامة التصحيح</span>
                <select
                  className="bg-background px-2.5 py-1.5 rounded-lg border border-border font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  aria-label="صرامة التصحيح"
                  value={p.style}
                  onChange={(e) => set({ ...p, style: e.target.value })}
                >
                  <option value="strict">دقيق</option>
                  <option value="balanced">متوازن</option>
                  <option value="supportive">متساهل</option>
                </select>
              </label>

              <button
                type="button"
                className={primaryButton}
                disabled={saving || !dailyValid}
                onClick={async () => {
                  if (!dailyValid) {
                    setNotice({ kind: "err", text: "أدخل عدداً صحيحاً بين ١ و١٠٠ للحد اليومي." });
                    return;
                  }
                  save(true);
                  setNotice(null);
                  try {
                    await admin(
                      "",
                      { enabled: p.enabled, daily: parsedDaily, style: p.style },
                      "PUT",
                    );
                    set({ ...p, daily: parsedDaily });
                    setNotice({ kind: "ok", text: "تم حفظ الإعدادات بنجاح." });
                  } catch (e) {
                    setNotice({ kind: "err", text: (e as Error).message });
                  } finally {
                    save(false);
                  }
                }}
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                حفظ كمسؤول رئيسي
              </button>
            </div>

            {!dailyValid && (
              <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                الحد اليومي يجب أن يكون عدداً صحيحاً من ١ إلى ١٠٠.
              </p>
            )}

            <p className="text-xs text-muted-foreground">
              الحد يشمل الشرح والصور والتصحيح، وبعد استهلاكه يستمر التدريب المحلي. الحد المشترك للإدارة ٥٠٠ طلب يوميًا بتوقيت القاهرة.
            </p>

            <div className="space-y-2">
              <h4 className="font-black text-xs text-foreground">
                الدروس الأقل في متوسط التدريب خلال آخر ٣٠ يومًا
              </h4>
              {p.lessons.length === 0 ? (
                <p className="text-xs text-muted-foreground">لسه مفيش محاولات تدريب مسجلة.</p>
              ) : (
                <div className="rounded-xl border border-border/70 bg-background/70 divide-y divide-border/60">
                  {p.lessons.map((l) => (
                    <div
                      key={l.lesson}
                      className="flex flex-wrap justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <span className="font-bold text-foreground">{l.lesson}</span>
                      <span className="text-muted-foreground font-semibold">
                        {l.students} طالب • {l.attempts} محاولة •{" "}
                        <b className="text-foreground">{l.average}%</b>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {notice && (
          <p
            role="status"
            className={`rounded-xl border px-3 py-2 text-xs font-bold ${
              notice.kind === "ok"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
            }`}
          >
            {notice.text}
          </p>
        )}
      </div>
    </details>
  );
}

type Proposal = {
  score: number;
  feedback: string;
  matchedPoints: string[];
  missingPoints: string[];
};

export function ReviewTeacher({
  submissionId,
  questionId,
  attachment,
  hasWritten,
  apply,
}: {
  submissionId: number;
  questionId: string;
  attachment?: string;
  hasWritten?: boolean;
  apply: (score: number, feedback: string) => void;
}) {
  const [draft, write] = useState("");
  const [proposal, set] = useState<Proposal>();
  const [busy, wait] = useState(false);
  const [error, say] = useState("");

  const noStudentAnswer = hasWritten === false && !attachment;
  const needsPhotoTranscriptFirst = Boolean(attachment) && !draft.trim() && !hasWritten;

  async function run(photo: boolean) {
    wait(true);
    say("");
    set(undefined);
    try {
      if (photo) {
        if (
          !attachment ||
          !/^\/api\/learning\/essay-exams\/attachment\/[\w.-]+$/.test(attachment)
        ) {
          throw Error("راجع الصورة يدويًا.");
        }
        const response = await fetch(attachment, {
          credentials: "include",
          redirect: "error",
        });
        if (!response.ok) throw Error("تعذر تحميل الصورة");
        const ocr = await admin<{ text: string }>("/photo", {
          photo: await photoData(await response.blob()),
        });
        write(ocr.text);
      } else {
        const res = await admin<Proposal>("/suggest", {
          submissionId,
          questionId,
          transcript: draft,
        });
        set(res);
      }
    } catch (e) {
      say((e as Error).message || "تعذر إتمام التحليل.");
    } finally {
      wait(false);
    }
  }

  return (
    <div className={panel} dir="rtl">
      <div className="flex items-start gap-2 text-xs text-muted-foreground leading-relaxed">
        <Bot className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
        <p>
          اقتراح بالذكاء الاصطناعي للمراجعة فقط. عند الطلب تُرسل الصورة أو الإجابة ونموذج التصحيح إلى Gemini — تأكد من خلو الورقة من البيانات الشخصية.
        </p>
      </div>

      {attachment && (
        <div className="space-y-2">
          <button
            type="button"
            disabled={busy}
            className={button}
            onClick={() => void run(true)}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
            قراءة صورة الطالب
          </button>
          <textarea
            className={field}
            disabled={busy}
            dir="auto"
            rows={4}
            placeholder="راجع النص المستخرج من الصورة أو اكتب الإجابة يدويًا قبل اقتراح الدرجة"
            value={draft}
            onChange={(e) => {
              write(e.target.value);
              set(undefined);
            }}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          className={primaryButton}
          type="button"
          disabled={busy || noStudentAnswer || needsPhotoTranscriptFirst}
          onClick={() => void run(false)}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          {busy ? "جارٍ التحليل…" : "اقترح درجة لهذا السؤال"}
        </button>

        {noStudentAnswer && (
          <span className="text-xs font-semibold text-muted-foreground">
            لم يكتب الطالب إجابة على هذا السؤال.
          </span>
        )}
        {needsPhotoTranscriptFirst && !noStudentAnswer && (
          <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
            اضغط «قراءة صورة الطالب» أو اكتب النص المستخرج أولاً لتفعيل اقتراح الدرجة.
          </span>
        )}
      </div>

      {error && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </p>
      )}

      {proposal && (
        <div className="rounded-xl border border-emerald-500/30 bg-background/95 p-3.5 space-y-2.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-sm font-black text-emerald-700 dark:text-emerald-300">
              الدرجة المقترحة: {proposal.score}
            </strong>
          </div>
          <p className="text-xs leading-relaxed text-foreground" dir="auto">
            {proposal.feedback}
          </p>
          <div className="grid gap-1.5 text-xs">
            <p className="text-emerald-700 dark:text-emerald-300 font-semibold">
              تحقق ✓: {proposal.matchedPoints.join("، ") || "—"}
            </p>
            <p className="text-amber-700 dark:text-amber-300 font-semibold">
              ناقص: {proposal.missingPoints.join("، ") || "—"}
            </p>
          </div>
          <button
            type="button"
            className={primaryButton}
            onClick={() => {
              apply(proposal.score, proposal.feedback);
              set(undefined);
            }}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            نقل الدرجة والتعليق للمراجعة قبل الحفظ
          </button>
        </div>
      )}
    </div>
  );
}
