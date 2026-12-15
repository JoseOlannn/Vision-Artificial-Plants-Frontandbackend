import cors from "cors";
import express, { type Express } from "express";
import { type AppConfig, env as defaultEnv } from "./config/env.js";
import type { DbClient } from "./db/client.js";
import { createErrorHandler } from "./middleware/errorHandler.js";
import { createAuthRouter } from "./routes/auth.js";
import { createCatalogRouter } from "./routes/catalog.js";
import { createDiagnosesRouter } from "./routes/diagnoses.js";
import { createFarmsRouter } from "./routes/farms.js";
import { createHealthRouter } from "./routes/health.js";
import type { PredictFn } from "./services/inference.js";
import { type MailerService, createMailerService } from "./services/mailer.js";
import { NotFoundError } from "./utils/errors.js";

export interface AppDependencies {
  config?: AppConfig;
  mailer?: MailerService;
  predictor?: PredictFn;
}

export function createApp(db: DbClient, deps: AppDependencies = {}): {
  app: Express;
  mailer: MailerService;
} {
  const config = deps.config ?? defaultEnv;
  const mailer = deps.mailer ?? createMailerService(config);

  const app = express();
  app.disable("x-powered-by");

  if (config.corsAllowedOrigins.length > 0) {
    app.use(
      cors({
        origin: config.corsAllowedOrigins,
        credentials: true,
      }),
    );
  }

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));

  app.use("/api/v1", createHealthRouter(config));
  app.use("/api/v1", createAuthRouter(db, config, mailer));
  app.use("/api/v1", createCatalogRouter(db, config));
  app.use("/api/v1", createFarmsRouter(db, config));
  app.use("/api/v1", createDiagnosesRouter(db, config, deps.predictor));

  app.use((_req, _res, next) => {
    next(new NotFoundError());
  });

  app.use(createErrorHandler(config.maxUploadMb));

  return { app, mailer };
}
