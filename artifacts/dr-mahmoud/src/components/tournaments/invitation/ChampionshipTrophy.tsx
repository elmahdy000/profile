export function ChampionshipTrophy() {
  return (
    <div className="relative mx-auto w-[230px] h-[230px] sm:w-[290px] sm:h-[290px] lg:w-[330px] lg:h-[330px] flex items-center justify-center select-none">
      {/* Dark atmospheric stadium pedestal aura (also ensures contrast in light mode) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 rounded-full"
        style={{
          background:
            "radial-gradient(circle at 50% 52%, rgba(255, 184, 0, 0.28) 0%, rgba(11, 21, 41, 0.45) 45%, transparent 74%)",
        }}
      />

      {/* Soft overhead stadium rim beam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-4 inset-x-10 h-24 blur-2xl opacity-55"
        style={{
          background:
            "linear-gradient(180deg, rgba(255, 224, 154, 0.36) 0%, transparent 100%)",
        }}
      />

      {/* Ground reflection shadow under marble pedestal */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-3 inset-x-12 h-5 rounded-full blur-md bg-black/55 dark:bg-black/75"
      />

      {/* Transparent 3D coding laurel trophy floating cleanly without a square box */}
      <img
        src="/images/tournaments/coding-laurel-trophy.webp"
        alt="كأس بطولة البرمجة الذهبي مع أوراق الغار"
        width={320}
        height={320}
        fetchPriority="high"
        className="relative z-10 w-[210px] h-[210px] sm:w-[270px] sm:h-[270px] lg:w-[310px] lg:h-[310px] object-contain drop-shadow-[0_18px_36px_rgba(0,0,0,0.55)] animate-[trophyFloat_6s_ease-in-out_infinite] motion-reduce:animate-none"
      />

      <style>{`
        @keyframes trophyFloat {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-5px); }
        }
      `}</style>
    </div>
  );
}
