import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BellRing,
  Building2,
  CalendarClock,
  CheckCircle2,
  Download,
  Edit2,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { AdminConfirmDialog } from "../dashboard/AdminConfirmDialog";

interface NextSessionItem {
  id: number;
  centerName: string;
  appointmentSlot: string | null;
  title: string;
  sessionDate: string | null;
  requirements: string;
  notes: string | null;
  attachmentName: string | null;
  attachmentMimeType: string | null;
  attachmentSizeBytes: number | null;
  hasAttachment: boolean;
  isPublished: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CenterDirectoryEntry {
  name: string;
  studentCount: number;
  slots: string[];
}

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateTimeAr(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("ar-EG", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

export function NextSessionAdminTab() {
  const { toast } = useToast();
  const [items, setItems] = useState<NextSessionItem[]>([]);
  const [centers, setCenters] = useState<CenterDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [filterCenter, setFilterCenter] = useState<string>("all");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NextSessionItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resendingId, setResendingId] = useState<number | null>(null);

  // Form state
  const [centerName, setCenterName] = useState<string>("ALL");
  const [appointmentSlot, setAppointmentSlot] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const [sessionDate, setSessionDate] = useState<string>("");
  const [requirements, setRequirements] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [isPublished, setIsPublished] = useState<boolean>(true);
  const [sendNotification, setSendNotification] = useState<boolean>(true);
  const [file, setFile] = useState<File | null>(null);
  const [existingAttachmentName, setExistingAttachmentName] = useState<string | null>(null);
  const [removeAttachment, setRemoveAttachment] = useState<boolean>(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/learning/next-sessions", {
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "تعذر تحميل بيانات الحصة الجاية.");
      }
      const data = (await res.json()) as {
        items: NextSessionItem[];
        centers: CenterDirectoryEntry[];
      };
      setItems(data.items || []);
      setCenters(data.centers || []);
      if (data.centers?.length && centerName === "ALL" && editingId === null) {
        // Keep ALL as default unless user chooses a specific center
      }
    } catch (err) {
      toast({
        variant: "destructive",
        title: "خطأ في التحميل",
        description: err instanceof Error ? err.message : "حاول مرة أخرى.",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedCenterObj = useMemo(
    () => centers.find((c) => c.name === centerName) || null,
    [centers, centerName],
  );

  const totalCenterStudents = useMemo(
    () => centers.reduce((sum, c) => sum + c.studentCount, 0),
    [centers],
  );

  const resetForm = () => {
    setEditingId(null);
    setCenterName("ALL");
    setAppointmentSlot("");
    setTitle("");
    setSessionDate("");
    setRequirements("");
    setNotes("");
    setIsPublished(true);
    setSendNotification(true);
    setFile(null);
    setExistingAttachmentName(null);
    setRemoveAttachment(false);
  };

  const startEdit = (item: NextSessionItem) => {
    setEditingId(item.id);
    setCenterName(item.centerName);
    setAppointmentSlot(item.appointmentSlot || "");
    setTitle(item.title);
    setSessionDate(item.sessionDate || "");
    setRequirements(item.requirements);
    setNotes(item.notes || "");
    setIsPublished(item.isPublished);
    setSendNotification(false);
    setFile(null);
    setExistingAttachmentName(item.attachmentName);
    setRemoveAttachment(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !requirements.trim()) {
      toast({
        variant: "destructive",
        title: "بيانات ناقصة",
        description: "اكتب عنوان الحصة والمطلوب من الطلاب قبل الحفظ.",
      });
      return;
    }

    setSaving(true);
    try {
      const formData = new FormData();
      formData.append("centerName", centerName);
      formData.append("appointmentSlot", centerName === "ALL" ? "" : appointmentSlot.trim());
      formData.append("title", title.trim());
      formData.append("sessionDate", sessionDate.trim());
      formData.append("requirements", requirements.trim());
      formData.append("notes", notes.trim());
      formData.append("isPublished", String(isPublished));
      if (editingId) {
        formData.append("resendNotification", String(sendNotification));
        if (removeAttachment) formData.append("removeAttachment", "true");
      } else {
        formData.append("sendNotification", String(sendNotification));
      }
      if (file) {
        formData.append("attachment", file);
      }

      const url = editingId
        ? `/api/admin/learning/next-sessions/${editingId}`
        : "/api/admin/learning/next-sessions";
      const res = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        credentials: "include",
        body: formData,
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || "تعذر حفظ مطلوب الحصة الجاية.");
      }

      const notifiedCount = Number(body.notifiedCount || 0);
      toast({
        title: editingId ? "تم تحديث مطلوب الحصة الجاية" : "تم رفع مطلوب الحصة الجاية بنجاح",
        description:
          notifiedCount > 0
            ? `تم إرسال إشعار فوري إلى ${notifiedCount} طالب في السنتر المختار.`
            : isPublished && sendNotification
              ? "تم الحفظ بنجاح (لا يوجد طلاب معتمدين مسجلين حاليًا بهذا السنتر)."
              : "تم الحفظ بنجاح.",
      });

      resetForm();
      await loadData();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "تعذر الحفظ",
        description: err instanceof Error ? err.message : "حاول مرة أخرى.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (item: NextSessionItem) => {
    try {
      const fd = new FormData();
      fd.append("isPublished", String(!item.isPublished));
      const res = await fetch(`/api/admin/learning/next-sessions/${item.id}`, {
        method: "PATCH",
        credentials: "include",
        body: fd,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "تعذر تحديث حالة النشر.");
      toast({
        title: !item.isPublished ? "تم النشر للطلاب" : "تم إخفاء المنشور",
        description:
          !item.isPublished && body.notifiedCount > 0
            ? `تم إشعار ${body.notifiedCount} طالب.`
            : undefined,
      });
      await loadData();
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "حدث خطأ.",
      });
    }
  };

  const handleResendNotification = async (item: NextSessionItem) => {
    setResendingId(item.id);
    try {
      const fd = new FormData();
      fd.append("resendNotification", "true");
      const res = await fetch(`/api/admin/learning/next-sessions/${item.id}`, {
        method: "PATCH",
        credentials: "include",
        body: fd,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "تعذر إرسال الإشعار.");
      toast({
        title: "تم إرسال الإشعار",
        description: `وصل الإشعار إلى ${Number(body.notifiedCount || 0)} طالب.`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "حدث خطأ.",
      });
    } finally {
      setResendingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/learning/next-sessions/${deleteTarget.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "تعذر الحذف.");
      toast({ title: "تم الحذف بنجاح" });
      if (editingId === deleteTarget.id) resetForm();
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "حدث خطأ.",
      });
    } finally {
      setDeleting(false);
    }
  };

  const filteredItems = useMemo(() => {
    if (filterCenter === "all") return items;
    return items.filter((item) => item.centerName === filterCenter);
  }, [items, filterCenter]);

  const publishedCount = items.filter((i) => i.isPublished).length;

  return (
    <div className="space-y-6 pb-10" dir="rtl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-gradient-to-l from-indigo-500/10 via-blue-500/5 to-transparent p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
            <CalendarClock className="h-6 w-6" />
          </span>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
              إدارة «الحصة الجاية» لكل سنتر
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 font-medium">
              ارفع المطلوب من الطلاب الحصة الجاية لكل سنتر (ومرفق اختياري)، ويصل إشعار فوري لطلاب السنتر تلقائيًا.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void loadData()}
          disabled={loading}
          className="gap-1.5 rounded-xl font-bold"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          تحديث
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-card p-4 flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div>
            <span className="block text-xs font-bold text-slate-500">إجمالي المنشورات</span>
            <strong className="text-xl font-black text-slate-900 dark:text-white">{items.length}</strong>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-card p-4 flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div>
            <span className="block text-xs font-bold text-slate-500">منشور للطلاب</span>
            <strong className="text-xl font-black text-slate-900 dark:text-white">{publishedCount}</strong>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-card p-4 flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">
            <Building2 className="h-5 w-5" />
          </span>
          <div>
            <span className="block text-xs font-bold text-slate-500">السناتر المسجّلة</span>
            <strong className="text-xl font-black text-slate-900 dark:text-white">{centers.length}</strong>
          </div>
        </div>
      </div>

      {/* Create / Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-card p-5 space-y-4 shadow-2xs"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-indigo-600" />
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              {editingId ? "تعديل مطلوب الحصة الجاية" : "إضافة مطلوب جديد للحصة الجاية"}
            </h3>
          </div>
          {editingId && (
            <Button type="button" variant="ghost" size="sm" onClick={resetForm} className="gap-1 text-xs font-bold">
              <X className="h-4 w-4" />
              إلغاء التعديل
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-black text-slate-700 dark:text-slate-300">
              السنتر المستهدف *
            </label>
            <select
              value={centerName}
              onChange={(e) => {
                setCenterName(e.target.value);
                setAppointmentSlot("");
              }}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 py-2.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">كل السناتر ({totalCenterStudents} طالب)</option>
              {centers.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.studentCount} طالب)
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-black text-slate-700 dark:text-slate-300">
              المجموعة / الميعاد (اختياري)
            </label>
            <select
              value={appointmentSlot}
              onChange={(e) => setAppointmentSlot(e.target.value)}
              disabled={centerName === "ALL"}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 py-2.5 text-sm font-bold disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">كل مجموعات السنتر</option>
              {(selectedCenterObj?.slots || []).map((slot) => (
                <option key={slot} value={slot}>
                  {slot}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-black text-slate-700 dark:text-slate-300">
              تاريخ الحصة الجاية (اختياري)
            </label>
            <input
              type="date"
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 py-2 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-black text-slate-700 dark:text-slate-300">
            عنوان الحصة / الموضوع *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="مثال: مطلوب حصة الأسبوع الجاي — مراجعة الوحدة الثانية + امتحان شامل"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3.5 py-2.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            required
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-black text-slate-700 dark:text-slate-300">
            المطلوب من الطلاب (اكتب كل نقطة في سطر جديد لتظهر كقائمة منظمة) *
          </label>
          <textarea
            rows={5}
            value={requirements}
            onChange={(e) => setRequirements(e.target.value)}
            placeholder={"مثال:\n- حل صفحات 24 إلى 28 في ملزمة التدريبات\n- مراجعة درس التشفير قبل الحصة (امتحان 10 دقائق)\n- إحضار الكشكول والملزمة"}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3.5 py-2.5 text-sm font-semibold leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
            required
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-black text-slate-700 dark:text-slate-300">
              ملاحظات إضافية (اختياري)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: الحضور قبل الميعاد بـ 10 دقائق لتسليم الواجب"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-black text-slate-700 dark:text-slate-300">
              مرفق اختياري (PDF أو صورة أو ملف Word)
            </label>
            <div className="flex items-center gap-2">
              <label className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer hover:border-indigo-500 transition">
                <Upload className="h-4 w-4 text-indigo-600" />
                <span className="truncate">
                  {file
                    ? `${file.name} (${formatFileSize(file.size)})`
                    : existingAttachmentName && !removeAttachment
                      ? `المرفق الحالي: ${existingAttachmentName}`
                      : "اضغط لاختيار ملف (حتى 50MB)"}
                </span>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.ppt,.pptx,.txt,.zip"
                  className="hidden"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] || null;
                    setFile(picked);
                    if (picked) setRemoveAttachment(false);
                  }}
                />
              </label>
              {(file || (existingAttachmentName && !removeAttachment)) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFile(null);
                    if (existingAttachmentName) setRemoveAttachment(true);
                  }}
                  className="text-rose-600 hover:text-rose-700 px-2"
                  title="إزالة المرفق"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-black text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="h-4 w-4 rounded accent-indigo-600"
              />
              نشر فورًا في تاب «الحصة الجاية» عند الطلاب
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-black text-indigo-700 dark:text-indigo-300 cursor-pointer">
              <input
                type="checkbox"
                checked={sendNotification}
                onChange={(e) => setSendNotification(e.target.checked)}
                disabled={!isPublished}
                className="h-4 w-4 rounded accent-indigo-600"
              />
              <BellRing className="h-3.5 w-3.5" />
              {editingId ? "إعادة إرسال إشعار للطلاب بعد التعديل" : "إرسال إشعار فوري لطلاب السنتر"}
            </label>
          </div>

          <Button
            type="submit"
            disabled={saving}
            className="gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black px-5"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {editingId ? "حفظ التعديلات" : "رفع ونشر للسنتر"}
          </Button>
        </div>
      </form>

      {/* Filter + List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="h-4 w-4 text-indigo-600" />
            المنشورات المرفوعة ({filteredItems.length})
          </h3>
          <select
            value={filterCenter}
            onChange={(e) => setFilterCenter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-card px-3 py-1.5 text-xs font-bold"
          >
            <option value="all">كل السناتر</option>
            <option value="ALL">الموجّه لكل السناتر</option>
            {centers.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="grid place-items-center py-14 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-card">
            <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-card p-10 text-center space-y-2">
            <CalendarClock className="h-9 w-9 mx-auto text-slate-400" />
            <p className="text-sm font-black text-slate-700 dark:text-slate-300">
              لا يوجد مطلوب مرفوع للحصة الجاية حتى الآن.
            </p>
            <p className="text-xs text-slate-500">
              استخدم النموذج بالأعلى لرفع مطلوب الحصة الجاية لأي سنتر وسيصل إشعار فوري لطلابه.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-card p-4 sm:p-5 space-y-3 shadow-2xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25 px-2.5 py-0.5 text-[11px] font-black">
                        <Building2 className="h-3 w-3" />
                        {item.centerName === "ALL" ? "جميع السناتر" : item.centerName}
                      </span>
                      {item.appointmentSlot && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2.5 py-0.5 text-[11px] font-bold">
                          <Users className="h-3 w-3" />
                          {item.appointmentSlot}
                        </span>
                      )}
                      {item.sessionDate && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2.5 py-0.5 text-[11px] font-black">
                          <CalendarClock className="h-3 w-3" />
                          الحصة: {item.sessionDate}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                          item.isPublished
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        {item.isPublished ? "منشور" : "مسودة مخفية"}
                      </span>
                    </div>
                    <h4 className="text-base font-black text-slate-900 dark:text-white">{item.title}</h4>
                    <p className="text-[11px] text-slate-500 font-medium">
                      تاريخ الرفع: {formatDateTimeAr(item.createdAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.isPublished && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={resendingId === item.id}
                        onClick={() => void handleResendNotification(item)}
                        className="gap-1 rounded-xl text-xs font-bold text-indigo-700 dark:text-indigo-300"
                        title="إعادة إرسال إشعار لطلاب السنتر"
                      >
                        {resendingId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <BellRing className="h-3.5 w-3.5" />
                        )}
                        إشعار
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleTogglePublish(item)}
                      className="gap-1 rounded-xl text-xs font-bold"
                    >
                      {item.isPublished ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {item.isPublished ? "إخفاء" : "نشر"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => startEdit(item)}
                      className="gap-1 rounded-xl text-xs font-bold"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      تعديل
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDeleteTarget(item)}
                      className="gap-1 rounded-xl text-xs font-bold text-rose-600 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      حذف
                    </Button>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 p-3.5 text-sm font-semibold text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                  {item.requirements}
                </div>

                {item.notes && (
                  <p className="text-xs font-bold text-amber-800 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
                    ملاحظة: {item.notes}
                  </p>
                )}

                {item.hasAttachment && (
                  <div className="flex items-center gap-2 pt-1">
                    <a
                      href={`/api/learning/next-sessions/${item.id}/download`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 px-3 py-1.5 text-xs font-black text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition"
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                      <span>{item.attachmentName || "تحميل المرفق"}</span>
                      {item.attachmentSizeBytes ? (
                        <span className="opacity-70">({formatFileSize(item.attachmentSizeBytes)})</span>
                      ) : null}
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <AdminConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="حذف مطلوب الحصة الجاية"
        description={`هل أنت متأكد من حذف «${deleteTarget?.title || ""}»؟ سيتم حذفه نهائيًا من عند الطلاب.`}
        confirmLabel="حذف نهائي"
        variant="danger"
        isLoading={deleting}
        onConfirm={() => { void handleConfirmDelete(); }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
