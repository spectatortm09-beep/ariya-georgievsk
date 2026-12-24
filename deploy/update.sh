#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/var/www/ariya-georgievsk"

echo "==> Pulling latest code from GitHub..."
cd "$APP_DIR"
git pull --ff-only origin main

echo "==> Updating backend..."
cd "$APP_DIR/backend"
./.venv/bin/pip install -r requirements.prod.txt
./.venv/bin/python manage.py migrate --noinput
./.venv/bin/python manage.py collectstatic --noinput

echo "==> Building frontend..."
cd "$APP_DIR/frontend"
npm ci
npm run build

echo "==> Restarting ariya-georgievsk service..."
sudo systemctl restart ariya-georgievsk

echo "==> Done! Site ariya-georgievsk.makreev.ru updated."
