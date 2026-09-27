# Gara

Asistente personal en español que actúa en tus apps: iGym, Mindra, QueFalta, Questly, MusaMetrica, Easyout, Carmen y más.

## Qué hace

- **Chat natural** — hablas con Gara como con una persona; ella interpreta y ejecuta.
- **Acciones reales** — registra comida, lista de la compra, emociones, entrenos, tareas… en las apps vinculadas.
- **Modo voz** — manos libres cuando lo necesitas.
- **Offline** — guarda mensajes sin red y los envía al reconectar.
- **PWA** — instalable en móvil y escritorio.

Dado (dados para juegos de mesa) es una PWA aparte en `https://olivito.cristianvieracruz.es`. En local sigue en `/olivito`.

## Desarrollo

```bash
# API + frontend (desde la raíz del repo)
npm run dev:api    # backend en :4050
npm run dev:web    # frontend en :4173
```

Copia `.env.example` a `.env` y configura las claves de LLM y adapters.

## Stack

- **Backend:** Node, Express, orquestador con tools por app.
- **Frontend:** Vue 3, Vite, PWA.
