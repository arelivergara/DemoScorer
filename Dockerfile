# Single deployable image: builds the React UI, then serves it + the API from FastAPI.
FROM node:22-slim AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
ENV WHISPER_MODEL=base.en HF_HOME=/opt/models
# Pre-download the Whisper model so the first submission doesn't wait on it.
RUN python -c "from faster_whisper import WhisperModel; WhisperModel('${WHISPER_MODEL}', device='cpu', compute_type='int8')"
RUN chmod -R a+rX /opt/models
COPY backend/main.py .
COPY --from=frontend /app/dist ./static
# Working files are temporary: each video is deleted after it is scored.
ENV APP_DATA_DIR=/tmp/capstone STATIC_DIR=/app/static PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT}"]
