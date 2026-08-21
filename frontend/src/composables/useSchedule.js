import { onBeforeUnmount, ref } from 'vue'
import { fetchReminders, markReminderFired } from '../api/gara.js'

const DAY = () => new Date().toISOString().slice(0, 10)

async function showNote(title, body, tag) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false
  try {
    const reg = await navigator.serviceWorker?.ready.catch(() => null)
    const payload = { body, tag: tag || 'gara', data: { url: '/' } }
    if (reg?.showNotification) {
      await reg.showNotification(title, payload)
      return true
    }
    new Notification(title, payload)
    return true
  } catch {
    return false
  }
}

export function useSchedule() {
  const permission = ref(typeof Notification !== 'undefined' ? Notification.permission : 'denied')
  const reminders = ref([])
  let timer = null

  async function request() {
    if (typeof Notification === 'undefined') {
      throw new Error('Este navegador no admite avisos')
    }
    const next = await Notification.requestPermission()
    permission.value = next
    if (next !== 'granted') throw new Error('Has denegado los avisos')
    return next
  }

  async function refresh() {
    try {
      const data = await fetchReminders()
      reminders.value = data?.reminders || []
    } catch {
      reminders.value = []
    }
  }

  function dueNow(item, now = Date.now()) {
    if (!item || item.done) return false
    if (item.at) return now >= item.at
    if (item.hour == null) return false
    if (item.lastFired === DAY()) return false
    const when = new Date(now)
    when.setHours(Number(item.hour), Number(item.minute) || 0, 0, 0)
    const delta = now - when.getTime()
    return delta >= 0 && delta < 15 * 60 * 1000
  }

  async function tick(memory, displayName) {
    await refresh()
    if (memory?.notifyOn === false) return
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const now = Date.now()
    for (const item of reminders.value) {
      if (!dueNow(item, now)) continue
      const shown = await showNote('Gara', item.text, `gara-rem-${item.id}`)
      if (shown) await markReminderFired(item.id).catch(() => {})
    }
    if (memory?.briefingOn !== false && memory?.notifyOn !== false) {
      const hour = Number(memory?.briefingHour ?? 8)
      const key = `gara.briefed.${DAY()}`
      if (localStorage.getItem(key)) return
      const when = new Date()
      when.setHours(hour, 0, 0, 0)
      const delta = Date.now() - when.getTime()
      if (delta >= 0 && delta < 20 * 60 * 1000) {
        localStorage.setItem(key, '1')
        const who = displayName || ''
        await showNote(
          who ? `Buenos días, ${who}` : 'Gara',
          'Abre Gara para el resumen del día.',
          'gara-briefing',
        )
      }
    }
  }

  function start(getCtx) {
    stop()
    const run = () => {
      const ctx = getCtx?.() || {}
      tick(ctx.memory, ctx.name).catch(() => {})
    }
    run()
    timer = setInterval(run, 20000)
    document.addEventListener('visibilitychange', run)
    window.addEventListener('focus', run)
  }

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }

  onBeforeUnmount(stop)

  return { permission, reminders, request, refresh, start, stop }
}
