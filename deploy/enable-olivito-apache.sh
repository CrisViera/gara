#!/bin/sh
# Activa olivito.cristianvieracruz.es en el Apache del VPS con un certificado
# que incluye ese nombre. El de cristianvieracruz.es no lo cubre y el navegador
# avisa de que la conexión no es segura.
# Jenkins corre en Docker: entra al host por el socket y recarga Apache.
set -eu

CONF_SRC="/opt/gara/deploy/apache-dado.conf"

if [ ! -f "$CONF_SRC" ]; then
  echo "No está $CONF_SRC"
  exit 1
fi

docker run --rm --privileged --pid=host alpine:3.21 sh -c '
  apk add --no-cache util-linux >/dev/null
  nsenter -t 1 -m -u -i -n -p -- sh -s
' <<'EOF'
set -eu
CONF=/etc/apache2/sites-available/olivito-docker.conf
LIVE=/etc/letsencrypt/live/olivito.cristianvieracruz.es
APEX=/etc/letsencrypt/live/cristianvieracruz.es

cp /opt/gara/deploy/apache-dado.conf "$CONF"

if [ ! -f "$LIVE/fullchain.pem" ]; then
  sed -i "s#$LIVE#$APEX#g" "$CONF"
  a2ensite olivito-docker
  apache2ctl configtest
  systemctl reload apache2
  certbot certonly --apache \
    -d olivito.cristianvieracruz.es \
    --non-interactive \
    --agree-tos \
    --email cristianvieracruz@gmail.com \
    --keep-until-expiring
  cp /opt/gara/deploy/apache-dado.conf "$CONF"
fi

a2ensite olivito-docker
apache2ctl configtest
systemctl reload apache2

echo | openssl s_client -servername olivito.cristianvieracruz.es -connect 127.0.0.1:443 2>/dev/null \
  | openssl x509 -noout -ext subjectAltName \
  | grep -q 'DNS:olivito.cristianvieracruz.es'
echo "Certificado OK para olivito.cristianvieracruz.es"
EOF

echo "Apache sirve https://olivito.cristianvieracruz.es"
