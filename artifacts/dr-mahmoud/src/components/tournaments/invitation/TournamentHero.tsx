import { ChampionshipTrophy } from "./ChampionshipTrophy";
import { getFormatLabel, getTrackLabel, type PublicTournamentInfo } from "./types";

interface TournamentHeroProps {
  tournament: PublicTournamentInfo;
  hasReferral: boolean;
}

function getStatusInfo(tournament: PublicTournamentInfo): {
  label: string;
  dotCls: string;
  textCls: string;
} {
  const nowMs = Date.now();
  const isFull =
    tournament.maxParticipants > 0 &&
    tournament.registeredCount >= tournament.maxParticipants;

  if (tournament.status === "completed") {
    return {
      label: "انتهت البطولة",
      dotCls: "bg-[#FFB800]",
      textCls: "text-amber-700 dark:text-[#FFE09A]",
    };
  }
  if (tournament.status === "qualifiers" || tournament.status === "knockout") {
    return {
      label: "البطولة جارية الآن",
      dotCls: "bg-[#34D399]",
      textCls: "text-emerald-700 dark:text-[#34D399]",
    };
  }
  if (isFull) {
    return {
      label: "اكتمل العدد",
      dotCls: "bg-[#FBBF24]",
      textCls: "text-amber-700 dark:text-[#FBBF24]",
    };
  }
  if (
    tournament.status === "registration_open" &&
    nowMs < new Date(tournament.registrationClosesAt).getTime()
  ) {
    return {
      label: "التسجيل مفتوح",
      dotCls: "bg-[#34D399]",
      textCls: "text-emerald-700 dark:text-[#34D399]",
    };
  }
  return {
    label: "أُغلق التسجيل",
    dotCls: "bg-slate-400",
    textCls: "text-slate-600 dark:text-[#94A3B8]",
  };
}

export function TournamentHero({ tournament, hasReferral }: TournamentHeroProps) {
  const statusInfo = getStatusInfo(tournament);
  const formatLabel = getFormatLabel(tournament.format);
  const trackLabel = getTrackLabel(tournament.track);

  return (
    <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-[#FFB800]/24 bg-gradient-to-b from-slate-100 via-white to-slate-50 dark:from-[#0B1529] dark:via-[#081020] dark:to-[#060D1B] px-5 py-7 sm:px-8 sm:py-10 shadow-xl">
      {/* Subtle Stadium Arcs & Lights Behind Content */}
      <svg
        aria-hidden="true"
        viewBox="0 0 900 420"
        fill="none"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.09] dark:opacity-[0.16]"
      >
        <ellipse cx="450" cy="390" rx="430" ry="220" stroke="#FFB800" strokeWidth="1" />
        <ellipse cx="450" cy="390" rx="340" ry="170" stroke="#60A5FA" strokeWidth="0.75" strokeDasharray="4 6" />
        <ellipse cx="450" cy="390" rx="250" ry="125" stroke="#FFB800" strokeWidth="0.75" />
        {/* Stadium floodlight beams */}
        <polygon points="80,0 160,0 380,260 280,260" fill="url(#beamLeft)" />
        <polygon points="820,0 740,0 520,260 620,260" fill="url(#beamRight)" />
        <defs>
          <linearGradient id="beamLeft" x1="120" y1="0" x2="330" y2="260" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFE09A" stopOpacity="0.28" />
            <stop offset="1" stopColor="#FFE09A" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="beamRight" x1="780" y1="0" x2="570" y2="260" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFE09A" stopOpacity="0.28" />
            <stop offset="1" stopColor="#FFE09A" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>

      {/* Desktop: Info on right (RTL col 1), Trophy on left (RTL col 2). Mobile: Trophy centered first */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-center">
        {/* Trophy Column — first on mobile, second (left) on desktop */}
        <div className="order-1 lg:order-2 lg:col-span-5 flex justify-center">
          <ChampionshipTrophy />
        </div>

        {/* Info Column — second on mobile, first (right) on desktop */}
        <div className="order-2 lg:order-1 lg:col-span-7 text-center lg:text-right space-y-4">
          {/* Signature "— ساحة الأبطال —" with thin gold lines */}
          <div className="flex items-center justify-center lg:justify-start gap-3">
            <span aria-hidden="true" className="h-px w-10 sm:w-14 bg-gradient-to-l from-[#FFB800] to-transparent" />
            <span className="text-xs sm:text-sm font-bold text-amber-700 dark:text-[#FFB800] tracking-wide">
              ساحة الأبطال
            </span>
            <span aria-hidden="true" className="h-px w-10 sm:w-14 bg-gradient-to-r from-[#FFB800] to-transparent lg:hidden" />
            {hasReferral && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-700 dark:text-[#34D399]">
                دعوة خاصة
              </span>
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

          {/* Clean single-line metadata summary */}
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-3 gap-y-2 pt-1 text-xs sm:text-sm font-semibold">
            <span className={`inline-flex items-center gap-1.5 ${statusInfo.textCls}`}>
              <span className={`h-2 w-2 rounded-full ${statusInfo.dotCls}`} aria-hidden="true" />
              {statusInfo.label}
            </span>
            <span className="text-slate-300 dark:text-white/20" aria-hidden="true">|</span>
            <span className="text-slate-700 dark:text-[#B4C2D9]">{trackLabel}</span>
            <span className="text-slate-300 dark:text-white/20" aria-hidden="true">|</span>
            <span className="text-slate-700 dark:text-[#B4C2D9]">
              {tournament.allowExternalGuests ? "متاحة للجميع" : "لطلاب المنصة"}
            </span>
            <span className="text-slate-300 dark:text-white/20" aria-hidden="true">|</span>
            <span className="text-amber-700 dark:text-[#FFE09A]">{formatLabel}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
