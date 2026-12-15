import { env } from "../config/env.js";
import { createDbClient } from "../db/client.js";
import { runMigrations } from "../db/schema.js";

async function main(): Promise<void> {
  const db = createDbClient(env);
  try {
    await runMigrations(db);
    console.log(`Migraciones aplicadas correctamente (${db.dialect}).`);
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error("Error ejecutando migraciones:", err);
  process.exitCode = 1;
});
