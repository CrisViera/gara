export const DADO_PUBLIC_ORIGIN = 'https://olivito.cristianvieracruz.es'
export const GARA_PUBLIC_ORIGIN = 'https://gara.cristianvieracruz.es'

function hostnameOf(hostname) {
  if (hostname) return String(hostname)
  if (typeof window === 'undefined') return ''
  return window.location.hostname
}

export function isDadoHost(hostname) {
  const host = hostnameOf(hostname)
  return host === 'olivito.cristianvieracruz.es' || host === 'olivito.localhost'
}

export function isLocalDevHost(hostname) {
  const host = hostnameOf(hostname)
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local')
  )
}

export function pathIsOlivito(pathname) {
  const raw =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/')
  const path = String(raw || '').replace(/\/$/, '') || '/'
  return path === '/olivito' || path.startsWith('/olivito/')
}

/** En el dominio público, el dado no vive dentro de Gara. */
export function shouldLeaveGaraForDado(hostname) {
  return !isDadoHost(hostname) && !isLocalDevHost(hostname)
}
