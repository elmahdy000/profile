export function ChampionshipTrophy() {
  return (
    <div className="relative mx-auto w-[220px] h-[220px] sm:w-[290px] sm:h-[290px] lg:w-[330px] lg:h-[330px] flex items-center justify-center select-none">
      {/* Soft atmospheric gold stadium glow (behind trophy) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-full opacity-80 dark:opacity-100"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, rgba(255, 184, 0, 0.24) 0%, rgba(37, 99, 235, 0.10) 48%, transparent 74%)",
        }}
      />

      {/* Subtle volumetric beam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-6 inset-x-10 h-28 blur-2xl opacity-40"
        style={{
          background:
            "linear-gradient(180deg, rgba(255, 224, 154, 0.32) 0%, transparent 100%)",
        }}
      />

      {/* Minimal floating gold particles */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-8 right-10 h-1.5 w-1.5 rounded-full bg-[#FFE09A]/75"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-16 left-8 h-1 w-1 rounded-full bg-[#FFB800]/70"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-14 right-8 h-1 w-1 rounded-full bg-[#FFE09A]/60"
      />

      {/* Trophy asset with gentle float animation */}
      <div className="relative z-10 rounded-[28px] p-2 bg-[#0B1529]/90 dark:bg-[#0B1529]/60 border border-[#FFB800]/25 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.65)] animate-[trophyFloat_6s_ease-in-out_infinite] motion-reduce:animate-none">
        <img
          src="/images/tournaments/champions-trophy.webp"
          alt="كأس بطولة ساحة الأبطال الذهبي"
          width={310}
          height={310}
          fetchPriority="high"
          className="w-[196px] h-[196px] sm:w-[260px] sm:h-[260px] lg:w-[296px] lg:h-[296px] rounded-[22px] object-cover"
        />
      </div>

      {/* Inline keyframes for subtle 5px float without global CSS edits */}
      <style>{`
        @keyframes trophyFloat {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-5px); }
        }
      `}</style>
    </div>
  );
}
