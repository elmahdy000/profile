import { Router, type IRouter } from "express";
import healthRouter from "./health";
import bookingsRouter from "./bookings";
import podcastsRouter from "./podcasts";
import coursesRouter from "./courses";
import uploadRouter from "./upload";
import settingsRouter from "./settings";
import curriculumsRouter from "./curriculums";
import videosRouter from "./videos";
import learningRouter from "./learning";
import adminAuthRouter from "./admin-auth";
import parentPortalRouter from "./parent-portal";
import subscriptionsRouter from "./subscriptions";
import attendanceRouter from "./attendance";
import monitorAgentRouter from "./monitor-agent";
import presentationStudioRouter from "./presentation-studio";
import reviewsRouter from "./reviews";

const router: IRouter = Router();

router.use(healthRouter);
router.use(bookingsRouter);
router.use(podcastsRouter);
router.use(coursesRouter);
router.use(uploadRouter);
router.use(settingsRouter);
router.use(curriculumsRouter);
router.use(videosRouter);
router.use(learningRouter);
router.use(adminAuthRouter);
router.use(parentPortalRouter);
router.use(subscriptionsRouter);
router.use(attendanceRouter);
router.use(monitorAgentRouter);
router.use(presentationStudioRouter);
router.use(reviewsRouter);

export default router;
