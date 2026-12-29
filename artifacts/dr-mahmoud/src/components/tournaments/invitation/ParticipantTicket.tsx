import { ArrowLeft, Calendar, CheckCircle2, Crown, Swords, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import type {
  AuthenticatedStudent,
  AuthenticatedTournamentDetail,
  PublicTournamentInfo,
} from "./types";

interface ParticipantTicketProps {
  student: AuthenticatedStudent;
  tournament: PublicTournamentInfo;
  detail: AuthenticatedTournamentDetail | null;
  onEnterArena: () => void;
}

function formatArabicDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function ParticipantTicket({
  student,
  tournament,
  detail,
  onEnterArena,
}: ParticipantTicketProps) {
  const myReg = detail?.myRegistration;
  const isQualified = Boolean(myReg?.qualified);
  const myMatch = detail?.matches?.find((m) => m.isMyMatch && m.status !== "completed");
  const opponentName =
    myMatch?.player1?.id === student.id
      ? myMatch?.player2?.name
      : myMatch?.player2?.id === student.id
        ? myMatch?.player1?.name
        : null;

  const canEnterArena =
    tournament.status === "qualifiers" ||
    tournament.status === "knockout" ||
    tournament.status === "registration_open" ||
    tournament.status === "registration_closed";

  return (
    <div className="rounded-2xl border border-[#34D399]/35 dark:border-[#34D399]/30 bg-white dark:bg-[#111D35] p-5 sm:p-6 shadow-xl space-y-5">
      {/* Header badge */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="h-11 w-11 rounded-2xl bg-[#34D399]/15 border border-[#34D399]/35 text-emerald-600 dark:text-[#34D399] grid place-items-center shrink-0">
            {isQualified ? (
              <Crown className="h-5 w-5 text-amber-500 dark:text-[#FFB800]" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
          </span>
          <div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-[#34D399]">
              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
              {isQualified ? "تأهلت للمرحلة التالية" : "تذكرة مشاركة رسمية"}
            </span>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-[#F8FAFC] mt-0.5">
              {isQualified ? "مبروك، تأهلت للمرحلة التالية" : "تم تأكيد مشاركتك"}
            </h3>
          </div>
        </div>

        {myReg?.seed && (
          <span className="px-2.5 py-1 rounded-xl bg-amber-500/15 border border-[#FFB800]/35 text-amber-700 dark:text-[#FFE09A] text-xs font-bold tabular-nums shrink-0">
            تصنيف #{myReg.seed}
          </span>
        )}
      </div>

      {/* Ticket Details */}
      <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#060D1B]/80 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
        <div>
          <span className="text-slate-500 dark:text-[#94A3B8] block text-[11px]">اسم المتسابق</span>
          <strong className="text-slate-900 dark:text-[#F8FAFC] font-bold">{student.name}</strong>
        </div>
        <div>
          <span className="text-slate-500 dark:text-[#94A3B8] block text-[11px]">البطولة</span>
          <strong className="text-slate-900 dark:text-[#F8FAFC] font-bold">{tournament.title}</strong>
        </div>
        <div>
          <span className="text-slate-500 dark:text-[#94A3B8] block text-[11px]">حالة التسجيل</span>
          <strong className="text-emerald-700 dark:text-[#34D399] font-bold">
            {isQualified ? "متأهل للأدوار النهائية" : "مشارك مؤكد"}
          </strong>
        </div>
        <div>
          <span className="text-slate-500 dark:text-[#94A3B8] block text-[11px]">الموعد الرسمي</span>
          <strong className="text-slate-900 dark:text-[#F8FAFC] font-bold inline-flex items-center gap-1">
            <Calendar className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
            {formatArabicDateTime(tournament.startsAt)}
          </strong>
        </div>

        {isQualified && myMatch && (
          <div className="sm:col-span-2 pt-2 border-t border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-[#B4C2D9]">
              <Swords className="h-4 w-4 text-amber-500 dark:text-[#FFB800]" aria-hidden="true" />
              <span>الجولة القادمة: {myMatch.roundNameAr}</span>
            </div>
            {opponentName && (
              <span className="text-xs font-bold text-[#2563EB] dark:text-[#60A5FA]">
                المنافس: {opponentName}
              </span>
            )}
          </div>
        )}
      </div>

      <Button
        type="button"
        disabled={!canEnterArena}
        onClick={onEnterArena}
        className="w-full h-14 rounded-[14px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm sm:text-base shadow-lg shadow-[#2563EB]/20 cursor-pointer disabled:opacity-50"
      >
        <span>دخول ساحة البطولة</span>
        <ArrowLeft className="h-4 w-4 mr-2" />
      </Button>
    </div>
  );
}
