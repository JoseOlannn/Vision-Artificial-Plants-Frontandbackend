import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(__dirname, "..", "..");

function loadEnvFiles(): void {
  if (process.env.NODE_ENV === "test") return;
  const candidates = [
    path.join(BACKEND_ROOT, ".env.local"),
    path.join(BACKEND_ROOT, ".env"),
    path.resolve(BACKEND_ROOT, "..", ".env"),
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      dotenv.config({ path: filePath, override: false });
    }
  }
}

loadEnvFiles();

function parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined || value === "") return defaultValue;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  debug: boolean;
  jwtSecret: string;
  databaseUrl: string;
  postgresHost: string;
  postgresPort: number;
  postgresDb: string;
  postgresUser: string;
  postgresPassword: string;
  databaseSsl: string;
  corsAllowedOrigins: string[];
  verdiaWebUrl: string;
  mediaRoot: string;
  maxUploadMb: number;
  diagnosisConfidenceThreshold: number;
  mlApiUrl: string;
  mlApiKey: string;
  mlApiTimeoutMs: number;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPassword: string;
  smtpUseTls: boolean;
  fromEmail: string;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || "development";
  const debug = parseBoolean(process.env.APP_DEBUG ?? process.env.DJANGO_DEBUG, nodeEnv !== "production");
  const jwtSecret = process.env.JWT_SECRET || process.env.DJANGO_SECRET_KEY || "";
  if (!jwtSecret && !debug && nodeEnv === "production") {
    throw new Error("JWT_SECRET es obligatorio cuando APP_DEBUG=false en producción.");
  }

  const mediaEnv = process.env.MEDIA_ROOT || "./media";
  const mediaRoot = path.isAbsolute(mediaEnv)
    ? mediaEnv
    : path.resolve(BACKEND_ROOT, mediaEnv);

  return {
    port: Number.parseInt(process.env.PORT || "8001", 10) || 8001,
    host: process.env.HOST || "127.0.0.1",
    nodeEnv,
    debug,
    jwtSecret: jwtSecret || "solo-desarrollo-no-usar-en-produccion",
    databaseUrl: (process.env.DATABASE_URL || "").trim(),
    postgresHost: (process.env.POSTGRES_HOST || "").trim(),
    postgresPort: Number.parseInt(process.env.POSTGRES_PORT || "5432", 10) || 5432,
    postgresDb: process.env.POSTGRES_DB || "verdia",
    postgresUser: process.env.POSTGRES_USER || "verdia",
    postgresPassword: process.env.POSTGRES_PASSWORD || "verdia-local",
    databaseSsl: (process.env.DATABASE_SSL || "").trim().toLowerCase(),
    corsAllowedOrigins: (process.env.CORS_ALLOWED_ORIGINS || "http://localhost:3000")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    verdiaWebUrl: (process.env.VERDIA_WEB_URL || "http://localhost:3000").replace(/\/+$/, ""),
    mediaRoot,
    maxUploadMb: Number.parseInt(process.env.MAX_UPLOAD_MB || "10", 10) || 10,
    diagnosisConfidenceThreshold:
      Number.parseFloat(process.env.DIAGNOSIS_CONFIDENCE_THRESHOLD || "0.60") || 0.6,
    mlApiUrl: (process.env.ML_API_URL || "").trim().replace(/\/+$/, ""),
    mlApiKey: (process.env.ML_API_KEY || "").trim(),
    mlApiTimeoutMs: Number.parseInt(process.env.ML_API_TIMEOUT_MS || "30000", 10) || 30000,
    smtpHost: (process.env.SMTP_HOST || process.env.DJANGO_EMAIL_HOST || "").trim(),
    smtpPort: Number.parseInt(process.env.SMTP_PORT || process.env.DJANGO_EMAIL_PORT || "587", 10) || 587,
    smtpUser: (process.env.SMTP_USER || process.env.DJANGO_EMAIL_HOST_USER || "").trim(),
    smtpPassword: (process.env.SMTP_PASSWORD || process.env.DJANGO_EMAIL_HOST_PASSWORD || "").trim(),
    smtpUseTls: parseBoolean(process.env.SMTP_USE_TLS ?? process.env.DJANGO_EMAIL_USE_TLS, true),
    fromEmail: process.env.FROM_EMAIL || process.env.DJANGO_FROM_EMAIL || "Verdia <verdia@localhost>",
  };
}

export const env = loadConfig();
