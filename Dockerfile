FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    OCR_ENGINE=tesseract \
    PORT=8001

WORKDIR /app

# Lightweight OpenCV + Tesseract OCR system libraries (fits 512MB free cloud tiers)
RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    tesseract-ocr-eng \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender-dev \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.render.txt .
RUN pip install --no-cache-dir -r requirements.render.txt

COPY ai/ ./ai/
COPY backend/ ./backend/

RUN mkdir -p /app/projects_storage

EXPOSE 8001

CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8001}"]
