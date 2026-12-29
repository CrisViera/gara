# Gara iPhone Bridge

Primera fase: Gara habla con el iPhone mediante el atajo **Gara Bridge**. No hay app iOS nativa.

## Qué puede hacer

Solo acciones de esta lista:

- Crear un recordatorio en Recordatorios
- Crear una alarma en Reloj
- Arrancar un temporizador
- Crear un evento de calendario
- Mostrar una notificación
- Consultar la batería
- Un ping de estado

Gara **no** ejecuta shell, scripts, toques de pantalla ni control libre de apps.

Los avisos internos de Gara siguen siendo `gara_set_reminder`. Las tools `device_*` solo se usan si dices «en mi iPhone», «en el móvil», «alarma del teléfono», «recordatorio del iPhone» o una frase equivalente.

## Vincular el iPhone

1. En Gara: **Cuenta → iPhone Bridge → Generar código de vinculación**.
2. El código dura unos 10 minutos y solo se usa una vez.
3. En el iPhone, ejecuta el atajo Gara Bridge e introduce el código.
4. El atajo guarda un token propio (`gd_…`). Ese token se puede revocar desde Cuenta.
5. No uses `GARA_API_KEY` ni la sesión de la web en el atajo.

## Flujo de una orden

1. Pides algo explícito del iPhone.
2. Gara pide confirmación si la acción tiene efecto.
3. Tras el sí, Gara deja la orden **pendiente**. Todavía no está hecha en el teléfono.
4. Ejecutas **Gara Bridge**.
5. El atajo recoge la orden, la ejecuta y devuelve el resultado.
6. Pregunta «¿se creó el recordatorio del iPhone?» para ver si se ejecutó, falló o caducó.

Las órdenes caducan (por defecto 15 minutos). Una orden recogida no se puede repetir: hace falta el `nonce` y el `claimToken` de esa recogida.

## Atajo Gara Bridge (iOS)

Descarga el atajo firmado para iOS 27:

- En Gara: **Cuenta → iPhone Bridge → Descargar atajo Gara Bridge**
- O abre `https://gara.cristianvieracruz.es/atajos/GaraBridge.shortcut`

Al importarlo, iOS pedirá confirmar **Añadir atajo**. La primera ejecución pide el código de vinculación y guarda sola el token `gd_…` en `GaraBridgeToken.txt`. No crees ese archivo a mano y no guardes ahí el código de 8 caracteres: ese código no es el token.

Si prefieres crearlo a mano, usa estas acciones. Sustituye `https://TU-GARA` por la URL pública de Gara (la misma que abre la PWA).

1. **Si** no hay token guardado (archivo o nota `GaraBridgeToken`):
   - Pedir texto: «Código de vinculación de Gara»
   - Obtener contenido de `https://TU-GARA/api/device/pair`
     - Método: POST
     - Cabecera: `Content-Type` = `application/json`
     - Cuerpo JSON: `{"code":"CODIGO","name":"iPhone"}`
   - Guardar el campo `token` de la respuesta.
2. Obtener contenido de `https://TU-GARA/api/device/commands/next`
   - Método: POST
   - Cabecera: `Content-Type` = `application/json`
   - Cuerpo JSON: `{"deviceToken":"TOKEN"}`
   - Cabeceras opcionales: `Authorization` = `Bearer TOKEN` y `X-Gara-Device-Token` = `TOKEN`
3. Si `command` está vacío: mostrar «No hay órdenes pendientes» y parar.
4. Según `command.action` (lista cerrada):
   - `create_reminder` → Añadir nuevo recordatorio con `payload.title` y fecha `payload.dueAt` si viene.
   - `create_alarm` → Crear alarma a `payload.hour`:`payload.minute` con `payload.label`.
   - `start_timer` → Iniciar temporizador de `payload.minutes` minutos.
   - `create_calendar_event` → Añadir evento con título y fecha.
   - `show_notification` → Mostrar notificación.
   - `get_battery` → Obtener nivel de batería.
   - `ping` → no hace falta acción del sistema.
   - Cualquier otra acción → no la ejecutes; devuelve error.
5. Obtener contenido de `https://TU-GARA/api/device/commands/COMMAND_ID/result`
   - Método: POST
   - Cabeceras: `Content-Type: application/json`
   - JSON:
     ```json
     {
       "deviceToken": "TOKEN",
       "nonce": "NONCE",
       "claimToken": "CLAIM_TOKEN",
       "ok": true,
       "message": "Recordatorio creado",
       "battery": 84
     }
     ```
   - Si iOS falla, envía `"ok": false` y el motivo en `message`. No inventes éxito.

Puedes automatizar el atajo (p. ej. al abrir Gara o cada cierto tiempo), pero iOS decide cuándo corre una automatización. Si no se ejecuta, la orden caduca.

## Limitaciones de iOS (no se simula éxito)

- El atajo **no corre solo** de forma fiable en segundo plano. Hasta que lo ejecutes, la orden sigue pendiente.
- Recordatorios, Calendario, Reloj y notificaciones piden permiso la primera vez. Si lo deniegas, el atajo debe devolver fallo.
- «Crear alarma» y «Añadir recordatorio» dependen de la versión de iOS y de los permisos. Si una acción no está disponible, documenta el fallo; Gara no finge que se creó.
- El temporizador puede abrir Reloj y pedir confirmación del sistema.
- Gara no puede leer Recordatorios ya existentes del iPhone en esta fase.
- Gara no puede deshacer en el iPhone una orden ya ejecutada.
- Un iPhone bloqueado o sin red no recoge órdenes.
- Atajos no debe guardar `GARA_API_KEY`.

## API (atajo)

| Método | Ruta | Auth |
| --- | --- | --- |
| POST | `/api/device/pair` | código de un solo uso |
| GET/POST | `/api/device/commands/next` | `Authorization: Bearer gd_…`, `X-Gara-Device-Token` o `deviceToken` en el JSON |
| POST | `/api/device/commands/:id/result` | token + nonce + claimToken |
| POST | `/api/device/heartbeat` | token del dispositivo |

Rutas de cuenta (sesión Gara + `X-Gara-Key` si está configurada):

- `GET /api/devices`
- `POST /api/devices/pair-code`
- `DELETE /api/devices/:id`

## Persistencia

Sigue el patrón de Gara: JSON junto a `identity.json`.

- `data/devices.json` — dispositivos (solo `tokenHash`, nunca el token) y códigos de vinculación hasheados
- `data/device-commands.json` — cola de órdenes

## Revocar

En Cuenta, **Revocar**. El token deja de valer al momento. Genera un código nuevo para volver a vincular.
