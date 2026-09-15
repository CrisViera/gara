import { onBeforeUnmount, ref } from 'vue'
import { fetchBriefingToday, fetchPendingNotifications, fetchReminders, ackNotification, markReminderFired } from '../api/gara.js'
import { ensurePushSubscription } from './usePush.js'

const DAY = () => new Date().toISOString().slice(0, 10)

async function showNote(title, body, tag, extraUrl = '/') {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false
  try {
    const reg = await navigator.serviceWorker?.ready.catch(() => null)
    const payload = { body, tag: tag || 'gara', data: { url: extraUrl || '/' } }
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
  const briefing = ref(null)
  let timer = null

  async function request() {
    if (typeof Notification === 'undefined') {
      throw new Error('Este navegador no admite avisos')
    }
    const next = await Notification.requestPermission()
    permission.value = next
    if (next !== 'granted') throw new Error('Has denegado los avisos')
    await ensurePushSubscription().catch(() => {})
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

  async function refreshBriefing() {
    try {
      const data = await fetchBriefingToday()
      briefing.value = data?.briefing || null
    } catch {
      briefing.value = null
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

  async function pollServerNotifications() {
    try {
      const data = await fetchPendingNotifications()
      const list = data?.notifications || []
      for (const n of list) {
        const shown = await showNote(n.title || 'Gara', n.body || '', n.tag || `gara-${n.id}`, n.url || '/')
        if (shown && n.id) await ackNotification(n.id).catch(() => {})
      }
    } catch {
      /* offline */
    }
  }

  async function tick(memory, displayName) {
    await refresh()
    await refreshBriefing()
    await pollServerNotifications()

    if (memory?.notifyOn === false) return
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return

    const now = Date.now()
    for (const item of reminders.value) {
      if (!dueNow(item, now)) continue
      const shown = await showNote('Gara', item.text, `gara-rem-${item.id}`)
      if (shown) await markReminderFired(item.id).catch(() => {})
    }

    if (memory?.briefingOn !== false && memory?.notifyOn !== false) {
      const key = `gara.briefed.${DAY()}`
      if (localStorage.getItem(key)) return
      if (briefing.value?.pushSent) {
        localStorage.setItem(key, '1')
        return
      }
      const text = briefing.value?.text
      if (!text) return
      localStorage.setItem(key, '1')
      const who = displayName || ''
      await showNote(who ? `Buenos días, ${who}` : 'Buenos días', text, 'gara-briefing')
    }
  }

  function start(getCtx) {
    stop()
    const run = () => {
      const ctx = getCtx?.() || {}
      tick(ctx.memory, ctx.name).catch(() => {})
    }
    run()
    timer = setInterval(run, 60000)
    document.addEventListener('visibilitychange', run)
    window.addEventListener('focus', run)
  }

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }

  onBeforeUnmount(stop)

  return { permission, reminders, briefing, request, refresh, refreshBriefing, start, stop }
}
