#!/bin/sh
# Activa olivito.cristianvieracruz.es en el Apache del VPS.
# Jenkins corre en Docker, con el socket del daemon: entra al host y recarga Apache.
set -eu

CONF_SRC="/opt/gara/deploy/apache-dado.conf"
SITE="olivito-docker"

if [ ! -f "$CONF_SRC" ]; then
  echo "No está $CONF_SRC"
  exit 1
fi

docker run --rm --privileged --pid=host alpine:3.21 sh -c '
  apk add --no-cache util-linux >/dev/null
  nsenter -t 1 -m -u -i -n -p -- sh -c "
    set -eu
    cp /opt/gara/deploy/apache-dado.conf /etc/apache2/sites-available/olivito-docker.conf
    a2ensite olivito-docker
    apache2ctl configtest
    systemctl reload apache2
  "
'

echo "Apache sirve https://olivito.cristianvieracruz.es"
