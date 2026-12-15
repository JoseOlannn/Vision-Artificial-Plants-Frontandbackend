import crypto from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import type { DbClient } from "../db/client.js";
import { createAuthMiddleware, requireRole } from "../middleware/auth.js";
import type { MailerService } from "../services/mailer.js";
import {
  AuthenticationFailedError,
  NotFoundError,
  ValidationError,
} from "../utils/errors.js";
import {
  type UserRole,
  signAccessToken,
  signRefreshToken,
  verifyToken,
} from "../utils/jwt.js";
import { hashPassword, verifyPassword } from "../utils/password.js";
import { parseOrThrow, parsePositiveIntId } from "../utils/zod.js";

interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  role: UserRole;
  is_active: boolean;
  token_version: number;
}

function serializeUser(row: Pick<UserRow, "id" | "email" | "first_name" | "last_name" | "role">) {
  return {
    id: row.id,
    email: row.email,
    first_name: row.first_name,
    last_name: row.last_name,
    role: row.role,
  };
}

const registerSchema = z.object({
  email: z.string().trim().email("Ingresa un correo electrónico válido.").max(254),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres.")
    .max(256, "La contraseña no puede superar 256 caracteres."),
  first_name: z.string().trim().max(150).optional().default(""),
  last_name: z.string().trim().max(150).optional().default(""),
});

const loginSchema = z.object({
  email: z.string().trim().email("Ingresa un correo electrónico válido."),
  password: z.string().min(1, "La contraseña es requerida."),
});

const refreshSchema = z.object({
  refresh: z.string().min(1, "El token de actualización es requerido."),
});

const profileUpdateSchema = z.object({
  email: z.string().trim().email("Ingresa un correo electrónico válido.").max(254).optional(),
  first_name: z.string().trim().max(150).optional(),
  last_name: z.string().trim().max(150).optional(),
});

const roleUpdateSchema = z.object({
  role: z.enum(["productor", "experto", "admin"], {
    message: "Rol no válido.",
  }),
});

const passwordResetRequestSchema = z.object({
  email: z.string().trim().email("Ingresa un correo electrónico válido."),
});

const passwordResetConfirmSchema = z.object({
  uid: z.string().min(1, "Falta el identificador.").max(100),
  token: z.string().min(1, "Falta el token.").max(100),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres.")
    .max(256, "La contraseña no puede superar 256 caracteres."),
});

export function createAuthRouter(
  db: DbClient,
  config: AppConfig,
  mailer: MailerService,
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, config.jwtSecret);

  const resetLimiter =
    config.nodeEnv === "test"
      ? (_req: unknown, _res: unknown, next: () => void) => next()
      : rateLimit({
          windowMs: 60 * 60 * 1000,
          limit: 15,
          standardHeaders: true,
          legacyHeaders: false,
          message: { mensaje: "Demasiadas solicitudes. Intenta más tarde." },
        });

  router.post("/auth/register", async (req, res, next) => {
    try {
      const data = parseOrThrow(registerSchema, req.body ?? {});
      const normalizedEmail = data.email.toLowerCase();
      const existing = await db.query<{ id: number }>(
        `SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1`,
        [normalizedEmail],
      );
      if (existing.rows.length > 0) {
        throw new ValidationError({
          email: ["Ya existe una cuenta registrada con este correo electrónico."],
        });
      }

      const passwordHash = await hashPassword(data.password);
      const inserted = await db.query<UserRow>(
        `INSERT INTO users (email, password_hash, first_name, last_name, role)
         VALUES ($1, $2, $3, $4, 'productor')
         RETURNING id, email, first_name, last_name, role, is_active, token_version, password_hash`,
        [normalizedEmail, passwordHash, data.first_name, data.last_name],
      );
      res.status(201).json({
        mensaje: "Cuenta creada correctamente.",
        usuario: serializeUser(inserted.rows[0]),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/auth/login", async (req, res, next) => {
    try {
      const data = parseOrThrow(loginSchema, req.body ?? {});
      const userRes = await db.query<UserRow>(
        `SELECT id, email, password_hash, first_name, last_name, role, is_active, token_version
         FROM users
         WHERE LOWER(email) = $1
         LIMIT 1`,
        [data.email.toLowerCase()],
      );
      const user = userRes.rows[0];
      if (!user || !user.is_active) {
        throw new AuthenticationFailedError();
      }
      const valid = await verifyPassword(data.password, user.password_hash);
      if (!valid) {
        throw new AuthenticationFailedError();
      }

      const access = signAccessToken(user.id, user.role, user.token_version, config.jwtSecret);
      const refresh = signRefreshToken(user.id, user.role, user.token_version, config.jwtSecret);
      res.json({ access, refresh });
    } catch (error) {
      next(error);
    }
  });

  router.post("/auth/refresh", async (req, res, next) => {
    try {
      const data = parseOrThrow(refreshSchema, req.body ?? {});
      let payload;
      try {
        payload = verifyToken(data.refresh, config.jwtSecret);
      } catch {
        throw new AuthenticationFailedError("El token no es válido o ha expirado.");
      }
      if (payload.type !== "refresh") {
        throw new AuthenticationFailedError("El token no es válido.");
      }

      const userId = Number.parseInt(payload.sub, 10);
      const userRes = await db.query<UserRow>(
        `SELECT id, email, first_name, last_name, role, is_active, token_version
         FROM users
         WHERE id = $1`,
        [userId],
      );
      const user = userRes.rows[0];
      if (!user || !user.is_active || user.token_version !== payload.tv) {
        throw new AuthenticationFailedError("La sesión ya no es válida.");
      }

      const access = signAccessToken(user.id, user.role, user.token_version, config.jwtSecret);
      res.json({ access });
    } catch (error) {
      next(error);
    }
  });

  router.get("/auth/me", requireAuth, (req, res) => {
    res.json(serializeUser(req.user!));
  });

  const handleUpdateMe = async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
    try {
      const data = parseOrThrow(profileUpdateSchema, req.body ?? {});
      const current = req.user!;
      const nextEmail = data.email ? data.email.toLowerCase() : current.email;
      const nextFirstName = data.first_name ?? current.first_name;
      const nextLastName = data.last_name ?? current.last_name;

      if (nextEmail !== current.email) {
        const dup = await db.query<{ id: number }>(
          `SELECT id FROM users WHERE LOWER(email) = $1 AND id <> $2 LIMIT 1`,
          [nextEmail, current.id],
        );
        if (dup.rows.length > 0) {
          throw new ValidationError({
            email: ["Ya existe una cuenta registrada con este correo electrónico."],
          });
        }
      }

      const updated = await db.query<UserRow>(
        `UPDATE users
         SET email = $1, first_name = $2, last_name = $3
         WHERE id = $4
         RETURNING id, email, first_name, last_name, role`,
        [nextEmail, nextFirstName, nextLastName, current.id],
      );
      res.json(serializeUser(updated.rows[0]));
    } catch (error) {
      next(error);
    }
  };

  router.patch("/auth/me", requireAuth, handleUpdateMe);
  router.put("/auth/me", requireAuth, handleUpdateMe);

  router.post("/auth/password-reset", resetLimiter, async (req, res, next) => {
    try {
      const data = parseOrThrow(passwordResetRequestSchema, req.body ?? {});
      const userRes = await db.query<Pick<UserRow, "id" | "email" | "is_active">>(
        `SELECT id, email, is_active FROM users WHERE LOWER(email) = $1 LIMIT 1`,
        [data.email.toLowerCase()],
      );
      const user = userRes.rows[0];
      if (user && user.is_active) {
        const rawToken = crypto.randomBytes(24).toString("hex");
        const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
        const expiresAt = new Date(Date.now() + 3600 * 1000).toISOString();
        await db.query(
          `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
           VALUES ($1, $2, $3)`,
          [user.id, tokenHash, expiresAt],
        );
        const uid = Buffer.from(String(user.id), "utf-8").toString("base64url");
        const resetUrl = `${config.verdiaWebUrl}/reset-password?uid=${encodeURIComponent(uid)}&token=${encodeURIComponent(rawToken)}`;
        await mailer.sendPasswordReset(user.email, resetUrl);
      }

      res.json({
        mensaje:
          "Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.",
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/auth/password-reset/confirm", resetLimiter, async (req, res, next) => {
    try {
      const data = parseOrThrow(passwordResetConfirmSchema, req.body ?? {});
      const decodedUid = Buffer.from(data.uid, "base64url").toString("utf-8");
      const userId = parsePositiveIntId(decodedUid);
      const tokenHash = crypto.createHash("sha256").update(data.token).digest("hex");

      if (!userId) {
        throw new ValidationError({ token: ["El enlace no es válido o ya caducó."] });
      }

      const newPasswordHash = await hashPassword(data.password);

      await db.transaction(async (tx) => {
        const tokenRes = await tx.query<{
          id: number;
          expires_at: string | Date;
          used_at: string | Date | null;
          is_active: boolean;
        }>(
          `SELECT prt.id, prt.expires_at, prt.used_at, u.is_active
           FROM password_reset_tokens prt
           JOIN users u ON u.id = prt.user_id
           WHERE prt.user_id = $1 AND prt.token_hash = $2
           FOR UPDATE`,
          [userId, tokenHash],
        );
        const record = tokenRes.rows[0];
        if (
          !record ||
          !record.is_active ||
          record.used_at !== null ||
          new Date(record.expires_at).getTime() <= Date.now()
        ) {
          throw new ValidationError({ token: ["El enlace no es válido o ya caducó."] });
        }

        await tx.query(
          `UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1`,
          [record.id],
        );
        await tx.query(
          `UPDATE users
           SET password_hash = $1, token_version = token_version + 1
           WHERE id = $2`,
          [newPasswordHash, userId],
        );
      });

      res.json({ mensaje: "Contraseña actualizada." });
    } catch (error) {
      next(error);
    }
  });

  router.get("/users", requireAuth, requireRole("admin"), async (req, res, next) => {
    try {
      const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
      const pageSize = 20;
      const offset = (page - 1) * pageSize;

      const countRes = await db.query<{ count: number }>(`SELECT COUNT(*)::int AS count FROM users`);
      const rowsRes = await db.query<UserRow>(
        `SELECT id, email, first_name, last_name, role
         FROM users
         ORDER BY id ASC
         LIMIT $1 OFFSET $2`,
        [pageSize, offset],
      );
      res.json({
        count: Number(countRes.rows[0]?.count ?? 0),
        next: null,
        previous: null,
        results: rowsRes.rows.map(serializeUser),
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    "/users/:id/role",
    requireAuth,
    requireRole("admin"),
    async (req, res, next) => {
      try {
        const userId = parsePositiveIntId(String(req.params.id));
        if (!userId) {
          throw new NotFoundError();
        }
        const data = parseOrThrow(roleUpdateSchema, req.body ?? {});
        const updated = await db.query<UserRow>(
          `UPDATE users
           SET role = $1
           WHERE id = $2
           RETURNING id, email, first_name, last_name, role`,
          [data.role, userId],
        );
        if (updated.rows.length === 0) {
          throw new NotFoundError();
        }
        res.json({
          mensaje: "Rol actualizado correctamente.",
          usuario: serializeUser(updated.rows[0]),
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
