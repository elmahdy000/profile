import {
  canStudentAccessContent,
  type ApprovedStudent,
} from "../../middleware/student-auth";
import { getStudentTrack } from "./shared";

type Source = {
  stage: string | null;
  stages?: string[];
  category?: string | null;
  courseId?: number | null;
  unit: string | null;
  lesson: string | null;
  isPublished?: boolean | null;
};

export function eduAllows(student: ApprovedStudent, row: Source) {
  if (row.isPublished === false) return false;
  const stages = [row.stage, ...(row.stages || [])].filter(Boolean).join(" ");
  const english = /(لغات|languages|english)/i.test(stages);
  const arabic = /(عربي|عربى|arabic)/i.test(stages);
  const lessonEnglish = /(لغات|languages|english|\blesson\s*\d+\b)/i.test(
    [row.unit, row.lesson].join(" "),
  );
  const en = getStudentTrack(student) === "en";
  if (english !== arabic ? english !== en : lessonEnglish !== en) return false;
  return canStudentAccessContent(
    student,
    row.category || "عام",
    row.stage,
    row.stages,
    row.courseId,
  );
}

export function dailyDefinition<
  T extends { term: string; meaning: string; lesson: string; unit: string },
>(
  cards: T[],
  day: string,
  studentId: number,
  weak?: { lesson: string; unit: string } | null,
) {
  const focused = weak
    ? cards.filter((c) => c.lesson === weak.lesson && c.unit === weak.unit)
    : [];
  const pool = focused.length ? focused : cards;
  if (!pool.length) return null;
  const offset = Math.floor(Date.parse(day + "T00:00:00Z") / 86400000);
  const card =
    pool[((Number.isFinite(offset) ? offset : 0) + studentId) % pool.length];
  return { ...card, focused: focused.length > 0 };
}
