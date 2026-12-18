import fs from "node:fs/promises";
import type { AppConfig } from "../config/env.js";
import type { DbClient } from "../db/client.js";

export class InferenceUnavailable extends Error {}

export interface TopKItem {
  label: string;
  probability: number;
}

export interface PredictionResult {
  label: string;
  confidence: number;
  top_k: TopKItem[];
  status: "completed" | "needs_review";
  model_run: string;
  model_is_smoke: boolean;
}

export interface PredictOptions {
  cropSlug?: string | null;
}

export type PredictFn = (imagePath: string, options?: PredictOptions) => Promise<PredictionResult>;

export interface DiagnosisEvaluation {
  status: "pending_model" | "completed" | "needs_review" | "failed";
  predictedConditionId: number | null;
  confidence: number | null;
  topK: TopKItem[];
  modelRun: string;
  modelIsSmoke: boolean;
  errorMessage: string;
}

export function isModelConfigured(config: AppConfig): boolean {
  return Boolean(config.mlApiUrl);
}

export async function checkModelHealth(config: AppConfig): Promise<boolean> {
  if (!config.mlApiUrl) return false;
  try {
    const headers: Record<string, string> = {};
    if (config.mlApiKey) headers["X-API-Key"] = config.mlApiKey;
    const res = await fetch(`${config.mlApiUrl}/health`, {
      headers,
      signal: AbortSignal.timeout(Math.min(config.mlApiTimeoutMs, 3000)),
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as { model_loaded?: unknown } | null;
    return typeof data?.model_loaded === "boolean" ? data.model_loaded : true;
  } catch {
    return false;
  }
}

export function createHttpPredictor(config: AppConfig): PredictFn {
  return async (imagePath: string, options?: PredictOptions): Promise<PredictionResult> => {
    if (!config.mlApiUrl) {
      throw new InferenceUnavailable("No hay un modelo publicado disponible.");
    }

    const fileBuffer = await fs.readFile(imagePath);
    const form = new FormData();
    form.append("image", new Blob([new Uint8Array(fileBuffer)], { type: "image/jpeg" }), "leaf.jpg");
    if (options?.cropSlug) {
      form.append("crop", options.cropSlug);
    }

    const headers: Record<string, string> = {};
    if (config.mlApiKey) {
      headers["X-API-Key"] = config.mlApiKey;
    }

    let response: Response;
    try {
      response = await fetch(`${config.mlApiUrl}/predict`, {
        method: "POST",
        headers,
        body: form,
        signal: AbortSignal.timeout(config.mlApiTimeoutMs),
      });
    } catch (error) {
      throw new InferenceUnavailable("El servicio del modelo no está disponible.", { cause: error });
    }

    if (response.status === 503 || response.status === 404) {
      throw new InferenceUnavailable("El modelo todavía no está disponible.");
    }
    if (!response.ok) {
      throw new Error(`Error del servicio ML (${response.status}).`);
    }

    const data = (await response.json()) as Partial<PredictionResult>;
    if (typeof data.label !== "string" || typeof data.confidence !== "number") {
      throw new Error("Respuesta inválida del servicio ML.");
    }

    const topK = Array.isArray(data.top_k) ? data.top_k : [{ label: data.label, probability: data.confidence }];
    const isSmoke = Boolean(data.model_is_smoke);
    const threshold = config.diagnosisConfidenceThreshold;
    const status =
      data.status === "needs_review" || data.confidence < threshold || isSmoke
        ? "needs_review"
        : "completed";

    return {
      label: data.label,
      confidence: data.confidence,
      top_k: topK,
      status,
      model_run: typeof data.model_run === "string" ? data.model_run : "",
      model_is_smoke: isSmoke,
    };
  };
}

export async function evaluateDiagnosis(
  db: DbClient,
  imagePath: string,
  config: AppConfig,
  predictor: PredictFn = createHttpPredictor(config),
  options?: PredictOptions,
): Promise<DiagnosisEvaluation> {
  try {
    const result = await predictor(imagePath, options);
    const condRes = await db.query<{ id: number }>(
      `SELECT id FROM conditions WHERE unified_label = $1 LIMIT 1`,
      [result.label],
    );
    const conditionId = condRes.rows[0]?.id ?? null;
    const status =
      result.model_is_smoke || conditionId === null
        ? "needs_review"
        : result.status;

    return {
      status,
      predictedConditionId: conditionId,
      confidence: result.confidence,
      topK: result.top_k,
      modelRun: result.model_run,
      modelIsSmoke: result.model_is_smoke,
      errorMessage: "",
    };
  } catch (error) {
    if (error instanceof InferenceUnavailable) {
      return {
        status: "pending_model",
        predictedConditionId: null,
        confidence: null,
        topK: [],
        modelRun: "",
        modelIsSmoke: false,
        errorMessage: "El modelo todavía no está disponible.",
      };
    }
    console.error("Falló la inferencia para la imagen:", error);
    return {
      status: "failed",
      predictedConditionId: null,
      confidence: null,
      topK: [],
      modelRun: "",
      modelIsSmoke: false,
      errorMessage: "No fue posible procesar la imagen.",
    };
  }
}
