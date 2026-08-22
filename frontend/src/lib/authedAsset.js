import { getSessionToken } from '../api/gara.js'

const apiKey = import.meta.env.VITE_GARA_API_KEY || ''

function authedHeaders() {
  /** @type {Record<string, string>} */
  const headers = {}
  if (apiKey) headers['X-Gara-Key'] = apiKey
  const session = getSessionToken()
  if (session) headers.Authorization = `Bearer ${session}`
  return headers
}

/**
 * @param {string} path
 */
export async function fetchAuthedBlob(path) {
  const res = await fetch(path, { headers: authedHeaders() })
  if (!res.ok) {
    throw new Error(`No pude cargar el archivo (${res.status})`)
  }
  return res.blob()
}

/**
 * @param {string} path
 */
export async function fetchAuthedBlobUrl(path) {
  const blob = await fetchAuthedBlob(path)
  return URL.createObjectURL(blob)
}

/**
 * @param {string} path
 * @param {string} filename
 */
export async function downloadAuthedFile(path, filename) {
  const blob = await fetchAuthedBlob(path)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename || 'archivo'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function isImageDownload({ downloadMime, downloadName } = {}) {
  const mime = String(downloadMime || '').toLowerCase()
  if (mime.startsWith('image/')) return true
  return /\.(png|jpe?g|webp|gif|avif|bmp|tiff?)$/i.test(String(downloadName || ''))
}
