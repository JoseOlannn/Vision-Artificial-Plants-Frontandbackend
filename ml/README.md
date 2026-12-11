# Visión artificial de Verdia

Este directorio contiene el código de preparación de datos y entrenamiento de TensorFlow/Keras. La API vive en `backend/` y el flujo de entrenamiento se ejecuta por separado.

| Carpeta | Contenido |
| --- | --- |
| `configs/` | Configuraciones de MobileNetV3 y EfficientNetB0 |
| `notebooks/` | Análisis exploratorio y entrenamiento en Colab |
| `scripts/` | Generación de metadatos, limpieza, preparación de imágenes y empaquetado |
| `src/cultivos_ml/` | Código de preparación, entrenamiento, calibración y evaluación |
| `tests/` | Pruebas del código de visión |
| `archive/` | Historial Git del proyecto original |

## Entorno local

Desde `ml/`, con Python 3.12 y `uv`:

```powershell
uv sync --locked --group train
uv run --locked --group train pytest -q
```

Coloca los conjuntos de datos en `ml/datasets/`, o define `CULTIVOS_DATASETS_DIR` con su ruta. Revisa las condiciones de uso de cada dataset antes de descargarlo o compartir sus derivados.

```powershell
uv run --locked python scripts/build_metadata.py --workers 8
uv run --locked python scripts/build_clean_manifest.py
uv run --locked python scripts/prepare_images.py
uv run --locked --group train python -m cultivos_ml.training.train --config configs/train_mobilenetv3.yaml --run-name mobilenetv3
```

La preparación escribe sus manifiestos y mapeo de clases en `ml/outputs/`. El entrenamiento escribe artefactos en `ml/models/`. El catálogo que Django importa en el arranque está en `backend/outputs/class_mapping.json`. Antes de publicar un modelo, verifica que sus metadatos correspondan con ese catálogo.

El paquete original incluía código y cuadernos. Los conjuntos de datos y el modelo entrenado se incorporan por separado. Cuando tengas el par validado `model.keras` y `metadata.json`, sigue la [guía principal](../README.md) para montarlo en Django.
