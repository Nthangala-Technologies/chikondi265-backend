import { Router, type IRouter } from "express";
import authRouter from "./auth";
import appVersionRouter from "./app-version";
import connectionsRouter from "./connections";
import discoveryRouter from "./discovery";
import likesRouter from "./likes";
import meRouter from "./me";
import messagesRouter from "./messages";
import notificationsRouter from "./notifications";
import paymentsRouter from "./payments";
import preferencesRouter from "./preferences";
import realtimeRouter from "./realtime";
import searchRouter from "./search";
import safetyRouter from "./safety";
import swipesRouter from "./swipes";
import subscriptionsRouter from "./subscriptions";
import chatMediaRouter from "./chat-media";

const router: IRouter = Router();

router.use(authRouter);
router.use(appVersionRouter);
router.use(subscriptionsRouter);
router.use(chatMediaRouter);
router.use(meRouter);
router.use(preferencesRouter);
router.use(discoveryRouter);
router.use(searchRouter);
router.use(likesRouter);
router.use(swipesRouter);
router.use(connectionsRouter);
router.use(notificationsRouter);
router.use(realtimeRouter);
router.use(paymentsRouter);
router.use(messagesRouter);
router.use(safetyRouter);

export default router;
