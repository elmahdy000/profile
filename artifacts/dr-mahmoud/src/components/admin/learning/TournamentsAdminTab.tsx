import { useCallback, useEffect, useState } from "react";
import { Clock, HelpCircle, Loader2, Play, Plus, Send, ShieldCheck, Trophy, Users, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

interface TournamentsAdminTabProps {
  adminApi: <T = any>(path: string, opts?: RequestInit) => Promise<T>;
}

interface AdminTournamentRow {
  id: number;
  title: string;
  track: string;
  format: string;
  bracketSize: number;
  questionsPerRound: number;
  perQuestionSec: number;
  roundWindowHours: number;
  rewardTitle: string;
  status: string;
  registeredCount: number;
  registrationClosesAt: string;
}

const FORMAT_AR: Record<string, string> = {
  classic: "متوازنة",
  speed: "السرعة",
  accuracy: "الدقة",
};

const STATUS_AR: Record<string, { label: string; cls: string }> = {
  draft: { label: "مسودة", cls: "bg-slate-500/12 text-slate-700 dark:text-slate-300 border border-slate-500/20" },
  registration_open: { label: "تسجيل مفتوح", cls: "bg-[#16A36A]/12 text-[#16A36A] border border-[#16A36A]/25" },
  registration_closed: { label: "تسجيل مغلق", cls: "bg-amber-500/12 text-amber-800 dark:text-amber-300 border border-amber-500/25" },
  qualifiers: { label: "التصفيات", cls: "bg-[#FF7816]/12 text-[#FF7816] border border-[#FF7816]/25" },
  knockout: { label: "خروج المغلوب", cls: "bg-[#1746E8]/12 text-[#1746E8] border border-[#1746E8]/25" },
  completed: { label: "مكتملة", cls: "bg-[#F4B740]/20 text-amber-800 dark:text-amber-300 border border-[#F4B740]/40" },
  cancelled: { label: "ملغاة", cls: "bg-[#DC3545]/12 text-[#DC3545] border border-[#DC3545]/25" },
};

export function TournamentsAdminTab({ adminApi }: TournamentsAdminTabProps) {
  const { toast } = useToast();
  const [list, setList] = useState<AdminTournamentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  // Create Form State
  const [title, setTitle] = useState("");
  const [track, setTrack] = useState<"ar" | "en">("ar");
  const [format, setFormat] = useState<"classic" | "speed" | "accuracy">("classic");
  const [bracketSize, setBracketSize] = useState<8 | 16>(16);
  const [questionsPerRound, setQuestionsPerRound] = useState(10);
  const [perQuestionSec, setPerQuestionSec] = useState(20);
  const [roundWindowHours, setRoundWindowHours] = useState(24);
  const [rewardTitle, setRewardTitle] = useState("بطل الأسبوع");
  const [regHours, setRegHours] = useState(24);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi<{ tournaments: AdminTournamentRow[] }>("/api/admin/tournaments");
      setList(res.tournaments || []);
    } catch (err) {
      toast({ variant: "destructive", description: err instanceof Error ? err.message : "فشل تحميل البطولات" });
    } finally {
      setLoading(false);
    }
  }, [adminApi, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async () => {
    if (!title.trim()) {
      toast({ variant: "destructive", description: "أدخل اسم البطولة أولاً." });
      return;
    }
    setCreating(true);
    try {
      const now = Date.now();
      await adminApi("/api/admin/tournaments", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          track,
          format,
          bracketSize,
          scopeType: "all",
          questionsPerRound,
          perQuestionSec,
          roundWindowHours,
          rewardTitle: rewardTitle.trim() || "بطل البطولة",
          registrationOpensAt: new Date(now).toISOString(),
          registrationClosesAt: new Date(now + regHours * 3_600_000).toISOString(),
          startsAt: new Date(now + regHours * 3_600_000).toISOString(),
          thirdPlaceEnabled: true,
        }),
      });
      toast({ title: "تم إنشاء البطولة كمسودة" });
      setTitle("");
      setShowCreate(false);
      await load();
    } catch (err) {
      toast({ variant: "destructive", description: err instanceof Error ? err.message : "تعذّر الإنشاء" });
    } finally {
      setCreating(false);
    }
  };

  const runAction = async (id: number, action: "publish" | "start-qualifiers" | "advance-round" | "cancel", okMsg: string) => {
    if (action === "cancel") {
      const ok = window.confirm("هل أنت متأكد من إلغاء هذه البطولة؟ لا يمكن التراجع عن الإلغاء.");
      if (!ok) return;
    }
    setBusyId(id);
    try {
      await adminApi(`/api/admin/tournaments/${id}/${action}`, { method: "POST" });
      toast({ title: okMsg });
      await load();
    } catch (err) {
      toast({ variant: "destructive", description: err instanceof Error ? err.message : "فشل تنفيذ الإجراء" });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      {/* Header Card */}
      <div className="rounded-2xl border border-[#F4B740]/25 bg-[#0B1736] text-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-12 w-12 rounded-xl bg-[#081128] border border-[#F4B740]/35 overflow-hidden shrink-0 shadow-inner">
            <img
              src="/images/tournaments/arena-crest.webp"
              alt="ساحة الأبطال"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black text-white">إدارة البطولات — ساحة الأبطال</h2>
            <p className="text-xs font-medium text-slate-300">
              إنشاء بطولات دورية، فتح التسجيل بإشعار تلقائي للطلاب، وإدارة الشجرة الإقصائية بدون تكرار أسئلة
            </p>
          </div>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)} className="bg-[#1746E8] hover:bg-[#1238c2] text-white font-black rounded-xl gap-1.5 shadow-sm cursor-pointer">
          <Plus className="h-4 w-4" /> بطولة جديدة
        </Button>
      </div>

      {showCreate && (
        <div className="rounded-2xl border border-[#1746E8]/30 bg-card p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-black text-foreground border-b border-border pb-2.5">
            <ShieldCheck className="h-4 w-4 text-[#1746E8]" />
            بيانات البطولة الجديدة
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-extrabold text-foreground">اسم البطولة</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: بطولة الأسبوع الأول — عربي" className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[#1746E8]/30" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold text-foreground">المسار</label>
              <select value={track} onChange={(e) => setTrack(e.target.value as "ar" | "en")} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold">
                <option value="ar">مدارس عربي</option>
                <option value="en">مدارس لغات (EN)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold text-foreground">نوع البطولة</label>
              <select
                value={format}
                onChange={(e) => {
                  const f = e.target.value as "classic" | "speed" | "accuracy";
                  setFormat(f);
                  setPerQuestionSec(f === "speed" ? 15 : f === "accuracy" ? 45 : 20);
                }}
                className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold"
              >
                <option value="classic">متوازنة (كلاسيك)</option>
                <option value="speed">السرعة</option>
                <option value="accuracy">الدقة</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold text-foreground">حجم الشجرة</label>
              <select value={bracketSize} onChange={(e) => setBracketSize(Number(e.target.value) as 8 | 16)} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold">
                <option value={8}>8 متأهلين</option>
                <option value={16}>16 متأهل</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold text-foreground">أسئلة كل جولة</label>
              <input type="number" min={5} max={25} value={questionsPerRound} onChange={(e) => setQuestionsPerRound(Number(e.target.value))} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold tabular-nums" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold text-foreground">ثواني لكل سؤال</label>
              <input type="number" min={15} max={60} value={perQuestionSec} onChange={(e) => setPerQuestionSec(Number(e.target.value))} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold tabular-nums" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold text-foreground">مدة التسجيل (ساعات)</label>
              <input type="number" min={1} max={168} value={regHours} onChange={(e) => setRegHours(Number(e.target.value))} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold tabular-nums" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold text-foreground">مدة كل دور (ساعات)</label>
              <input type="number" min={2} max={72} value={roundWindowHours} onChange={(e) => setRoundWindowHours(Number(e.target.value))} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold tabular-nums" />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-extrabold text-foreground">لقب / جائزة البطل</label>
              <input value={rewardTitle} onChange={(e) => setRewardTitle(e.target.value)} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={() => setShowCreate(false)} className="rounded-xl cursor-pointer">إلغاء</Button>
            <Button disabled={creating} onClick={() => void handleCreate()} className="bg-[#16A36A] hover:bg-[#128a58] text-white font-black rounded-xl cursor-pointer">
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : "حفظ كمسودة"}
            </Button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-12 grid place-items-center"><Loader2 className="h-6 w-6 animate-spin text-[#1746E8]" /></div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center space-y-2.5">
          <div className="h-16 w-16 mx-auto rounded-2xl bg-[#0B1736] border border-[#F4B740]/30 overflow-hidden shadow-md">
            <img src="/images/tournaments/arena-crest.webp" alt="" className="h-full w-full object-cover" />
          </div>
          <p className="text-sm font-black text-foreground">لا توجد بطولات مسجلة بعد</p>
          <p className="text-xs font-semibold text-muted-foreground">اضغط «بطولة جديدة» لإنشاء أول بطولة دورية للمنصة</p>
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((t) => {
            const st = STATUS_AR[t.status] || { label: t.status, cls: "bg-muted text-foreground" };
            const isBusy = busyId === t.id;
            return (
              <div key={t.id} className="rounded-2xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs hover:border-[#1746E8]/40 transition-colors">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${st.cls}`}>{st.label}</span>
                    <span className="text-[11px] font-bold text-muted-foreground">
                      {t.track === "en" ? "لغات (EN)" : "عربي"} · {FORMAT_AR[t.format] ?? t.format} · {t.bracketSize} متأهل
                    </span>
                  </div>
                  <h3 className="text-sm font-black text-foreground truncate">{t.title}</h3>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-muted-foreground tabular-nums">
                    <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5 text-[#1746E8]" /> {t.registeredCount} مسجّل</span>
                    <span className="flex items-center gap-1"><HelpCircle className="h-3.5 w-3.5 text-[#16A36A]" /> {t.questionsPerRound} سؤال</span>
                    <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-[#FF7816]" /> {t.perQuestionSec} ث/سؤال</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {t.status === "draft" && (
                    <Button size="sm" disabled={isBusy} onClick={() => void runAction(t.id, "publish", "تم نشر البطولة وإرسال إشعار للطلاب")} className="bg-[#16A36A] hover:bg-[#128a58] text-white font-black rounded-xl gap-1.5 cursor-pointer">
                      <Send className="h-3.5 w-3.5" /> نشر وفتح التسجيل
                    </Button>
                  )}
                  {(t.status === "registration_open" || t.status === "registration_closed") && (
                    <Button size="sm" disabled={isBusy} onClick={() => void runAction(t.id, "start-qualifiers", "بدأت التصفيات وتم إشعار المسجلين")} className="bg-[#FF7816] hover:bg-[#e5680f] text-white font-black rounded-xl gap-1.5 cursor-pointer">
                      <Play className="h-3.5 w-3.5" /> بدء التصفيات
                    </Button>
                  )}
                  {(t.status === "qualifiers" || t.status === "knockout") && (
                    <Button size="sm" disabled={isBusy} onClick={() => void runAction(t.id, "advance-round", "تم إغلاق الدور وتوليد المرحلة التالية")} className="bg-[#1746E8] hover:bg-[#1238c2] text-white font-black rounded-xl gap-1.5 cursor-pointer">
                      <Trophy className="h-3.5 w-3.5" /> إغلاق الدور والتالي
                    </Button>
                  )}
                  {t.status !== "completed" && t.status !== "cancelled" && (
                    <Button size="sm" variant="outline" disabled={isBusy} onClick={() => void runAction(t.id, "cancel", "تم إلغاء البطولة")} className="rounded-xl text-[#DC3545] border-[#DC3545]/30 hover:bg-[#DC3545]/5 gap-1.5 cursor-pointer">
                      <XCircle className="h-3.5 w-3.5" /> إلغاء
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
