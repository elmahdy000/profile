import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Eye, HeartHandshake, Loader2, MessageSquareText, RefreshCw } from "lucide-react";

interface DrMessageStatsResponse {
  messageKey: string;
  totalSeen: number;
  totalResponded: number;
  choiceCounts: Array<{ choice: string; count: number }>;
  responses: Array<{
    studentId: number;
    studentName: string;
    grade: string | null;
    choice: string | null;
    replyText: string | null;
    seenAt: string;
    respondedAt: string | null;
  }>;
}

export function DrMahdyMessageStatsCard() {
  const [data, setData] = useState<DrMessageStatsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);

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

  if (!data && !loading) return null;

  const totalSeen = data?.totalSeen ?? 0;
  const totalResponded = data?.totalResponded ?? 0;
  const pct = totalSeen > 0 ? Math.round((totalResponded / totalSeen) * 100) : 0;

  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-4 text-right" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
            <HeartHandshake className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-[#0F172A]">
              تفاعل الطلاب مع «رسالة من دكتور المهدي»
            </h3>
            <p className="text-xs text-[#64748B] font-semibold">
              نسبة الرد: {pct}% ({totalResponded} ردّوا من {totalSeen} شافوها)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] px-3 py-1.5 text-xs font-bold text-[#0F172A] cursor-pointer"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            تحديث
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
          >
            <span>{expanded ? "إخفاء الردود" : "عرض ردود الطلاب"}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
            <Eye className="h-3.5 w-3.5 text-[#2563EB]" />
            <span>شافوا الرسالة</span>
          </div>
          <p className="mt-1 text-xl font-black text-[#0F172A]">{totalSeen}</p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-[#ECFDF5] p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <MessageSquareText className="h-3.5 w-3.5" />
            <span>تفاعلوا وردّوا</span>
          </div>
          <p className="mt-1 text-xl font-black text-emerald-800">{totalResponded}</p>
        </div>
        {(data?.choiceCounts || []).slice(0, 2).map((cc) => (
          <div key={cc.choice} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <p className="text-[11px] font-bold text-[#64748B] truncate" title={cc.choice}>
              {cc.choice}
            </p>
            <p className="mt-1 text-xl font-black text-[#0F172A]">{cc.count}</p>
          </div>
        ))}
      </div>

      {/* Individual Student Replies */}
      {expanded && data && (
        <div className="space-y-2 max-h-96 overflow-y-auto pt-2 border-t border-[#E2E8F0]">
          {data.responses.length === 0 ? (
            <p className="py-6 text-center text-xs font-bold text-[#64748B]">
              لسه محدش شاف الرسالة لحد دلوقتي.
            </p>
          ) : (
            data.responses.map((r) => (
              <div
                key={r.studentId}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-black text-[#0F172A]">
                      <bdi>{r.studentName}</bdi>
                    </span>
                    {r.grade && (
                      <span className="rounded-full bg-white border border-[#E2E8F0] px-2 py-0.5 text-[10px] font-bold text-[#64748B]">
                        {r.grade}
                      </span>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                      r.respondedAt
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    {r.respondedAt ? "تفاعل وردّ" : "شافها فقط"}
                  </span>
                </div>
                {r.choice && (
                  <p className="text-[11px] font-bold text-[#2563EB]">الاختيار: {r.choice}</p>
                )}
                {r.replyText && (
                  <p className="text-xs font-semibold text-[#0F172A] leading-relaxed bg-white rounded-lg border border-[#E2E8F0] px-2.5 py-2">
                    «{r.replyText}»
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
