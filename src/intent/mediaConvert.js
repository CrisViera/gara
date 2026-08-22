const AUDIO = ['mp3', 'm4a', 'aac', 'ogg', 'opus', 'flac', 'wav'];
const IMAGE = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'tiff'];

function fold(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

export function inferMediaConversionIntent(text = '') {
  const t = fold(text);
  return (
    /convert|conviert|pasar a|pasa a|extrae.*audio|extraer audio|a mp3|a pdf|a docx|a webp|a png|formato/i.test(
      t,
    ) || AUDIO.some((f) => new RegExp(`\\b${f}\\b`).test(t))
  );
}

export function extractYoutubeUrl(text = '') {
  const m = String(text).match(
    /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/watch\?v=[\w-]+(?:[^\s]*)?|youtu\.be\/[\w-]+)/i,
  );
  if (!m) return null;
  const raw = m[0];
  return raw.startsWith('http') ? raw : `https://${raw}`;
}

export function inferYoutubeConversion(text = '') {
  const url = extractYoutubeUrl(text);
  if (!url) return null;
  if (!inferMediaConversionIntent(text) && !/youtube|youtu\.be|mp3|audio/.test(fold(text))) return null;
  const t = fold(text);
  let format = 'mp3';
  for (const f of AUDIO) {
    if (new RegExp(`\\b${f}\\b`).test(t)) {
      format = f;
      break;
    }
  }
  return { url, format };
}

/**
 * @param {string} text
 * @param {{ name?: string, mime?: string }|null} attachment
 */
export function parseConversionIntent(text = '', attachment = null) {
  const t = fold(text);
  const name = attachment?.name || '';
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  const mime = String(attachment?.mime || '').toLowerCase();

  if (/pdf/.test(t) && (ext === 'docx' || ext === 'doc' || mime.includes('word'))) {
    return { type: 'document', operation: 'docx-to-pdf' };
  }
  if (/docx|word/.test(t) && (ext === 'pdf' || mime === 'application/pdf')) {
    return { type: 'document', operation: 'pdf-to-docx' };
  }

  for (const f of AUDIO) {
    if (new RegExp(`\\b${f}\\b`).test(t)) {
      const kind =
        mime.startsWith('video/') || ['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext) ? 'video' : 'audio';
      return { type: 'file', format: f, kind };
    }
  }

  for (const f of IMAGE) {
    if (new RegExp(`\\b${f}\\b`).test(t)) {
      return { type: 'image', format: f === 'jpeg' ? 'jpg' : f };
    }
  }

  if (mime.startsWith('video/') || ['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) {
    return { type: 'file', format: 'mp3', kind: 'video' };
  }
  if (mime.startsWith('audio/') || AUDIO.includes(ext)) {
    return { type: 'file', format: 'mp3', kind: 'audio' };
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return { type: 'document', operation: /docx|word/.test(t) ? 'pdf-to-docx' : 'pdf-to-docx' };
  }
  if (mime.includes('word') || ext === 'docx' || ext === 'doc') {
    return { type: 'document', operation: 'docx-to-pdf' };
  }
  if (mime.startsWith('image/') || IMAGE.includes(ext)) {
    if (inferMediaConversionIntent(text)) return { type: 'image', format: 'webp' };
    return null;
  }

  if (inferMediaConversionIntent(text)) {
    return { type: 'file', format: 'mp3', kind: 'video' };
  }
  return null;
}

export function attachmentFromTurn({ attachment, image, fileName, fileMime }) {
  if (attachment?.dataUrl || attachment?.buffer) {
    return {
      dataUrl: attachment.dataUrl,
      buffer: attachment.buffer,
      name: attachment.name || fileName || 'archivo',
      mime: attachment.mime || fileMime || 'application/octet-stream',
    };
  }
  if (image) {
    return {
      dataUrl: image,
      name: fileName || 'foto.jpg',
      mime: fileMime || 'image/jpeg',
    };
  }
  return null;
}

export function isFoodPhotoIntent(text = '', file) {
  const t = fold(text);
  if (inferMediaConversionIntent(t)) return false;
  if (inferYoutubeConversion(t)) return false;
  if (file?.mime && !file.mime.startsWith('image/')) return false;
  if (/comid|comer|desayun|almuerz|cena|kcal|igym|apunta|registr/i.test(t)) return true;
  if (!t && file?.mime?.startsWith('image/')) return true;
  return false;
}
