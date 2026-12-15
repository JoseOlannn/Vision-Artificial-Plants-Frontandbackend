import { Router } from "express";
import type { AppConfig } from "../config/env.js";
import type { DbClient } from "../db/client.js";
import { createAuthMiddleware } from "../middleware/auth.js";

export function createCatalogRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, config.jwtSecret);

  router.get("/crops", requireAuth, async (req, res, next) => {
    try {
      const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
      const pageSize = 20;
      const offset = (page - 1) * pageSize;

      const countRes = await db.query<{ count: number }>(`SELECT COUNT(*)::int AS count FROM crops`);
      const rowsRes = await db.query<{ id: number; slug: string; name_es: string }>(
        `SELECT id, slug, name_es
         FROM crops
         ORDER BY name_es ASC
         LIMIT $1 OFFSET $2`,
        [pageSize, offset],
      );
      res.json({
        count: Number(countRes.rows[0]?.count ?? 0),
        next: null,
        previous: null,
        results: rowsRes.rows,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/conditions", requireAuth, async (req, res, next) => {
    try {
      const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
      const pageSize = 20;
      const offset = (page - 1) * pageSize;
      const crop = typeof req.query.crop === "string" ? req.query.crop.trim() : "";

      const params: unknown[] = [];
      let whereClause = "";
      if (crop) {
        params.push(crop);
        whereClause = `WHERE cr.slug = $1`;
      }

      const countRes = await db.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM conditions co
         JOIN crops cr ON cr.id = co.crop_id
         ${whereClause}`,
        params,
      );

      const listParams = [...params, pageSize, offset];
      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const rowsRes = await db.query<{
        id: number;
        unified_label: string;
        crop: number;
        crop_slug: string;
        condition: string;
        is_healthy: boolean;
        name_es: string;
        model_index: number;
      }>(
        `SELECT co.id,
                co.unified_label,
                co.crop_id AS crop,
                cr.slug AS crop_slug,
                co.condition,
                co.is_healthy,
                co.name_es,
                co.model_index
         FROM conditions co
         JOIN crops cr ON cr.id = co.crop_id
         ${whereClause}
         ORDER BY co.model_index ASC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        listParams,
      );

      res.json({
        count: Number(countRes.rows[0]?.count ?? 0),
        next: null,
        previous: null,
        results: rowsRes.rows,
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
