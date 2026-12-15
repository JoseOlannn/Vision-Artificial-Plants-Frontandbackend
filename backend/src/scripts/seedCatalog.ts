import { env } from "../config/env.js";
import { createDbClient } from "../db/client.js";
import { runMigrations } from "../db/schema.js";
import { seedCatalog } from "../db/seedCatalog.js";

async function main(): Promise<void> {
  const mappingPath = process.argv[2];
  const db = createDbClient(env);
  try {
    await runMigrations(db);
    const count = await seedCatalog(db, mappingPath);
    console.log(`Catálogo actualizado: ${count} condiciones.`);
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error("Error cargando catálogo:", err);
  process.exitCode = 1;
});
