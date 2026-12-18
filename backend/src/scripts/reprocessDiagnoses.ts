import path from "node:path";
import { env } from "../config/env.js";
import { createDbClient } from "../db/client.js";
import { evaluateDiagnosis } from "../services/inference.js";

async function main(): Promise<void> {
  const limitArg = Number.parseInt(process.argv[2] || "50", 10);
  const limit = Number.isFinite(limitArg) && limitArg > 0 ? limitArg : 50;
  const db = createDbClient(env);
  let processed = 0;

  try {
    const res = await db.query<{ id: number; image_path: string; crop_slug: string | null }>(
      `SELECT d.id, d.image_path, cr.slug AS crop_slug
       FROM diagnoses d
       LEFT JOIN plots p ON p.id = d.plot_id
       LEFT JOIN crops cr ON cr.id = p.crop_id
       WHERE d.status = 'pending_model'
       ORDER BY d.created_at ASC
       LIMIT $1`,
      [limit],
    );

    for (const row of res.rows) {
      const absPath = path.isAbsolute(row.image_path)
        ? row.image_path
        : path.resolve(env.mediaRoot, row.image_path);
      const outcome = await evaluateDiagnosis(db, absPath, env, undefined, {
        cropSlug: row.crop_slug,
      });
      await db.query(
        `UPDATE diagnoses
         SET status = $1,
             predicted_condition_id = $2,
             confidence = $3,
             top_k = $4::jsonb,
             model_run = $5,
             model_is_smoke = $6,
             error_message = $7
         WHERE id = $8`,
        [
          outcome.status,
          outcome.predictedConditionId,
          outcome.confidence,
          JSON.stringify(outcome.topK),
          outcome.modelRun,
          outcome.modelIsSmoke,
          outcome.errorMessage,
          row.id,
        ],
      );
      processed += 1;
    }
    console.log(`Diagnósticos reprocesados: ${processed}.`);
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error("Error reprocesando diagnósticos:", err);
  process.exitCode = 1;
});
