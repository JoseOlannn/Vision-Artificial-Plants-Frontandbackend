import { Router } from "express";
import type { AppConfig } from "../config/env.js";
import { checkModelHealth, isModelConfigured } from "../services/inference.js";

export function createHealthRouter(config: AppConfig): Router {
  const router = Router();

  router.get("/health", async (_req, res) => {
    const configured = isModelConfigured(config);
    const loaded = configured ? await checkModelHealth(config) : false;
    res.json({
      status: "ok",
      model_configured: configured,
      model_loaded: loaded,
    });
  });

  return router;
}
