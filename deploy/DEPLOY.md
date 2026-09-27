# Despliegue Gara (Docker + Jenkins)

Patrón compartido con Igym, QueFalta y Questly. Monorepo: backend Node y frontend Vue en el mismo repositorio.

---

## Valores de esta app

| Concepto | Valor |
|---|---|
| Deploy dir | `/opt/gara` |
| Job Jenkins | `gara` |
| Dominio | `https://gara.cristianvieracruz.es` |
| Alias | `https://www.gara.cristianvieracruz.es` |
| Puerto local | `127.0.0.1:9084` |
| Repo | `git@github.com:CrisViera/gara.git` |
| Contenedores | `gara_frontend_prod`, `gara_backend_prod` |

> Puerto **9084** porque 9080–9083 los usan Questly, Igym, MusaMetrica y QueFalta.

---

## Backup de datos

El volumen `gara_data_prod` guarda identidad, memoria, conversaciones, push y briefings.

```bash
./scripts/backup-gara-data.sh /opt/gara
# → backups/gara-data-YYYYMMDD-HHMMSS.tar.gz
```

Programar en cron semanal en el servidor.

---

## Estructura en el servidor

```
/opt/gara/
├── .env                    # producción (NO en git)
├── Jenkinsfile
├── Dockerfile.prod
├── deploy/
│   ├── docker-compose.prod.yml
│   ├── apache-vhost.conf
│   └── DEPLOY.md
└── frontend/
    ├── Dockerfile.prod
    └── nginx.conf
```

---

## 1. Servidor — primera vez

```bash
sudo mkdir -p /opt/gara
sudo chown -R ubuntu:ubuntu /opt/gara

git clone git@github.com:CrisViera/gara.git /opt/gara
```

### `.env` de producción

Archivo: `/opt/gara/.env`

Usar las URLs públicas de las otras apps (el contenedor no ve `localhost` del host):

```env
PORT=4050
NODE_ENV=production
GARA_DRY_RUN=false

LLM_PROVIDER=openai
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
OPENAI_CHAT_MODEL=gpt-4o-mini
OPENAI_VISION_MODEL=gpt-4o-mini
OPENAI_WHISPER_MODEL=whisper-1
GROQ_API_KEY=
GROQ_MODEL=openai/gpt-oss-20b
GROQ_CHAT_MODEL=openai/gpt-oss-120b
GROQ_VISION_MODEL=qwen/qwen3.6-27b

GARA_API_KEY=
GARA_JWT_SECRET=
GARA_VAULT_KEY=

MINDRA_API_BASE=https://api.mindra.cristianvieracruz.es/api
MINDRA_APP_URL=https://mindra.cristianvieracruz.es

IGYM_API_BASE=https://igym.cristianvieracruz.es/api
IGYM_APP_URL=https://igym.cristianvieracruz.es

QUEFALTA_API_BASE=https://quefalta.cristianvieracruz.es/api
QUEFALTA_APP_URL=https://quefalta.cristianvieracruz.es

MUSAMETRICA_API_BASE=https://musametrica.cristianvieracruz.es/api
MUSAMETRICA_APP_URL=https://musametrica.cristianvieracruz.es

QUESTLY_API_BASE=https://questly.cristianvieracruz.es/api
QUESTLY_APP_URL=https://questly.cristianvieracruz.es

MEDIA_TOOLS_API_BASE=https://mediatools.cristianvieracruz.es/api
MEDIA_TOOLS_APP_URL=https://mediatools.cristianvieracruz.es

EASYOUT_API_BASE=https://easyout.cristianvieracruz.es/api
EASYOUT_APP_URL=https://easyout.cristianvieracruz.es
EASYOUT_TOKEN=

CARMEN_API_BASE=https://carmen.cristianvieracruz.es/api
CARMEN_APP_URL=https://carmen.cristianvieracruz.es
CARMEN_TOKEN=

# CORS de casa (https://*.cristianvieracruz.es + localhost). Extra opcional:
# CORS_ORIGINS=

# CrowdSec — panel Seguridad (desde el contenedor usa host.docker.internal).
# CROWDSEC_LAPI_URL=http://host.docker.internal:8080
# CROWDSEC_LAPI_KEY=
# CROWDSEC_MACHINE_ID=
# CROWDSEC_MACHINE_PASSWORD=

# Costs API de OpenAI (panel de gasto). NO uses la clave del chat.
# OPENAI_ADMIN_KEY=
# OPENAI_ORG_ID=
```

Gara no trae Lid-IA ni el calendario de commits. Sí incluye CrowdSec y el gasto de OpenAI.
Los paneles Seguridad y OpenAI solo los ve `cristianvieracruz@gmail.com` (o `GARA_OPS_EMAILS`). Gara avisa por push si hay alerta, advertencia o urgencia.

Quien ya tiene `analytics` ve Analíticas; si no:

```bash
node scripts/grant-capability.js tu@email.com analytics
# o por piezas:
node scripts/grant-capability.js tu@email.com crowdsec
node scripts/grant-capability.js tu@email.com openai
```

La LAPI de CrowdSec tiene que ser alcanzable desde `gara_backend_prod`. Si solo escucha en `127.0.0.1:8080`, el contenedor no entra: o `listen_uri: 0.0.0.0:8080` con el puerto cerrado al WAN, o un bouncer `cscli bouncers add gara`.

### Montar en Jenkins

En `/opt/jenkins/docker-compose.yml`:

```yaml
volumes:
  - /opt/gara:/opt/gara
```

```bash
cd /opt/jenkins && sudo docker compose up -d
```

---

## 2. Jenkins

1. **New Item** → `gara` → Pipeline
2. **Pipeline script from SCM** → Git
3. URL: `git@github.com:CrisViera/gara.git`
4. Credentials: `github-deploy-key`
5. Branch: `*/main`
6. Script Path: `Jenkinsfile`
7. Triggers: GitHub hook + Poll SCM `H/5 * * * *`

---

## 3. Webhook GitHub

| Campo | Valor |
|---|---|
| Payload URL | `https://jenkins.cristianvieracruz.es/github-webhook/` |
| Content type | `application/json` |
| Events | Push |

---

## 4. Reverse proxy (host)

Apache: `deploy/apache-vhost.conf` → `/etc/apache2/sites-available/gara-docker.conf`

```bash
sudo a2ensite gara-docker
sudo certbot --apache -d gara.cristianvieracruz.es -d www.gara.cristianvieracruz.es
sudo systemctl reload apache2
```

Olivito (PWA de dados) sale en el mismo job `gara`: Docker construye el frontend y nginx elige `dado.html` si el `Host` es `olivito.cristianvieracruz.es`. El stage `Olivito` comprueba esa respuesta y activa el virtual host con `deploy/enable-olivito-apache.sh`.

`ProxyPreserveHost` tiene que quedarse activo. El stage emite un certificado solo para `olivito.cristianvieracruz.es`: el de `cristianvieracruz.es` no incluye ese nombre y el navegador marca la conexión como no segura.

---

## 5. Despliegue manual

```bash
cd /opt/gara
set -a && . ./.env && set +a
docker compose -f deploy/docker-compose.prod.yml up -d --build
```

Verificar:

```bash
docker ps | grep gara
curl -s http://127.0.0.1:9084/health
curl -sI https://gara.cristianvieracruz.es
```

---

## 6. Checklist

- [ ] `/opt/gara/` con el repo y `.env`
- [ ] Volumen `/opt/gara` en Jenkins
- [ ] `Jenkinsfile` en GitHub (rama `main`)
- [ ] Job Pipeline `gara` en Jenkins
- [ ] Webhook en el repo
- [ ] Reverse proxy → `127.0.0.1:9084`
- [ ] Primer build OK
