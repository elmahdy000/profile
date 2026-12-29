export interface PublicTournamentInfo {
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

export interface AuthenticatedStudent {
  id: number;
  name: string;
  phone?: string | null;
  avatarUrl?: string | null;
  accessCode?: string | null;
  track?: "ar" | "en" | null;
  paymentStatus?: string | null;
}

export interface TournamentMatchSummary {
  id: number;
  roundCode: string;
  roundNameAr: string;
  status: string;
  isMyMatch?: boolean;
  myPlayed?: boolean;
  opensAt?: string;
  closesAt?: string;
  player1?: { id: number; name: string } | null;
  player2?: { id: number; name: string } | null;
}

export interface HallOfFameSummary {
  champion: { id: number; name: string } | null;
  runnerUp: { id: number; name: string } | null;
  thirdPlace: { id: number; name: string } | null;
  championTitle: string;
  crownedAt?: string;
}

export interface AuthenticatedTournamentDetail {
  tournament: PublicTournamentInfo & {
    serverNow?: string;
  };
  myRegistration: {
    studentId: number;
    registeredAt?: string;
    qualified?: boolean;
    seed?: number | null;
    groupNumber?: number | null;
    qualifierCompletedAt?: string | null;
    qualifierScore?: number | null;
    eliminatedRound?: string | null;
  } | null;
  rounds?: Array<{
    id: number;
    roundCode: string;
    roundNameAr: string;
    status: string;
    opensAt: string;
    closesAt: string;
  }>;
  matches?: TournamentMatchSummary[];
  hallOfFame?: HallOfFameSummary | null;
}

export type VisitorUserState =
  | "STATE_H_FINISHED"
  | "STATE_I_QUALIFIED"
  | "STATE_E_REGISTERED"
  | "STATE_G_FULL"
  | "STATE_F_CLOSED"
  | "STATE_J_INELIGIBLE"
  | "STATE_A_AUTHENTICATED"
  | "STATE_B_VISITOR";

export interface TournamentStageItem {
  key: string;
  label: string;
  state: "completed" | "current" | "upcoming";
}

export const EGYPT_GOVERNORATES: string[] = [
  "القاهرة",
  "الجيزة",
  "الإسكندرية",
  "القليوبية",
  "الدقهلية",
  "الشرقية",
  "الغربية",
  "المنوفية",
  "البحيرة",
  "كفر الشيخ",
  "دمياط",
  "بورسعيد",
  "الإسماعيلية",
  "السويس",
  "الفيوم",
  "بني سويف",
  "المنيا",
  "أسيوط",
  "سوهاج",
  "قنا",
  "الأقصر",
  "أسوان",
  "البحر الأحمر",
  "مطروح",
  "شمال سيناء",
  "جنوب سيناء",
  "الوادي الجديد",
];

export function normalizeArabicDigits(input: string): string {
  const map: Record<string, string> = {
    "٠": "0",
    "١": "1",
    "٢": "2",
    "٣": "3",
    "٤": "4",
    "٥": "5",
    "٦": "6",
    "٧": "7",
    "٨": "8",
    "٩": "9",
    "۰": "0",
    "۱": "1",
    "۲": "2",
    "۳": "3",
    "۴": "4",
    "۵": "5",
    "۶": "6",
    "۷": "7",
    "۸": "8",
    "۹": "9",
  };
  return input.replace(/[٠-٩۰-۹]/g, (ch) => map[ch] ?? ch);
}

export function normalizeEgyptPhoneInput(raw: string): string {
  return normalizeArabicDigits(raw).replace(/[^\d]/g, "").slice(0, 11);
}

export function getFormatLabel(format: PublicTournamentInfo["format"]): string {
  if (format === "speed") return "بطولة السرعة";
  if (format === "accuracy") return "بطولة الدقة";
  return "البطولة المتوازنة";
}

export function getTrackLabel(track: PublicTournamentInfo["track"]): string {
  return track === "en" ? "مدارس لغات" : "مدارس عربي";
}

export function resolveCountdownInfo(
  tournament: PublicTournamentInfo,
  nowMs: number,
  activeRoundClosesAt?: string | null,
): { heading: string; targetIso: string } | null {
  const regOpensMs = new Date(tournament.registrationOpensAt).getTime();
  const regClosesMs = new Date(tournament.registrationClosesAt).getTime();
  const startsMs = new Date(tournament.startsAt).getTime();

  if (tournament.status === "completed" || tournament.status === "cancelled") {
    return null;
  }
  if (Number.isFinite(regOpensMs) && nowMs < regOpensMs) {
    return { heading: "يبدأ التسجيل خلال", targetIso: tournament.registrationOpensAt };
  }
  if (tournament.status === "registration_open" && Number.isFinite(regClosesMs) && nowMs < regClosesMs) {
    return { heading: "يغلق التسجيل خلال", targetIso: tournament.registrationClosesAt };
  }
  if (
    (tournament.status === "registration_open" || tournament.status === "registration_closed") &&
    Number.isFinite(startsMs) &&
    nowMs < startsMs
  ) {
    return { heading: "تبدأ البطولة خلال", targetIso: tournament.startsAt };
  }
  if (
    (tournament.status === "qualifiers" || tournament.status === "knockout") &&
    activeRoundClosesAt &&
    nowMs < new Date(activeRoundClosesAt).getTime()
  ) {
    return { heading: "تنتهي الجولة خلال", targetIso: activeRoundClosesAt };
  }
  return null;
}

export function buildTournamentStages(
  tournament: PublicTournamentInfo,
  currentRoundCode?: string | null,
): TournamentStageItem[] {
  const stages: Array<{ key: string; label: string }> = [
    { key: "registration", label: "التسجيل" },
    { key: "qualifiers", label: "الجولة التأهيلية" },
  ];

  const b = tournament.bracketSize || 16;
  if (b >= 64) stages.push({ key: "r64", label: "دور الـ 64" });
  if (b >= 32) stages.push({ key: "r32", label: "دور الـ 32" });
  if (b >= 16) stages.push({ key: "r16", label: "دور الـ 16" });
  if (b >= 8) stages.push({ key: "qf", label: "ربع النهائي" });
  if (b >= 4) stages.push({ key: "sf", label: "نصف النهائي" });
  stages.push({ key: "final", label: "النهائي" });
  stages.push({ key: "crowning", label: "التتويج" });

  let currentKey = "registration";
  if (tournament.status === "completed") {
    currentKey = "crowning";
  } else if (tournament.status === "qualifiers") {
    currentKey = "qualifiers";
  } else if (tournament.status === "knockout") {
    currentKey = currentRoundCode && stages.some((s) => s.key === currentRoundCode) ? currentRoundCode : "r16";
  } else if (tournament.status === "registration_closed") {
    currentKey = "qualifiers";
  }

  const currentIdx = Math.max(0, stages.findIndex((s) => s.key === currentKey));

  return stages.map((s, idx) => ({
    key: s.key,
    label: s.label,
    state:
      tournament.status === "completed"
        ? "completed"
        : idx < currentIdx
          ? "completed"
          : idx === currentIdx
            ? "current"
            : "upcoming",
  }));
}
