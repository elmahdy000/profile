import { ChampionshipTrophy } from "./ChampionshipTrophy";
import { getFormatLabel, getTrackLabel, type PublicTournamentInfo } from "./types";

interface TournamentHeroProps {
  tournament: PublicTournamentInfo;
  hasReferral: boolean;
}

function getStatusBadgeInfo(tournament: PublicTournamentInfo): {
  label: string;
  cls: string;
} {
  const nowMs = Date.now();
  const isFull =
    tournament.maxParticipants > 0 &&
    tournament.registeredCount >= tournament.maxParticipants;

  if (tournament.status === "completed") {
    return {
      label: "انتهت البطولة",
      cls: "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-[#FFE09A]",
    };
  }
  if (tournament.status === "qualifiers" || tournament.status === "knockout") {
    return {
      label: "البطولة جارية الآن",
      cls: "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-[#34D399]",
    };
  }
  if (isFull) {
    return {
      label: "اكتمل العدد",
      cls: "border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-[#FBBF24]",
    };
  }
  if (
    tournament.status === "registration_open" &&
    nowMs < new Date(tournament.registrationClosesAt).getTime()
  ) {
    return {
      label: "التسجيل مفتوح",
      cls: "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-[#34D399]",
    };
  }
  return {
    label: "أُغلق التسجيل",
    cls: "border-slate-400/30 bg-slate-500/10 text-slate-600 dark:text-[#94A3B8]",
  };
}

export function TournamentHero({ tournament, hasReferral }: TournamentHeroProps) {
  const statusInfo = getStatusBadgeInfo(tournament);
  const formatLabel = getFormatLabel(tournament.format);
  const trackLabel = getTrackLabel(tournament.track);

  return (
    <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-[#FFB800]/24 bg-gradient-to-b from-slate-50 via-white to-slate-100/80 dark:from-[#0B1529] dark:via-[#0B1529] dark:to-[#060D1B] px-5 py-7 sm:px-8 sm:py-10 shadow-xl">
      {/* Subtle Championship Decorative Pattern Behind Content */}
      <svg
        aria-hidden="true"
        viewBox="0 0 800 400"
        fill="none"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.06] dark:opacity-[0.09]"
      >
        <line x1="0" y1="72" x2="800" y2="72" stroke="#FFB800" strokeWidth="1" />
        <line x1="0" y1="328" x2="800" y2="328" stroke="#FFB800" strokeWidth="1" />
        <circle cx="140" cy="200" r="155" stroke="#FFB800" strokeWidth="0.75" strokeDasharray="4 6" />
        <circle cx="140" cy="200" r="115" stroke="#60A5FA" strokeWidth="0.75" />
        {/* Minimal stars */}
        <circle cx="650" cy="95" r="2" fill="#FFB800" />
        <circle cx="710" cy="140" r="1.5" fill="#FFE09A" />
        <circle cx="590" cy="290" r="2" fill="#FFB800" />
      </svg>

      {/* Desktop: Info on right (RTL col 1), Trophy on left (RTL col 2). Mobile: Trophy centered first */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        {/* Trophy Column — first on mobile, second (left) on desktop */}
        <div className="order-1 lg:order-2 lg:col-span-5 flex justify-center">
          <ChampionshipTrophy />
        </div>

        {/* Info Column — second on mobile, first (right) on desktop */}
        <div className="order-2 lg:order-1 lg:col-span-7 text-center lg:text-right space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-amber-500/30 dark:border-[#FFB800]/30 bg-amber-500/10 text-amber-800 dark:text-[#FFE09A] text-xs font-semibold">
            <span>ساحة الأبطال</span>
            {hasReferral && (
              <>
                <span aria-hidden="true">•</span>
                <span className="text-emerald-700 dark:text-[#34D399]">دعوة خاصة</span>
              </>
            )}
          </div>

          <h1 className="text-2xl sm:text-4xl lg:text-[42px] font-extrabold text-slate-900 dark:text-[#F8FAFC] leading-[1.25] tracking-tight">
            {tournament.title}
          </h1>

          {tournament.description && (
            <p className="text-[15px] sm:text-[17px] text-slate-600 dark:text-[#B4C2D9] leading-relaxed max-w-2xl mx-auto lg:mx-0">
              {tournament.description}
            </p>
          )}

          {/* Accurate dynamic badges (max 4, clean and readable) */}
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 pt-1">
            <span
              className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${statusInfo.cls}`}
            >
              {statusInfo.label}
            </span>
            <span className="inline-flex items-center rounded-full border border-amber-500/25 dark:border-[#FFB800]/24 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-[#FFE09A]">
              {formatLabel}
            </span>
            <span className="inline-flex items-center rounded-full border border-blue-500/25 bg-blue-500/10 px-3 py-1 text-xs font-semibold text-blue-700 dark:text-[#60A5FA]">
              {trackLabel}
            </span>
            <span className="inline-flex items-center rounded-full border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#172541] px-3 py-1 text-xs font-medium text-slate-700 dark:text-[#B4C2D9]">
              {tournament.allowExternalGuests ? "متاحة للجميع" : "لطلاب المنصة"}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
