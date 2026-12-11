import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Account } from "../types/verdia";

const accessCookie = "verdia_access";
const refreshCookie = "verdia_refresh";

export async function djangoFetch(path: string, init: RequestInit = {}) {
  const base = (process.env.VERDIA_API_URL || "http://127.0.0.1:8001/api/v1").replace(/\/$/, "");
  try {
    return await fetch(`${base}${path}`, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
      redirect: "error",
    });
  } catch {
    return Response.json(
      { mensaje: "El servicio está temporalmente fuera de línea. Intenta de nuevo." },
      { status: 503 },
    );
  }
}

export function jsonBody(value: unknown): RequestInit {
  return { body: JSON.stringify(value), headers: { "Content-Type": "application/json" } };
}

const renewAccess = cache(async (refresh: string) => {
  const response = await djangoFetch("/auth/refresh", { method: "POST", ...jsonBody({ refresh }) });
  if (!response.ok) return { status: response.status, access: null };
  const data: { access: string } = await response.json();
  return { status: response.status, access: data.access };
});

export async function authorizedFetch(path: string, init: RequestInit = {}) {
  const jar = await cookies();
  const headers = new Headers(init.headers);
  const access = jar.get(accessCookie)?.value;
  if (access) {
    headers.set("Authorization", `Bearer ${access}`);
    const response = await djangoFetch(path, { ...init, headers });
    if (response.status !== 401) return response;
  }

  const refresh = jar.get(refreshCookie)?.value;
  if (!refresh) {
    return Response.json({ mensaje: "La sesión ha terminado." }, { status: 401 });
  }
  const renewal = await renewAccess(refresh);
  if (!renewal.access) {
    return Response.json(
      { mensaje: renewal.status === 503 ? "El servicio de acceso no está disponible." : "La sesión ha terminado." },
      { status: renewal.status === 503 ? 503 : 401 },
    );
  }
  headers.set("Authorization", `Bearer ${renewal.access}`);
  return djangoFetch(path, { ...init, headers });
}

export async function setSession(tokens: { access: string; refresh: string }) {
  const jar = await cookies();
  const options = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.VERDIA_SECURE_COOKIES !== "false" && process.env.NODE_ENV === "production",
    path: "/",
  };
  jar.set(accessCookie, tokens.access, { ...options, maxAge: 240 });
  jar.set(refreshCookie, tokens.refresh, { ...options, maxAge: 86_400 });
}

export async function clearSession() {
  const jar = await cookies();
  jar.delete(accessCookie);
  jar.delete(refreshCookie);
}

export const getAccount = cache(async () => {
  const response = await authorizedFetch("/auth/me");
  if (response.status === 401) redirect("/login");
  if (!response.ok) return null;
  return response.json() as Promise<Account>;
});

export async function apiError(response: Response) {
  const data = await response.json().catch(() => null);
  const details = data?.detalles ? Object.values(data.detalles).flat() : [];
  return details.find((item): item is string => typeof item === "string")
    ?? data?.mensaje
    ?? "No fue posible completar la solicitud. Intenta de nuevo.";
}
