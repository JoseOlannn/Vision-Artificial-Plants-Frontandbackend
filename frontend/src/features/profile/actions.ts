"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { apiError, authorizedFetch, jsonBody } from "../../services/django";
import type { FormMessage } from "../../types/verdia";

export async function updateProfile(_previous: FormMessage, data: FormData): Promise<FormMessage> {
  const response = await authorizedFetch("/auth/me", {
    method: "PATCH",
    ...jsonBody({
      first_name: String(data.get("first_name") ?? "").trim(),
      last_name: String(data.get("last_name") ?? "").trim(),
    }),
  });
  if (response.status === 401) redirect("/login");
  if (!response.ok) return { message: await apiError(response) };
  revalidatePath("/profile");
  return { message: "Perfil actualizado.", success: true };
}
