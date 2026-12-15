# Verdia — Visión Artificial para Cultivos

Verdia es una plataforma para el registro, diagnóstico visual preliminar y seguimiento agronómico de enfermedades foliares en cultivos. Reúne la interfaz web en **Next.js 16** (`frontend/`) y la API REST en **Node.js + Express + TypeScript + PostgreSQL** (`backend/`), conectada por HTTP al servicio de inferencia ONNX del repositorio [Vision-Artificial-Plants](https://github.com/JoseOlannn/Vision-Artificial-Plants).

## Arquitectura general

```mermaid
flowchart LR
  User["Navegador"] --> Frontend["Frontend Next.js 16 (:3000)"]
  Frontend -->|"HTTP /api/v1 + JWT"| Backend["Backend Node.js Express (:8001)"]
  Backend -->|"pg.Pool / SSL"| DB["PostgreSQL / Supabase"]
  Backend -.->|"Opcional POST /predict"| ML["Servicio ML ONNX (ML_API_URL)"]
  Backend -->|"Archivo JPEG normalizado"| Media["Almacenamiento local (MEDIA_ROOT)"]
```

## Estructura del repositorio

| Ruta | Contenido | Documentación |
| --- | --- | --- |
| `frontend/` | Interfaz web Next.js 16 + React 19 (SSR, auth por cookies HttpOnly, panel e historial) | [frontend/README.md](frontend/README.md) |
| `backend/` | API REST Express/TypeScript, validación de imágenes (`sharp`), esquema SQL y pruebas Vitest | [backend/README.md](backend/README.md) |
| `docs/` | Arquitectura de base de datos, contrato de API y checklist de pendientes | [docs/DATABASE.md](docs/DATABASE.md) · [docs/API.md](docs/API.md) · [docs/TAREAS_PENDIENTES.md](docs/TAREAS_PENDIENTES.md) |
| `compose.yaml` | Orquestación Docker de `db` (PostgreSQL 16), `backend` y `frontend` | — |

## Requisitos previos

- **Node.js 22+** y `npm` (verificado con Node 24 / npm 11).
- Opcional: **PostgreSQL / Supabase** mediante `DATABASE_URL` (si no se define en desarrollo, el backend usa **PGlite** local embebido automáticamente en `backend/.pglite-data`).
- Opcional: **Docker Desktop** para levantar todo con `compose.yaml`.
- Opcional: el repositorio del modelo [Vision-Artificial-Plants](https://github.com/JoseOlannn/Vision-Artificial-Plants) (`api/`) para servir `model.onnx` + `model_meta.json` por HTTP en `ML_API_URL=http://127.0.0.1:8002`.

## Configuración de variables de entorno

> **Importante:** Nunca subas archivos `.env` ni `.env.local` al repositorio; ya están ignorados en `.gitignore`.

### 1. Backend (`backend/.env.local`)

Copia [backend/.env.example](backend/.env.example) a `backend/.env.local` y configura tu conexión a base de datos:

- **Con Supabase (recomendado en Windows/IPv4):** en el panel de Supabase ve a **Connect → Direct (Connection string) → URI → Method: Session pooler** (puerto `5432`) y configura:
  ```env
  PORT=8001
  HOST=127.0.0.1
  NODE_ENV=development
  APP_DEBUG=true
  JWT_SECRET=cambia-esta-clave-en-produccion

  DATABASE_URL=postgresql://postgres.<tu-ref>:TU_PASSWORD@aws-0-<region>.pooler.supabase.com:5432/postgres
  DATABASE_SSL=true

  CORS_ALLOWED_ORIGINS=http://localhost:3000
  VERDIA_WEB_URL=http://localhost:3000
  ```
- **Sin base externa en desarrollo local:** omite o deja vacío `DATABASE_URL`; el backend iniciará con **PGlite** (PostgreSQL real en proceso) guardando datos en `backend/.pglite-data/`.
- **Conexión con el modelo ML (`model.onnx` + `model_meta.json`) por API:** define `ML_API_URL=http://127.0.0.1:8002` (y `ML_API_KEY` si aplica) apuntando al servicio `api/` de `Vision-Artificial-Plants`. Mientras esté vacío o sin artefactos, las fotos válidas se guardan como `pending_model` para reprocesarlas después con `npm.cmd run reprocess`.

### 2. Frontend (`frontend/.env.local`)

Solo necesitas crear `frontend/.env.local` a partir de [frontend/.env.example](frontend/.env.example) si el backend corre en una URL distinta a `http://127.0.0.1:8001/api/v1`:

```env
VERDIA_API_URL=http://127.0.0.1:8001/api/v1
```

## Cómo abrir y ejecutar en Windows (sin Docker)

Abre **dos terminales** en PowerShell desde la raíz del proyecto (o **tres terminales** si también levantas el modelo de Machine Learning):

### Terminal 1 — Backend (puerto `8001`)

Opción rápida con el script incluido:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\backend\start.ps1
```

O paso a paso:

```powershell
cd backend
npm.cmd install
npm.cmd run migrate
npm.cmd run seed:catalog
npm.cmd run build
npm.cmd run start
```

> Para recarga automática en desarrollo puedes usar `npm.cmd run dev` en lugar de `npm.cmd run build` + `npm.cmd run start`.

Verifica que respondió en [http://127.0.0.1:8001/api/v1/health](http://127.0.0.1:8001/api/v1/health) (`{"status":"ok",...}`).

### Terminal 2 — Frontend (puerto `3000`)

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Abre [http://localhost:3000](http://localhost:3000). Desde ahí puedes ir a `/register` para crear tu cuenta, iniciar sesión en `/login` y subir imágenes en `/analysis/new`.

### Terminal 3 — Modelo de Machine Learning (API ONNX, puerto `8002`, opcional)

El modelo de clasificación (PyTorch `efficientnet_b0` / `mobilenet_v3_large` / `resnet50` exportado a ONNX para **93 clases y 33 cultivos**) vive en el repositorio separado [`JoseOlannn/Vision-Artificial-Plants`](https://github.com/JoseOlannn/Vision-Artificial-Plants).

1. Coloca `model.onnx` y `model_meta.json` (generados por `entrenamiento/src/export_onnx.py`) en `Vision-Artificial-Plants/api/models/`.
2. En una tercera terminal de PowerShell, inicia la API FastAPI + ONNX Runtime:

```powershell
cd ..\Vision-Artificial-Plants\api
uv venv --python 3.12 --cache-dir .uv-cache
uv pip install --python .\.venv\Scripts\python.exe --cache-dir .uv-cache -r requirements.txt
.\.venv\Scripts\uvicorn.exe app:app --host 127.0.0.1 --port 8002
```

Verifica su estado en `http://127.0.0.1:8002/health` (`model_configured: true`, `model_loaded: true`).

3. En `backend/.env.local`, apunta el backend Node.js a la API del modelo y reinicia el backend:

```env
ML_API_URL=http://127.0.0.1:8002
```

4. Si ya tenías fotos subidas en estado `pending_model`, procésalas desde `backend/`:

```powershell
npm.cmd run reprocess
```

El contrato completo (`GET /health` y `POST /predict`) está detallado en [docs/API.md](docs/API.md).

## Arranque con Docker

Si prefieres levantar PostgreSQL 16, Backend y Frontend en contenedores:

```powershell
docker compose up --build --wait
docker compose ps
```

Copia [.env.example](.env.example) a `.env` en la raíz si quieres cambiar puertos (`VERDIA_FRONTEND_PORT`, `VERDIA_BACKEND_PORT`), credenciales locales o `ML_API_URL`. Para detener conservando volúmenes: `docker compose down`.

## Base de datos y catálogo inicial

La arquitectura completa (tablas, relaciones, índices, restricciones `CHECK`, seguridad RLS en Supabase y comandos de mantenimiento) está documentada en [docs/DATABASE.md](docs/DATABASE.md). En resumen:

- **10 tablas relacionales** en el esquema `public`: `users`, `password_reset_tokens`, `crops`, `conditions`, `recommendations`, `farms`, `plots`, `diagnoses`, `feedback`, `expert_reviews`.
- **RLS habilitado en las 10 tablas** sin políticas públicas para `anon`/`authenticated`, protegiendo la exposición desde la Data API de Supabase mientras el backend Node.js opera con la conexión directa de servidor (`pg`).
- **Catálogo sembrado automáticamente**: `npm.cmd run seed:catalog` carga **33 cultivos** y **93 condiciones** desde [backend/outputs/class_mapping.json](backend/outputs/class_mapping.json).

## Verificación

Desde `backend/`:

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

Desde `frontend/`:

```powershell
npm.cmd run lint
npm.cmd run build
```
