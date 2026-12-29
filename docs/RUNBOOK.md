# Runbook Gara — si X falla, haz Y

## Apps remotas no responden
1. `curl -s https://gara…/health` → mira `apps.*.reach`.
2. En Gara: «cómo está la casa».
3. Si circuit abierto: espera ~1 min o reinicia Gara; la cola reintenta sola.
4. Revisa DNS/Apache del dominio de esa app.

## Token / vínculo caducado
1. Icono cuenta en Gara → volver a vincular la app.
2. Si activaste `GARA_STORE_APP_CREDENTIALS=1` (vault opt-in), Gara intenta refresh suave vía `/auth/refresh-link/:app`.
3. Panel cuenta / stale-links muestran `needsRelink`.
4. Si falla login: credenciales de ESA app (no las de Gara).

## Carmen PC offline
1. «está el PC encendido».
2. En Windows: tarea Carmen / `run-agent.ps1` / sesión iniciada.
3. Auto-update: al arrancar, `update-agent.ps1` compara `/agent-version.json` y baja el zip si hay versión nueva (`CARMEN_AUTO_UPDATE=0` para apagarlo).
4. Pedidos de escritura fallidos quedan en cola → «qué hay pendiente» / «reintenta lo pendiente».

## Panel Casa
- Frontend Ops → pestaña **Casa** (`?ops=house`): cola, flags, circuits y apps.

## Solo lectura accidental
- Env `GARA_READ_ONLY=1` o flag → Gara no escribe.
- Quitar la variable y reiniciar.

## Desactivar una app sin redeploy
- `GARA_DISABLED_APPS=igym,fck` (coma, minúsculas).

## Cola atascada
- «cancela el pedido &lt;id&gt;» o borra `data/reliability/queue/<userId>.json` (con cuidado).

## Auditoría
- `data/reliability/audit/YYYY-MM.jsonl`

## LLM caído
- Health `hasLlmKey`; revisar OPENAI/GROQ.
- Quick intents siguen cubriendo atajos frecuentes.

## CrowdSec / OpenAI spend
- Panel Ops (dueño). Push vía `ops/watch.js`.

## iPhone Bridge
- Vincular: Cuenta → iPhone Bridge → descargar atajo → generar código → ejecutar Gara Bridge.
- El atajo usa un token propio (`deviceToken` en el JSON, o `Authorization: Bearer gd_…`), nunca `GARA_API_KEY`.
- Si una orden caduca, Gara lo dice; no finjas que se ejecutó.
- Detalle: `docs/IPHONE_BRIDGE.md`.
