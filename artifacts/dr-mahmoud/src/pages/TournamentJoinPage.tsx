import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { fireVictoryConfetti } from "@/components/duels/duelEffects";
import { TournamentHeader } from "@/components/tournaments/invitation/TournamentHeader";
import { TournamentHero } from "@/components/tournaments/invitation/TournamentHero";
import { TournamentCountdown } from "@/components/tournaments/invitation/TournamentCountdown";
import { ParticipationProgress } from "@/components/tournaments/invitation/ParticipationProgress";
import { TournamentStats } from "@/components/tournaments/invitation/TournamentStats";
import { TournamentRewards } from "@/components/tournaments/invitation/TournamentRewards";
import { ParticipantRegistration } from "@/components/tournaments/invitation/ParticipantRegistration";
import { TournamentJourney } from "@/components/tournaments/invitation/TournamentJourney";
import { TournamentRules } from "@/components/tournaments/invitation/TournamentRules";
import { TournamentActionBar } from "@/components/tournaments/invitation/TournamentActionBar";
import {
  TournamentErrorState,
  TournamentSkeleton,
} from "@/components/tournaments/invitation/TournamentStates";
import {
  resolveCountdownInfo,
  type AuthenticatedStudent,
  type AuthenticatedTournamentDetail,
  type PublicTournamentInfo,
  type VisitorUserState,
} from "@/components/tournaments/invitation/types";

function buildStudentAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  try {
    const deviceId = localStorage.getItem("dr_mahmoud_device_id") || "";
    const token = localStorage.getItem("dr_mahmoud_student_token") || "";
    const studentCode = localStorage.getItem("dr_mahmoud_student_code") || "";
    if (deviceId) headers["X-Device-Id"] = deviceId;
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
      headers["X-Student-Token"] = token;
    }
    if (studentCode) headers["X-Student-Code"] = studentCode;
  } catch {
    // ignore storage errors
  }
  return headers;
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
  const [authResolved, setAuthResolved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tournament, setTournament] = useState<PublicTournamentInfo | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const [student, setStudent] = useState<AuthenticatedStudent | null>(null);
  const [detail, setDetail] = useState<AuthenticatedTournamentDetail | null>(null);

  // Guest form state
  const [guestMode, setGuestMode] = useState<"register" | "login">("register");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [governorate, setGovernorate] = useState("");
  const [avatarPreset, setAvatarPreset] = useState<"boy" | "girl">("boy");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [existingPlatformHint, setExistingPlatformHint] = useState(false);

  // Direct authenticated registration state
  const [directRegistering, setDirectRegistering] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);

  // Sticky mobile action bar visibility
  const registrationSectionRef = useRef<HTMLDivElement | null>(null);
  const submitBtnRef = useRef<HTMLButtonElement | null>(null);
  const [submitVisible, setSubmitVisible] = useState(false);

  const goToPlatformTournament = useCallback(() => {
    if (tournament) {
      sessionStorage.setItem("open_tournament_id", String(tournament.id));
      setLocation(`/platform/duels?tournament=${tournament.id}`);
    } else {
      setLocation("/platform");
    }
  }, [tournament, setLocation]);

  const loadTournamentAndAuth = useCallback(async () => {
    if (!tournamentId || Number.isNaN(tournamentId)) {
      setError("رابط البطولة غير صحيح.");
      setLoading(false);
      setAuthResolved(true);
      return;
    }

    setError(null);
    const headers = buildStudentAuthHeaders();

    try {
      const [pubRes, meRes] = await Promise.all([
        fetch(`/api/public/tournaments/${tournamentId}`),
        fetch("/api/student/me", { credentials: "include", headers }).catch(() => null),
      ]);

      const pubData = await pubRes.json();
      if (!pubRes.ok) {
        throw new Error(pubData?.error || "تعذر تحميل بيانات البطولة.");
      }

      setTournament(pubData.tournament);
      if (pubData.serverNow) {
        setServerOffsetMs(new Date(pubData.serverNow).getTime() - Date.now());
      }
      if (pubData.tournament?.title) {
        document.title = `${pubData.tournament.title} | ساحة الأبطال — د. محمود المهدي`;
      }

      let resolvedStudent: AuthenticatedStudent | null = null;
      if (meRes && meRes.ok) {
        const meData = await meRes.json().catch(() => null);
        if (meData?.student?.id) {
          resolvedStudent = meData.student;
        }
      }
      setStudent(resolvedStudent);

      if (resolvedStudent) {
        const detRes = await fetch(`/api/learning/tournaments/${tournamentId}`, {
          credentials: "include",
          headers,
        }).catch(() => null);
        if (detRes && detRes.ok) {
          const detData = await detRes.json().catch(() => null);
          if (detData?.tournament) {
            setDetail(detData);
          }
        }
      } else {
        setDetail(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل البطولة.");
    } finally {
      setLoading(false);
      setAuthResolved(true);
    }
  }, [tournamentId]);

  useEffect(() => {
    setLoading(true);
    void loadTournamentAndAuth();
  }, [loadTournamentAndAuth]);

  // Track visibility of primary submit button so sticky mobile bar hides when in view
  useEffect(() => {
    const target = submitBtnRef.current || registrationSectionRef.current;
    if (!target || typeof IntersectionObserver === "undefined") {
      setSubmitVisible(false);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setSubmitVisible(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.25 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [loading, authResolved, student?.id, guestMode]);

  const handleDirectRegister = async () => {
    if (!tournament) return;
    setDirectError(null);
    setDirectRegistering(true);
    try {
      const res = await fetch(`/api/learning/tournaments/${tournament.id}/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildStudentAuthHeaders(),
        },
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "تعذر إتمام التسجيل في البطولة.");
      }
      try {
        fireVictoryConfetti();
      } catch {
        // non-fatal
      }
      await loadTournamentAndAuth();
    } catch (err) {
      setDirectError(err instanceof Error ? err.message : "حدث خطأ غير متوقع.");
    } finally {
      setDirectRegistering(false);
    }
  };

  const handleGuestSubmit = async (e: React.FormEvent) => {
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
          mode: guestMode,
          name: guestMode === "register" ? name.trim() : undefined,
          phone: phone.trim(),
          pin: pin.trim(),
          governorate: guestMode === "register" && governorate.trim() ? governorate.trim() : undefined,
          avatarPreset: guestMode === "register" ? avatarPreset : undefined,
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
      if (guestMode === "register" && avatarFile && data?.token) {
        try {
          const { prepareAvatarUploadFile } = await import("@/lib/studentUploadHelpers");
          const { blob, filename } = await prepareAvatarUploadFile(avatarFile);
          const fd = new FormData();
          fd.append("avatar", blob, filename);
          await fetch("/api/student/avatar", {
            method: "POST",
            body: fd,
            credentials: "include",
            headers: {
              Authorization: `Bearer ${data.token}`,
              "X-Student-Token": data.token,
            },
          });
        } catch {
          // Non-fatal: boy/girl preset avatar is already saved
        }
      }
      sessionStorage.setItem("open_tournament_id", String(tournament.id));
      window.dispatchEvent(new Event("student-auth-changed"));
      try {
        fireVictoryConfetti();
      } catch {
        // non-fatal
      }
      setLocation(`/platform/duels?tournament=${tournament.id}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "حدث خطأ غير متوقع.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <TournamentSkeleton />;
  }

  if (error || !tournament) {
    return (
      <TournamentErrorState
        message={error || "البطولة غير متاحة حالياً."}
        onRetry={() => {
          setLoading(true);
          void loadTournamentAndAuth();
        }}
        onGoPlatform={() => setLocation("/platform")}
      />
    );
  }

  const syncedNowMs = Date.now() + serverOffsetMs;
  const regOpen =
    tournament.status === "registration_open" &&
    syncedNowMs < new Date(tournament.registrationClosesAt).getTime();
  const isFull =
    tournament.maxParticipants > 0 &&
    tournament.registeredCount >= tournament.maxParticipants;

  const activeRound = detail?.rounds?.find((r) => r.status === "active");
  const countdownInfo = resolveCountdownInfo(
    tournament,
    syncedNowMs,
    activeRound?.closesAt ?? null,
  );

  // Determine exact single user state (States A–J)
  const userState: VisitorUserState = (() => {
    if (tournament.status === "completed") return "STATE_H_FINISHED";
    if (student && detail?.myRegistration) {
      return detail.myRegistration.qualified ? "STATE_I_QUALIFIED" : "STATE_E_REGISTERED";
    }
    if (student) {
      const trackMismatch = Boolean(student.track && student.track !== tournament.track);
      const guestRestricted =
        !tournament.allowExternalGuests &&
        Boolean(student.accessCode?.startsWith("GUEST-"));
      if (trackMismatch || guestRestricted) return "STATE_J_INELIGIBLE";
      if (!regOpen) return "STATE_F_CLOSED";
      if (isFull) return "STATE_G_FULL";
      return "STATE_A_AUTHENTICATED";
    }
    if (!regOpen) return "STATE_F_CLOSED";
    if (isFull) return "STATE_G_FULL";
    return "STATE_B_VISITOR";
  })();

  const scrollToRegistration = () => {
    registrationSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const showStickyBar =
    !submitVisible &&
    userState !== "STATE_H_FINISHED" &&
    userState !== "STATE_F_CLOSED" &&
    userState !== "STATE_G_FULL" &&
    userState !== "STATE_J_INELIGIBLE" &&
    userState !== "STATE_E_REGISTERED" &&
    userState !== "STATE_I_QUALIFIED";

  return (
    <div
      className="min-h-screen bg-slate-50 dark:bg-[#060D1B] text-slate-900 dark:text-[#F8FAFC] overflow-x-hidden pb-20 lg:pb-10"
      dir="rtl"
    >
      {/* 1. Compact Navigation Header */}
      <TournamentHeader
        student={student}
        authResolved={authResolved}
        onLoginClick={goToPlatformTournament}
        onHomeClick={() => setLocation("/platform")}
      />

      <main className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-5 sm:pt-7 space-y-6 sm:space-y-7">
        {/* 2. Cinematic Tournament Hero */}
        <TournamentHero tournament={tournament} hasReferral={Boolean(refCode)} />

        {/* 3 & 4. Countdown + Participation Progress */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
          {countdownInfo && (
            <div className="lg:col-span-7">
              <TournamentCountdown
                heading={countdownInfo.heading}
                targetIso={countdownInfo.targetIso}
                serverOffsetMs={serverOffsetMs}
                onExpire={() => void loadTournamentAndAuth()}
              />
            </div>
          )}
          <div className={countdownInfo ? "lg:col-span-5" : "lg:col-span-12"}>
            <ParticipationProgress
              registeredCount={tournament.registeredCount}
              maxParticipants={tournament.maxParticipants}
            />
          </div>
        </div>

        {/* 5. Tournament Information */}
        <TournamentStats tournament={tournament} />

        {/* 6 & 7. Desktop 60/40 Split: Rewards + Journey on Right, Registration/Action on Left */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6 order-2 lg:order-1">
            {/* 6. Rewards and Championship Title */}
            <TournamentRewards
              rewardTitle={tournament.rewardTitle}
              thirdPlaceEnabled={tournament.thirdPlaceEnabled}
            />

            {/* 8. Tournament Journey */}
            <TournamentJourney
              tournament={tournament}
              currentRoundCode={activeRound?.roundCode ?? null}
            />

            {/* 9. Rules and Instructions */}
            <TournamentRules tournament={tournament} />
          </div>

          {/* 7. Registration or Participation Action */}
          <div
            ref={registrationSectionRef}
            className="lg:col-span-5 order-1 lg:order-2 lg:sticky lg:top-20"
          >
            {!authResolved ? (
              <div className="h-64 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111D35] animate-pulse" />
            ) : (
              <ParticipantRegistration
                userState={userState}
                tournament={tournament}
                student={student}
                detail={detail}
                regOpen={regOpen}
                directRegistering={directRegistering}
                directError={directError}
                onDirectRegister={() => void handleDirectRegister()}
                guestMode={guestMode}
                onGuestModeChange={(m) => {
                  setGuestMode(m);
                  setFormError(null);
                }}
                name={name}
                phone={phone}
                pin={pin}
                governorate={governorate}
                avatarPreset={avatarPreset}
                avatarFile={avatarFile}
                submitting={submitting}
                formError={formError}
                existingPlatformHint={existingPlatformHint}
                onNameChange={setName}
                onPhoneChange={setPhone}
                onPinChange={setPin}
                onGovernorateChange={setGovernorate}
                onAvatarPresetChange={setAvatarPreset}
                onAvatarFileChange={setAvatarFile}
                onGuestSubmit={(e) => void handleGuestSubmit(e)}
                onEnterArena={goToPlatformTournament}
                onGoPlatformLogin={goToPlatformTournament}
                submitBtnRef={submitBtnRef}
              />
            )}
          </div>
        </div>
      </main>

      {/* 10. Minimal Footer */}
      <footer className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-8 pb-4 text-center text-xs text-slate-500 dark:text-[#94A3B8] border-t border-slate-200/70 dark:border-white/[0.06] mt-10">
        منصة د. محمود المهدي التعليمية — ساحة الأبطال الرسمية
      </footer>

      {/* Mobile Sticky Bottom Action Bar */}
      <TournamentActionBar
        visible={showStickyBar}
        label={userState === "STATE_A_AUTHENTICATED" ? "شارك في البطولة الآن" : "احجز مكانك في البطولة"}
        onAction={scrollToRegistration}
      />
    </div>
  );
}
