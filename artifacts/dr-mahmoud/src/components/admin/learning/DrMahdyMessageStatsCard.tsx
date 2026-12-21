import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  HeartHandshake,
  Loader2,
  MessageSquareQuote,
  MessageSquareText,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";

interface DrMessageResponseRow {
  studentId: number;
  studentName: string;
  grade: string | null;
  choice: string | null;
  replyText: string | null;
  seenAt: string;
  respondedAt: string | null;
}

interface DrMessageStatsResponse {
  messageKey: string;
  totalSeen: number;
  totalResponded: number;
  choiceCounts: Array<{ choice: string; count: number }>;
  responses: DrMessageResponseRow[];
}

type FilterKey = "all" | "with_text" | "seen_only" | `choice:${string}`;

function formatCairoDate(value: string | null): string {
  if (!value) return "";
  try {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return "";
    return new Intl.DateTimeFormat("ar-EG", {
      timeZone: "Africa/Cairo",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(dt);
  } catch {
    return "";
  }
}

function getInitials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ط";
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0]}${parts[1][0]}`;
}

export function DrMahdyMessageStatsCard() {
  const [data, setData] = useState<DrMessageStatsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");

  const load = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("dr_mahmoud_admin_token") || "";
      const res = await fetch("/api/admin/dr-message/stats", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const json = (await res.json()) as DrMessageStatsResponse;
      setData(json);
    } catch {
      // silent fail
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const responses = data?.responses || [];
  const totalSeen = data?.totalSeen ?? 0;
  const totalResponded = data?.totalResponded ?? 0;
  const pct = totalSeen > 0 ? Math.round((totalResponded / totalSeen) * 100) : 0;

  const withTextCount = useMemo(
    () => responses.filter((r) => Boolean(r.replyText && r.replyText.trim().length > 0)).length,
    [responses],
  );
  const seenOnlyCount = useMemo(
    () => responses.filter((r) => !r.respondedAt && !r.choice && !(r.replyText && r.replyText.trim())).length,
    [responses],
  );

  const filteredResponses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return responses.filter((r) => {
      if (filter === "with_text" && !(r.replyText && r.replyText.trim())) return false;
      if (filter === "seen_only" && (r.respondedAt || r.choice || (r.replyText && r.replyText.trim()))) return false;
      if (filter.startsWith("choice:")) {
        const wanted = filter.slice("choice:".length);
        if ((r.choice || "") !== wanted) return false;
      }
      if (!q) return true;
      const hay = `${r.studentName || ""} ${r.grade || ""} ${r.choice || ""} ${r.replyText || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [responses, search, filter]);

  const exportCsv = () => {
    if (!responses.length) return;
    const esc = (v: string | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = ["الطالب", "المرحلة", "الاختيار", "الرد المكتوب", "وقت الرد"];
    const rows = filteredResponses.map((r) => [
      esc(r.studentName),
      esc(r.grade),
      esc(r.choice),
      esc(r.replyText),
      esc(formatCairoDate(r.respondedAt || r.seenAt)),
    ]);
    const csv = "\uFEFF" + [header.join(","), ...rows.map((row) => row.join(","))].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "dr-mahdy-student-replies.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (!data && !loading) return null;

  return (
    <div className="rounded-3xl border border-[#E2E8F0] bg-white p-5 sm:p-6 space-y-5 text-right shadow-xs" dir="rtl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE] text-[#2563EB] border border-[#BFDBFE]">
            <HeartHandshake className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-black text-[#0F172A] flex items-center gap-1.5">
              <span>ردود الطلاب على «رسالة من دكتور المهدي»</span>
              <Sparkles className="h-4 w-4 text-amber-500" />
            </h3>
            <p className="text-xs sm:text-sm text-[#64748B] font-semibold mt-0.5">
              نسبة التفاعل: <span className="text-emerald-700 font-black">{pct}%</span> ({totalResponded} ردّوا من {totalSeen} شافوها)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={filteredResponses.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 py-2 text-xs font-extrabold text-emerald-700 transition cursor-pointer disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            تصدير Excel
          </button>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] px-3 py-2 text-xs font-bold text-[#0F172A] transition cursor-pointer"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            تحديث
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] px-3.5 py-2 text-xs font-extrabold text-white transition cursor-pointer"
          >
            <span>{expanded ? "إخفاء الردود" : "عرض كل الردود"}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#64748B]">
            <Eye className="h-4 w-4 text-[#2563EB]" />
            <span>شافوا الرسالة</span>
          </div>
          <p className="mt-1.5 text-2xl font-black text-[#0F172A]">{totalSeen}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-[#ECFDF5] p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700">
            <MessageSquareText className="h-4 w-4" />
            <span>تفاعلوا وردّوا</span>
          </div>
          <p className="mt-1.5 text-2xl font-black text-emerald-800">{totalResponded}</p>
        </div>
        <div className="rounded-2xl border border-violet-200 bg-violet-50 p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-violet-700">
            <MessageSquareQuote className="h-4 w-4" />
            <span>كتبوا رسالة بإيديهم</span>
          </div>
          <p className="mt-1.5 text-2xl font-black text-violet-800">{withTextCount}</p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-[#EFF6FF] p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#1D4ED8]">
            <Sparkles className="h-4 w-4" />
            <span>نسبة التفاعل</span>
          </div>
          <p className="mt-1.5 text-2xl font-black text-[#1D4ED8]">{pct}%</p>
        </div>
      </div>

      {/* Choice Breakdown Bars */}
      {(data?.choiceCounts?.length || 0) > 0 && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
          <p className="text-xs font-black text-[#0F172A]">توزيع اختيارات الطلاب (اضغط على أي اختيار للتصفية):</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {(data?.choiceCounts || []).map((cc) => {
              const share = totalResponded > 0 ? Math.round((cc.count / totalResponded) * 100) : 0;
              const isSelected = filter === `choice:${cc.choice}`;
              return (
                <button
                  key={cc.choice}
                  type="button"
                  onClick={() => setFilter(isSelected ? "all" : `choice:${cc.choice}`)}
                  className={`text-right rounded-xl border p-3 transition cursor-pointer ${
                    isSelected
                      ? "border-[#2563EB] bg-[#EFF6FF] ring-1 ring-[#2563EB]/25"
                      : "border-[#E2E8F0] bg-white hover:border-[#93C5FD]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold mb-1.5">
                    <span className="text-[#0F172A] leading-snug">{cc.choice}</span>
                    <span className="shrink-0 font-black text-[#2563EB] font-mono">
                      {cc.count} ({share}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#E2E8F0] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
                      style={{ width: `${Math.max(4, share)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Search + Filters + All Replies Grid */}
      {expanded && data && (
        <div className="space-y-4 pt-2 border-t border-[#E2E8F0]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-[#64748B] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث باسم الطالب أو نص الرد..."
                className="w-full h-10 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] focus:bg-white pr-9 pl-3 text-xs font-semibold text-[#0F172A] outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: "all" as const, label: `الكل (${responses.length})` },
                { key: "with_text" as const, label: `كتبوا رسالة (${withTextCount})` },
                { key: "seen_only" as const, label: `شافها فقط (${seenOnlyCount})` },
              ].map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setFilter(chip.key)}
                  className={`rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                    filter === chip.key
                      ? "bg-[#0F172A] text-white"
                      : "border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:bg-[#F1F5F9]"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          <p className="text-[11px] font-bold text-[#64748B]">
            عرض <span className="text-[#0F172A] font-black">{filteredResponses.length}</span> من أصل {responses.length} طالب
          </p>

          {filteredResponses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] py-10 text-center text-xs font-bold text-[#64748B]">
              مفيش نتائج مطابقة للبحث أو الفلتر الحالي.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[680px] overflow-y-auto pl-1">
              {filteredResponses.map((r) => {
                const replied = Boolean(r.respondedAt || r.choice || (r.replyText && r.replyText.trim()));
                const when = formatCairoDate(r.respondedAt || r.seenAt);
                return (
                  <div
                    key={r.studentId}
                    className={`rounded-2xl border p-4 space-y-2.5 transition ${
                      r.replyText && r.replyText.trim()
                        ? "border-emerald-200 bg-gradient-to-bl from-[#ECFDF5]/60 to-white"
                        : "border-[#E2E8F0] bg-[#F8FAFC]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB]/10 text-[#1D4ED8] text-xs font-black">
                          {getInitials(r.studentName)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-black text-[#0F172A] leading-snug break-words">
                            <bdi>{r.studentName}</bdi>
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            {r.grade && (
                              <span className="rounded-full bg-white border border-[#E2E8F0] px-2 py-0.5 text-[10px] font-bold text-[#64748B]">
                                {r.grade}
                              </span>
                            )}
                            {when && (
                              <span className="text-[10px] font-semibold text-[#94A3B8]">
                                {when}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                          replied
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {replied ? "ردّ" : "شافها فقط"}
                      </span>
                    </div>

                    {r.choice && (
                      <div className="inline-flex items-center rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8] leading-snug">
                        {r.choice}
                      </div>
                    )}

                    {r.replyText && r.replyText.trim() && (
                      <p className="text-xs sm:text-[13px] font-semibold text-[#0F172A] leading-relaxed bg-white rounded-xl border border-[#E2E8F0] px-3 py-2.5 whitespace-pre-line break-words">
                        <bdi>«{r.replyText.trim()}»</bdi>
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
