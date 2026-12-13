import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface GuestLead {
  studentId: number;
  name: string;
  phone: string | null;
  track: string;
  referredByName: string | null;
  trialsUsed: number;
  maxTrials: number;
  bestScore: number;
  totalCorrect: number;
  lastPlayedAt: string;
  createdAt: string;
}

export function GuestChallengersTab() {
  const [leads, setLeads] = useState<GuestLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [trackFilter, setTrackFilter] = useState<"all" | "ar" | "en">("all");
  const [trialFilter, setTrialFilter] = useState<"all" | "exhausted" | "active">("all");

  const loadLeads = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/duels/analytics", { credentials: "include" });
      if (!res.ok) throw new Error("تعذر تحميل بيانات المتحدين من برا المنصة");
      const data = await res.json();
      setLeads(Array.isArray(data?.guestLeads) ? data.guestLeads : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeads();
  }, [loadLeads]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (trackFilter !== "all" && l.track !== trackFilter) return false;
      if (trialFilter === "exhausted" && l.trialsUsed < l.maxTrials) return false;
      if (trialFilter === "active" && l.trialsUsed >= l.maxTrials) return false;
      if (q) {
        const hay = `${l.name || ""} ${l.phone || ""} ${l.referredByName || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leads, search, trackFilter, trialFilter]);

  const arCount = leads.filter((l) => l.track === "ar").length;
  const enCount = leads.filter((l) => l.track === "en").length;
  const exhaustedCount = leads.filter((l) => l.trialsUsed >= l.maxTrials).length;

  return (
    <div className="space-y-5" dir="rtl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-foreground flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-emerald-600" />
            المتحدّين من برا المنصة (فرص اشتراك جديدة)
          </h1>
          <p className="text-xs text-slate-500 font-semibold mt-0.5">
            كل طالب غير مشترك دخل من رابط دعوة صاحبه وجرب التحدي (بحد أقصى 3 تجارب مجانية) — متسجل بالاسم والموبايل ومين دعاه.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void loadLeads()}
          disabled={loading}
          className="rounded-xl font-bold text-xs gap-1.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          تحديث القائمة
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4">
          <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
            <Users className="h-4 w-4 text-emerald-600" /> إجمالي الضيوف
          </p>
          <p className="text-2xl font-black mt-1 tabular-nums">{leads.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4">
          <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-[#2563EB]" /> مسار العام (عربي)
          </p>
          <p className="text-2xl font-black mt-1 tabular-nums text-[#2563EB]">{arCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4">
          <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-indigo-600" /> مسار اللغات
          </p>
          <p className="text-2xl font-black mt-1 tabular-nums text-indigo-600">{enCount}</p>
        </div>
        <div className="rounded-2xl border border-rose-200/80 dark:border-rose-500/30 bg-rose-50/40 dark:bg-rose-500/10 p-4">
          <p className="text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4" /> خلّصوا الـ 3 تجارب (جاهزين للاشتراك!)
          </p>
          <p className="text-2xl font-black mt-1 tabular-nums text-rose-600 dark:text-rose-300">{exhaustedCount}</p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم الضيف أو رقم الموبايل أو اسم الداعي..."
            className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50 pr-9 pl-3 text-xs font-semibold focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              ["all", "كل المسارات"],
              ["ar", "العام"],
              ["en", "اللغات"],
            ] as const
          ).map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              onClick={() => setTrackFilter(val)}
              className={`h-9 px-3 rounded-xl text-xs font-extrabold transition-colors ${
                trackFilter === val
                  ? "bg-[#2563EB] text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              ["all", "الكل"],
              ["exhausted", "خلصوا الـ 3 تجارب"],
              ["active", "لسه عندهم تجارب"],
            ] as const
          ).map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              onClick={() => setTrialFilter(val)}
              className={`h-9 px-3 rounded-xl text-xs font-extrabold transition-colors ${
                trialFilter === val
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Leads List */}
      {loading && leads.length === 0 ? (
        <div className="py-16 text-center space-y-2 text-slate-500">
          <Loader2 className="h-7 w-7 animate-spin text-[#2563EB] mx-auto" />
          <p className="text-xs font-bold">جاري تحميل المتحدين من برا المنصة...</p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 dark:bg-rose-500/10 p-4 text-center text-xs font-bold text-rose-700">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-1.5">
          <UserPlus className="h-8 w-8 text-slate-400 mx-auto" />
          <p className="text-sm font-black text-foreground">مفيش ضيوف مطابقين للبحث حالياً</p>
          <p className="text-xs text-slate-500 font-semibold">
            أول ما طالب يبعت رابط غرفته (`/play/XXXX`) لصاحبه ويدخل يلعب، هيتسجل هنا تلقائياً باسمه وموبايله!
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-extrabold">
                <tr>
                  <th className="py-3 px-4">الضيف</th>
                  <th className="py-3 px-4">الموبايل</th>
                  <th className="py-3 px-4">المسار</th>
                  <th className="py-3 px-4">بدعوة من</th>
                  <th className="py-3 px-4">التجارب</th>
                  <th className="py-3 px-4">أفضل نتيجة</th>
                  <th className="py-3 px-4">آخر دخول</th>
                  <th className="py-3 px-4 text-center">تواصل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filtered.map((lead) => {
                  const waPhone = String(lead.phone || "").replace(/\D/g, "");
                  const waFormatted = waPhone.startsWith("0") ? `2${waPhone}` : waPhone;
                  const waMsg = `أهلاً يا ${lead.name}، شوفنا مشاركتك الجميلة في تحدّي منصة د. محمود المهدي! لو حابب تشترك وتفتح المنهج كله والألعاب بدون حدود، ابعتلنا هنا.`;
                  const dateLabel = lead.lastPlayedAt
                    ? new Date(lead.lastPlayedAt).toLocaleDateString("ar-EG", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "—";

                  return (
                    <tr key={lead.studentId} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                      <td className="py-3 px-4 font-black text-foreground whitespace-nowrap">{lead.name}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span dir="ltr" className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                          <Phone className="h-3 w-3 text-slate-400" />
                          {lead.phone || "—"}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold ${
                            lead.track === "en"
                              ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                              : "bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-blue-300"
                          }`}
                        >
                          {lead.track === "en" ? "لغات" : "عام"}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {lead.referredByName || "—"}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${
                            lead.trialsUsed >= lead.maxTrials
                              ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                              : "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                          }`}
                        >
                          {lead.trialsUsed} / {lead.maxTrials}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 font-black text-[#2563EB] tabular-nums">
                          <Trophy className="h-3.5 w-3.5 text-amber-500" />
                          {lead.bestScore} نقطة ({lead.totalCorrect} صح)
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 font-semibold whitespace-nowrap">{dateLabel}</td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {waFormatted.length >= 10 ? (
                          <a
                            href={`https://wa.me/${waFormatted}?text=${encodeURIComponent(waMsg)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-[11px] font-extrabold transition-colors"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            واتساب
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
