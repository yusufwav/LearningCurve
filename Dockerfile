# Single-container deploy: React build + FastAPI backend on one origin.
#   docker build -t learningcurve .
#   docker run --rm -p 8000:8000 learningcurve
# Render's free web service runs this image as-is (see render.yaml).

FROM node:22-alpine AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# Same-origin API calls: the backend serves this build (SERVE_FRONTEND).
RUN VITE_API_BASE_URL=/ npm run build

FROM python:3.12-slim AS backend
ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    SERVE_FRONTEND=1
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install -r requirements.txt
COPY backend/ ./
# Model artifacts are gitignored, so train them at image build time.
# train_model.py is offline (synthetic cohort). The placement and UCI
# trainers download their datasets; if that download fails the build still
# succeeds and those endpoints report unavailable (503) instead of the
# whole deploy failing.
RUN python train_model.py \
 && (python train_placement.py || echo "placement training skipped (dataset download failed); /placement will report unavailable") \
 && (python experiments/uci_spike.py || echo "UCI training skipped (dataset download failed); /predict-real will report unavailable")
COPY --from=frontend /build/dist /app/frontend/dist
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000}"]
