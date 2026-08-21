<script setup>
const emit = defineEmits(['accept', 'essentials', 'open'])
</script>

<template>
  <div class="banner" role="dialog" aria-label="Aviso de cookies y privacidad">
    <p>
      Gara guarda tu sesión y chats para funcionar. Con tu permiso también recuerda preferencias y,
      si la concedes, la ubicación. Cumplimos LOPD y RGPD: puedes leer la política y vaciar la
      memoria o los chats cuando quieras.
    </p>
    <div class="row">
      <button type="button" class="primary" @click="emit('accept')">Aceptar</button>
      <button type="button" class="ghost" @click="emit('essentials')">Solo lo esencial</button>
      <button type="button" class="link" @click="emit('open', 'privacy')">Privacidad</button>
      <button type="button" class="link" @click="emit('open', 'cookies')">Cookies</button>
    </div>
  </div>
</template>

<style scoped>
.banner {
  position: fixed;
  left: 0.7rem;
  right: 0.7rem;
  bottom: calc(0.7rem + var(--safe-bottom, 0px));
  z-index: 50;
  padding: 0.9rem 1rem;
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--bar-border);
  box-shadow: var(--shadow), var(--glass-shine);
}
p {
  margin: 0 0 0.75rem;
  font-size: 0.88rem;
  line-height: 1.4;
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
}
.primary,
.ghost,
.link {
  border-radius: var(--radius-btn);
  font-weight: 700;
  cursor: pointer;
  min-height: 2.4rem;
  padding: 0.35rem 0.85rem;
  transition: transform var(--dur-fast, 0.2s) var(--ease-spring, cubic-bezier(0.22, 1.35, 0.36, 1)), background var(--dur-fast, 0.18s) ease;
}
.primary:active,
.ghost:active,
.link:active {
  transform: scale(0.96);
}
.primary {
  border: 0;
  background: var(--sea-deep);
  color: #fff;
}
.ghost {
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
}
.link {
  border: 0;
  background: none;
  color: var(--sea-deep);
  min-height: auto;
  padding: 0.2rem 0.35rem;
}
</style>

