import { useEffect, useState, useCallback, useMemo } from "react";
import {
  Activity,
  AlertTriangle,
  BookCheck,
  CalendarCheck2,
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Target,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import type { StudentProgressCountersData } from "@/components/platform/StudentProgressCountersCard";

interface RadarStudentRow extends StudentProgressCountersData {
  studentId: number;
  name: string;
  phone: string;
  stage: string;
  status: "committed" | "fluctuating" | "at_risk";
}

interface RadarResponse {
  trackingStartAt: string;
  totals: {
    all: number;
    committed: number;
    fluctuating: number;
    atRisk: number;
  };
  students: RadarStudentRow[];
}

export function AdminProgressRadarCard() {
  const { toast } = useToast();
  const [data, setData] = useState<RadarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "committed" | "fluctuating" | "at_risk">("all");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/admin/learning/progress-radar", {
        credentials: "include",
      });
      if (!res.ok) throw new Error("فشل تحميل رادار التقدم");
      const json = (await res.json()) as RadarResponse;
      setData(json);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleResetNow = async () => {
    const ok = window.confirm(
      "هل تريد تعيين لحظة الآن كبداية جديدة لاحتساب جميع العدادات (الواجب + الدخول + الاختبارات)؟ لن تُحذف أي سجلات تاريخية قديمة.",
    );
    if (!ok) return;
    try {
      setResetting(true);
      const res = await fetch("/api/admin/learning/progress-radar/reset-start-date", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error("تعذر تحديث تاريخ البداية");
      toast({ title: "تم بدء دورة احتساب جديدة من هذه اللحظة بنجاح" });
      await load();
    } catch (err: any) {
      toast({
        title: "خطأ في التحديث",
        description: err?.message || "تعذر إعادة ضبط تاريخ البداية",
        variant: "destructive",
      });
    } finally {
      setResetting(false);
    }
  };

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.students.filter((st) => {
      if (statusFilter !== "all" && st.status !== statusFilter) return false;
      if (!q) return true;
      return (
        st.name.toLowerCase().includes(q) ||
        st.phone.toLowerCase().includes(q) ||
        st.stage.toLowerCase().includes(q)
      );
    });
  }, [data, statusFilter, search]);

  const visibleRows = expanded ? filtered : filtered.slice(0, 15);

  const formattedStart = useMemo(() => {
    if (!data?.trackingStartAt) return "—";
    try {
      return new Intl.DateTimeFormat("ar-EG", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(data.trackingStartAt));
    } catch {
      return data.trackingStartAt.slice(0, 16);
    }
  }, [data?.trackingStartAt]);

  return (
    <section
      dir="rtl"
      className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden space-y-4 p-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-border">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <h2 className="text-base sm:text-lg font-black text-foreground">
              رادار متابعة قدرة وانضباط الطلاب (العدادات الثلاثة)
            </h2>
          </div>
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <CalendarCheck2 className="h-3.5 w-3.5 text-primary" />
            <span>نقطة بداية الاحتساب الحالية:</span>
            <strong className="text-foreground">{formattedStart}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void load()}
            disabled={loading}
            className="h-8 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>تحديث</span>
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => void handleResetNow()}
            disabled={resetting}
            className="h-8 text-xs font-bold gap-1.5 cursor-pointer"
          >
            {resetting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
            <span>بدء دورة احتساب جديدة من الآن</span>
          </Button>
        </div>
      </div>

      {/* Summary KPIs */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={`rounded-xl border p-3 text-right transition cursor-pointer ${
              statusFilter === "all" ? "border-primary bg-primary/5" : "border-border bg-background"
            }`}
          >
            <div className="text-[11px] font-bold text-muted-foreground">إجمالي الطلاب المفعلين</div>
            <div className="text-2xl font-black tabular-nums text-foreground mt-0.5">{data.totals.all}</div>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("committed")}
            className={`rounded-xl border p-3 text-right transition cursor-pointer ${
              statusFilter === "committed"
                ? "border-emerald-500 bg-emerald-500/10"
                : "border-border bg-background"
            }`}
          >
            <div className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> ملتزم ومتفوق
            </div>
            <div className="text-2xl font-black tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {data.totals.committed}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("fluctuating")}
            className={`rounded-xl border p-3 text-right transition cursor-pointer ${
              statusFilter === "fluctuating"
                ? "border-amber-500 bg-amber-500/10"
                : "border-border bg-background"
            }`}
          >
            <div className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400">
              <Activity className="h-3.5 w-3.5" /> متذبذب
            </div>
            <div className="text-2xl font-black tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
              {data.totals.fluctuating}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("at_risk")}
            className={`rounded-xl border p-3 text-right transition cursor-pointer ${
              statusFilter === "at_risk"
                ? "border-rose-500 bg-rose-500/10"
                : "border-border bg-background"
            }`}
          >
            <div className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
              <AlertTriangle className="h-3.5 w-3.5" /> يحتاج متابعة
            </div>
            <div className="text-2xl font-black tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
              {data.totals.atRisk}
            </div>
          </button>
        </div>
      )}

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث باسم الطالب أو الهاتف أو المرحلة..."
          className="w-full h-9 pr-9 pl-3 rounded-xl border border-border bg-background text-xs font-medium text-foreground focus:outline-none focus:border-primary"
        />
      </div>

      {/* Table */}
      {loading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>جاري حساب عدادات الطلاب...</span>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="border-b border-border text-muted-foreground bg-muted/30">
                <th className="py-2.5 px-3 font-bold">الطالب</th>
                <th className="py-2.5 px-3 font-bold">
                  <span className="inline-flex items-center gap-1">
                    <BookCheck className="h-3.5 w-3.5" /> الواجب
                  </span>
                </th>
                <th className="py-2.5 px-3 font-bold">
                  <span className="inline-flex items-center gap-1">
                    <Activity className="h-3.5 w-3.5" /> أيام الدخول
                  </span>
                </th>
                <th className="py-2.5 px-3 font-bold">
                  <span className="inline-flex items-center gap-1">
                    <Target className="h-3.5 w-3.5" /> الاختبارات
                  </span>
                </th>
                <th className="py-2.5 px-3 font-bold">أسئلة الدروس</th>
                <th className="py-2.5 px-3 font-bold">المؤشر العام</th>
                <th className="py-2.5 px-3 font-bold">التصنيف</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleRows.map((row) => (
                <tr key={row.studentId} className="hover:bg-muted/20 transition">
                  <td className="py-2.5 px-3">
                    <div className="font-extrabold text-foreground">{row.name}</div>
                    <div className="text-[10.5px] text-muted-foreground tabular-nums">{row.phone}</div>
                  </td>
                  <td className="py-2.5 px-3 tabular-nums font-semibold">
                    {row.homework.completedCount} / {row.homework.availableCount}
                    {row.homework.avgScore !== null && (
                      <span className="text-muted-foreground mr-1">({row.homework.avgScore}%)</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 tabular-nums font-semibold">
                    {row.activity.activeDays} / {row.activity.elapsedDays} يوم
                    {row.activity.currentStreak > 0 && (
                      <span className="text-emerald-600 dark:text-emerald-400 mr-1.5 text-[10.5px] font-bold">
                        • {row.activity.currentStreak} متتالي
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 tabular-nums font-semibold">
                    {row.exams.completedCount} اختبار
                    {row.exams.avgScore !== null && (
                      <span className="text-muted-foreground mr-1">({row.exams.avgScore}%)</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 tabular-nums font-semibold">
                    {row.lessonPractice.solvedCount} سؤال
                  </td>
                  <td className="py-2.5 px-3 tabular-nums font-black text-foreground">
                    {row.isDayOne ? "جديد" : `${row.overallScore}%`}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                        row.status === "committed"
                          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : row.status === "fluctuating"
                            ? "border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                            : "border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {row.status === "committed"
                        ? "ملتزم"
                        : row.status === "fluctuating"
                          ? "متذبذب"
                          : "يحتاج متابعة"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filtered.length > 15 && (
            <div className="pt-3 text-center">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                {expanded ? "عرض أقل" : `عرض جميع الطلاب (${filtered.length})`}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
