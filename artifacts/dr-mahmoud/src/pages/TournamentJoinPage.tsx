import { useEffect, useMemo, useState } from "react";
import { useLocation, useRoute } from "wouter";
import {
  Award,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  LogIn,
  Phone,
  ShieldCheck,
  Sparkles,
  Trophy,
  User,
  Users,
  AlertTriangle,
  ArrowLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface PublicTournamentInfo {
  id: number;
  title: string;
  description: string;
  track: "ar" | "en";
  format: "classic" | "speed" | "accuracy";
  scopeType: string;
  scopeUnit: string | null;
  scopeLesson: string | null;
  bracketSize: number;
  questionsPerRound: number;
  perQuestionSec: number;
  roundWindowMinutes: number;
  thirdPlaceEnabled: boolean;
  allowExternalGuests: boolean;
  rewardTitle: string;
  registrationOpensAt: string;
  registrationClosesAt: string;
  startsAt: string;
  status: string;
  registeredCount: number;
  maxParticipants: number;
}

function formatCountdown(targetIso: string, nowMs: number) {
  const diff = Math.max(0, new Date(targetIso).getTime() - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days} يوم · ${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function TournamentJoinPage() {
  const [, setLocation] = useLocation();
  const [matchFull, paramsFull] = useRoute("/tournament/:id");
  const [, paramsShort] = useRoute("/t/:id");
  const tournamentId = Number((matchFull ? paramsFull?.id : paramsShort?.id) || 0);

  const refCode = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get("ref") || "";
    } catch {
      return "";
    }
  }, []);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tournament, setTournament] = useState<PublicTournamentInfo | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now());

  const [mode, setMode] = useState<"register" | "login">("register");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [governorate, setGovernorate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [existingPlatformHint, setExistingPlatformHint] = useState(false);
  const [loggedInStudentName, setLoggedInStudentName] = useState<string | null>(null);

  const goToPlatformTournament = () => {
    if (tournament) {
      sessionStorage.setItem("open_tournament_id", String(tournament.id));
      setLocation(`/platform/duels?tournament=${tournament.id}`);
    } else {
      setLocation("/platform");
    }
  };

  useEffect(() => {
    const deviceId = localStorage.getItem("dr_mahmoud_device_id") || "";
    const token = localStorage.getItem("dr_mahmoud_student_token") || "";
    const studentCode = localStorage.getItem("dr_mahmoud_student_code") || "";
    const headers: Record<string, string> = {};
    if (deviceId) headers["X-Device-Id"] = deviceId;
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
      headers["X-Student-Token"] = token;
    }
    if (studentCode) headers["X-Student-Code"] = studentCode;
    fetch("/api/student/me", { credentials: "include", headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.student?.name) setLoggedInStudentName(d.student.name);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now() + serverOffsetMs), 1000);
    return () => clearInterval(t);
  }, [serverOffsetMs]);

  useEffect(() => {
    if (!tournamentId || Number.isNaN(tournamentId)) {
      setError("رابط البطولة غير صحيح.");
      setLoading(false);
      return;
    }
    setLoading(true);
    fetch(`/api/public/tournaments/${tournamentId}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "تعذر تحميل بيانات البطولة.");
        return data;
      })
      .then((data) => {
        setTournament(data.tournament);
        if (data.serverNow) {
          const offset = new Date(data.serverNow).getTime() - Date.now();
          setServerOffsetMs(offset);
          setNowMs(Date.now() + offset);
        }
        if (data.tournament?.title) {
          document.title = `${data.tournament.title} | ساحة الأبطال — د. محمود المهدي`;
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "تعذر تحميل البطولة.");
      })
      .finally(() => setLoading(false));
  }, [tournamentId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tournament) return;
    setFormError(null);
    setExistingPlatformHint(false);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/tournaments/${tournament.id}/guest-join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          mode,
          name: mode === "register" ? name.trim() : undefined,
          phone: phone.trim(),
          pin: pin.trim(),
          governorate: mode === "register" && governorate.trim() ? governorate.trim() : undefined,
          ref: refCode || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.code === "EXISTING_PLATFORM_STUDENT") {
          setExistingPlatformHint(true);
        }
        throw new Error(data?.error || "تعذر إتمام التسجيل.");
      }

      if (data?.token) {
        localStorage.setItem("dr_mahmoud_student_token", data.token);
      }
      if (data?.student?.accessCode) {
        localStorage.setItem("dr_mahmoud_student_code", data.student.accessCode);
      }
      sessionStorage.setItem("open_tournament_id", String(tournament.id));
      window.dispatchEvent(new Event("student-auth-changed"));
      setLocation(`/platform/duels?tournament=${tournament.id}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "حدث خطأ غير متوقع.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B1736] text-white grid place-items-center p-4" dir="rtl">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-10 w-10 animate-spin text-[#F4B740]" />
          <p className="text-sm font-bold text-slate-300">جاري تجهيز بوابة البطولة...</p>
        </div>
      </div>
    );
  }

  if (error || !tournament) {
    return (
      <div className="min-h-screen bg-[#0B1736] text-white grid place-items-center p-4" dir="rtl">
        <div className="max-w-md w-full rounded-2xl border border-white/10 bg-white/5 p-6 text-center space-y-4">
          <AlertTriangle className="h-12 w-12 text-amber-400 mx-auto" />
          <h1 className="text-xl font-black">تعذر فتح البطولة</h1>
          <p className="text-sm text-slate-300">{error || "البطولة غير متاحة."}</p>
          <Button onClick={() => setLocation("/platform")} className="w-full bg-[#1746E8] hover:bg-blue-700 font-bold">
            الانتقال إلى المنصة
          </Button>
        </div>
      </div>
    );
  }

  const formatLabel =
    tournament.format === "speed"
      ? "بطولة السرعة"
      : tournament.format === "accuracy"
        ? "بطولة الدقة"
        : "البطولة المتوازنة";
  const trackLabel = tournament.track === "en" ? "مدارس لغات (Languages)" : "مدارس عربي";
  const regOpen = tournament.status === "registration_open" && nowMs < new Date(tournament.registrationClosesAt).getTime();

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#0B1736] via-[#0E1E47] to-[#081028] text-white py-6 px-4 sm:px-6" dir="rtl">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top Brand Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#F4B740] to-[#FF7816] grid place-items-center text-[#0B1736] shadow-lg">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-[#F4B740]">منصة د. محمود المهدي التعليمية</p>
              <h2 className="text-sm sm:text-base font-black text-white">ساحة الأبطال | دعوة المشاركة الرسمية</h2>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={goToPlatformTournament}
            className="border-white/20 bg-white/10 text-white hover:bg-white/20 text-xs font-bold"
          >
            <LogIn className="h-3.5 w-3.5 ml-1.5" />
            دخول طلاب المنصة
          </Button>
        </div>

        {loggedInStudentName && (
          <div className="rounded-2xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-emerald-200">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
              <span>أهلاً يا {loggedInStudentName}! أنت مسجل دخولك بالفعل على المنصة.</span>
            </div>
            <Button
              size="sm"
              onClick={goToPlatformTournament}
              className="bg-[#16A36A] hover:bg-emerald-600 text-white font-black text-xs rounded-xl"
            >
              ادخل البطولة الآن
              <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
            </Button>
          </div>
        )}

        {refCode && (
          <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 flex items-center gap-2 text-xs sm:text-sm text-emerald-200 font-bold">
            <Sparkles className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>تمت دعوتك للمنافسة في هذه البطولة عبر رابط مشاركة خاص!</span>
          </div>
        )}

        {/* Tournament Hero Summary */}
        <div className="rounded-2xl border border-[#F4B740]/30 bg-white/[0.06] p-5 sm:p-7 shadow-2xl space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F4B740]/20 border border-[#F4B740]/40 px-3 py-1 text-xs font-black text-[#F4B740]">
                  {formatLabel}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/20 border border-blue-400/30 px-3 py-1 text-xs font-bold text-blue-200">
                  {trackLabel}
                </span>
                {tournament.allowExternalGuests ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-3 py-1 text-xs font-bold text-emerald-200">
                    مفتوحة للطلاب من خارج المنصة
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-400/30 px-3 py-1 text-xs font-bold text-rose-200">
                    لطلاب المنصة المشتركين فقط
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-white">{tournament.title}</h1>
              {tournament.description && (
                <p className="text-sm text-slate-300 max-w-2xl">{tournament.description}</p>
              )}
            </div>

            {regOpen && (
              <div className="rounded-xl border border-[#FF7816]/40 bg-[#FF7816]/15 px-4 py-3 text-center min-w-[170px]">
                <p className="text-[11px] font-bold text-amber-200 flex items-center justify-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  يُغلق التسجيل خلال
                </p>
                <p className="text-xl font-black text-white tabular-nums mt-0.5" dir="ltr">
                  {formatCountdown(tournament.registrationClosesAt, nowMs)}
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="rounded-xl bg-white/5 border border-white/10 p-3">
              <p className="text-[11px] text-slate-400 font-bold">الجائزة واللقب</p>
              <p className="text-sm font-black text-[#F4B740] mt-1 flex items-center gap-1.5">
                <Award className="h-4 w-4 shrink-0" />
                {tournament.rewardTitle}
              </p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3">
              <p className="text-[11px] text-slate-400 font-bold">نظام الأسئلة</p>
              <p className="text-sm font-black text-white mt-1">
                {tournament.questionsPerRound} سؤال · {tournament.perQuestionSec} ث/سؤال
              </p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3">
              <p className="text-[11px] text-slate-400 font-bold">شجرة النهائيات</p>
              <p className="text-sm font-black text-white mt-1">أفضل {tournament.bracketSize} متأهل</p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3">
              <p className="text-[11px] text-slate-400 font-bold">المسجلون الآن</p>
              <p className="text-sm font-black text-emerald-300 mt-1 flex items-center gap-1.5">
                <Users className="h-4 w-4 shrink-0" />
                {tournament.registeredCount} / {tournament.maxParticipants}
              </p>
            </div>
          </div>
        </div>

        {/* Main Grid: Instructions + Guest Form */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Instructions Card */}
          <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-white/[0.04] p-5 space-y-4">
            <div className="flex items-center gap-2 text-[#F4B740]">
              <ShieldCheck className="h-5 w-5" />
              <h2 className="text-base font-black text-white">تعليمات وقواعد المشاركة</h2>
            </div>
            <ol className="space-y-3 text-xs sm:text-sm text-slate-200 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <span className="h-6 w-6 rounded-full bg-[#1746E8] text-white font-black text-xs grid place-items-center shrink-0 mt-0.5">1</span>
                <span>اكتب <strong>اسمك الحقيقي (ثنائي أو ثلاثي)</strong> ليظهر في لوحة الشرف وشهادة التتويج الرسمية.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="h-6 w-6 rounded-full bg-[#1746E8] text-white font-black text-xs grid place-items-center shrink-0 mt-0.5">2</span>
                <span>سجّل <strong>برقم موبايلك المصري الصحيح</strong>. يُمنع منعاً باتاً تكرار الرقم أو فتح أكثر من حساب، وأي تلاعب يعرّض للاستبعاد.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="h-6 w-6 rounded-full bg-[#1746E8] text-white font-black text-xs grid place-items-center shrink-0 mt-0.5">3</span>
                <span>اختر <strong>رمز أمان (PIN من 4 أرقام)</strong> واحفظه كويس؛ لو النت فصل أو فتحت من جهاز تاني، تدخل بيه على نفس حسابك فوراً.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="h-6 w-6 rounded-full bg-[#1746E8] text-white font-black text-xs grid place-items-center shrink-0 mt-0.5">4</span>
                <span>لو إنت أصلاً <strong>طالب مشترك في المنصة</strong>، اضغط «دخول طلاب المنصة» فوق وسجّل بكودك العادي بدون حساب ضيف.</span>
              </li>
            </ol>
          </div>

          {/* Registration / Login Card */}
          <div className="lg:col-span-7 rounded-2xl border border-white/15 bg-white text-[#0B1736] p-5 sm:p-6 shadow-2xl space-y-5">
            {!tournament.allowExternalGuests ? (
              <div className="text-center py-6 space-y-4">
                <ShieldCheck className="h-12 w-12 text-[#1746E8] mx-auto" />
                <h3 className="text-lg font-black">هذه البطولة لطلاب المنصة المشتركين فقط</h3>
                <p className="text-sm text-slate-600">
                  التسجيل الخارجي غير مفعّل لهذه البطولة. إذا كنت مشتركاً في المنصة، سجّل دخولك الآن للانضمام.
                </p>
                <Button
                  onClick={goToPlatformTournament}
                  className="w-full h-11 bg-[#1746E8] hover:bg-blue-700 text-white font-black"
                >
                  دخول طلاب المنصة
                  <ArrowLeft className="h-4 w-4 mr-2" />
                </Button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("register");
                      setFormError(null);
                    }}
                    className={`py-2.5 rounded-lg text-xs sm:text-sm font-black transition-all cursor-pointer ${
                      mode === "register" ? "bg-[#1746E8] text-white shadow" : "text-slate-600 hover:text-[#0B1736]"
                    }`}
                  >
                    تسجيل جديد (من خارج المنصة)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setFormError(null);
                    }}
                    className={`py-2.5 rounded-lg text-xs sm:text-sm font-black transition-all cursor-pointer ${
                      mode === "login" ? "bg-[#0B1736] text-white shadow" : "text-slate-600 hover:text-[#0B1736]"
                    }`}
                  >
                    سجّلت قبل كده (دخول بالـ PIN)
                  </button>
                </div>

                {!regOpen && mode === "register" && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs sm:text-sm font-bold text-amber-900">
                    انتهى وقت التسجيل الجديد في هذه البطولة. لو كنت مسجلاً مسبقاً، اختر «سجّلت قبل كده» للدخول ومتابعة البطولة.
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  {mode === "register" && (
                    <div>
                      <label className="block text-xs font-black text-slate-700 mb-1.5">
                        الاسم الحقيقي (ثنائي أو ثلاثي) *
                      </label>
                      <div className="relative">
                        <User className="h-4 w-4 text-slate-400 absolute right-3 top-3.5" />
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="مثال: أحمد محمد علي"
                          className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold focus:outline-none focus:border-[#1746E8] focus:bg-white"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1.5">
                      رقم الموبايل المصري *
                    </label>
                    <div className="relative">
                      <Phone className="h-4 w-4 text-slate-400 absolute right-3 top-3.5" />
                      <input
                        type="tel"
                        required
                        dir="ltr"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01012345678"
                        className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-right focus:outline-none focus:border-[#1746E8] focus:bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1.5">
                      رمز الأمان الشخصي (4 أرقام PIN) *
                    </label>
                    <div className="relative">
                      <KeyRound className="h-4 w-4 text-slate-400 absolute right-3 top-3.5" />
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        dir="ltr"
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                        placeholder="••••"
                        className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold tracking-widest text-right focus:outline-none focus:border-[#1746E8] focus:bg-white"
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      احفظ الرقم السري ده عشان تقدر تدخل تاني من أي جهاز وتتابع جولاتك.
                    </p>
                  </div>

                  {mode === "register" && (
                    <div>
                      <label className="block text-xs font-black text-slate-700 mb-1.5">
                        المحافظة (اختياري)
                      </label>
                      <input
                        type="text"
                        value={governorate}
                        onChange={(e) => setGovernorate(e.target.value)}
                        placeholder="مثال: القاهرة / الجيزة / الإسكندرية"
                        className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold focus:outline-none focus:border-[#1746E8] focus:bg-white"
                      />
                    </div>
                  )}

                  {formError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700 space-y-2">
                      <p>{formError}</p>
                      {existingPlatformHint && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setLocation(`/platform/duels?tournament=${tournament.id}`)}
                          className="bg-[#1746E8] hover:bg-blue-700 text-white text-xs font-black"
                        >
                          الانتقال لتسجيل دخول طلاب المنصة
                        </Button>
                      )}
                    </div>
                  )}

                  <Button
                    type="submit"
                    disabled={submitting || (mode === "register" && !regOpen)}
                    className="w-full h-12 rounded-xl bg-gradient-to-r from-[#1746E8] to-[#2563EB] hover:opacity-95 text-white font-black text-sm shadow-lg cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin ml-2" />
                        جاري تأكيد الدخول...
                      </>
                    ) : mode === "register" ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 ml-2" />
                        تأكيد التسجيل والدخول للبطولة الآن
                      </>
                    ) : (
                      <>
                        <LogIn className="h-4 w-4 ml-2" />
                        دخول إلى حسابي في البطولة
                      </>
                    )}
                  </Button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
