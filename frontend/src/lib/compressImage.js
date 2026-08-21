/**
 * Reduce una foto para enviarla en JSON (data URL) sin reventar el proxy.
 * Objetivo típico: < ~900 KB en base64.
 */

const MAX_EDGE = 1280
const TARGET_BYTES = 900_000
const MIN_QUALITY = 0.45

function loadImage(fileOrUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('No pude leer la imagen'))
    if (typeof fileOrUrl === 'string') {
      img.src = fileOrUrl
      return
    }
    const url = URL.createObjectURL(fileOrUrl)
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('No pude leer la imagen'))
    }
    img.src = url
  })
}

function canvasToDataUrl(canvas, quality) {
  return canvas.toDataURL('image/jpeg', quality)
}

/**
 * @param {File | Blob | string} source — File/Blob o data URL
 * @returns {Promise<{ dataUrl: string, name: string }>}
 */
export async function compressImageForChat(source, name = 'foto.jpg') {
  const img = await loadImage(source)
  const w = img.naturalWidth || img.width
  const h = img.naturalHeight || img.height
  if (!w || !h) throw new Error('Imagen vacía')

  const scale = Math.min(1, MAX_EDGE / Math.max(w, h))
  const tw = Math.max(1, Math.round(w * scale))
  const th = Math.max(1, Math.round(h * scale))

  const canvas = document.createElement('canvas')
  canvas.width = tw
  canvas.height = th
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('Sin canvas')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, tw, th)
  ctx.drawImage(img, 0, 0, tw, th)

  let quality = 0.78
  let dataUrl = canvasToDataUrl(canvas, quality)
  while (dataUrl.length > TARGET_BYTES && quality > MIN_QUALITY) {
    quality = Math.max(MIN_QUALITY, quality - 0.1)
    dataUrl = canvasToDataUrl(canvas, quality)
  }

  const base = String(name || 'foto').replace(/\.[^.]+$/, '') || 'foto'
  return { dataUrl, name: `${base}.jpg` }
}
