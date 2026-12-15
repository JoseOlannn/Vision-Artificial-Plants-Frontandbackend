import type { ZodTypeAny, z } from "zod";
import { ValidationError } from "./errors.js";

export function parseOrThrow<T extends ZodTypeAny>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (result.success) {
    return result.data;
  }

  const detalles: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "non_field_errors";
    if (!detalles[key]) {
      detalles[key] = [];
    }
    detalles[key].push(issue.message);
  }
  throw new ValidationError(detalles);
}

export function parsePositiveIntId(raw: string): number | null {
  if (!/^[1-9]\d{0,17}$/.test(raw)) return null;
  const value = Number.parseInt(raw, 10);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}
