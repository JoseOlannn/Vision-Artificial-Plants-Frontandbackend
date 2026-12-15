# Tareas Pendientes — Verdia (Frontend, Backend y Base de Datos)

Lista de trabajo del repositorio **`Vision-Artificial-Plants-Frontandbackend`** para llevar la aplicación web y su API al 100 % en desarrollo y producción.

## Qué ya está terminado y verificado

- **Backend Node.js (`backend/`)**: API REST en Express + TypeScript con todos los endpoints `/api/v1` (auth JWT + `refresh` + recuperación de contraseña, catálogo, fincas/parcelas, diagnósticos, subida y normalización de imágenes con `sharp`, feedback, cola y dictamen de expertos, y cliente HTTP `ML_API_URL` en [inference.ts](../backend/src/services/inference.ts)). `11/11` pruebas en verde en [api.test.ts](../backend/src/tests/api.test.ts).
- **Base de datos en Supabase**: 10 tablas creadas en `public`, 33 índices, restricciones `CHECK`, RLS habilitado en todas las tablas y catálogo sembrado (**33 cultivos** y **93 condiciones**).
- **Frontend Next.js (`frontend/`)**: flujo completo de landing, login/registro/recuperación de contraseña, panel, carga de foto (`/analysis/new`), detalle de resultado (`/analysis/[id]`), recomendaciones (`/analysis/[id]/recommendations`), historial (`/history`) y perfil (`/profile`). `lint` y `build` en verde.

---

## Backlog de Frontend (`frontend/`)

### Prioridad P0 (Flujos faltantes que el backend ya soporta)
- [ ] **Gestión de fincas y parcelas (`/farms` o sección en `/profile`)**: actualmente el backend expone CRUD completo (`/api/v1/farms` y `/api/v1/plots`), pero en el frontend solo existe un `<select name="plot_id">` en [analysis/new/page.tsx](../frontend/src/app/(protected)/analysis/new/page.tsx) cuando ya hay parcelas creadas. Falta pantalla para crear, editar y eliminar fincas y parcelas.
- [ ] **Cola de revisión para expertos (`/expert/queue`)**: el backend ya tiene `GET /api/v1/expert/queue` y `POST /api/v1/expert/reviews` para usuarios con rol `experto` o `admin`, pero el frontend no tiene vista ni navegación para revisar diagnósticos en estado `needs_review` y confirmar/corregir la condición final.

### Prioridad P1 (Administración y experiencia de usuario)
- [ ] **Panel de administración (`/admin`)**: el backend expone `GET /api/v1/users` y `PATCH /api/v1/users/:id/role`, pero no hay pantalla para que un `admin` promueva usuarios a `experto` o `admin`.
- [ ] **Filtros completos en `/history`**: actualmente [history/page.tsx](../frontend/src/app/(protected)/history/page.tsx) solo filtra por `status` y página; el backend ya soporta `search`, `crop`, `plot`, `validation_status`, `date_from` y `date_to`.
- [ ] **Mensajes y manejo de token expirado en acciones cliente**: verificar que cuando vence `verdia_access`, el proxy de cookies refresque y persista la nueva cookie en Server Actions / Route Handlers sin pedir relogin antes de que caduque `verdia_refresh`.

### Prioridad P2 (Mantenibilidad y pruebas E2E)
- [ ] **Pruebas E2E (Playwright)**: cubrir registro, login, subida de imagen, listado en historial y flujo de revisión experta contra el backend Node.js.
- [ ] **Limpieza opcional de nombres**: renombrar [frontend/src/services/django.ts](../frontend/src/services/django.ts) → `api.ts` (y `djangoFetch` → `apiFetch`) ya que ahora apunta al backend Node.js.

---

## Backlog de Backend y Base de Datos (`backend/` y Supabase)

### Prioridad P0 (Datos reales y producción)
- [ ] **Poblar tabla `recommendations`**: actualmente hay **0 filas** en Supabase (`recommendations = 0`), por lo que `/analysis/[id]/recommendations` siempre muestra estado `unavailable`. Hace falta cargar recomendaciones agronómicas verificadas (`active = true`, con `source_title` y `source_url` reales) y/o agregar un script de seed / endpoints `POST/PATCH /api/v1/recommendations` para `admin`.
- [ ] **Completar nombres en español (`conditions.name_es`)**: actualmente las **93 condiciones** en Supabase tienen `name_es = ''` (vacío) porque [class_mapping.json](../backend/outputs/class_mapping.json) solo trae `unified_label` en inglés (`tomato__early_blight`). Falta un diccionario de traducción al español en `seedCatalog.ts` o en `class_mapping.json`.
- [ ] **Almacenamiento persistente de imágenes en nube**: actualmente las fotos se guardan en disco local (`MEDIA_ROOT=./media`). Para desplegar en la nube (Render/Railway/Fly/Vercel) hace falta subirlas a un bucket privado (por ejemplo **Supabase Storage** o S3/R2) y servirlas por URL firmada o proxy autenticado.
- [ ] **Prueba de integración en vivo con el modelo ONNX real**: en cuanto el equipo del modelo publique `model.onnx` + `model_meta.json` en `Vision-Artificial-Plants/api/`, configurar `ML_API_URL=http://127.0.0.1:8002` en `backend/.env.local`, probar una subida real en `/analysis/new` y ejecutar `npm.cmd run reprocess` sobre los diagnósticos `pending_model`.

### Prioridad P1 (Seguridad y operación)
- [ ] **Script para crear/promover el primer `admin`**: agregar un comando CLI (ej. `npm.cmd run create:admin`) para asignar rol `admin` o `experto` sin tener que editar manualmente la tabla `users` en Supabase.
- [ ] **Actualizar `multer` de `1.x` a `2.x`**: `npm install` reportó aviso de seguridad en `multer@1.4.5-lts.2`; migrar a `multer@^2.0.1` en [backend/package.json](../backend/package.json).
- [ ] **Configurar SMTP real y `JWT_SECRET` de producción**: hoy el restablecimiento de contraseña imprime el enlace en consola si `SMTP_HOST` está vacío; configurar proveedor SMTP (Resend, Brevo, SES, etc.) y un secreto fuerte antes de salir a producción.

---

## Backlog de CI/CD y Despliegue

### Prioridad P1
- [ ] **Crear `.github/workflows/ci.yml`**: el repositorio actualmente no tiene `.github/` (se perdió al reemplazar el layout anterior). Agregar workflow automático en cada push/PR que corra `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build` en `backend/` y `npm.cmd run lint`, `npm.cmd run build` en `frontend/`.
- [ ] **Definir despliegue productivo**: decidir hosting de `frontend/` (Vercel o Docker) y `backend/` (Render, Railway, Fly.io o VPS con `compose.yaml`) + variables de entorno productivas (`VERDIA_WEB_URL`, `CORS_ALLOWED_ORIGINS`, `DATABASE_URL`, `ML_API_URL`).
