# Frontend Verdia (Next.js 16 + React 19)

Interfaz web de Verdia construida con Next.js App Router (`src/app/`), Server Actions (`src/features/`) y un cliente servidor hacia la API REST (`src/services/django.ts`).

## Cómo iniciarlo

1. Asegúrate de tener el backend corriendo en `http://127.0.0.1:8001/api/v1` (o define `VERDIA_API_URL` en `frontend/.env.local` tomando como base `.env.example`).
2. Instala dependencias y arranca el servidor de desarrollo:

```powershell
npm.cmd ci
npm.cmd run dev
```

La aplicación queda disponible en [http://localhost:3000](http://localhost:3000).

## Rutas principales

- Públicas: `/` (inicio), `/about`, `/login`, `/register`, `/forgot-password`, `/reset-password`.
- Protegidas (sesión por cookies `HttpOnly` `verdia_access` y `verdia_refresh`): `/dashboard`, `/analysis/new`, `/analysis/[id]`, `/analysis/[id]/recommendations`, `/history`, `/profile`.
- Proxy de imagen autenticada: `/api/diagnoses/[id]/photo`.

## Verificación

```powershell
npm.cmd run lint
npm.cmd run build
```
