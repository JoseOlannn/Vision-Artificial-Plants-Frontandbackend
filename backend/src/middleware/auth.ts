import type { NextFunction, Request, Response } from "express";
import type { DbClient } from "../db/client.js";
import {
  AuthenticationFailedError,
  NotAuthenticatedError,
  PermissionDeniedError,
} from "../utils/errors.js";
import { type UserRole, verifyToken } from "../utils/jwt.js";

export interface AuthenticatedUser {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  role: UserRole;
  token_version: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function createAuthMiddleware(db: DbClient, jwtSecret: string) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const header = req.headers.authorization;
      if (!header || !header.startsWith("Bearer ")) {
        throw new NotAuthenticatedError();
      }
      const token = header.slice("Bearer ".length).trim();
      if (!token) {
        throw new NotAuthenticatedError();
      }

      let payload;
      try {
        payload = verifyToken(token, jwtSecret);
      } catch {
        throw new AuthenticationFailedError("El token no es válido o ha expirado.");
      }

      if (payload.type !== "access") {
        throw new AuthenticationFailedError("El token no es válido.");
      }

      const userId = Number.parseInt(payload.sub, 10);
      if (!Number.isSafeInteger(userId) || userId <= 0) {
        throw new AuthenticationFailedError();
      }

      const res = await db.query<AuthenticatedUser & { is_active: boolean }>(
        `SELECT id, email, first_name, last_name, role, token_version, is_active
         FROM users
         WHERE id = $1`,
        [userId],
      );
      const user = res.rows[0];
      if (!user || !user.is_active || user.token_version !== payload.tv) {
        throw new AuthenticationFailedError("La sesión ya no es válida.");
      }

      req.user = {
        id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        role: user.role,
        token_version: user.token_version,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireRole(...roles: UserRole[]) {
  const allowed = new Set<UserRole>(roles);
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new NotAuthenticatedError());
      return;
    }
    if (!allowed.has(req.user.role)) {
      next(new PermissionDeniedError());
      return;
    }
    next();
  };
}
