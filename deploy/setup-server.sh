#!/usr/bin/env bash
# Instalación inicial de Gara en el VPS (Ubuntu + Docker + Jenkins + Apache).
# Ejecutar en el servidor como ubuntu (con sudo):
#   ./deploy/setup-server.sh
set -euo pipefail

DEPLOY_DIR="${DEPLOY_DIR:-/opt/gara}"
JENKINS_COMPOSE="${JENKINS_COMPOSE:-/opt/jenkins/docker-compose.yml}"
JENKINS_URL="${JENKINS_URL:-https://jenkins.cristianvieracruz.es}"
APP_REPO="${APP_REPO:-git@github.com:CrisViera/gara.git}"
GARA_PORT="${GARA_PORT:-9084}"
DOMAIN="${DOMAIN:-gara.cristianvieracruz.es}"
WWW_DOMAIN="${WWW_DOMAIN:-www.gara.cristianvieracruz.es}"
JENKINS_USER="${JENKINS_USER:-admin}"

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "Falta el comando: $1"
}

require_cmd git
require_cmd docker
require_cmd sudo
docker compose version >/dev/null 2>&1 || die "Falta docker compose"

log "1/8 — Estructura ${DEPLOY_DIR}"
sudo mkdir -p "${DEPLOY_DIR}"
sudo chown -R ubuntu:ubuntu "${DEPLOY_DIR}"

if [ ! -d "${DEPLOY_DIR}/.git" ]; then
  git clone "${APP_REPO}" "${DEPLOY_DIR}"
else
  git -C "${DEPLOY_DIR}" fetch origin main
  git -C "${DEPLOY_DIR}" reset --hard origin/main
fi

log "2/8 — .env de producción"
ENV_FILE="${DEPLOY_DIR}/.env"
if [ ! -f "${ENV_FILE}" ]; then
  die "Falta ${ENV_FILE}. Cópialo antes de continuar (no se genera aquí para no dejar secretos vacíos)."
fi
chmod 600 "${ENV_FILE}"

log "3/8 — Montar ${DEPLOY_DIR} en Jenkins"
if [ ! -f "${JENKINS_COMPOSE}" ]; then
  die "No existe ${JENKINS_COMPOSE}"
fi
if ! grep -q "${DEPLOY_DIR}:${DEPLOY_DIR}" "${JENKINS_COMPOSE}"; then
  sudo cp "${JENKINS_COMPOSE}" "${JENKINS_COMPOSE}.bak.$(date +%Y%m%d%H%M%S)"
  sudo sed -i "/- \\/opt\\/quefalta:\\/opt\\/quefalta/a\\      - ${DEPLOY_DIR}:${DEPLOY_DIR}" "${JENKINS_COMPOSE}" || \
  sudo sed -i "/volumes:/a\\      - ${DEPLOY_DIR}:${DEPLOY_DIR}" "${JENKINS_COMPOSE}"
  log "Volumen añadido a Jenkins"
fi
sudo docker compose -f "${JENKINS_COMPOSE}" up -d

log "4/8 — Job Jenkins 'gara'"
if [ -z "${JENKINS_PASSWORD:-}" ]; then
  log "JENKINS_PASSWORD no definida — crea el job manualmente en Jenkins (ver DEPLOY.md)"
else
  CRUMB=$(curl -sf -u "${JENKINS_USER}:${JENKINS_PASSWORD}" \
    "${JENKINS_URL}/crumbIssuer/api/json" | sed -n 's/.*"crumb":"\([^"]*\)".*/\1/p') || true
  JOB_XML="${DEPLOY_DIR}/deploy/jenkins-job.xml"
  if [ -n "${CRUMB}" ] && [ -f "${JOB_XML}" ]; then
    HTTP_CODE=$(curl -s -o /tmp/jenkins-create-gara.out -w '%{http_code}' \
      -u "${JENKINS_USER}:${JENKINS_PASSWORD}" \
      -H "Jenkins-Crumb: ${CRUMB}" \
      -H "Content-Type: application/xml" \
      -X POST "${JENKINS_URL}/createItem?name=gara" \
      --data-binary @"${JOB_XML}") || true
    if [ "${HTTP_CODE}" = "200" ] || [ "${HTTP_CODE}" = "302" ]; then
      log "Job gara creado"
    elif [ "${HTTP_CODE}" = "400" ]; then
      log "Job gara ya existe"
    else
      log "No se pudo crear el job (HTTP ${HTTP_CODE}). Revisa /tmp/jenkins-create-gara.out"
    fi
  fi
fi

log "5/8 — Apache reverse proxy → 127.0.0.1:${GARA_PORT}"
APACHE_SITE="/etc/apache2/sites-available/gara-docker.conf"
sudo cp "${DEPLOY_DIR}/deploy/apache-vhost.conf" "${APACHE_SITE}"
sudo a2enmod proxy proxy_http headers ssl rewrite >/dev/null 2>&1 || true
sudo a2ensite gara-docker.conf >/dev/null 2>&1 || true
if [ ! -d "/etc/letsencrypt/live/${DOMAIN}" ]; then
  sudo certbot --apache -d "${DOMAIN}" -d "${WWW_DOMAIN}" --non-interactive --agree-tos -m admin@cristianvieracruz.es || \
    log "Certbot falló — configura SSL manualmente si hace falta"
fi
sudo apache2ctl configtest
sudo systemctl reload apache2

log "6/8 — Despliegue Docker"
cd "${DEPLOY_DIR}"
set -a
# shellcheck disable=SC1091
. ./.env
set +a
docker compose -f deploy/docker-compose.prod.yml up -d --build

log "7/8 — Health check"
sleep 10
for i in 1 2 3 4 5 6; do
  if docker exec gara_backend_prod node -e 'fetch("http://127.0.0.1:4050/health").then(async (r)=>{if(!r.ok) process.exit(1)}).catch(()=>process.exit(1))'; then
    log "Backend OK"
    break
  fi
  [ "$i" -eq 6 ] && die "Health check del backend fallido"
  sleep 8
done

curl -sfI "http://127.0.0.1:${GARA_PORT}/" >/dev/null || die "Frontend no responde en puerto ${GARA_PORT}"
curl -sf "http://127.0.0.1:${GARA_PORT}/health" >/dev/null || die "Health no responde"

log "8/8 — Disparar build Jenkins (opcional)"
if [ -n "${JENKINS_PASSWORD:-}" ]; then
  curl -sf -X POST -u "${JENKINS_USER}:${JENKINS_PASSWORD}" \
    "${JENKINS_URL}/job/gara/build" >/dev/null 2>&1 || true
fi

log "Listo: https://${DOMAIN} y https://${WWW_DOMAIN}"
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}' | grep gara || true
