import { Router } from "express";
import { requireUser } from "../../middleware/require-user";
import { recordPresenceHeartbeat } from "../../modules/presence/service";

const router = Router();

router.use(requireUser);

router.post("/presence/heartbeat", async (_req, res, next) => {
  try {
    await recordPresenceHeartbeat(res.locals.userId as string);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
