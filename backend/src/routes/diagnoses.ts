import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { type Request, Router } from "express";
import multer from "multer";
import sharp from "sharp";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import type { DbClient } from "../db/client.js";
import { type AuthenticatedUser, createAuthMiddleware, requireRole } from "../middleware/auth.js";
import { ImageValidationError, validateImage } from "../services/imageValidation.js";
import { type PredictFn, evaluateDiagnosis } from "../services/inference.js";
import { DomainBadRequestError, NotFoundError, ValidationError } from "../utils/errors.js";
import { parseOrThrow, parsePositiveIntId } from "../utils/zod.js";

const DISCLAIMER = "Herramienta de apoyo: no sustituye el diagnóstico de un ingeniero agrónomo.";

const STATUS_MESSAGES: Record<string, string> = {
  pending_model: "Imagen guardada. El modelo todavía no está disponible.",
  needs_review: "Imagen recibida para revisión.",
  failed: "Imagen guardada. El procesamiento falló.",
  completed: "Análisis completado.",
};

interface DiagnosisRow {
  id: number;
  plot: number | null;
  plot_name: string | null;
  image_path: string;
  status: "pending_model" | "completed" | "needs_review" | "failed";
  predicted_condition: number | null;
  predicted_label: string | null;
  final_condition: number | null;
  confidence: number | null;
  top_k: unknown;
  model_run: string;
  model_is_smoke: boolean;
  error_message: string;
  created_at: Date | string;
  validation_status: "unreviewed" | "confirmed" | "corrected";
}

const DIAGNOSIS_SELECT = `
SELECT d.id,
       d.plot_id AS plot,
       p.name AS plot_name,
       d.image_path,
       d.status,
       d.predicted_condition_id AS predicted_condition,
       c.unified_label AS predicted_label,
       (
         SELECT er.final_condition_id
         FROM expert_reviews er
         WHERE er.diagnosis_id = d.id
         ORDER BY er.created_at DESC, er.id DESC
         LIMIT 1
       ) AS final_condition,
       d.confidence,
       d.top_k,
       d.model_run,
       d.model_is_smoke,
       d.error_message,
       d.created_at,
       d.validation_status
FROM diagnoses d
LEFT JOIN plots p ON p.id = d.plot_id
LEFT JOIN conditions c ON c.id = d.predicted_condition_id
`;

function serializeDiagnosis(row: DiagnosisRow, req: Request) {
  const imagePathUrl = `/api/v1/diagnoses/${row.id}/image`;
  const host = req.get("host");
  const imageUrl = row.image_path
    ? host
      ? `${req.protocol}://${host}${imagePathUrl}`
      : imagePathUrl
    : null;

  return {
    id: row.id,
    plot: row.plot,
    plot_name: row.plot_name,
    image: imageUrl,
    status: row.status,
    predicted_condition: row.predicted_condition,
    predicted_label: row.predicted_label,
    final_condition: row.final_condition,
    confidence: row.confidence,
    top_k: typeof row.top_k === "string" ? JSON.parse(row.top_k) : row.top_k ?? [],
    model_run: row.model_run,
    model_is_smoke: row.model_is_smoke,
    error_message: row.error_message,
    created_at:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    validation_status: row.validation_status,
    disclaimer: DISCLAIMER,
  };
}

const positiveQueryInt = (max: number) =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === "") return undefined;
      if (typeof val === "string" && !/^-?\d+$/.test(val.trim())) return Number.NaN;
      return Number(val);
    },
    z.number().int("Ingresa un número entero válido.").min(1, "El valor debe ser mayor o igual a 1.").max(max),
  );

const historyQuerySchema = z.object({
  page: positiveQueryInt(2_147_483_647).default(1),
  page_size: positiveQueryInt(2_147_483_647).default(20),
  plot: positiveQueryInt(9_007_199_254_740_991).optional(),
  status: z.enum(["pending_model", "completed", "needs_review", "failed"]).optional(),
  resolved: z.literal("true").optional(),
  validation_status: z.enum(["unreviewed", "confirmed", "corrected"]).optional(),
  crop: z.string().trim().max(120).optional(),
  search: z.string().trim().max(160).optional(),
  date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (YYYY-MM-DD).").optional(),
  date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (YYYY-MM-DD).").optional(),
});

const summaryQuerySchema = z.object({ weeks: z.enum(["4", "8", "12"]).default("8") });

function ownerScope(user: AuthenticatedUser) {
  return user.role === "experto" || user.role === "admin" ? null : user.id;
}

const DIAGNOSIS_SUMMARY = `
WITH bounds AS (
  SELECT date_trunc('week', CURRENT_TIMESTAMP AT TIME ZONE 'America/Mexico_City') AS newest
), scoped AS (
  SELECT status, validation_status,
         date_trunc('week', created_at AT TIME ZONE 'America/Mexico_City') AS week
  FROM diagnoses
  WHERE ($1::bigint IS NULL OR user_id = $1)
), totals AS (
  SELECT count(*)::int AS total,
         count(*) FILTER (WHERE status = 'completed' OR validation_status IN ('confirmed', 'corrected'))::int AS completed,
         count(*) FILTER (WHERE status = 'needs_review' AND validation_status = 'unreviewed')::int AS needs_review,
         count(*) FILTER (WHERE status = 'pending_model')::int AS pending_model,
         count(DISTINCT week)::int AS active_weeks
  FROM scoped
), periods AS (
  SELECT newest - step.n * interval '1 week' AS week
  FROM bounds CROSS JOIN generate_series(0, $2::int - 1) AS step(n)
), activity AS (
  SELECT scoped.week, count(*)::int AS count
  FROM scoped JOIN periods USING (week)
  GROUP BY scoped.week
)
SELECT totals.*, series.weeks
FROM totals
CROSS JOIN LATERAL (
  SELECT jsonb_agg(
    jsonb_build_object('week', to_char(periods.week, 'YYYY-MM-DD'), 'count', coalesce(activity.count, 0))
    ORDER BY periods.week
  ) AS weeks
  FROM periods LEFT JOIN activity USING (week)
) AS series
`;

const uploadOptionsSchema = z.object({
  plot_id: z.preprocess(
    (v) => (v === undefined || v === "" ? undefined : Number(v)),
    z.number().int().positive("Identificador de parcela inválido.").optional(),
  ),
});

const feedbackSchema = z.object({
  is_correct: z.boolean({ message: "Debes indicar si la clasificación coincide." }),
  comment: z.string().max(2000).optional().default(""),
});

const expertReviewSchema = z.object({
  diagnosis: z.coerce.number().int().positive("Diagnóstico inválido."),
  final_condition: z.coerce.number().int().positive("Condición inválida."),
  notes: z.string().max(4000).optional().default(""),
});

export function createDiagnosesRouter(
  db: DbClient,
  config: AppConfig,
  predictor?: PredictFn,
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, config.jwtSecret);

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxUploadMb * 1024 * 1024 },
  });

  router.get("/diagnoses", requireAuth, async (req, res, next) => {
    try {
      const rawQuery: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(req.query)) {
        if (v !== undefined && v !== "") {
          rawQuery[k] = Array.isArray(v) ? v[0] : v;
        }
      }
      const params = parseOrThrow(historyQuerySchema, rawQuery);
      const user = req.user!;

      const whereParts: string[] = [];
      const values: unknown[] = [];

      const owner = ownerScope(user);
      if (owner !== null) {
        values.push(owner);
        whereParts.push(`d.user_id = $${values.length}`);
      }
      if (params.status) {
        values.push(params.status);
        whereParts.push(`d.status = $${values.length}`);
      }
      if (params.resolved) {
        whereParts.push("(d.status = 'completed' OR d.validation_status IN ('confirmed', 'corrected'))");
      }
      if (params.validation_status) {
        values.push(params.validation_status);
        whereParts.push(`d.validation_status = $${values.length}`);
      }
      if (params.plot) {
        values.push(params.plot);
        whereParts.push(`d.plot_id = $${values.length}`);
      }
      if (params.crop) {
        values.push(params.crop);
        whereParts.push(`cr.slug = $${values.length}`);
      }
      if (params.date_from) {
        values.push(params.date_from);
        whereParts.push(`d.created_at >= ($${values.length}::date::timestamp AT TIME ZONE 'America/Mexico_City')`);
      }
      if (params.date_to) {
        values.push(params.date_to);
        whereParts.push(`d.created_at < (($${values.length}::date + 1)::timestamp AT TIME ZONE 'America/Mexico_City')`);
      }
      if (params.search) {
        values.push(`%${params.search}%`);
        whereParts.push(
          `(c.unified_label ILIKE $${values.length} OR c.name_es ILIKE $${values.length}
            OR cr.name_es ILIKE $${values.length} OR p.name ILIKE $${values.length})`,
        );
      }

      const whereClause = whereParts.length > 0 ? `WHERE ${whereParts.join(" AND ")}` : "";
      const page = params.page;
      const pageSize = Math.min(params.page_size, 100);
      const offset = Math.max(0, (page - 1) * pageSize);

      const countRes = await db.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM diagnoses d
         LEFT JOIN plots p ON p.id = d.plot_id
         LEFT JOIN conditions c ON c.id = d.predicted_condition_id
         LEFT JOIN crops cr ON cr.id = c.crop_id
         ${whereClause}`,
        values,
      );

      const rowsRes = await db.query<DiagnosisRow>(
        `${DIAGNOSIS_SELECT}
         LEFT JOIN crops cr ON cr.id = c.crop_id
         ${whereClause}
         ORDER BY d.created_at DESC, d.id DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, pageSize, offset],
      );

      res.json({
        count: Number(countRes.rows[0]?.count ?? 0),
        page,
        page_size: pageSize,
        results: rowsRes.rows.map((row) => serializeDiagnosis(row, req)),
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/diagnoses/summary", requireAuth, async (req, res, next) => {
    try {
      const { weeks } = parseOrThrow(summaryQuerySchema, req.query);
      const result = await db.query(DIAGNOSIS_SUMMARY, [ownerScope(req.user!), Number(weeks)]);
      res.json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  router.post("/diagnoses", requireAuth, upload.single("image"), async (req, res, next) => {
    try {
      if (!req.file) {
        throw new DomainBadRequestError("Debes adjuntar una imagen.");
      }

      const options = parseOrThrow(uploadOptionsSchema, req.body ?? {});
      const user = req.user!;
      let plotId: number | null = null;
      let plotName: string | null = null;

      if (options.plot_id) {
        const plotRes = await db.query<{ id: number; name: string; owner_id: number }>(
          `SELECT p.id, p.name, f.owner_id
           FROM plots p
           JOIN farms f ON f.id = p.farm_id
           WHERE p.id = $1`,
          [options.plot_id],
        );
        const plot = plotRes.rows[0];
        if (!plot || (user.role !== "admin" && plot.owner_id !== user.id)) {
          throw new DomainBadRequestError("La parcela no existe o no tienes acceso.");
        }
        plotId = plot.id;
        plotName = plot.name;
      }

      let validated;
      try {
        validated = await validateImage(req.file.buffer, req.file.originalname, {
          maxUploadMb: config.maxUploadMb,
        });
      } catch (error) {
        if (error instanceof ImageValidationError) {
          throw new DomainBadRequestError(error.message);
        }
        throw error;
      }

      const now = new Date();
      const yyyy = String(now.getUTCFullYear());
      const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
      const dd = String(now.getUTCDate()).padStart(2, "0");
      const uniqueName = `${crypto.randomUUID()}_${validated.name}`;
      const relPath = path.posix.join("diagnoses", yyyy, mm, dd, uniqueName);
      const absPath = path.resolve(config.mediaRoot, relPath);

      await fs.mkdir(path.dirname(absPath), { recursive: true });
      await fs.writeFile(absPath, validated.buffer);

      let insertedRow: DiagnosisRow;
      try {
        const evaluation = await evaluateDiagnosis(db, absPath, config, predictor);
        const inserted = await db.query<DiagnosisRow>(
          `INSERT INTO diagnoses (
             user_id, plot_id, image_path, status, predicted_condition_id,
             confidence, top_k, model_run, model_is_smoke, error_message
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)
           RETURNING id, plot_id AS plot, image_path, status,
                     predicted_condition_id AS predicted_condition,
                     confidence, top_k, model_run, model_is_smoke, error_message,
                     created_at, validation_status`,
          [
            user.id,
            plotId,
            relPath,
            evaluation.status,
            evaluation.predictedConditionId,
            evaluation.confidence,
            JSON.stringify(evaluation.topK),
            evaluation.modelRun,
            evaluation.modelIsSmoke,
            evaluation.errorMessage,
          ],
        );
        const row = inserted.rows[0];
        let predictedLabel: string | null = null;
        if (row.predicted_condition) {
          const condRes = await db.query<{ unified_label: string }>(
            `SELECT unified_label FROM conditions WHERE id = $1`,
            [row.predicted_condition],
          );
          predictedLabel = condRes.rows[0]?.unified_label ?? null;
        }
        insertedRow = {
          ...row,
          plot_name: plotName,
          predicted_label: predictedLabel,
          final_condition: null,
        };
      } catch (error) {
        await fs.unlink(absPath).catch(() => undefined);
        throw error;
      }

      const payload = {
        ...serializeDiagnosis(insertedRow, req),
        mensaje: STATUS_MESSAGES[insertedRow.status],
      };
      res.status(insertedRow.status === "pending_model" ? 202 : 201).json(payload);
    } catch (error) {
      next(error);
    }
  });

  router.get("/diagnoses/:id", requireAuth, async (req, res, next) => {
    try {
      const id = parsePositiveIntId(String(req.params.id));
      if (!id) throw new NotFoundError();
      const user = req.user!;
      const canSeeAll = user.role === "experto" || user.role === "admin";
      const resDb = await db.query<DiagnosisRow>(
        `${DIAGNOSIS_SELECT}
         WHERE d.id = $1 ${canSeeAll ? "" : "AND d.user_id = $2"}`,
        canSeeAll ? [id] : [id, user.id],
      );
      const row = resDb.rows[0];
      if (!row) throw new NotFoundError();
      res.json(serializeDiagnosis(row, req));
    } catch (error) {
      next(error);
    }
  });

  router.get("/diagnoses/:id/image", requireAuth, async (req, res, next) => {
    try {
      const id = parsePositiveIntId(String(req.params.id));
      if (!id) throw new NotFoundError();
      const user = req.user!;
      const canSeeAll = user.role === "experto" || user.role === "admin";
      const resDb = await db.query<{ image_path: string }>(
        `SELECT image_path FROM diagnoses WHERE id = $1 ${canSeeAll ? "" : "AND user_id = $2"}`,
        canSeeAll ? [id] : [id, user.id],
      );
      const row = resDb.rows[0];
      if (!row || !row.image_path) throw new NotFoundError();

      const resolvedRoot = path.resolve(config.mediaRoot);
      const absPath = path.resolve(resolvedRoot, row.image_path);
      if (!absPath.startsWith(resolvedRoot + path.sep)) {
        throw new NotFoundError();
      }
      try {
        await fs.access(absPath);
      } catch {
        throw new NotFoundError();
      }

      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Content-Disposition", `inline; filename="${path.basename(absPath)}"`);
      res.setHeader("Cache-Control", "private, no-store");
      if (req.query.size === "thumbnail") {
        const thumbnail = await sharp(absPath).resize(144, 108, { fit: "cover" }).jpeg({ quality: 75 }).toBuffer();
        res.send(thumbnail);
        return;
      }
      res.sendFile(absPath);
    } catch (error) {
      next(error);
    }
  });

  router.get("/diagnoses/:id/recommendations", requireAuth, async (req, res, next) => {
    try {
      const id = parsePositiveIntId(String(req.params.id));
      if (!id) throw new NotFoundError();
      const user = req.user!;
      const canSeeAll = user.role === "experto" || user.role === "admin";
      const diagRes = await db.query<{
        id: number;
        status: string;
        validation_status: string;
        model_is_smoke: boolean;
        predicted_condition_id: number | null;
        final_condition_id: number | null;
      }>(
        `SELECT d.id,
                d.status,
                d.validation_status,
                d.model_is_smoke,
                d.predicted_condition_id,
                (
                  SELECT er.final_condition_id
                  FROM expert_reviews er
                  WHERE er.diagnosis_id = d.id
                  ORDER BY er.created_at DESC, er.id DESC
                  LIMIT 1
                ) AS final_condition_id
         FROM diagnoses d
         WHERE d.id = $1 ${canSeeAll ? "" : "AND d.user_id = $2"}`,
        canSeeAll ? [id] : [id, user.id],
      );
      const diagnosis = diagRes.rows[0];
      if (!diagnosis) throw new NotFoundError();

      let conditionId: number | null = null;
      if (diagnosis.validation_status !== "unreviewed") {
        conditionId = diagnosis.final_condition_id;
      } else if (diagnosis.status === "completed" && !diagnosis.model_is_smoke) {
        conditionId = diagnosis.predicted_condition_id;
      } else {
        res.json({ state: "pending_result", items: [] });
        return;
      }

      if (!conditionId) {
        res.json({ state: "unavailable", items: [] });
        return;
      }

      const recsRes = await db.query<{
        id: number;
        title: string;
        guidance: string;
        source_title: string;
        source_url: string;
      }>(
        `SELECT id, title, guidance, source_title, source_url
         FROM recommendations
         WHERE condition_id = $1 AND active = TRUE
         ORDER BY id ASC`,
        [conditionId],
      );
      res.json({
        state: recsRes.rows.length > 0 ? "available" : "unavailable",
        items: recsRes.rows,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/diagnoses/:id/feedback", requireAuth, async (req, res, next) => {
    try {
      const id = parsePositiveIntId(String(req.params.id));
      if (!id) throw new NotFoundError();
      const user = req.user!;
      const canSeeAll = user.role === "experto" || user.role === "admin";
      const diagRes = await db.query<{ id: number }>(
        `SELECT id FROM diagnoses WHERE id = $1 ${canSeeAll ? "" : "AND user_id = $2"}`,
        canSeeAll ? [id] : [id, user.id],
      );
      if (diagRes.rows.length === 0) throw new NotFoundError();

      const data = parseOrThrow(feedbackSchema, req.body ?? {});
      const existing = await db.query<{ id: number }>(
        `SELECT id FROM feedback WHERE diagnosis_id = $1 AND user_id = $2 LIMIT 1`,
        [id, user.id],
      );
      if (existing.rows.length > 0) {
        throw new ValidationError({
          feedback: ["Ya enviaste una opinión para este análisis."],
        });
      }

      const inserted = await db.query(
        `INSERT INTO feedback (diagnosis_id, user_id, is_correct, comment)
         VALUES ($1, $2, $3, $4)
         RETURNING id, is_correct, comment, created_at`,
        [id, user.id, data.is_correct, data.comment],
      );
      res.status(201).json(inserted.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  router.get(
    "/expert/queue",
    requireAuth,
    requireRole("experto", "admin"),
    async (req, res, next) => {
      try {
        const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
        const pageSize = 20;
        const offset = (page - 1) * pageSize;

        const countRes = await db.query<{ count: number }>(
          `SELECT COUNT(*)::int AS count
           FROM diagnoses
           WHERE status = 'needs_review' AND validation_status = 'unreviewed'`,
        );
        const rowsRes = await db.query<DiagnosisRow>(
          `${DIAGNOSIS_SELECT}
           WHERE d.status = 'needs_review' AND d.validation_status = 'unreviewed'
           ORDER BY d.created_at DESC, d.id DESC
           LIMIT $1 OFFSET $2`,
          [pageSize, offset],
        );

        res.json({
          count: Number(countRes.rows[0]?.count ?? 0),
          next: null,
          previous: null,
          results: rowsRes.rows.map((row) => serializeDiagnosis(row, req)),
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    "/expert/reviews",
    requireAuth,
    requireRole("experto", "admin"),
    async (req, res, next) => {
      try {
        const data = parseOrThrow(expertReviewSchema, req.body ?? {});
        const condRes = await db.query<{ id: number }>(
          `SELECT id FROM conditions WHERE id = $1`,
          [data.final_condition],
        );
        if (condRes.rows.length === 0) {
          throw new ValidationError({ final_condition: ["La condición indicada no existe."] });
        }

        const review = await db.transaction(async (tx) => {
          const diagRes = await tx.query<{
            id: number;
            status: string;
            validation_status: string;
            predicted_condition_id: number | null;
          }>(
            `SELECT id, status, validation_status, predicted_condition_id
             FROM diagnoses
             WHERE id = $1
             FOR UPDATE`,
            [data.diagnosis],
          );
          const diagnosis = diagRes.rows[0];
          if (!diagnosis) {
            throw new ValidationError({ diagnosis: ["El diagnóstico indicado no existe."] });
          }
          if (
            diagnosis.status !== "needs_review" ||
            diagnosis.validation_status !== "unreviewed"
          ) {
            throw new ValidationError({
              diagnosis: ["El diagnóstico ya no está pendiente de revisión."],
            });
          }

          const inserted = await tx.query(
            `INSERT INTO expert_reviews (diagnosis_id, expert_id, final_condition_id, notes)
             VALUES ($1, $2, $3, $4)
             RETURNING id, diagnosis_id AS diagnosis, final_condition_id AS final_condition, notes, created_at`,
            [diagnosis.id, req.user!.id, data.final_condition, data.notes],
          );

          const nextValidation =
            diagnosis.predicted_condition_id === data.final_condition
              ? "confirmed"
              : "corrected";

          await tx.query(`UPDATE diagnoses SET validation_status = $1 WHERE id = $2`, [
            nextValidation,
            diagnosis.id,
          ]);

          return inserted.rows[0];
        });

        res.status(201).json(review);
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
