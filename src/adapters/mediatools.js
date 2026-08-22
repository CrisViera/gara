import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.js';
import { signDownloadToken } from '../downloads/token.js';

const META_TTL_MS = 6 * 60 * 60 * 1000; // 6 h

function apiBase() {
  return String(config.apps.mediatools?.apiBase || '').replace(/\/$/, '');
}

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  return {
    mime: m[1],
    buffer: Buffer.from(m[2], 'base64'),
  };
}

function decodeFilename(header) {
  if (!header) return null;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1]);
    } catch {
      return star[1];
    }
  }
  const plain = /filename="([^"]+)"/i.exec(header);
  return plain ? plain[1] : null;
}

async function parseErrorResponse(res) {
  try {
    const j = await res.json();
    return j.detail || j.error || res.statusText;
  } catch {
    return res.statusText || `HTTP ${res.status}`;
  }
}

export async function fetchMediaHealth() {
  const base = apiBase();
  if (!base) {
    return {
      ok: false,
      mensaje: 'Media Tools no está configurado en el servidor (MEDIA_TOOLS_API_BASE).',
    };
  }
  if (config.dryRun) {
    return {
      ok: true,
      dry_run: true,
      mensaje: 'Media Tools disponible (simulación). Formatos: mp3, webp, docx↔pdf…',
      formats: ['mp3', 'webp', 'pdf'],
    };
  }
  const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) {
    throw new Error(await parseErrorResponse(res));
  }
  const data = await res.json();
  return {
    ok: Boolean(data.ok),
    formats: data.formats || [],
    imageFormats: data.imageFormats || [],
    documentOperations: data.documentOperations || [],
    libreOffice: data.libreOffice,
    sharp: data.sharp,
    mensaje: 'Media Tools operativo.',
    _raw: data,
  };
}

function conversionsDir(userId) {
  return join(config.conversionsDir, String(userId || 'anon'));
}

export async function storeConversion(userId, buffer, meta) {
  const id = randomUUID();
  const dir = conversionsDir(userId);
  const createdAt = Date.now();
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${id}.bin`), buffer);
  await writeFile(
    join(dir, `${id}.json`),
    JSON.stringify({
      filename: meta.filename,
      mime: meta.mime,
      createdAt,
      expiresAt: createdAt + META_TTL_MS,
      userId: String(userId || ''),
      sourceName: meta.sourceName || null,
      sourceMime: meta.sourceMime || null,
      sourceSize: meta.sourceSize ?? null,
      intentFormat: meta.intentFormat || null,
    }),
  );
  const token = signDownloadToken(userId, id);
  return {
    id,
    filename: meta.filename,
    mime: meta.mime,
    size: buffer.length,
    downloadPath: `/api/downloads/${id}?token=${encodeURIComponent(token)}`,
    expiresAt: createdAt + META_TTL_MS,
    mediatoolsUrl: config.apps.mediatools?.appUrl || null,
  };
}

export async function readConversion(userId, id) {
  const safe = String(id || '').replace(/[^a-f0-9-]/gi, '');
  if (!safe) return null;
  const dir = conversionsDir(userId);
  try {
    const meta = JSON.parse(await readFile(join(dir, `${safe}.json`), 'utf8'));
    if (Date.now() - meta.createdAt > META_TTL_MS) {
      await rm(join(dir, `${safe}.bin`), { force: true });
      await rm(join(dir, `${safe}.json`), { force: true });
      return null;
    }
    const buffer = await readFile(join(dir, `${safe}.bin`));
    return { ...meta, buffer, id: safe };
  } catch {
    return null;
  }
}

async function saveStreamResponse(res, userId, extraMeta = {}) {
  const cd = res.headers.get('content-disposition') || '';
  const xf = res.headers.get('x-filename');
  let filename = decodeFilename(cd);
  if (!filename && xf) {
    try {
      filename = decodeURIComponent(xf);
    } catch {
      filename = xf;
    }
  }
  filename = filename || 'convertido.bin';
  const mime = res.headers.get('content-type') || 'application/octet-stream';
  const buffer = Buffer.from(await res.arrayBuffer());
  return storeConversion(userId, buffer, { filename, mime, ...extraMeta });
}

/**
 * @param {{ dataUrl?: string, buffer?: Buffer, name?: string, mime?: string }} file
 * @param {{ type: string, format?: string, kind?: string, operation?: string }} intent
 * @param {string|null} userId
 * @param {{ onPhase?: (phase: string) => void }} [opts]
 */
export async function runMediaConversion(file, intent, userId, opts = {}) {
  if (config.dryRun) {
    return {
      type: 'media_conversion',
      dry_run: true,
      mensaje: `Convertiría el archivo a ${intent.format || intent.operation || 'salida'}.`,
      filename: `simulado.${intent.format || 'mp3'}`,
    };
  }

  let buffer = file.buffer;
  let mime = file.mime || 'application/octet-stream';
  let name = file.name || 'archivo';

  if (!buffer && file.dataUrl) {
    const parsed = parseDataUrl(file.dataUrl);
    if (!parsed) throw new Error('No pude leer el archivo adjunto.');
    buffer = parsed.buffer;
    mime = parsed.mime || mime;
  }
  if (!buffer?.length) throw new Error('El archivo está vacío.');

  const base = apiBase();
  if (!base) throw new Error('Media Tools no configurado.');

  opts.onPhase?.('Subiendo archivo…');

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mime }), name);

  let endpoint = '';
  if (intent.type === 'image') {
    endpoint = `${base}/convert/image`;
    form.append('format', intent.format || 'webp');
  } else if (intent.type === 'document') {
    endpoint = `${base}/convert/document`;
    form.append('operation', intent.operation || 'docx-to-pdf');
  } else {
    endpoint = `${base}/convert/file`;
    form.append('format', intent.format || 'mp3');
    form.append('kind', intent.kind === 'audio' ? 'audio' : 'video');
  }

  opts.onPhase?.('Convirtiendo en Media Tools…');

  const res = await fetch(endpoint, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(300000),
  });

  if (!res.ok) {
    throw new Error(await parseErrorResponse(res));
  }

  opts.onPhase?.('Guardando resultado…');

  const stored = await saveStreamResponse(res, userId, {
    sourceName: name,
    sourceMime: mime,
    sourceSize: buffer.length,
    intentFormat: intent.format || intent.operation || null,
  });
  return {
    type: 'media_conversion',
    mensaje: `Conversión lista: ${stored.filename}.`,
    filename: stored.filename,
    mime: stored.mime,
    size: stored.size,
    downloadPath: stored.downloadPath,
    expiresAt: stored.expiresAt,
    mediatoolsUrl: stored.mediatoolsUrl,
    format: intent.format || intent.operation,
    sourceName: name,
    sourceMime: mime,
    sourceSize: buffer.length,
  };
}

export async function convertYoutubeAudio(url, format = 'mp3', userId) {
  if (config.dryRun) {
    return {
      type: 'media_conversion',
      dry_run: true,
      mensaje: `Extraería audio (${format}) del enlace de YouTube.`,
      filename: `youtube.${format}`,
    };
  }
  const base = apiBase();
  if (!base) throw new Error('Media Tools no configurado.');

  const res = await fetch(`${base}/convert/youtube`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, format }),
    signal: AbortSignal.timeout(300000),
  });

  if (!res.ok) {
    throw new Error(await parseErrorResponse(res));
  }

  const stored = await saveStreamResponse(res, userId, {
    sourceName: url,
    sourceMime: 'text/url',
    intentFormat: format,
  });
  return {
    type: 'media_conversion',
    mensaje: `Audio listo: ${stored.filename}.`,
    filename: stored.filename,
    mime: stored.mime,
    size: stored.size,
    downloadPath: stored.downloadPath,
    expiresAt: stored.expiresAt,
    mediatoolsUrl: stored.mediatoolsUrl,
    source: 'youtube',
    format,
  };
}

export { parseDataUrl };
