# Visión Artificial para Cultivos

Proyecto para auditar imágenes de hojas, preparar un manifiesto reproducible, entrenar clasificadores con TensorFlow/Keras y ofrecer una API Django de apoyo a la revisión. La API no sustituye el diagnóstico de una persona especialista.

## Estructura

- `notebooks/eda_datasets_cultivos.ipynb`: análisis exploratorio y reglas de limpieza originales.
- `notebooks/entrenamiento_colab.ipynb`: flujo de entrenamiento en Google Colab, con markdown en español.
- `src/cultivos_ml/paths.py`: rutas configurables para datos, salidas, modelos y datos procesados.
- `src/cultivos_ml/cleaning.py`: implementación de la limpieza determinista de la Sección 8.
- `src/cultivos_ml/preprocessing.py` y `scripts/prepare_images.py`: conversión a JPEG RGB de 256 × 256.
- `src/cultivos_ml/training/`: carga de datos, entrenamiento, evaluación, calibración y exportación Keras.
- `backend/`: API REST Django con cuentas, catálogo, fincas, parcelas y diagnósticos.
- `outputs/class_mapping.json`: mapeo versionado de 93 clases.

Los datasets, imágenes procesadas, modelos, medios, archivos `.env` y CSV grandes se mantienen fuera de Git.

## Entorno

Se requiere Python 3.12 y `uv`:

```bash
uv sync --all-groups
uv run python -m ipykernel install --user --name cultivos-uv --display-name "Python (Cultivos uv)"
```

Las rutas se configuran por variables de entorno. Por omisión, `CULTIVOS_DIR` apunta a la raíz del repositorio:

```bash
export CULTIVOS_DIR="$PWD"
export CULTIVOS_DATASETS_DIR="$HOME/datasets/full"
export CULTIVOS_OUTPUTS_DIR="$PWD/outputs"
export CULTIVOS_PROCESSED_DIR="$PWD/datasets_processed"
export CULTIVOS_MODELS_DIR="$PWD/models"
```

## EDA, limpieza y preparación

Con los datasets disponibles en la estructura descrita por el notebook:

```bash
uv run python scripts/build_metadata.py --workers 8
uv run python scripts/build_clean_manifest.py
uv run python scripts/prepare_images.py
```

`build_metadata.py` guarda `rel_path` relativo al directorio de datasets; los procesos posteriores resuelven las imágenes a partir de esa ruta, no de un `abs_path` local. La limpieza conserva las reglas y el orden de la Sección 8 del notebook. El preprocesamiento aplica orientación EXIF, RGB, resize y recorte central a 256 × 256 y JPEG de calidad 92. La normalización para el modelo ocurre dentro de las aplicaciones Keras.

### Diferencia de inventario PlantDoc

Los resultados guardados del EDA registran 75.423 filas, incluidas 2.576 imágenes PlantDoc; la ejecución local encontró 75.425 filas y 2.578 PlantDoc. La diferencia de dos archivos corresponde a estos archivos adicionales del inventario local, ambos en `train/`:

- `PlantDoc/train/Corn leaf blight/corn-stalk-rot-leaf-symptoms-F1.jpg.jpeg` (`corn__northern_leaf_blight`)
- `PlantDoc/train/Tomato Septoria leaf spot/tomatofactsheet.png.png` (`tomato__septoria_leaf_spot`)

El inventario local contiene 2.576 archivos `.jpg` y además estos dos archivos `.jpeg`/`.png`; el indexador reconoce esas extensiones. Por la discrepancia de inventario, la limpieza local retuvo 74.508 imágenes y excluyó 917, frente a 74.502 retenidas y 921 excluidas en el EDA guardado. La tabla de splits local (columnas test/train/val) es:

| Dataset | Test | Train | Val |
|---|---:|---:|---:|
| PlantDoc | 232 | 2.081 | 0 |
| PlantVillage | 10.706 | 39.086 | 4.471 |
| PlantWild | 3.642 | 12.503 | 1.787 |

El mapeo de nombres e índices sigue siendo de 93 clases y la lista de 35 clases compartidas es igual a la guardada. Sin embargo, al regenerar en memoria el mapeo con los metadatos locales, los pesos de entrenamiento difieren en 22 clases (diferencia máxima de 0,0007 por el redondeo de los pesos). Se conservó sin cambios el `outputs/class_mapping.json` versionado y no se volvió a ejecutar el EDA; sus salidas guardadas se mantienen intactas.

## Entrenamiento TensorFlow/Keras

Para entrenamiento local completo:

```bash
uv run --group train python -m cultivos_ml.training.train \
  --config configs/train_mobilenetv3.yaml \
  --run-name mobilenetv3
```

El flujo también incluye configuración EfficientNetB0, calibración de temperatura, evaluación por dominio, métricas selectivas y exportación Keras/TFLite. El límite opcional `--max-images-per-class` es para pruebas *smoke*, no para estimar rendimiento. Para Colab, primero genera un paquete de datos:

```bash
uv run python scripts/package_for_colab.py
```

Después, sube `outputs/datasets_processed.zip` a Google Drive y sigue `notebooks/entrenamiento_colab.ipynb`. El cuaderno no guarda salidas ejecutadas.

**Aún no existen métricas de rendimiento de un entrenamiento completo.** El modelo disponible en `models/smoke-mobilenetv3` se entrenó con datos limitados y está marcado `is_smoke: true`; sus métricas no representan rendimiento real y la API lo enruta siempre a revisión.

## API Django

Para ejecutar Django con PostgreSQL aislado, crea `.env` desde `.env.example` y reemplaza los valores de ejemplo por claves locales. Docker Compose usa un contenedor y volumen propios, sin conectarse al contenedor ni a las bases de datos existentes del servicio `agrovision-postgres`. Expone PostgreSQL en `localhost:5433` y la API en `http://localhost:8001`:

```bash
docker compose up --build
```

Endpoints principales:

- `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `GET/PATCH /api/v1/auth/me`
- `GET /api/v1/crops`, `GET /api/v1/conditions?crop=tomato`
- CRUD autenticado y limitado por propietario para `/api/v1/farms/` y `/api/v1/plots/`
- `POST/GET /api/v1/diagnoses`, `GET /api/v1/diagnoses/<id>`, `GET /api/v1/diagnoses/<id>/image`, `POST /api/v1/diagnoses/<id>/feedback`
- `GET /api/v1/expert/queue`, `POST /api/v1/expert/reviews`
- `GET /api/v1/health`

Si no se instala TensorFlow o no existe `MODEL_DIR/model.keras`, una carga válida queda en estado `pending_model`, sin generar una predicción ficticia. Las imágenes se verifican, orientan, convierten a RGB y re-guardan como JPEG para retirar metadatos EXIF.

## Licencias de los datasets

Respeta la licencia y atribución de cada fuente al descargar, redistribuir o usar los datos:

- [PlantVillage](https://github.com/spMohanty/PlantVillage-Dataset): CC BY-SA 3.0.
- [PlantDoc](https://github.com/pratikkayal/PlantDoc-Dataset): CC BY 4.0.
- [PlantWild v1](https://huggingface.co/datasets/uqtwei2/PlantWild): CC BY-NC-ND 4.0; **uso no comercial** y sin redistribuir derivados salvo lo permitido por su licencia.

Verifica los términos y avisos de atribución publicados por cada fuente antes de distribuir un modelo o conjunto derivado.

## Contribuir y verificar

Consulta [CONTRIBUTING.md](CONTRIBUTING.md) para el flujo de ramas, pruebas y desarrollo. La integración continua ejecuta Ruff, pytest y valida ambos notebooks.
