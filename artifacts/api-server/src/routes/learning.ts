import { Router, type IRouter } from "express";

// Sub-routers
import studentsAuthRouter from "./learning/students-auth";
import studentsAdminRouter from "./learning/students-admin";
import paymentsRouter from "./learning/payments";
import progressRouter from "./learning/progress";
import filesRouter from "./learning/files";
import quizzesRouter from "./learning/quizzes";
import questionBankRouter from "./learning/question-bank";
import autoExamRouter from "./learning/auto-exam";
import selfAssessmentRouter from "./learning/self-assessment";
import essayExamsRouter from "./learning/essay-exams";
import essayQuestionBankRouter from "./learning/essay-question-bank";
import kholasaRouter from "./learning/kholasa";
import offlineVaultRouter from "./learning/offline-vault";
import progressCountersRouter from "./learning/progress-counters";
import duelsRouter from "./learning/duels";
import masteryRouter from "./learning/mastery";
import diagnosticRouter from "./learning/diagnostic";
import onboardingAssessmentRouter from "./learning/onboarding-assessment";
import essayCoachRouter from "./learning/essay-coach";
import nextSessionRouter from "./learning/next-session";
import drMessageRouter from "./learning/dr-message";
import tournamentsRouter from "./learning/tournaments";

const router: IRouter = Router();

// Mount all modular learning sub-routers
router.use(studentsAuthRouter);
router.use(studentsAdminRouter);
router.use(paymentsRouter);
router.use(progressRouter);
router.use(filesRouter);
router.use(quizzesRouter);
router.use(questionBankRouter);
router.use(autoExamRouter);
router.use(selfAssessmentRouter);
router.use(essayExamsRouter);
router.use(essayQuestionBankRouter);
router.use(kholasaRouter);
router.use(offlineVaultRouter);
router.use(progressCountersRouter);
router.use(duelsRouter);
router.use(diagnosticRouter);
router.use(onboardingAssessmentRouter);
router.use(masteryRouter);
router.use(essayCoachRouter);
router.use(nextSessionRouter);
router.use(drMessageRouter);
router.use(tournamentsRouter);

// Re-exports for backward compatibility
export { logAudit } from "../lib/audit";
export {
  getStudentTrack,
  matchStudentToStage,
  parseUnitSortOrder,
  parseLessonSortOrder,
  normalizeQuestionPrompt,
  processSubscriptionExpirations,
  publicStudent,
} from "./learning/shared";
export { parseImportedQuestions } from "./learning/question-parser";

export default router;
