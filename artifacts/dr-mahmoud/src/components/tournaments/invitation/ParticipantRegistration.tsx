import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Crown,
  Loader2,
  LogIn,
  ShieldAlert,
  Trophy,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuestLoginForm, GuestRegistrationForm } from "./GuestAuthForms";
import { ParticipantTicket } from "./ParticipantTicket";
import type {
  AuthenticatedStudent,
  AuthenticatedTournamentDetail,
  PublicTournamentInfo,
  VisitorUserState,
} from "./types";

interface ParticipantRegistrationProps {
  userState: VisitorUserState;
  tournament: PublicTournamentInfo;
  student: AuthenticatedStudent | null;
  detail: AuthenticatedTournamentDetail | null;
  regOpen: boolean;
  // Direct authenticated registration
  directRegistering: boolean;
  directError: string | null;
  onDirectRegister: () => void;
  // Guest forms state
  guestMode: "register" | "login";
  onGuestModeChange: (m: "register" | "login") => void;
  name: string;
  phone: string;
  pin: string;
  governorate: string;
  avatarPreset: "boy" | "girl";
  avatarFile: File | null;
  submitting: boolean;
  formError: string | null;
  existingPlatformHint: boolean;
  onNameChange: (v: string) => void;
  onPhoneChange: (v: string) => void;
  onPinChange: (v: string) => void;
  onGovernorateChange: (v: string) => void;
  onAvatarPresetChange: (v: "boy" | "girl") => void;
  onAvatarFileChange: (f: File | null) => void;
  onGuestSubmit: (e: React.FormEvent) => void;
  // Navigation
  onEnterArena: () => void;
  onGoPlatformLogin: () => void;
  submitBtnRef?: React.RefObject<HTMLButtonElement | null>;
}

export function ParticipantRegistration({
  userState,
  tournament,
  student,
  detail,
  regOpen,
  directRegistering,
  directError,
  onDirectRegister,
  guestMode,
  onGuestModeChange,
  name,
  phone,
  pin,
  governorate,
  avatarPreset,
  avatarFile,
  submitting,
  formError,
  existingPlatformHint,
  onNameChange,
  onPhoneChange,
  onPinChange,
  onGovernorateChange,
  onAvatarPresetChange,
  onAvatarFileChange,
  onGuestSubmit,
  onEnterArena,
  onGoPlatformLogin,
  submitBtnRef,
}: ParticipantRegistrationProps) {
  const [visitorPath, setVisitorPath] = useState<"choose" | "external">("choose");

  // STATE H: Tournament Finished
  if (userState === "STATE_H_FINISHED") {
    const hof = detail?.hallOfFame;
    return (
      <div className="rounded-2xl border border-amber-500/30 dark:border-[#FFB800]/24 bg-white dark:bg-[#111D35] p-5 sm:p-6 shadow-xl space-y-5">
        <div className="flex items-center gap-3">
          <span className="h-11 w-11 rounded-2xl bg-amber-500/15 border border-[#FFB800]/30 text-amber-600 dark:text-[#FFB800] grid place-items-center shrink-0">
            <Trophy className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
              انتهت البطولة
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
              اكتملت جميع الجولات وتم تتويج الأبطال.
            </p>
          </div>
        </div>

        {hof && (hof.champion || hof.runnerUp || hof.thirdPlace) && (
          <div className="space-y-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#060D1B] p-4">
            {hof.champion && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-amber-600 dark:text-[#FFB800] font-bold flex items-center gap-1.5">
                  <Crown className="h-4 w-4" /> المركز الأول
                </span>
                <strong className="text-slate-900 dark:text-[#F8FAFC]">{hof.champion.name}</strong>
              </div>
            )}
            {hof.runnerUp && (
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="text-slate-500 dark:text-[#B4C2D9] font-semibold">المركز الثاني</span>
                <strong className="text-slate-800 dark:text-[#F8FAFC]">{hof.runnerUp.name}</strong>
              </div>
            )}
            {hof.thirdPlace && (
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="text-slate-500 dark:text-[#B4C2D9] font-semibold">المركز الثالث</span>
                <strong className="text-slate-800 dark:text-[#F8FAFC]">{hof.thirdPlace.name}</strong>
              </div>
            )}
          </div>
        )}

        {student && (
          <Button
            type="button"
            onClick={onEnterArena}
            className="w-full h-12 rounded-[14px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm cursor-pointer"
          >
            عرض النتائج ولوحة الشرف
            <ArrowLeft className="h-4 w-4 mr-2" />
          </Button>
        )}
      </div>
    );
  }

  // STATE E & I: Already Registered or Qualified
  if ((userState === "STATE_E_REGISTERED" || userState === "STATE_I_QUALIFIED") && student) {
    return (
      <ParticipantTicket
        student={student}
        tournament={tournament}
        detail={detail}
        onEnterArena={onEnterArena}
      />
    );
  }

  // STATE J: Ineligible Participant
  if (userState === "STATE_J_INELIGIBLE") {
    const isTrackMismatch =
      student?.track && student.track !== tournament.track;
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-white dark:bg-[#111D35] p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex items-center gap-3">
          <span className="h-11 w-11 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-[#FBBF24] grid place-items-center shrink-0">
            <ShieldAlert className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
              المشاركة غير متاحة لحسابك
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-[#B4C2D9] mt-0.5">
              {isTrackMismatch
                ? `هذه البطولة مخصصة لمسار (${tournament.track === "en" ? "مدارس لغات" : "مدارس عربي"}) بينما حسابك مسجّل على مسار مختلف.`
                : "هذه البطولة مخصصة لطلاب المنصة المشتركين المؤهلين فقط."}
            </p>
          </div>
        </div>
        <Button
          type="button"
          onClick={onEnterArena}
          variant="outline"
          className="w-full h-12 rounded-[14px] border-slate-200 dark:border-white/[0.1] font-bold text-sm cursor-pointer"
        >
          الانتقال إلى ساحة الأبطال
        </Button>
      </div>
    );
  }

  // STATE A: Authenticated Platform Student (eligible & not yet registered)
  if (userState === "STATE_A_AUTHENTICATED" && student) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111D35] p-5 sm:p-6 shadow-xl space-y-5">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-[#34D399]">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>أنت مسجل الدخول بحساب المنصة</span>
          </div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
            أهلًا، {student.name}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
            يمكنك تأكيد مشاركتك الآن بضغطة واحدة والانضمام فوراً لقائمة المتنافسين.
          </p>
        </div>

        {directError && (
          <div
            role="alert"
            className="rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/10 p-3 text-xs font-semibold text-rose-700 dark:text-[#FB7185]"
          >
            {directError}
          </div>
        )}

        <Button
          ref={submitBtnRef}
          type="button"
          disabled={directRegistering || !regOpen}
          onClick={onDirectRegister}
          className="w-full h-14 rounded-[14px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm sm:text-base shadow-lg shadow-[#2563EB]/20 cursor-pointer disabled:opacity-50"
        >
          {directRegistering ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin ml-2" />
              جاري تسجيلك في البطولة...
            </>
          ) : (
            <>
              <span>شارك في البطولة</span>
              <ArrowLeft className="h-4 w-4 mr-2" />
            </>
          )}
        </Button>
      </div>
    );
  }

  // STATE G: Tournament Full (only show when not already registered)
  if (userState === "STATE_G_FULL" && (!tournament.allowExternalGuests || guestMode === "register")) {
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-white dark:bg-[#111D35] p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex items-center gap-3">
          <span className="h-11 w-11 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-[#FBBF24] grid place-items-center shrink-0">
            <AlertCircle className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
              اكتمل عدد المشاركين
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
              وصلت البطولة للحد الأقصى من المقاعد المتاحة.
            </p>
          </div>
        </div>
        {tournament.allowExternalGuests && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onGuestModeChange("login");
              setVisitorPath("external");
            }}
            className="w-full h-12 rounded-[14px] border-slate-200 dark:border-white/[0.1] font-semibold text-sm cursor-pointer"
          >
            مسجّل بالفعل؟ الدخول إلى البطولة
          </Button>
        )}
      </div>
    );
  }

  // STATE F: Registration Closed
  if (userState === "STATE_F_CLOSED" && (!tournament.allowExternalGuests || visitorPath === "choose")) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111D35] p-5 sm:p-6 shadow-xl space-y-4">
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
            انتهى التسجيل في البطولة
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
            أُغلق باب التسجيل الجديد. إذا كنت مسجلاً مسبقاً يمكنك الدخول ومتابعة جولاتك.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <Button
            type="button"
            onClick={onGoPlatformLogin}
            className="flex-1 h-12 rounded-[14px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm cursor-pointer"
          >
            تسجيل الدخول بحساب المنصة
          </Button>
          {tournament.allowExternalGuests && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onGuestModeChange("login");
                setVisitorPath("external");
              }}
              className="flex-1 h-12 rounded-[14px] border-slate-200 dark:border-white/[0.1] font-semibold text-sm cursor-pointer"
            >
              دخول المشارك الخارجي بالـ PIN
            </Button>
          )}
        </div>
      </div>
    );
  }

  // STATE B, C, D: Unauthenticated Visitor
  if (!tournament.allowExternalGuests) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111D35] p-5 sm:p-6 shadow-xl space-y-4">
        <div className="space-y-1">
          <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
            احجز مكانك في البطولة
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
            هذه البطولة مخصصة لطلاب المنصة المشتركين. سجّل دخولك بحساب المنصة للمشاركة.
          </p>
        </div>
        <Button
          ref={submitBtnRef}
          type="button"
          onClick={onGoPlatformLogin}
          className="w-full h-14 rounded-[14px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm sm:text-base shadow-lg shadow-[#2563EB]/20 cursor-pointer"
        >
          <LogIn className="h-4 w-4 ml-2" />
          تسجيل الدخول بحساب المنصة
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111D35] p-5 sm:p-6 shadow-xl space-y-5">
      <div className="space-y-1">
        <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
          احجز مكانك في البطولة
        </h3>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
          أدخل بياناتك لتأكيد مشاركتك
        </p>
      </div>

      {/* STATE B: Clean selection between Platform Student vs External Participant */}
      {visitorPath === "choose" ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={onGoPlatformLogin}
            className="w-full p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B1529] hover:border-[#2563EB]/60 text-right flex items-center justify-between gap-3 transition cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA] grid place-items-center shrink-0">
                <LogIn className="h-5 w-5" />
              </span>
              <div>
                <strong className="block text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                  طالب في المنصة
                </strong>
                <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  تسجيل الدخول بحساب المنصة
                </span>
              </div>
            </div>
            <ArrowLeft className="h-4 w-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setVisitorPath("external")}
            className="w-full p-4 rounded-2xl border border-[#2563EB]/40 bg-[#2563EB]/10 hover:bg-[#2563EB]/15 text-right flex items-center justify-between gap-3 transition cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-[#2563EB] text-white grid place-items-center shrink-0">
                <UserPlus className="h-5 w-5" />
              </span>
              <div>
                <strong className="block text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                  مشارك من خارج المنصة
                </strong>
                <span className="text-xs text-slate-600 dark:text-[#B4C2D9]">
                  الاشتراك في البطولة برقم الموبايل
                </span>
              </div>
            </div>
            <ArrowLeft className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Segmented Control: تسجيل جديد / سبق لي التسجيل */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#060D1B] border border-slate-200/70 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => onGuestModeChange("register")}
              className={`h-10 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
                guestMode === "register"
                  ? "bg-[#2563EB] text-white shadow-xs"
                  : "text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]"
              }`}
            >
              تسجيل جديد
            </button>
            <button
              type="button"
              onClick={() => onGuestModeChange("login")}
              className={`h-10 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
                guestMode === "login"
                  ? "bg-[#2563EB] text-white shadow-xs"
                  : "text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]"
              }`}
            >
              سبق لي التسجيل
            </button>
          </div>

          {guestMode === "register" ? (
            <GuestRegistrationForm
              name={name}
              phone={phone}
              pin={pin}
              governorate={governorate}
              avatarPreset={avatarPreset}
              avatarFile={avatarFile}
              submitting={submitting}
              regOpen={regOpen}
              formError={formError}
              existingPlatformHint={existingPlatformHint}
              onNameChange={onNameChange}
              onPhoneChange={onPhoneChange}
              onPinChange={onPinChange}
              onGovernorateChange={onGovernorateChange}
              onAvatarPresetChange={onAvatarPresetChange}
              onAvatarFileChange={onAvatarFileChange}
              onSubmit={onGuestSubmit}
              onGoPlatformLogin={onGoPlatformLogin}
              submitRef={submitBtnRef}
            />
          ) : (
            <GuestLoginForm
              phone={phone}
              pin={pin}
              submitting={submitting}
              formError={formError}
              existingPlatformHint={existingPlatformHint}
              onPhoneChange={onPhoneChange}
              onPinChange={onPinChange}
              onSubmit={onGuestSubmit}
              onGoPlatformLogin={onGoPlatformLogin}
              submitRef={submitBtnRef}
            />
          )}

          <button
            type="button"
            onClick={() => setVisitorPath("choose")}
            className="w-full text-center text-xs text-slate-500 dark:text-[#94A3B8] hover:text-slate-800 dark:hover:text-[#F8FAFC] pt-1 cursor-pointer"
          >
            طالب في المنصة؟ تسجيل الدخول بحساب المنصة
          </button>
        </div>
      )}
    </div>
  );
}
