import React, { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Image as ImageIcon,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  LAYOUT_FAMILY_LABELS,
  type PresentationSlide,
  type SlideLayoutFamily,
} from "./types";

interface SlideEditorDrawerProps {
  deckId: number;
  slide: PresentationSlide;
  slideIndex: number;
  totalSlides: number;
  onChange: (updated: PresentationSlide) => void;
  onSaveAndClose: (updated: PresentationSlide) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (dir: -1 | 1) => void;
  onClose: () => void;
}

export const SlideEditorDrawer: React.FC<SlideEditorDrawerProps> = ({
  deckId,
  slide,
  slideIndex,
  totalSlides,
  onChange,
  onSaveAndClose,
  onDuplicate,
  onDelete,
  onMove,
  onClose,
}) => {
  const [draft, setDraft] = useState<PresentationSlide>(slide);
  const [generatingImg, setGeneratingImg] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [customImgPrompt, setCustomImgPrompt] = useState("");

  useEffect(() => {
    setDraft(slide);
    setImgError(null);
  }, [slide.id]);

  const patch = (next: Partial<PresentationSlide>) => {
    const updated = { ...draft, ...next };
    setDraft(updated);
    onChange(updated);
  };

  const handleGenerateAiImage = async () => {
    setGeneratingImg(true);
    setImgError(null);
    try {
      const res = await fetch(
        `/api/admin/presentation-studio/decks/${deckId}/slides/${encodeURIComponent(draft.id)}/generate-image`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ customPrompt: customImgPrompt.trim() || draft.title }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر توليد الصورة");
      patch({ imageUrl: data.imageUrl });
    } catch (err) {
      setImgError((err as Error).message);
    } finally {
      setGeneratingImg(false);
    }
  };

  const isQuestionLayout =
    draft.layout === "mcq_question" ||
    draft.layout === "tf_question" ||
    draft.layout === "essay_question" ||
    Boolean(draft.questionData);

  const isChartLayout =
    draft.layout === "data_dashboard" || draft.layout === "statistics" || Boolean(draft.chartData);

  const isCodeLayout =
    draft.layout === "code_explanation" ||
    draft.layout === "algorithm_visualization" ||
    Boolean(draft.codeBlock);

  return (
    <div
      dir="rtl"
      className="fixed inset-y-0 right-0 w-full max-w-md bg-[#0F172A] border-l border-slate-700/90 shadow-2xl z-50 flex flex-col text-slate-100"
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2 bg-[#131C31]">
        <div>
          <h3 className="text-sm font-black text-white">تعديل الشريحة #{slideIndex + 1}</h3>
          <p className="text-[11px] text-slate-400">معاينة فورية مباشرة على لوحة العرض</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={slideIndex <= 0}
            onClick={() => onMove(-1)}
            title="نقل لأعلى"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-300"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={slideIndex >= totalSlides - 1}
            onClick={() => onMove(1)}
            title="نقل لأسفل"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-300"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            title="نسخ الشريحة"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-400"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={totalSlides <= 1}
            onClick={onDelete}
            title="حذف الشريحة"
            className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 disabled:opacity-30 text-rose-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white mr-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {/* Layout & Direction */}
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-2">
            <label className="block text-[11px] font-bold text-slate-400 mb-1">عائلة التخطيط (30 تخطيط)</label>
            <select
              value={draft.layout}
              onChange={(e) => patch({ layout: e.target.value as SlideLayoutFamily })}
              className="w-full h-9 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold outline-none focus:border-blue-500"
            >
              {Object.entries(LAYOUT_FAMILY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">الاتجاه</label>
            <select
              value={draft.direction || "rtl"}
              onChange={(e) => patch({ direction: e.target.value as "rtl" | "ltr" })}
              className="w-full h-9 px-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold"
            >
              <option value="rtl">RTL عربي</option>
              <option value="ltr">LTR English</option>
            </select>
          </div>
        </div>

        {/* Core Text Fields */}
        <div className="space-y-2.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">الشارة العلوية (Eyebrow)</label>
            <input
              type="text"
              value={draft.eyebrow || ""}
              onChange={(e) => patch({ eyebrow: e.target.value })}
              className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">العنوان الرئيسي</label>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => patch({ title: e.target.value })}
              className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white font-extrabold outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">العنوان الفرعي</label>
            <input
              type="text"
              value={draft.subtitle || ""}
              onChange={(e) => patch({ subtitle: e.target.value })}
              className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">النص التوضيحي / التعريف</label>
            <textarea
              rows={3}
              value={draft.body || ""}
              onChange={(e) => patch({ body: e.target.value })}
              className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none focus:border-blue-500 leading-relaxed"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">شريط الخلاصة الذهبية (Takeaway)</label>
            <input
              type="text"
              value={draft.takeaway || ""}
              onChange={(e) => patch({ takeaway: e.target.value })}
              className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-amber-300 font-bold outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* Question Data Editor */}
        {isQuestionLayout && (
          <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-blue-500/30 space-y-2.5">
            <div className="font-black text-sky-400">بيانات السؤال التفاعلي</div>
            <textarea
              rows={2}
              value={draft.questionData?.prompt || draft.title}
              onChange={(e) =>
                patch({
                  questionData: {
                    questionType: draft.questionData?.questionType || "mcq",
                    ...draft.questionData,
                    prompt: e.target.value,
                  },
                })
              }
              placeholder="نص السؤال..."
              className="w-full p-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-bold"
            />
            {(draft.questionData?.options || []).map((opt, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="correctIdx"
                  checked={draft.questionData?.correctIndex === idx}
                  onChange={() =>
                    patch({
                      questionData: {
                        questionType: draft.questionData?.questionType || "mcq",
                        prompt: draft.questionData?.prompt || draft.title,
                        ...draft.questionData,
                        correctIndex: idx,
                      },
                    })
                  }
                  title="تعيين كإجابة صحيحة"
                  className="accent-emerald-500"
                />
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const nextOpts = [...(draft.questionData?.options || [])];
                    nextOpts[idx] = e.target.value;
                    patch({
                      questionData: {
                        questionType: draft.questionData?.questionType || "mcq",
                        prompt: draft.questionData?.prompt || draft.title,
                        ...draft.questionData,
                        options: nextOpts,
                      },
                    });
                  }}
                  className="flex-1 h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
              </div>
            ))}
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">الإجابة النموذجية / الشرح</label>
              <textarea
                rows={2}
                value={draft.questionData?.explanation || draft.questionData?.modelAnswer || ""}
                onChange={(e) =>
                  patch({
                    questionData: {
                      questionType: draft.questionData?.questionType || "mcq",
                      prompt: draft.questionData?.prompt || draft.title,
                      ...draft.questionData,
                      explanation: e.target.value,
                      modelAnswer: draft.layout === "essay_question" ? e.target.value : draft.questionData?.modelAnswer,
                    },
                  })
                }
                className="w-full p-2 rounded-lg bg-slate-950 border border-slate-700 text-emerald-300"
              />
            </div>
          </div>
        )}

        {/* Bullets Editor */}
        <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-black text-slate-200">النقاط ({draft.bullets?.length || 0})</span>
            <button
              type="button"
              onClick={() => patch({ bullets: [...(draft.bullets || []), "نقطة جديدة"] })}
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-400 font-bold flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> إضافة
            </button>
          </div>
          {(draft.bullets || []).map((b, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input
                type="text"
                value={b}
                onChange={(e) => {
                  const next = [...(draft.bullets || [])];
                  next[i] = e.target.value;
                  patch({ bullets: next });
                }}
                className="flex-1 h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
              />
              <button
                type="button"
                onClick={() => patch({ bullets: (draft.bullets || []).filter((_, idx) => idx !== i) })}
                className="p-1.5 text-rose-400 hover:bg-rose-500/15 rounded-lg"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        {/* Cards / Items Editor */}
        <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-black text-slate-200">البطاقات / العناصر ({draft.items?.length || 0})</span>
            <button
              type="button"
              onClick={() =>
                patch({ items: [...(draft.items || []), { title: "عنوان البطاقة", body: "تفاصيل مختصرة" }] })
              }
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-400 font-bold flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> إضافة
            </button>
          </div>
          {(draft.items || []).map((it, i) => (
            <div key={i} className="p-2 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={it.title}
                  onChange={(e) => {
                    const next = [...(draft.items || [])];
                    next[i] = { ...next[i], title: e.target.value };
                    patch({ items: next });
                  }}
                  placeholder="العنوان"
                  className="flex-1 h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold"
                />
                <input
                  type="text"
                  value={it.metric || ""}
                  onChange={(e) => {
                    const next = [...(draft.items || [])];
                    next[i] = { ...next[i], metric: e.target.value };
                    patch({ items: next });
                  }}
                  placeholder="رقم/نسبة"
                  className="w-20 h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-sky-300 font-mono"
                />
                <button
                  type="button"
                  onClick={() => patch({ items: (draft.items || []).filter((_, idx) => idx !== i) })}
                  className="p-1 text-rose-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                type="text"
                value={it.body}
                onChange={(e) => {
                  const next = [...(draft.items || [])];
                  next[i] = { ...next[i], body: e.target.value };
                  patch({ items: next });
                }}
                placeholder="الشرح المختصر"
                className="w-full h-8 px-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-300"
              />
            </div>
          ))}
        </div>

        {/* Chart Data Editor */}
        {isChartLayout && (
          <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-indigo-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-black text-indigo-300">الرسم البياني التفاعلي (SVG Chart)</span>
              <select
                value={draft.chartData?.type || "bar"}
                onChange={(e) =>
                  patch({
                    chartData: {
                      type: e.target.value as "bar" | "line" | "pie",
                      unit: draft.chartData?.unit || "%",
                      series: draft.chartData?.series || [
                        { label: "عنصر 1", value: 65 },
                        { label: "عنصر 2", value: 85 },
                      ],
                    },
                  })
                }
                className="h-7 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-bold"
              >
                <option value="bar">أعمدة (Bar)</option>
                <option value="line">خط بياني (Line)</option>
                <option value="pie">دائري (Donut)</option>
              </select>
            </div>
            {(draft.chartData?.series || []).map((pt, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={pt.label}
                  onChange={(e) => {
                    const next = [...(draft.chartData?.series || [])];
                    next[i] = { ...next[i], label: e.target.value };
                    patch({ chartData: { type: draft.chartData?.type || "bar", unit: draft.chartData?.unit, series: next } });
                  }}
                  className="flex-1 h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                />
                <input
                  type="number"
                  value={pt.value}
                  onChange={(e) => {
                    const next = [...(draft.chartData?.series || [])];
                    next[i] = { ...next[i], value: Number(e.target.value) || 0 };
                    patch({ chartData: { type: draft.chartData?.type || "bar", unit: draft.chartData?.unit, series: next } });
                  }}
                  className="w-20 h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-sky-300 font-mono"
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                patch({
                  chartData: {
                    type: draft.chartData?.type || "bar",
                    unit: draft.chartData?.unit || "",
                    series: [...(draft.chartData?.series || []), { label: "بيان جديد", value: 50 }],
                  },
                })
              }
              className="px-2.5 py-1 rounded-lg bg-slate-800 text-sky-400 font-bold"
            >
              + إضافة قيمة للرسم
            </button>
          </div>
        )}

        {/* Code Block Editor */}
        {isCodeLayout && (
          <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2">
            <div className="font-black text-emerald-300">الكود البرمجي</div>
            <textarea
              rows={5}
              dir="ltr"
              value={draft.codeBlock?.code || ""}
              onChange={(e) =>
                patch({
                  codeBlock: {
                    language: draft.codeBlock?.language || "javascript",
                    steps: draft.codeBlock?.steps || [],
                    code: e.target.value,
                  },
                })
              }
              className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-emerald-200"
            />
          </div>
        )}

        {/* AI Illustration Generator */}
        <div className="p-3.5 rounded-2xl bg-indigo-950/40 border border-indigo-500/30 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-black text-indigo-300 flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4" />
              صورة توضيحية للشريحة (AI Image Agent)
            </span>
            {draft.imageUrl && (
              <button
                type="button"
                onClick={() => patch({ imageUrl: undefined })}
                className="text-rose-400 hover:underline font-bold"
              >
                إزالة
              </button>
            )}
          </div>
          {draft.imageUrl && (
            <img src={draft.imageUrl} alt="Slide visual" className="w-full h-28 object-cover rounded-xl border border-slate-700" />
          )}
          <input
            type="text"
            value={customImgPrompt}
            onChange={(e) => setCustomImgPrompt(e.target.value)}
            placeholder="وصف اختياري للصورة المطلوبة (أو اتركه فارغاً للتوليد التلقائي)..."
            className="w-full h-9 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white"
          />
          <button
            type="button"
            disabled={generatingImg}
            onClick={handleGenerateAiImage}
            className="w-full h-9 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-extrabold flex items-center justify-center gap-2"
          >
            {generatingImg ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{generatingImg ? "جاري رسم الصورة بالذكاء الاصطناعي..." : "توليد صورة تعليمية لهذه الشريحة"}</span>
          </button>
          {imgError && <p className="text-[11px] text-rose-400 font-bold">{imgError}</p>}
        </div>

        {/* Speaker Notes & Source Reference */}
        <div className="space-y-2">
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">ملاحظات المعلم (Speaker Notes)</label>
            <textarea
              rows={2}
              value={draft.speakerNotes || ""}
              onChange={(e) => patch({ speakerNotes: e.target.value })}
              className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-200"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">المرجع / المصدر</label>
            <input
              type="text"
              value={draft.sourceRef || ""}
              onChange={(e) => patch({ sourceRef: e.target.value })}
              className="w-full h-9 px-3 rounded-xl bg-slate-900 border border-slate-700 text-sky-300"
            />
          </div>
        </div>
      </div>

      {/* Footer Save */}
      <div className="p-3.5 border-t border-slate-800 bg-[#131C31] flex items-center gap-2">
        <button
          type="button"
          onClick={() => onSaveAndClose(draft)}
          className="flex-1 h-10 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center justify-center gap-2"
        >
          <Save className="w-4 h-4" />
          <span>حفظ تعديلات الشريحة</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold"
        >
          إغلاق
        </button>
      </div>
    </div>
  );
};
