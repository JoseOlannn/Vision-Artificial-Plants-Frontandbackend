# Verdia

Verdia reúne la interfaz Next.js en `frontend/` y la API de Django REST Framework en `backend/`. La API y el frontend se ejecutan como servicios separados dentro del mismo proyecto.

## Estructura

| Ruta | Uso |
| --- | --- |
| `compose.yaml` | Frontend, API y PostgreSQL en Docker |
| `backend/` | API Django, migraciones, pruebas y catálogo de inicio |
| `frontend/` | Interfaz Next.js y recursos gráficos |
| `frontend/docs/` | Documento del proyecto y reporte técnico |
| `ml/` | Preparación de datos, notebooks, entrenamiento e historial original |

## Arranque con Docker

Abre Docker Desktop y ejecuta estos comandos desde la raíz de `verdia`.

```powershell
docker compose up --build --wait
docker compose ps
```

Abre [Verdia](http://localhost:3000). Django está disponible en [el endpoint de estado](http://127.0.0.1:8001/api/v1/health). PostgreSQL se comunica con Django por la red interna. La base y las fotos se guardan en volúmenes de Docker.

Si necesitas cambiar los puertos o los valores locales de PostgreSQL, copia `.env.example` a `.env` en la raíz. Para detener la aplicación y conservar los datos, ejecuta `docker compose down`.

## Arranque en Windows sin Docker

Instala Node.js, Python 3.12 y `uv`. Abre dos terminales de PowerShell en la carpeta `verdia`.

En la primera terminal, inicia Django.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\backend\start.ps1
```

El script instala las dependencias, aplica las migraciones, carga el catálogo e inicia la API en `http://127.0.0.1:8001/api/v1`. Usa SQLite local de forma predeterminada. Para usar PostgreSQL, define `DATABASE_URL` antes de iniciar el script.

En la segunda terminal, inicia Next.js.

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Abre [Verdia](http://localhost:3000). **Comenzar** lleva al panel y pide iniciar sesión si hace falta. Para usar otra instancia de Django, copia `frontend/.env.example` a `frontend/.env.local` y ajusta `VERDIA_API_URL`.

## Modelo y diagnósticos pendientes

El flujo de carga e historial funciona aunque el modelo no esté disponible. Cada foto válida se guarda con el estado `pending_model` hasta que se procese. Para conectarlo, instala TensorFlow en el entorno de Django con una versión compatible con los artefactos y coloca `model.keras` y `metadata.json` en `backend/models/` o en la carpeta indicada mediante `MODEL_DIR`. El directorio necesita las etiquetas y el umbral del modelo correspondiente.

Con Docker, usa `backend/models/` y configura `VERDIA_WITH_TENSORFLOW=true` en el `.env` de la raíz. Después reconstruye la API con `docker compose up --build -d backend`. Puedes reprocesar fotos pendientes con `docker compose exec backend python manage.py reprocess_diagnoses --limit 100`.

Una vez verificado el modelo, puedes recuperar análisis pendientes de forma manual desde `backend/`.

```powershell
$env:DJANGO_DEBUG = "true"
.\.venv\Scripts\python.exe manage.py reprocess_diagnoses --limit 100
```

Las recomendaciones se administran en Django bajo `Recommendation`. Cada entrada requiere una condición, una orientación, un título de fuente y su URL. La aplicación muestra únicamente entradas publicadas para resultados elegibles.

En desarrollo, los enlaces para recuperar la contraseña aparecen en la terminal de Django o en `docker compose logs backend`. Esta configuración de Compose es para uso local. Para desplegar, configura HTTPS, un servidor WSGI o ASGI de producción, `VERDIA_WEB_URL`, un `DJANGO_SECRET_KEY` propio y las variables del proveedor de correo.

## Verificación

Desde `backend/`, instala `requirements-test.txt` con `uv pip install -r requirements-test.txt` dentro del entorno local y ejecuta `.\.venv\Scripts\python.exe -m pytest`. Desde `frontend/`, ejecuta `npm.cmd run lint` y `npm.cmd run build`.
