import { useCallback, useEffect, useState } from "react";
import { Loader2, Play, Plus, Send, Trophy, Users, XCircle } from "lucide-react";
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

const STATUS_AR: Record<string, { label: string; cls: string }> = {
  draft: { label: "مسودة", cls: "bg-slate-500/15 text-slate-600 dark:text-slate-300" },
  registration_open: { label: "تسجيل مفتوح", cls: "bg-[#16A36A]/15 text-[#16A36A]" },
  registration_closed: { label: "تسجيل مغلق", cls: "bg-amber-500/15 text-amber-700" },
  qualifiers: { label: "التصفيات", cls: "bg-[#FF7816]/15 text-[#FF7816]" },
  knockout: { label: "خروج المغلوب", cls: "bg-[#1746E8]/15 text-[#1746E8]" },
  completed: { label: "مكتملة", cls: "bg-[#F4B740]/20 text-amber-800 dark:text-amber-300" },
  cancelled: { label: "ملغاة", cls: "bg-[#DC3545]/15 text-[#DC3545]" },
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
      toast({ variant: "destructive", description: "اكتب اسم البطولة الأول." });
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
      toast({ title: "تم إنشاء البطولة كمسودة ✓" });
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-xl bg-[#0B1736] text-[#F4B740] grid place-items-center">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-black text-foreground">إدارة البطولات (ساحة الأبطال)</h2>
            <p className="text-xs font-semibold text-muted-foreground">إنشاء بطولات دورية، فتح التسجيل بإشعار تلقائي، وإدارة الشجرة الإقصائية</p>
          </div>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)} className="bg-[#1746E8] hover:bg-[#1238c2] text-white font-black rounded-xl gap-1.5 cursor-pointer">
          <Plus className="h-4 w-4" /> بطولة جديدة
        </Button>
      </div>

      {showCreate && (
        <div className="rounded-2xl border border-[#1746E8]/30 bg-card p-4 space-y-3 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-extrabold">اسم البطولة</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: بطولة الأسبوع الأول — عربي" className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold">المسار</label>
              <select value={track} onChange={(e) => setTrack(e.target.value as "ar" | "en")} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold">
                <option value="ar">مدارس عربي</option>
                <option value="en">مدارس لغات (EN)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold">نوع البطولة</label>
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
              <label className="text-xs font-extrabold">حجم الشجرة</label>
              <select value={bracketSize} onChange={(e) => setBracketSize(Number(e.target.value) as 8 | 16)} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold">
                <option value={8}>8 متأهلين</option>
                <option value={16}>16 متأهل</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold">أسئلة كل جولة</label>
              <input type="number" min={5} max={25} value={questionsPerRound} onChange={(e) => setQuestionsPerRound(Number(e.target.value))} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold">ثواني لكل سؤال</label>
              <input type="number" min={15} max={60} value={perQuestionSec} onChange={(e) => setPerQuestionSec(Number(e.target.value))} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold">مدة التسجيل (ساعات)</label>
              <input type="number" min={1} max={168} value={regHours} onChange={(e) => setRegHours(Number(e.target.value))} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-extrabold">مدة كل دور (ساعات)</label>
              <input type="number" min={2} max={72} value={roundWindowHours} onChange={(e) => setRoundWindowHours(Number(e.target.value))} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold" />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-extrabold">لقب / جائزة البطل</label>
              <input value={rewardTitle} onChange={(e) => setRewardTitle(e.target.value)} className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowCreate(false)} className="rounded-xl cursor-pointer">إلغاء</Button>
            <Button disabled={creating} onClick={() => void handleCreate()} className="bg-[#16A36A] hover:bg-[#128a58] text-white font-black rounded-xl cursor-pointer">
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : "حفظ كمسودة"}
            </Button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-10 grid place-items-center"><Loader2 className="h-6 w-6 animate-spin text-[#1746E8]" /></div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm font-bold text-muted-foreground">
          مفيش بطولات لسه — اضغط «بطولة جديدة» لإنشاء أول بطولة!
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((t) => {
            const st = STATUS_AR[t.status] || { label: t.status, cls: "bg-muted text-foreground" };
            const isBusy = busyId === t.id;
            return (
              <div key={t.id} className="rounded-2xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${st.cls}`}>{st.label}</span>
                    <span className="text-[11px] font-bold text-muted-foreground">{t.track === "en" ? "لغات" : "عربي"} · {t.format} · {t.bracketSize} متأهل</span>
                  </div>
                  <h3 className="text-sm font-black text-foreground truncate">{t.title}</h3>
                  <div className="flex items-center gap-3 text-xs font-bold text-muted-foreground">
                    <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {t.registeredCount} مسجّل</span>
                    <span>{t.questionsPerRound} سؤال · {t.perQuestionSec} ث</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {t.status === "draft" && (
                    <Button size="sm" disabled={isBusy} onClick={() => void runAction(t.id, "publish", "تم نشر البطولة وإرسال إشعار للطلاب ✓")} className="bg-[#16A36A] hover:bg-[#128a58] text-white font-black rounded-xl gap-1 cursor-pointer">
                      <Send className="h-3.5 w-3.5" /> نشر وفتح التسجيل
                    </Button>
                  )}
                  {(t.status === "registration_open" || t.status === "registration_closed") && (
                    <Button size="sm" disabled={isBusy} onClick={() => void runAction(t.id, "start-qualifiers", "بدأت التصفيات وتم إشعار المسجلين ✓")} className="bg-[#FF7816] hover:bg-[#e5680f] text-white font-black rounded-xl gap-1 cursor-pointer">
                      <Play className="h-3.5 w-3.5" /> بدء التصفيات
                    </Button>
                  )}
                  {(t.status === "qualifiers" || t.status === "knockout") && (
                    <Button size="sm" disabled={isBusy} onClick={() => void runAction(t.id, "advance-round", "تم إغلاق الدور وتوليد المرحلة التالية ✓")} className="bg-[#1746E8] hover:bg-[#1238c2] text-white font-black rounded-xl gap-1 cursor-pointer">
                      <Trophy className="h-3.5 w-3.5" /> إغلاق الدور والتالي
                    </Button>
                  )}
                  {t.status !== "completed" && t.status !== "cancelled" && (
                    <Button size="sm" variant="outline" disabled={isBusy} onClick={() => void runAction(t.id, "cancel", "تم إلغاء البطولة")} className="rounded-xl text-[#DC3545] border-[#DC3545]/30 gap-1 cursor-pointer">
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
