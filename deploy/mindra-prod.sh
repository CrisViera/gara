#!/usr/bin/env bash
# Despliegue Mindra (Apache + PHP en /var/www). Ejecutar en el VPS (Jenkins o SSH).
set -euo pipefail

log() { echo "[mindra-deploy] $*"; }

find_artisan() {
  local p
  for p in \
    /var/www/mindra/artisan \
    /var/www/mindra-backend/artisan \
    /var/www/mindra/backend/artisan; do
    if [ -f "$p" ]; then
      echo "$p"
      return 0
    fi
  done
  find /var/www -maxdepth 6 -name artisan 2>/dev/null | grep -i mindra | head -1 || true
}

find_frontend_dir() {
  local p
  for p in \
    /var/www/mindra-frontend \
    /var/www/mindra/frontend \
    /var/www/mindra-front; do
    if [ -f "$p/package.json" ]; then
      echo "$p"
      return 0
    fi
  done
  local pkg
  pkg=$(find /var/www -maxdepth 5 -name package.json 2>/dev/null | grep -i mindra | grep -i front | head -1 || true)
  if [ -n "$pkg" ]; then
    dirname "$pkg"
  fi
}

git_sync() {
  local dir="$1"
  if [ ! -d "$dir/.git" ]; then
    log "WARN: $dir no es un repositorio git; se omite pull."
    return 0
  fi
  git config --global --add safe.directory "$dir" 2>/dev/null || true
  cd "$dir"
  git fetch origin main
  git reset --hard origin/main
  log "Git sync OK: $dir @ $(git rev-parse --short HEAD)"
}

ARTISAN=$(find_artisan || true)
if [ -z "$ARTISAN" ]; then
  log "No se encontró Mindra backend (artisan) en /var/www."
  exit 0
fi

BACKEND=$(dirname "$ARTISAN")
log "Backend: $BACKEND"

if ! command -v php >/dev/null 2>&1; then
  log "ERROR: php no está en PATH (ejecuta este script en el host del VPS)."
  exit 1
fi

git_sync "$BACKEND"
cd "$BACKEND"

if command -v composer >/dev/null 2>&1; then
  composer install --no-dev --optimize-autoloader --no-interaction
else
  log "WARN: composer no encontrado; se omite install."
fi

php artisan migrate --force
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan optimize
log "Backend migrado y cacheado."

if command -v sudo >/dev/null 2>&1; then
  sudo chown -R www-data:www-data "$BACKEND/storage" "$BACKEND/bootstrap/cache" 2>/dev/null || true
  sudo chmod -R ug+rwx "$BACKEND/storage" "$BACKEND/bootstrap/cache" 2>/dev/null || true
fi

FRONT=$(find_frontend_dir || true)
if [ -n "$FRONT" ] && command -v npm >/dev/null 2>&1; then
  log "Frontend: $FRONT"
  git_sync "$FRONT"
  cd "$FRONT"
  npm ci
  npm run build
  log "Frontend build OK: $FRONT/dist"
else
  log "Frontend omitido (no encontrado o sin npm)."
fi

log "Mindra deploy completado."
