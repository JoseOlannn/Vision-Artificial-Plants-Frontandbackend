FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app
ARG WITH_TENSORFLOW=false
COPY requirements.txt requirements-model.txt ./
RUN if [ "$WITH_TENSORFLOW" = "true" ]; then \
      pip install --no-cache-dir -r requirements-model.txt; \
    else \
      pip install --no-cache-dir -r requirements.txt; \
    fi

RUN groupadd --system verdia && useradd --system --gid verdia verdia \
    && mkdir -p /app/media && chown verdia:verdia /app/media
COPY manage.py ./
COPY accounts ./accounts
COPY catalog ./catalog
COPY config ./config
COPY diagnoses ./diagnoses
COPY farms ./farms
COPY outputs/class_mapping.json ./outputs/class_mapping.json

USER verdia
EXPOSE 8000
CMD ["python", "manage.py", "runserver", "0.0.0.0:8000", "--noreload"]
