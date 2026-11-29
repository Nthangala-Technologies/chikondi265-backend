import { Router } from "express";
import { FetchAppVersionResponse } from "@workspace/api-zod";
import { appVersionConfig } from "../../lib/config";

const router = Router();

router.get("/app/version", (_req, res) => {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.json(FetchAppVersionResponse.parse(appVersionConfig));
});

export default router;
