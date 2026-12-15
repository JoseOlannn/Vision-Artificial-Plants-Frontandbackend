import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { Pool, type PoolConfig } from "pg";
import { BACKEND_ROOT, type AppConfig, env as defaultEnv } from "../config/env.js";

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbRunner {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResult<T>>;
}

export interface DbClient extends DbRunner {
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: DbRunner) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  readonly dialect: "pg" | "pglite";
}

function resolveSslOption(config: AppConfig): boolean | { rejectUnauthorized: boolean } {
  if (config.databaseSsl === "false" || config.databaseSsl === "0") return false;
  if (config.databaseSsl === "true" || config.databaseSsl === "1") {
    return { rejectUnauthorized: false };
  }
  if (config.databaseUrl) {
    try {
      const parsed = new URL(config.databaseUrl);
      const sslMode = parsed.searchParams.get("sslmode");
      if (sslMode === "disable") return false;
      if (sslMode === "require" || sslMode === "verify-full" || sslMode === "verify-ca") {
        return { rejectUnauthorized: false };
      }
      const localHosts = new Set(["localhost", "127.0.0.1", "db", "postgres"]);
      if (!localHosts.has(parsed.hostname)) {
        return { rejectUnauthorized: false };
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function createPgPoolClient(config: AppConfig): DbClient {
  const poolConfig: PoolConfig = config.databaseUrl
    ? {
        connectionString: config.databaseUrl,
        ssl: resolveSslOption(config),
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
      }
    : {
        host: config.postgresHost,
        port: config.postgresPort,
        database: config.postgresDb,
        user: config.postgresUser,
        password: config.postgresPassword,
        ssl: resolveSslOption(config),
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
      };

  const pool = new Pool(poolConfig);

  return {
    dialect: "pg",
    async query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<QueryResult<T>> {
      const res = await pool.query(text, params);
      return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },
    async transaction<T>(fn: (tx: DbRunner) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const runner: DbRunner = {
          async query<R = Record<string, unknown>>(text: string, params: unknown[] = []) {
            const res = await client.query(text, params);
            return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
          },
        };
        const result = await fn(runner);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

export function createPgliteClient(dataDir?: string): DbClient {
  const pg = new PGlite(dataDir);

  return {
    dialect: "pglite",
    async query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<QueryResult<T>> {
      const res = await pg.query<T>(text, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async exec(sql: string): Promise<void> {
      await pg.exec(sql);
    },
    async transaction<T>(fn: (tx: DbRunner) => Promise<T>): Promise<T> {
      return pg.transaction(async (tx) => {
        const runner: DbRunner = {
          async query<R = Record<string, unknown>>(text: string, params: unknown[] = []) {
            const res = await tx.query<R>(text, params);
            return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
          },
        };
        return fn(runner);
      });
    },
    async close(): Promise<void> {
      await pg.close();
    },
  };
}

export function createDbClient(config: AppConfig = defaultEnv, pgliteTarget?: string): DbClient {
  if (config.databaseUrl || config.postgresHost) {
    return createPgPoolClient(config);
  }
  if (pgliteTarget) {
    return createPgliteClient(pgliteTarget);
  }
  const target =
    config.nodeEnv === "test"
      ? "memory://"
      : path.join(BACKEND_ROOT, ".pglite-data");
  return createPgliteClient(target);
}
