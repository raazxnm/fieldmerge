#!/bin/sh
set -eu
python manage.py migrate --noinput
if [ "${SEED_DEMO:-0}" = 1 ]; then
  python manage.py seed_demo
fi
exec gunicorn --bind "0.0.0.0:${PORT:-8000}" --workers "${WEB_CONCURRENCY:-2}" \
  --access-logfile - server.wsgi:application
