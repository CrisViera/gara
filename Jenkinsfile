pipeline {
    agent any

    environment {
        DEPLOY_DIR = '/opt/gara'
        COMPOSE_FILE = 'deploy/docker-compose.prod.yml'
        PUBLIC_URL = 'https://gara.cristianvieracruz.es'
        OLIVITO_URL = 'https://olivito.cristianvieracruz.es'
        APP_REPO = 'git@github.com:CrisViera/gara.git'
        GIT_CREDENTIALS = 'github-deploy-key'
    }

    options {
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }

    triggers {
        pollSCM('H/5 * * * *')
        githubPush()
    }

    stages {
        stage('Prepare git') {
            steps {
                sh '''
                    git config --global --add safe.directory /opt/gara
                    git config --global --add safe.directory '*'
                '''
            }
        }

        stage('Checkout') {
            steps {
                dir("${DEPLOY_DIR}") {
                    checkout scmGit(
                        branches: [[name: '*/main']],
                        userRemoteConfigs: [[url: "${APP_REPO}", credentialsId: "${GIT_CREDENTIALS}"]],
                    )
                }
            }
        }

        stage('Tests') {
            steps {
                dir("${DEPLOY_DIR}") {
                    sh '''
                        docker build -f Dockerfile.prod -t gara-backend-ci:${BUILD_NUMBER} .
                        docker run --rm \
                          -e GARA_DRY_RUN=true \
                          -e GARA_JWT_SECRET=ci-secret \
                          -e GARA_ALLOW_LOOPBACK=1 \
                          --entrypoint sh \
                          gara-backend-ci:${BUILD_NUMBER} \
                          -c 'node --test tests/*.test.js'
                    '''
                }
            }
        }

        stage('Deploy') {
            steps {
                dir("${DEPLOY_DIR}") {
                    sh '''
                        set -e
                        if [ ! -f .env ]; then
                          echo "ERROR: falta ${DEPLOY_DIR}/.env en el servidor"
                          exit 1
                        fi
                        # Compose ya inyecta secretos con env_file. No hacer source
                        # (los tokens Sanctum llevan "|" y Jenkins los imprimiría).
                        docker compose --env-file "$(pwd)/.env" \
                          -f deploy/docker-compose.prod.yml up -d --build --force-recreate
                        docker image prune -f
                    '''
                }
            }
        }

        stage('Deploy Mindra') {
            steps {
                catchError(buildResult: 'SUCCESS', stageResult: 'UNSTABLE') {
                    sh '''
                        set -e
                        if [ ! -f "${DEPLOY_DIR}/deploy/mindra-prod.sh" ]; then
                          echo "mindra-prod.sh no encontrado; se omite."
                          exit 0
                        fi
                        chmod +x "${DEPLOY_DIR}/deploy/mindra-prod.sh"
                        bash "${DEPLOY_DIR}/deploy/mindra-prod.sh"
                    '''
                }
            }
        }

        stage('Mindra API token') {
            steps {
                catchError(buildResult: 'SUCCESS', stageResult: 'UNSTABLE') {
                    sh '''
                        set +e
                        docker run --rm -v /var/www:/var/www alpine:3.21 sh -c '
                          apk add --no-cache curl >/dev/null
                          URL="https://raw.githubusercontent.com/CrisViera/mindra-backend/main/app/Http/Controllers/AuthController.php"
                          found=0
                          for f in $(find /var/www -name AuthController.php 2>/dev/null | grep -i mindra || true); do
                            if grep -q "function login" "$f"; then
                              curl -fsSL "$URL" -o "$f"
                              echo "Patched $f"
                              found=1
                            fi
                          done
                          if [ "$found" = 0 ]; then
                            echo "Mindra AuthController no está montado en /var/www; se omite."
                          fi
                        '
                        true
                    '''
                }
            }
        }

        stage('Health check') {
            steps {
                dir("${DEPLOY_DIR}") {
                    sh '''
                        set -e
                        sleep 8
                        for i in 1 2 3 4 5 6; do
                          if docker exec gara_backend_prod node -e 'fetch("http://127.0.0.1:4050/health").then(async (r)=>{const j=await r.json(); if(!j.ok) process.exit(1); console.log(JSON.stringify(j))}).catch((e)=>{console.error(e); process.exit(1)})'; then
                            echo "Backend OK"
                            exit 0
                          fi
                          echo "Esperando backend... intento $i"
                          sleep 8
                        done
                        echo "Health check fallido"
                        docker compose -f deploy/docker-compose.prod.yml logs --tail=50
                        exit 1
                    '''
                }
            }
        }

        stage('Olivito') {
            steps {
                dir("${DEPLOY_DIR}") {
                    sh '''
                        set -e
                        html=$(docker exec gara_frontend_prod wget -q -O - --header="Host: olivito.cristianvieracruz.es" http://127.0.0.1/)
                        printf '%s' "$html" | grep -q 'data-pwa="dado"'
                        printf '%s' "$html" | grep -q '/dado.webmanifest'
                        echo "Shell Olivito OK"
                        gara=$(docker exec gara_frontend_prod wget -q -O - --header="Host: gara.cristianvieracruz.es" http://127.0.0.1/)
                        printf '%s' "$gara" | grep -q '<title>Gara</title>'
                        echo "Shell Gara OK"
                        chmod +x deploy/enable-olivito-apache.sh
                        bash deploy/enable-olivito-apache.sh
                    '''
                }
            }
        }

        stage('Mindra smoke') {
            steps {
                catchError(buildResult: 'SUCCESS', stageResult: 'UNSTABLE') {
                    sh '''
                        set +e
                        code=$(curl -s -o /dev/null -w "%{http_code}" \
                          https://api.mindra.cristianvieracruz.es/api/couple-plans \
                          -H "Accept: application/json")
                        echo "GET /api/couple-plans → HTTP $code (401/200 esperado tras deploy; 404 = backend antiguo)"
                        if [ "$code" = "404" ]; then
                          exit 1
                        fi
                    '''
                }
            }
        }
    }

    post {
        success {
            echo "Desplegado en ${PUBLIC_URL} y ${OLIVITO_URL}"
        }
        failure {
            echo 'Deploy fallido. Revisa: docker compose -f deploy/docker-compose.prod.yml logs'
        }
    }
}
