# Vision Artificial Plants — EDA y Auditoría de Datasets de Cultivos

Análisis Exploratorio Interactivo (EDA) y auditoría determinista de calidad, desbalanceo, fugas de datos (*data leakage*) y *domain gap* (Laboratorio vs Campo Real) sobre 3 datasets de enfermedades foliares:

1. **PlantVillage** (`lab` — 54,305 imágenes, 38 clases)
2. **PlantWild v1** (`wild` — 18,542 imágenes, 89 clases)
3. **PlantDoc** (`wild` — 2,576 imágenes, 28 clases)

## Estructura del proyecto

- `notebooks/eda_datasets_cultivos.ipynb` — Notebook interactivo (Plotly + galerías HTML) con auditoría completa y limpieza determinista de 0 fugas.
- `scripts/build_metadata.py` — Extracción multihilo del catálogo maestro (`outputs/metadata_master.csv`) con armonización taxonómica, métricas visuales, `md5` y `dHash`.
- `outputs/class_mapping.json` — Diccionario de las 93 clases unificadas, pesos suavizados (`1/sqrt(n)`) y 35 clases compartidas Lab + Campo.
- `pyproject.toml` / `uv.lock` — Entorno reproducible gestionado con `uv`.

> Nota: `datasets/` y `outputs/*.csv` (~40 MB cada uno) se excluyen de Git; se regeneran ejecutando `scripts/build_metadata.py` y el notebook.

## Inicio rápido con `uv`

```powershell
# 1. Sincronizar entorno virtual (.venv) desde uv.lock
uv sync

# 2. Registrar el kernel de Jupyter (una sola vez)
uv run python -m ipykernel install --user --name cultivos-uv --display-name "Python (Cultivos uv)"

# 3. (Opcional) Reconstruir catálogo maestro de metadatos
uv run python scripts/build_metadata.py
```
