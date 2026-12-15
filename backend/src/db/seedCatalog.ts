import fs from "node:fs";
import path from "node:path";
import { BACKEND_ROOT } from "../config/env.js";
import type { DbClient } from "./client.js";

interface ClassMappingPayload {
  idx_to_label: Record<string, string>;
}

function formatCropName(slug: string): string {
  return slug
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export async function seedCatalog(
  db: DbClient,
  mappingPath: string = path.join(BACKEND_ROOT, "outputs", "class_mapping.json"),
): Promise<number> {
  const raw = fs.readFileSync(mappingPath, "utf-8");
  const payload = JSON.parse(raw) as ClassMappingPayload;
  if (!payload || typeof payload.idx_to_label !== "object" || payload.idx_to_label === null) {
    throw new Error(`Formato inválido en ${mappingPath}`);
  }

  const entries = Object.entries(payload.idx_to_label);
  await db.transaction(async (tx) => {
    for (const [rawIndex, label] of entries) {
      const modelIndex = Number.parseInt(rawIndex, 10);
      const sepIndex = label.indexOf("__");
      if (!Number.isInteger(modelIndex) || sepIndex <= 0) {
        throw new Error(`Etiqueta inválida en el mapeo: ${label}`);
      }
      const cropSlug = label.slice(0, sepIndex);
      const conditionSlug = label.slice(sepIndex + 2);
      const cropName = formatCropName(cropSlug);

      const cropRes = await tx.query<{ id: number }>(
        `INSERT INTO crops (slug, name_es)
         VALUES ($1, $2)
         ON CONFLICT (slug) DO UPDATE SET name_es = EXCLUDED.name_es
         RETURNING id`,
        [cropSlug, cropName],
      );
      const cropId = cropRes.rows[0].id;
      const isHealthy = conditionSlug === "healthy";

      await tx.query(
        `INSERT INTO conditions (unified_label, crop_id, condition, is_healthy, model_index)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (unified_label) DO UPDATE SET
           crop_id = EXCLUDED.crop_id,
           condition = EXCLUDED.condition,
           is_healthy = EXCLUDED.is_healthy,
           model_index = EXCLUDED.model_index`,
        [label, cropId, conditionSlug, isHealthy, modelIndex],
      );
    }
  });

  return entries.length;
}
