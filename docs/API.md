# Contrato de API REST (`/api/v1`) y Conexión ML

La API corre por defecto en `http://127.0.0.1:8001/api/v1` (en Docker en el puerto interno `8000`) e implementa exactamente los endpoints y formatos de error en español esperados por `frontend/`.

## Autenticación, roles y errores

- **JWT**: `access` (vigencia `15m`) y `refresh` (vigencia `7d`). Cada token incluye `{ sub, role, type, tv }` (`tv` = `token_version` en `users`, que se incrementa al cambiar contraseña para revocar sesiones previas).
- **Roles**: `productor`, `experto`, `admin`.
- **Formato de errores**:
  - `401` sin token o token inválido: `{ "mensaje": "Se requiere autenticación." }` / `{ "mensaje": "Credenciales no válidas." }`
  - `403` sin permisos de rol: `{ "mensaje": "No tienes permiso para realizar esta acción." }`
  - `404` recurso inexistente o ajeno: `{ "mensaje": "No se encontró el recurso solicitado." }`
  - `400` validación de esquema: `{ "mensaje": "Los datos enviados no son válidos.", "detalles": { "<campo>": ["..."] } }`
  - `400` regla de dominio: `{ "mensaje": "<motivo>" }`

## Endpoints disponibles

### Salud
| Método | Ruta | Auth | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Pública | Devuelve `{ status: "ok", model_configured, model_loaded }` |

### Autenticación y Usuarios
| Método | Ruta | Auth / Rol | Descripción |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register` | Pública | Crea cuenta con rol `productor` (`email`, `password` min 8, `first_name?`, `last_name?`) |
| `POST` | `/api/v1/auth/login` | Pública | Devuelve `{ access, refresh }` |
| `POST` | `/api/v1/auth/refresh` | Pública | Recibe `{ refresh }` y devuelve `{ access }` |
| `GET` | `/api/v1/auth/me` | Autenticado | Perfil actual `{ id, email, first_name, last_name, role }` |
| `PATCH` / `PUT` | `/api/v1/auth/me` | Autenticado | Actualiza `email`, `first_name`, `last_name` |
| `POST` | `/api/v1/auth/password-reset` | Pública (rate-limited) | Genera token de un solo uso y envía/registra enlace `${VERDIA_WEB_URL}/reset-password?uid=...&token=...` |
| `POST` | `/api/v1/auth/password-reset/confirm` | Pública (rate-limited) | Recibe `{ uid, token, password }`, actualiza clave y revoca tokens anteriores |
| `GET` | `/api/v1/users` | `admin` | Lista paginada de usuarios |
| `PATCH` | `/api/v1/users/:id/role` | `admin` | Cambia el rol (`productor`, `experto`, `admin`) |

### Catálogo, Fincas y Parcelas
| Método | Ruta | Auth | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/v1/crops` | Autenticado | Lista paginada de cultivos (`{ count, results }`) |
| `GET` | `/api/v1/conditions` | Autenticado | Lista paginada de condiciones; soporta filtro `?crop=<slug>` |
| `GET` / `POST` | `/api/v1/farms` | Autenticado | Lista (filtrada por dueño salvo `admin`) o crea finca |
| `GET` / `PATCH` / `PUT` / `DELETE` | `/api/v1/farms/:id` | Autenticado | Detalle, actualización o eliminación de finca propia |
| `GET` / `POST` | `/api/v1/plots` | Autenticado | Lista o crea parcela asociada a finca propia |
| `GET` / `PATCH` / `PUT` / `DELETE` | `/api/v1/plots/:id` | Autenticado | Detalle, actualización o eliminación de parcela propia |

### Diagnósticos, Imágenes, Recomendaciones y Revisión Experta
| Método | Ruta | Auth / Rol | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/v1/diagnoses` | Autenticado | Historial paginado; filtros: `page`, `page_size` (máx. 100), `plot`, `status`, `validation_status`, `crop`, `search`, `date_from`, `date_to` |
| `POST` | `/api/v1/diagnoses` | Autenticado | Sube `multipart/form-data` (`image`, `plot_id?`). Responde `202` si queda `pending_model` o `201` si se procesa |
| `GET` | `/api/v1/diagnoses/:id` | Autenticado | Detalle del diagnóstico (propio, o cualquiera para `experto`/`admin`) |
| `GET` | `/api/v1/diagnoses/:id/image` | Autenticado | Devuelve la imagen JPEG normalizada (`Content-Type: image/jpeg`) |
| `GET` | `/api/v1/diagnoses/:id/recommendations` | Autenticado | Devuelve `{ state: "pending_result" \| "available" \| "unavailable", items }` |
| `POST` | `/api/v1/diagnoses/:id/feedback` | Autenticado | Registra `{ is_correct, comment? }` (máximo 1 por usuario y diagnóstico) |
| `GET` | `/api/v1/expert/queue` | `experto` / `admin` | Cola de diagnósticos con `status = 'needs_review'` y `validation_status = 'unreviewed'` |
| `POST` | `/api/v1/expert/reviews` | `experto` / `admin` | Registra dictamen `{ diagnosis, final_condition, notes? }` y marca `validation_status` como `confirmed` o `corrected` |

## Validación y normalización de imágenes (`imageValidation.ts`)

Antes de guardar en disco o enviar al modelo, toda imagen pasa por `sharp`:
- Peso máximo: `MAX_UPLOAD_MB` (default `10 MB`).
- Formatos aceptados: `JPEG`, `PNG`, `WEBP`.
- Resolución: máximo `32 MP` y lado mínimo `64 px`.
- Normalización: auto-orientación por EXIF (`.rotate()`), eliminación de metadatos EXIF, conversión a `sRGB` sin canal alfa y guardado como JPEG calidad `92`.

## Contrato de integración con el modelo de Machine Learning (`inference.ts`)

Cuando `ML_API_URL` está configurado en `backend/.env.local` (por ejemplo `http://127.0.0.1:8002` apuntando al servicio FastAPI + ONNX de `Vision-Artificial-Plants/api/` con `model.onnx` y `model_meta.json`):
1. El endpoint `/api/v1/health` verifica `GET ${ML_API_URL}/health` para reportar `model_configured` y `model_loaded` (leyendo `model_loaded` del JSON de respuesta cuando está presente).
2. Al subir un diagnóstico (o ejecutar `npm.cmd run reprocess`), el backend envía `POST ${ML_API_URL}/predict` con:
   - `Content-Type: multipart/form-data`, campo `image` (archivo JPEG normalizado) y campo opcional `crop` (slug del cultivo de la parcela asociada, para restringir candidatos al cultivo).
   - Header opcional `X-API-Key: ${ML_API_KEY}` si `ML_API_KEY` está definido.
3. Respuesta JSON esperada desde el servicio ML:
   ```json
   {
     "label": "tomato__early_blight",
     "confidence": 0.91,
     "top_k": [
       { "label": "tomato__early_blight", "probability": 0.91 }
     ],
     "status": "completed",
     "model_run": "mobilenetv3-v1",
     "model_is_smoke": false
   }
   ```
4. Si `ML_API_URL` está vacío o el servicio responde `503`/`404`/timeout, el diagnóstico se guarda como `pending_model` (`HTTP 202`) sin perder la imagen. Si `confidence < DIAGNOSIS_CONFIDENCE_THRESHOLD` (`0.60`), `model_is_smoke === true` o la etiqueta no existe en `conditions`, el resultado se marca automáticamente como `needs_review`.
