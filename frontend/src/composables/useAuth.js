import { computed, ref } from 'vue'
import {
  fetchAuthApps,
  fetchMe,
  getSessionToken,
  linkApp,
  loginAccount,
  logoutAccount,
  registerAccount,
  unlinkApp,
} from '../api/gara.js'
import { setConversationOwner } from './useConversations.js'
import {
  userHasCapability,
  userHasAnyAnalytics,
  canAccessAnalyticsSection,
  CAPABILITIES,
} from '../lib/capabilities.js'

const user = ref(null)
const links = ref({})
const catalog = ref([])
const ready = ref(false)
const restoring = ref(false)

function applySession(data) {
  user.value = data?.user || null
  links.value = data?.links || {}
  setConversationOwner(user.value?.id || null)
}

export function useAuth() {
  const isLoggedIn = computed(() => Boolean(user.value))

  async function restore() {
    restoring.value = true
    try {
      const appsRes = await fetchAuthApps().catch(() => ({ apps: [] }))
      catalog.value = appsRes.apps || []
      if (!getSessionToken()) {
        applySession(null)
        return
      }
      const me = await fetchMe()
      applySession(me)
    } catch {
      applySession(null)
    } finally {
      restoring.value = false
      ready.value = true
    }
  }

  async function login(payload) {
    const data = await loginAccount(payload)
    applySession(data)
    return data
  }

  async function register(payload) {
    const data = await registerAccount(payload)
    applySession(data)
    return data
  }

  async function logout() {
    await logoutAccount()
    applySession(null)
  }

  async function link(appKey, payload) {
    const data = await linkApp(appKey, payload)
    links.value = data.links || links.value
    return data
  }

  async function unlink(appKey) {
    const data = await unlinkApp(appKey)
    links.value = data.links || links.value
    return data
  }

  function isLinked(appKey) {
    return Boolean(links.value?.[appKey])
  }

  function hasCapability(capability) {
    return userHasCapability(user.value, capability)
  }

  function canAccessSection(section) {
    return canAccessAnalyticsSection(user.value, section)
  }

  const canViewAnalytics = computed(() => userHasAnyAnalytics(user.value))

  return {
    user,
    links,
    catalog,
    ready,
    restoring,
    isLoggedIn,
    canViewAnalytics,
    hasCapability,
    canAccessSection,
    restore,
    login,
    register,
    logout,
    link,
    unlink,
    isLinked,
    CAPABILITIES,
  }
}
