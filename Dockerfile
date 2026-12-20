# EMB–001 — single image: builds the frontend, serves it and the API with uvicorn.
FROM node:22-slim AS web
WORKDIR /app
COPY config ./config
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN cd frontend && npm ci
COPY frontend ./frontend
RUN cd frontend && npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    EMB_STATIC_DIR=/app/frontend/dist \
    EMB_DATABASE_URL=sqlite:////data/emb001.db
COPY pyproject.toml ./
COPY simulation ./simulation
COPY backend ./backend
COPY config ./config
COPY experiments ./experiments
RUN pip install --no-cache-dir ".[postgres]"
COPY --from=web /app/frontend/dist ./frontend/dist
RUN useradd -m emb && mkdir -p /data /app/results && chown emb /data /app/results
USER emb
EXPOSE 8000
CMD ["uvicorn", "emb_api.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
