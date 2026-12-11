import type { Diagnosis, DiagnosisStatus } from "../../types/verdia";

export const diagnosisStatuses: Record<DiagnosisStatus, string> = {
  pending_model: "Modelo no disponible",
  completed: "Análisis completado",
  needs_review: "Requiere revisión",
  failed: "Procesamiento fallido",
};

export function diagnosisStatus(diagnosis: Diagnosis) {
  if (diagnosis.validation_status === "confirmed") return "Revisión confirmada";
  if (diagnosis.validation_status === "corrected") return "Clasificación corregida";
  return diagnosisStatuses[diagnosis.status];
}

export function formatDiagnosisDate(value: string) {
  return new Intl.DateTimeFormat("es-MX", {
    dateStyle: "medium",
    timeZone: "America/Mexico_City",
  }).format(new Date(value));
}

export function formatLabel(value: string) {
  return value.replaceAll("__", " · ").replaceAll("_", " ");
}
