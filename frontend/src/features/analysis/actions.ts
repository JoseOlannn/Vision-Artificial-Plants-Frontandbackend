"use server";

import { redirect } from "next/navigation";
import { apiError, authorizedFetch, jsonBody } from "../../services/django";
import type { Diagnosis, FormMessage } from "../../types/verdia";

export async function uploadDiagnosis(_previous: FormMessage, data: FormData): Promise<FormMessage> {
  const image = data.get("image");
  if (!(image instanceof File) || image.size === 0) return { message: "Selecciona una imagen." };
  if (image.size > 10 * 1024 * 1024) return { message: "La foto debe pesar como máximo 10 MB." };

  const upload = new FormData();
  upload.set("image", image);
  const plot = data.get("plot_id");
  if (typeof plot === "string" && plot) upload.set("plot_id", plot);

  const response = await authorizedFetch("/diagnoses", { method: "POST", body: upload });
  if (response.status === 401) redirect("/login");
  if (!response.ok) return { message: await apiError(response) };
  const diagnosis: Diagnosis = await response.json();
  redirect(`/analysis/${diagnosis.id}`);
}

export async function submitFeedback(id: number, _previous: FormMessage, data: FormData): Promise<FormMessage> {
  const selection = data.get("is_correct");
  if (selection !== "yes" && selection !== "no") return { message: "Selecciona una opción." };
  const response = await authorizedFetch(`/diagnoses/${id}/feedback`, {
    method: "POST",
    ...jsonBody({ is_correct: selection === "yes", comment: String(data.get("comment") ?? "").trim() }),
  });
  if (response.status === 401) redirect("/login");
  if (!response.ok) return { message: await apiError(response) };
  return { message: "Guardamos tu comentario.", success: true };
}
