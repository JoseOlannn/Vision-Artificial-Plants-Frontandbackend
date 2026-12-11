# Contribuir

Gracias por colaborar con el proyecto. Mantén los cambios pequeños, reproducibles y documentados en español.

## Flujo de trabajo

1. Crea una rama desde `main`: `git switch -c feat/nombre-del-cambio` o `fix/nombre-del-cambio`.
2. Implementa y prueba el cambio localmente; no agregues datasets, modelos, medios, secretos ni archivos `.env`.
3. Usa mensajes de commit convencionales en español o inglés, por ejemplo `feat: agrega endpoint de parcelas` o `fix: valida imágenes corruptas`.
4. Abre un pull request hacia `main`, explica el propósito y anota las pruebas ejecutadas.

## Entorno y pruebas

Instala Python 3.12 y `uv`, después sincroniza los grupos:

```bash
uv sync --all-groups
uv run ruff check .
uv run pytest -q
uv run python -c "import nbformat; [nbformat.validate(nbformat.read(p, as_version=4)) for p in ['notebooks/eda_datasets_cultivos.ipynb', 'notebooks/entrenamiento_colab.ipynb']]"
```

Los tests del backend usan SQLite en memoria. Para ejecutar el servicio con PostgreSQL, copia `.env.example` a `.env`, define valores locales y ejecuta `docker compose up --build`.

## Componentes

- EDA: `uv run jupyter lab notebooks/eda_datasets_cultivos.ipynb`
- Metadatos y limpieza: `uv run python scripts/build_metadata.py` y `uv run python scripts/build_clean_manifest.py`
- Imágenes y entrenamiento: `uv run python scripts/prepare_images.py`; `uv run --group train python -m cultivos_ml.training.train --config configs/train_mobilenetv3.yaml`
- API Django: `docker compose up --build` (API en `http://localhost:8001`)
- Colab: sigue `notebooks/entrenamiento_colab.ipynb`; no guardes sus salidas de ejecución en el commit.

Antes de compartir resultados de modelos, especifica si proceden de una prueba *smoke* o de entrenamiento completo. No presentes métricas *smoke* como rendimiento real.
