# Backend Verdia (Node.js + Express + TypeScript)

API REST en `/api/v1` para autenticación JWT, catálogo de cultivos/condiciones, fincas/parcelas, almacenamiento de imágenes, historial de diagnósticos y conexión con el modelo ML vía HTTP.

## Requisitos y configuración

1. Node.js 22+ y `npm`.
2. Copia `.env.example` a `.env.local` y define tu `DATABASE_URL` de PostgreSQL (por ejemplo, Session Pooler de Supabase con `DATABASE_SSL=true`). Si omites `DATABASE_URL` en desarrollo, usa PGlite local en `backend/.pglite-data`.

## Scripts disponibles

| Script | Uso |
| --- | --- |
| `npm.cmd run dev` | Levanta el servidor en modo watch (`tsx watch src/server.ts`) |
| `npm.cmd run build` | Compila TypeScript a `dist/` |
| `npm.cmd run start` | Ejecuta el build compilado (`node dist/server.js`) |
| `npm.cmd run typecheck` | Verifica tipos (`tsc --noEmit`) |
| `npm.cmd test` | Ejecuta las 11 pruebas de API en Vitest + Supertest |
| `npm.cmd run migrate` | Aplica el esquema SQL (`src/db/schema.ts`) |
| `npm.cmd run seed:catalog` | Carga los 33 cultivos y 93 condiciones desde `outputs/class_mapping.json` |
| `npm.cmd run reprocess` | Reprocesa diagnósticos `pending_model` usando `ML_API_URL` |

## Estructura principal

- `src/config/env.ts` — Carga `.env.local` → `.env` → `../.env` y valida configuración.
- `src/db/client.ts`, `src/db/schema.ts`, `src/db/seedCatalog.ts` — Conexión `pg.Pool` / `PGlite`, DDL + RLS y seed.
- `src/routes/` — Rutas `health`, `auth`, `catalog`, `farms`, `diagnoses`.
- `src/services/imageValidation.ts` — Validación y normalización JPEG con `sharp`.
- `src/services/inference.ts` — Cliente HTTP `POST ${ML_API_URL}/predict` hacia el microservicio ONNX (`Vision-Artificial-Plants/api/`) con respaldo `pending_model`.
- `src/tests/api.test.ts` — Suite de pruebas de integración contra PGlite en memoria.

Consulta [../docs/DATABASE.md](../docs/DATABASE.md) y [../docs/API.md](../docs/API.md) para más detalle.
