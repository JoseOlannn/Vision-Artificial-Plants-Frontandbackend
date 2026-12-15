import { Router } from "express";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import type { DbClient } from "../db/client.js";
import { createAuthMiddleware } from "../middleware/auth.js";
import { NotFoundError, ValidationError } from "../utils/errors.js";
import { parseOrThrow, parsePositiveIntId } from "../utils/zod.js";

const optionalDecimal = z.union([z.number(), z.string(), z.null()]).optional();

const farmCreateSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio.").max(160),
  location: z.string().trim().optional().default(""),
  lat: optionalDecimal,
  lon: optionalDecimal,
});

const farmUpdateSchema = farmCreateSchema.partial();

const plotCreateSchema = z.object({
  farm: z.coerce.number().int().positive("Debes seleccionar una finca válida."),
  name: z.string().trim().min(1, "El nombre es obligatorio.").max(160),
  crop: z.coerce.number().int().positive().nullable().optional(),
  area_ha: optionalDecimal,
  lat: optionalDecimal,
  lon: optionalDecimal,
});

const plotUpdateSchema = plotCreateSchema.partial();

function normalizeNumeric(value: number | string | null | undefined): string | null {
  if (value === undefined || value === null || value === "") return null;
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) {
    throw new ValidationError({ non_field_errors: ["El valor numérico no es válido."] });
  }
  return String(value);
}

export function createFarmsRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, config.jwtSecret);

  router.get("/farms", requireAuth, async (req, res, next) => {
    try {
      const user = req.user!;
      const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
      const pageSize = 20;
      const offset = (page - 1) * pageSize;

      const isAdmin = user.role === "admin";
      const params: unknown[] = isAdmin ? [] : [user.id];
      const whereClause = isAdmin ? "" : "WHERE owner_id = $1";

      const countRes = await db.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count FROM farms ${whereClause}`,
        params,
      );
      const listParams = [...params, pageSize, offset];
      const rowsRes = await db.query(
        `SELECT id, name, location, lat, lon, created_at
         FROM farms
         ${whereClause}
         ORDER BY name ASC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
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

  router.post("/farms", requireAuth, async (req, res, next) => {
    try {
      const data = parseOrThrow(farmCreateSchema, req.body ?? {});
      const inserted = await db.query(
        `INSERT INTO farms (owner_id, name, location, lat, lon)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, location, lat, lon, created_at`,
        [
          req.user!.id,
          data.name,
          data.location,
          normalizeNumeric(data.lat),
          normalizeNumeric(data.lon),
        ],
      );
      res.status(201).json(inserted.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  router.get("/farms/:id", requireAuth, async (req, res, next) => {
    try {
      const id = parsePositiveIntId(String(req.params.id));
      if (!id) throw new NotFoundError();
      const user = req.user!;
      const isAdmin = user.role === "admin";
      const result = await db.query(
        `SELECT id, name, location, lat, lon, created_at
         FROM farms
         WHERE id = $1 ${isAdmin ? "" : "AND owner_id = $2"}`,
        isAdmin ? [id] : [id, user.id],
      );
      if (result.rows.length === 0) throw new NotFoundError();
      res.json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  const handleUpdateFarm = async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
    try {
      const id = parsePositiveIntId(String(req.params.id));
      if (!id) throw new NotFoundError();
      const data = parseOrThrow(farmUpdateSchema, req.body ?? {});
      const user = req.user!;
      const isAdmin = user.role === "admin";

      const existing = await db.query<{
        id: number;
        name: string;
        location: string;
        lat: string | null;
        lon: string | null;
      }>(
        `SELECT id, name, location, lat, lon
         FROM farms
         WHERE id = $1 ${isAdmin ? "" : "AND owner_id = $2"}`,
        isAdmin ? [id] : [id, user.id],
      );
      const current = existing.rows[0];
      if (!current) throw new NotFoundError();

      const updated = await db.query(
        `UPDATE farms
         SET name = $1, location = $2, lat = $3, lon = $4
         WHERE id = $5
         RETURNING id, name, location, lat, lon, created_at`,
        [
          data.name ?? current.name,
          data.location ?? current.location,
          data.lat !== undefined ? normalizeNumeric(data.lat) : current.lat,
          data.lon !== undefined ? normalizeNumeric(data.lon) : current.lon,
          id,
        ],
      );
      res.json(updated.rows[0]);
    } catch (error) {
      next(error);
    }
  };

  router.patch("/farms/:id", requireAuth, handleUpdateFarm);
  router.put("/farms/:id", requireAuth, handleUpdateFarm);

  router.delete("/farms/:id", requireAuth, async (req, res, next) => {
    try {
      const id = parsePositiveIntId(String(req.params.id));
      if (!id) throw new NotFoundError();
      const user = req.user!;
      const isAdmin = user.role === "admin";
      const deleted = await db.query(
        `DELETE FROM farms WHERE id = $1 ${isAdmin ? "" : "AND owner_id = $2"} RETURNING id`,
        isAdmin ? [id] : [id, user.id],
      );
      if (deleted.rows.length === 0) throw new NotFoundError();
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  router.get("/plots", requireAuth, async (req, res, next) => {
    try {
      const user = req.user!;
      const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
      const pageSize = 20;
      const offset = (page - 1) * pageSize;

      const isAdmin = user.role === "admin";
      const params: unknown[] = isAdmin ? [] : [user.id];
      const whereClause = isAdmin ? "" : "WHERE f.owner_id = $1";

      const countRes = await db.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM plots p
         JOIN farms f ON f.id = p.farm_id
         ${whereClause}`,
        params,
      );
      const listParams = [...params, pageSize, offset];
      const rowsRes = await db.query(
        `SELECT p.id, p.farm_id AS farm, f.name AS farm_name, p.name, p.crop_id AS crop, p.area_ha, p.lat, p.lon, p.created_at
         FROM plots p
         JOIN farms f ON f.id = p.farm_id
         ${whereClause}
         ORDER BY p.name ASC, p.id ASC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        listParams,
      );

      res.json({
        count: Number(countRes.rows[0]?.count ?? 0),
        next: null,
        previous: null,
        page_size: pageSize,
        results: rowsRes.rows,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/plots", requireAuth, async (req, res, next) => {
    try {
      const data = parseOrThrow(plotCreateSchema, req.body ?? {});
      const user = req.user!;
      const farmRes = await db.query<{ id: number; owner_id: number; name: string }>(
        `SELECT id, owner_id, name FROM farms WHERE id = $1`,
        [data.farm],
      );
      const farm = farmRes.rows[0];
      if (!farm) {
        throw new ValidationError({ farm: ["La finca indicada no existe."] });
      }
      if (user.role !== "admin" && farm.owner_id !== user.id) {
        throw new ValidationError({ farm: ["No tienes acceso a esta finca."] });
      }

      if (data.crop) {
        const cropRes = await db.query<{ id: number }>(`SELECT id FROM crops WHERE id = $1`, [data.crop]);
        if (cropRes.rows.length === 0) {
          throw new ValidationError({ crop: ["El cultivo indicado no existe."] });
        }
      }

      const inserted = await db.query(
        `INSERT INTO plots (farm_id, name, crop_id, area_ha, lat, lon)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, farm_id AS farm, name, crop_id AS crop, area_ha, lat, lon, created_at`,
        [
          farm.id,
          data.name,
          data.crop ?? null,
          normalizeNumeric(data.area_ha),
          normalizeNumeric(data.lat),
          normalizeNumeric(data.lon),
        ],
      );
      res.status(201).json({ ...inserted.rows[0], farm_name: farm.name });
    } catch (error) {
      next(error);
    }
  });

  router.get("/plots/:id", requireAuth, async (req, res, next) => {
    try {
      const id = parsePositiveIntId(String(req.params.id));
      if (!id) throw new NotFoundError();
      const user = req.user!;
      const isAdmin = user.role === "admin";
      const result = await db.query(
        `SELECT p.id, p.farm_id AS farm, f.name AS farm_name, p.name, p.crop_id AS crop, p.area_ha, p.lat, p.lon, p.created_at
         FROM plots p
         JOIN farms f ON f.id = p.farm_id
         WHERE p.id = $1 ${isAdmin ? "" : "AND f.owner_id = $2"}`,
        isAdmin ? [id] : [id, user.id],
      );
      if (result.rows.length === 0) throw new NotFoundError();
      res.json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  const handleUpdatePlot = async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
    try {
      const id = parsePositiveIntId(String(req.params.id));
      if (!id) throw new NotFoundError();
      const data = parseOrThrow(plotUpdateSchema, req.body ?? {});
      const user = req.user!;
      const isAdmin = user.role === "admin";

      const existing = await db.query<{
        id: number;
        farm: number;
        farm_name: string;
        name: string;
        crop: number | null;
        area_ha: string | null;
        lat: string | null;
        lon: string | null;
      }>(
        `SELECT p.id, p.farm_id AS farm, f.name AS farm_name, p.name, p.crop_id AS crop, p.area_ha, p.lat, p.lon
         FROM plots p
         JOIN farms f ON f.id = p.farm_id
         WHERE p.id = $1 ${isAdmin ? "" : "AND f.owner_id = $2"}`,
        isAdmin ? [id] : [id, user.id],
      );
      const current = existing.rows[0];
      if (!current) throw new NotFoundError();

      let farmId = current.farm;
      let farmName = current.farm_name;
      if (data.farm !== undefined && data.farm !== current.farm) {
        const farmRes = await db.query<{ id: number; owner_id: number; name: string }>(
          `SELECT id, owner_id, name FROM farms WHERE id = $1`,
          [data.farm],
        );
        const farm = farmRes.rows[0];
        if (!farm) throw new ValidationError({ farm: ["La finca indicada no existe."] });
        if (!isAdmin && farm.owner_id !== user.id) {
          throw new ValidationError({ farm: ["No tienes acceso a esta finca."] });
        }
        farmId = farm.id;
        farmName = farm.name;
      }

      const updated = await db.query(
        `UPDATE plots
         SET farm_id = $1, name = $2, crop_id = $3, area_ha = $4, lat = $5, lon = $6
         WHERE id = $7
         RETURNING id, farm_id AS farm, name, crop_id AS crop, area_ha, lat, lon, created_at`,
        [
          farmId,
          data.name ?? current.name,
          data.crop !== undefined ? data.crop : current.crop,
          data.area_ha !== undefined ? normalizeNumeric(data.area_ha) : current.area_ha,
          data.lat !== undefined ? normalizeNumeric(data.lat) : current.lat,
          data.lon !== undefined ? normalizeNumeric(data.lon) : current.lon,
          id,
        ],
      );
      res.json({ ...updated.rows[0], farm_name: farmName });
    } catch (error) {
      next(error);
    }
  };

  router.patch("/plots/:id", requireAuth, handleUpdatePlot);
  router.put("/plots/:id", requireAuth, handleUpdatePlot);

  router.delete("/plots/:id", requireAuth, async (req, res, next) => {
    try {
      const id = parsePositiveIntId(String(req.params.id));
      if (!id) throw new NotFoundError();
      const user = req.user!;
      const isAdmin = user.role === "admin";
      const deleted = await db.query(
        `DELETE FROM plots p
         USING farms f
         WHERE p.farm_id = f.id AND p.id = $1 ${isAdmin ? "" : "AND f.owner_id = $2"}
         RETURNING p.id`,
        isAdmin ? [id] : [id, user.id],
      );
      if (deleted.rows.length === 0) throw new NotFoundError();
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
