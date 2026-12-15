import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { createDbClient } from "./db/client.js";
import { runMigrations } from "./db/schema.js";
import { seedCatalog } from "./db/seedCatalog.js";

async function bootstrap(): Promise<void> {
  const db = createDbClient(env);
  await runMigrations(db);

  const existingConditions = await db.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM conditions`,
  );
  if (Number(existingConditions.rows[0]?.count ?? 0) === 0) {
    const seeded = await seedCatalog(db);
    console.log(`Catálogo inicializado: ${seeded} condiciones.`);
  }

  const { app } = createApp(db, { config: env });
  const server = app.listen(env.port, env.host, () => {
    console.log(
      `Verdia API (Node.js) escuchando en http://${env.host}:${env.port}/api/v1 [${db.dialect}]`,
    );
  });

  const shutdown = async () => {
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap().catch((error) => {
  console.error("No fue posible iniciar el servidor:", error);
  process.exit(1);
});
