"use server";

import { redirect } from "next/navigation";
import { apiError, clearSession, djangoFetch, jsonBody, setSession } from "../../services/django";
import type { FormMessage } from "../../types/verdia";

async function signIn(email: string, password: string, animate: boolean): Promise<FormMessage> {
  const response = await djangoFetch("/auth/login", {
    method: "POST",
    ...jsonBody({ email, password }),
  });
  if (!response.ok) return { message: await apiError(response) };
  await setSession(await response.json());
  if (animate) return { message: "", success: true };
  redirect("/dashboard");
}

export async function login(_previous: FormMessage, data: FormData): Promise<FormMessage> {
  return signIn(String(data.get("email") ?? "").trim(), String(data.get("password") ?? ""), data.get("animate_success") === "yes");
}

export async function register(_previous: FormMessage, data: FormData): Promise<FormMessage> {
  const email = String(data.get("email") ?? "").trim();
  const password = String(data.get("password") ?? "");
  if (password !== data.get("password_confirmation")) {
    return { message: "Las contraseñas deben coincidir." };
  }
  const response = await djangoFetch("/auth/register", {
    method: "POST",
    ...jsonBody({
      email,
      password,
      first_name: String(data.get("first_name") ?? "").trim(),
      last_name: String(data.get("last_name") ?? "").trim(),
    }),
  });
  if (!response.ok) return { message: await apiError(response) };
  return signIn(email, password, data.get("animate_success") === "yes");
}

export async function logout() {
  await clearSession();
  redirect("/login");
}

export async function requestPasswordReset(_previous: FormMessage, data: FormData): Promise<FormMessage> {
  const response = await djangoFetch("/auth/password-reset", {
    method: "POST",
    ...jsonBody({ email: String(data.get("email") ?? "").trim() }),
  });
  if (!response.ok) return { message: await apiError(response) };
  return { message: "Si tu correo está registrado, recibirás un enlace para restablecer tu contraseña.", success: true };
}

export async function resetPassword(uid: string, token: string, _previous: FormMessage, data: FormData): Promise<FormMessage> {
  const password = String(data.get("password") ?? "");
  if (password !== data.get("password_confirmation")) return { message: "Las contraseñas deben coincidir." };
  const response = await djangoFetch("/auth/password-reset/confirm", {
    method: "POST",
    ...jsonBody({ uid, token, password }),
  });
  if (!response.ok) return { message: await apiError(response) };
  await clearSession();
  redirect("/login");
}
