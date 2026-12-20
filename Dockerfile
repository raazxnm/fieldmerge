FROM node:22-bookworm-slim AS frontend-build
WORKDIR /frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 DEBUG=0
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --uid 10001 --create-home fieldmerge
COPY --chown=fieldmerge:fieldmerge manage.py entrypoint.sh ./
COPY --chown=fieldmerge:fieldmerge server ./server
COPY --from=frontend-build /frontend/dist /app/frontend/dist
RUN mkdir /app/data && chown fieldmerge:fieldmerge /app /app/data
USER fieldmerge
ENV SQLITE_PATH=/app/data/fieldmerge.sqlite3
EXPOSE 8000
ENTRYPOINT ["/bin/sh", "/app/entrypoint.sh"]
