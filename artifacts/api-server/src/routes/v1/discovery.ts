import { Router } from "express";
import {
  GetDiscoveryQueryParams,
  GetDiscoveryResponse,
} from "@workspace/api-zod";
import { ApiError } from "../../middleware/error-handler";
import { requireUser } from "../../middleware/require-user";
import { getDiscovery } from "../../modules/matching/service";

const router = Router();

router.use(requireUser);

router.get("/discovery", async (req, res, next): Promise<void> => {
  const rawIncludeSwiped = req.query.includeSwiped;
  if (
    rawIncludeSwiped !== undefined &&
    rawIncludeSwiped !== "true" &&
    rawIncludeSwiped !== "false"
  ) {
    next(new ApiError(400, "BAD_REQUEST", "Discovery pagination is invalid."));
    return;
  }

  const parsed = GetDiscoveryQueryParams.safeParse({
    ...req.query,
    ...(rawIncludeSwiped === undefined
      ? {}
      : { includeSwiped: rawIncludeSwiped === "true" }),
  });
  if (!parsed.success) {
    next(new ApiError(400, "BAD_REQUEST", "Discovery pagination is invalid."));
    return;
  }

  try {
    const result = await getDiscovery(
      res.locals.userId as string,
      parsed.data.limit,
      parsed.data.after,
      parsed.data.includeSwiped,
    );
    res.json(GetDiscoveryResponse.parse(result));
  } catch (error) {
    next(error);
  }
});

export default router;
