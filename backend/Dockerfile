FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/backend:/app/src \
    UV_PROJECT_ENVIRONMENT=/app/.venv

WORKDIR /app
RUN pip install --no-cache-dir uv

COPY pyproject.toml uv.lock README.md ./
COPY src ./src
COPY backend ./backend
COPY outputs/class_mapping.json ./outputs/class_mapping.json

ARG WITH_TRAINING=false
RUN if [ "$WITH_TRAINING" = "true" ]; then \
        uv sync --frozen --no-default-groups --group backend --group train --no-install-project; \
    else \
        uv sync --frozen --no-default-groups --group backend --no-install-project; \
    fi

ENV PATH="/app/.venv/bin:$PATH"
WORKDIR /app/backend
EXPOSE 8000
CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]
