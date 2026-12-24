#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/var/www/ariya-georgievsk"
SKIP_FRONTEND=false
if [[ "${1:-}" == "--skip-frontend" ]]; then
    SKIP_FRONTEND=true
fi

echo "==> Pulling latest code from GitHub..."
cd "$APP_DIR"
git pull --ff-only origin main

echo "==> Updating backend..."
cd "$APP_DIR/backend"
./.venv/bin/pip install -r requirements.prod.txt
./.venv/bin/python manage.py migrate --noinput
./.venv/bin/python manage.py collectstatic --noinput

echo "==> Fixing permissions for www-data..."
sudo chown www-data:www-data "$APP_DIR/backend"
sudo chown -R www-data:www-data "$APP_DIR/backend/db.sqlite3" "$APP_DIR/backend/media" "$APP_DIR/backend/staticfiles"

if [[ "$SKIP_FRONTEND" == "false" ]]; then
    echo "==> Building frontend..."
    cd "$APP_DIR/frontend"
    npm ci --no-audit --no-fund
    npm run build
else
    echo "==> Frontend dist/ already uploaded by GitHub Actions, skipping npm build."
fi

echo "==> Restarting ariya-georgievsk service..."
sudo systemctl restart ariya-georgievsk

echo "==> Done! Site ariya-georgievsk.makreev.ru updated."
