import { useEffect, useState } from "react";
import { Award, BarChart3, Loader2, RefreshCw, Target, TrendingUp, Users } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AdminDiagnosticOverview {
  totalStudentsDiagnosed: number;
  totalCompletedExams: number;
  avgReadinessPct: number;
  arStudentsCount: number;
  enStudentsCount: number;
  cohortUnits: Array<{
    track: string;
    unit: string;
    avgPct: number;
    studentsCount: number;
  }>;
  students: Array<{
    studentId: number;
    name: string;
    phone: string;
    track: string;
    attempts: number;
    firstPct: number;
    latestPct: number;
    weakestUnit: string;
    planProgressPct: number;
    lastCompletedAt: string | null;
  }>;
  essayCohort?: {
    totalAttempts: number;
    avgScorePct: number;
    weakLessons: Array<{ track: string; lesson: string; avgPct: number; attempts: number }>;
  };
}

export function DiagnosticAdminTab() {
  const [data, setData] = useState<AdminDiagnosticOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [trackFilter, setTrackFilter] = useState<"all" | "ar" | "en">("all");

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/learning/diagnostic/overview", { credentials: "include" });
      if (!res.ok) throw new Error("فشل تحميل بيانات التقييمات التشخيصية");
      setData((await res.json()) as AdminDiagnosticOverview);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filteredStudents = (data?.students || []).filter((s) => trackFilter === "all" || s.track === trackFilter);
  const filteredUnits = (data?.cohortUnits || []).filter((u) => trackFilter === "all" || u.track === trackFilter);

  return (
    <div dir="rtl" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-foreground flex items-center gap-2">
            <Target className="h-5 w-5 text-rose-600" />
            التقييم التشخيصي الشامل وخطط المذاكرة
          </h2>
          <p className="text-xs text-muted-foreground">
            متابعة جاهزية الطلاب، أضعف الوحدات على مستوى الدفعة، والتزام كل طالب بخطة المذاكرة.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {(["all", "ar", "en"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTrackFilter(t)}
              className={`rounded-xl px-3 py-1.5 text-xs font-extrabold border transition cursor-pointer ${
                trackFilter === t
                  ? "bg-rose-600 text-white border-rose-600"
                  : "bg-card text-foreground border-border hover:bg-muted"
              }`}
            >
              {t === "all" ? "الكل" : t === "ar" ? "عربي" : "لغات"}
            </button>
          ))}
          <Button size="sm" variant="outline" onClick={() => void load()} className="rounded-xl gap-1.5 text-xs font-bold cursor-pointer">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            تحديث
          </Button>
        </div>
      </div>

      {loading && !data ? (
        <div className="grid place-items-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-rose-600" />
        </div>
      ) : !data ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-6 text-center text-sm font-bold text-rose-700">
          تعذر تحميل بيانات التقييمات التشخيصية.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground font-bold flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-rose-600" /> طلاب أدّوا التقييم</p>
              <p className="text-2xl font-black mt-1">{data.totalStudentsDiagnosed}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">عربي: {data.arStudentsCount} · لغات: {data.enStudentsCount}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground font-bold flex items-center gap-1.5"><BarChart3 className="h-3.5 w-3.5 text-blue-600" /> إجمالي المحاولات المكتملة</p>
              <p className="text-2xl font-black mt-1">{data.totalCompletedExams}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground font-bold flex items-center gap-1.5"><Award className="h-3.5 w-3.5 text-emerald-600" /> متوسط الجاهزية</p>
              <p className="text-2xl font-black mt-1 text-emerald-600">{data.avgReadinessPct}%</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground font-bold flex items-center gap-1.5"><TrendingUp className="h-3.5 w-3.5 text-amber-600" /> أضعف وحدة للدفعة</p>
              <p className="text-xs font-black mt-2 truncate">{filteredUnits[0]?.unit || "—"}</p>
              {filteredUnits[0] && <p className="text-[11px] text-rose-600 font-bold">{filteredUnits[0].avgPct}% متوسط</p>}
            </div>
          </div>

          {filteredUnits.length > 0 && (
            <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
              <h3 className="text-sm font-black">خريطة الوحدات على مستوى الدفعة (من الأضعف للأقوى)</h3>
              <div className="space-y-2.5">
                {filteredUnits.map((u) => (
                  <div key={`${u.track}-${u.unit}`} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>[{u.track === "en" ? "لغات" : "عربي"}] {u.unit}</span>
                      <span>{u.avgPct}% ({u.studentsCount} طالب)</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className={`h-full rounded-full ${u.avgPct >= 80 ? "bg-emerald-600" : u.avgPct >= 60 ? "bg-amber-500" : "bg-rose-600"}`}
                        style={{ width: `${Math.max(4, u.avgPct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-border bg-card overflow-hidden">
            <div className="p-4 border-b border-border flex items-center justify-between">
              <h3 className="text-sm font-black">الطلاب وخطط مذاكرتهم ({filteredStudents.length})</h3>
            </div>
            {filteredStudents.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground font-semibold">
                لم يكمل أي طالب التقييم التشخيصي الشامل بعد في هذا المسار.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right">
                  <thead className="bg-muted/50 text-muted-foreground font-extrabold">
                    <tr>
                      <th className="p-3">الطالب</th>
                      <th className="p-3">المسار</th>
                      <th className="p-3">الجاهزية</th>
                      <th className="p-3">التطور</th>
                      <th className="p-3">أضعف وحدة</th>
                      <th className="p-3">التزام الخطة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredStudents.map((s) => {
                      const delta = s.latestPct - s.firstPct;
                      return (
                        <tr key={s.studentId} className="hover:bg-muted/30">
                          <td className="p-3 font-bold">
                            <div>{s.name}</div>
                            <div className="text-[10px] text-muted-foreground">{s.phone}</div>
                          </td>
                          <td className="p-3">
                            <span className="rounded-full bg-muted px-2 py-0.5 font-bold">
                              {s.track === "en" ? "لغات" : "عربي"}
                            </span>
                          </td>
                          <td className="p-3 font-black">{s.latestPct}%</td>
                          <td className="p-3 font-bold">
                            {s.attempts > 1 ? (
                              <span className={delta >= 0 ? "text-emerald-600" : "text-rose-600"}>
                                {s.firstPct}% ← {s.latestPct}% ({delta >= 0 ? `+${delta}%` : `${delta}%`})
                              </span>
                            ) : (
                              <span className="text-muted-foreground">محاولة 1</span>
                            )}
                          </td>
                          <td className="p-3 max-w-[200px] truncate">{s.weakestUnit}</td>
                          <td className="p-3 font-extrabold text-blue-600">{s.planProgressPct}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {data.essayCohort && (
            <div className="rounded-2xl border border-blue-200/80 bg-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-foreground">إحصائيات تدريب المقالي الذكي (مع إيدو)</h3>
                  <p className="text-[11px] text-muted-foreground">
                    إجمالي محاولات التصحيح الفوري: <strong>{data.essayCohort.totalAttempts}</strong> · متوسط الدرجة العام:{" "}
                    <strong className="text-[#2563EB]">{data.essayCohort.avgScorePct}%</strong>
                  </p>
                </div>
              </div>
              {data.essayCohort.weakLessons.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-extrabold text-muted-foreground">أضعف الدروس في إجابات المقالي:</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {data.essayCohort.weakLessons.map((wl, i) => (
                      <div key={i} className="rounded-xl border border-border bg-background px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold truncate">[{wl.track === "en" ? "لغات" : "عربي"}] {wl.lesson}</span>
                        <span className="font-black text-rose-600 shrink-0">{wl.avgPct}% ({wl.attempts})</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
