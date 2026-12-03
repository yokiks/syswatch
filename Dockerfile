FROM node:22-alpine AS web-build

WORKDIR /build/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    SYSWATCH_WEB_DIST_PATH=/app/web/dist

WORKDIR /app
COPY server/ /app/server/
RUN python -m pip install --no-cache-dir /app/server
COPY --from=web-build /build/web/dist/ /app/web/dist/

WORKDIR /app/server
EXPOSE 10000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000}"]
