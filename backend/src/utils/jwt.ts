import jwt from "jsonwebtoken";

export type UserRole = "productor" | "experto" | "admin";

export interface AuthTokenPayload {
  sub: string;
  role: UserRole;
  type: "access" | "refresh";
  tv: number;
}

export function signAccessToken(
  userId: number,
  role: UserRole,
  tokenVersion: number,
  secret: string,
): string {
  const payload: AuthTokenPayload = {
    sub: String(userId),
    role,
    type: "access",
    tv: tokenVersion,
  };
  return jwt.sign(payload, secret, { expiresIn: "15m" });
}

export function signRefreshToken(
  userId: number,
  role: UserRole,
  tokenVersion: number,
  secret: string,
): string {
  const payload: AuthTokenPayload = {
    sub: String(userId),
    role,
    type: "refresh",
    tv: tokenVersion,
  };
  return jwt.sign(payload, secret, { expiresIn: "7d" });
}

export function verifyToken(token: string, secret: string): AuthTokenPayload {
  const decoded = jwt.verify(token, secret);
  if (typeof decoded !== "object" || decoded === null) {
    throw new Error("Token inválido.");
  }
  const candidate = decoded as Partial<AuthTokenPayload>;
  if (
    typeof candidate.sub !== "string" ||
    typeof candidate.role !== "string" ||
    (candidate.type !== "access" && candidate.type !== "refresh") ||
    typeof candidate.tv !== "number"
  ) {
    throw new Error("Payload de token inválido.");
  }
  return candidate as AuthTokenPayload;
}
