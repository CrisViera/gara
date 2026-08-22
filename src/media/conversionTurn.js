import { recordEvent } from '../analytics/store.js';
import { runMediaConversion, convertYoutubeAudio } from '../adapters/mediatools.js';
import {
  inferMediaConversionIntent,
  inferYoutubeConversion,
  isFoodPhotoIntent,
  parseConversionIntent,
} from '../intent/mediaConvert.js';
import { formatMediaError } from './errors.js';

export function inferMediaQuick(text, file, { attachIntent = null } = {}) {
  const userText = String(text || '').trim();
  const yt = inferYoutubeConversion(userText);
  if (yt) return { kind: 'youtube', args: yt };

  if (!file) return null;
  const wantsConvert =
    attachIntent === 'convert' ||
    (attachIntent !== 'food' &&
      (inferMediaConversionIntent(userText) || !String(file.mime || '').startsWith('image/')));
  if (!wantsConvert || isFoodPhotoIntent(userText, file)) return null;

  const intent = parseConversionIntent(userText, file);
  if (!intent && !userText) {
    return { kind: 'needs_format', file };
  }
  if (!intent) return null;
  return { kind: 'file', intent, file };
}

function enrichConversionResult(result, source) {
  const expiresAt = Date.now() + 6 * 60 * 60 * 1000;
  return {
    ...result,
    expiresAt,
    sourcePreviewUrl: source?.previewDataUrl || null,
    sourceName: source?.name || null,
    sourceMime: source?.mime || null,
    sourceSize: source?.size || null,
    outputSize: result.size || null,
    mediatoolsUrl: result.mediatoolsUrl || null,
  };
}

export async function executeMediaConversionTurn({
  userText,
  file,
  userId,
  onEvent,
  attachIntent = null,
}) {
  const yt = inferYoutubeConversion(userText);
  if (yt) {
    onEvent?.({ type: 'phase', phase: 'Analizando enlace de YouTube…' });
    onEvent?.({ type: 'status', text: 'Extrayendo audio…' });
    const started = Date.now();
    try {
      const result = enrichConversionResult(await convertYoutubeAudio(yt.url, yt.format, userId), {
        name: yt.url,
        mime: 'text/url',
      });
      recordEvent({
        type: 'conversion_ok',
        userId,
        meta: {
          tool: 'mediatools_convert_youtube',
          format: yt.format,
          source: 'youtube',
          durationMs: Date.now() - started,
          outputBytes: result.size || 0,
        },
      });
      return {
        reply: `Audio listo: ${result.filename}. Caduca en unas horas; descárgalo cuando quieras.`,
        actions: [{ status: 'executed', tool: 'mediatools_convert_youtube', result }],
      };
    } catch (err) {
      const info = formatMediaError(err);
      recordEvent({
        type: 'conversion_fail',
        userId,
        meta: { tool: 'mediatools_convert_youtube', error: info.message, code: info.code },
      });
      return mediaErrorTurn('mediatools_convert_youtube', info);
    }
  }

  if (
    file &&
    !isFoodPhotoIntent(userText, file) &&
    (attachIntent === 'convert' ||
      inferMediaConversionIntent(userText) ||
      !String(file.mime || '').startsWith('image/'))
  ) {
    const intent = parseConversionIntent(userText, file);
    if (!intent) {
      if (!userText) {
        return {
          reply: 'He recibido el archivo. Elige un formato (mp3, png, webp, pdf…) o dímelo en el mensaje.',
          pending: null,
          actions: [],
        };
      }
      return null;
    }

    const sourceSize = file.buffer?.length || file.dataUrl?.length || null;
    onEvent?.({ type: 'phase', phase: 'Subiendo archivo…' });
    onEvent?.({ type: 'status', text: 'Convirtiendo en Media Tools…' });
    const started = Date.now();
    try {
      const raw = await runMediaConversion(file, intent, userId, {
        onPhase: (phase) => onEvent?.({ type: 'phase', phase }),
      });
      onEvent?.({ type: 'phase', phase: 'Guardando resultado…' });
      const result = enrichConversionResult(raw, {
        name: file.name,
        mime: file.mime,
        size: sourceSize,
        previewDataUrl: String(file.mime || '').startsWith('image/') ? file.dataUrl : null,
      });
      recordEvent({
        type: 'conversion_ok',
        userId,
        meta: {
          tool: 'mediatools_convert_file',
          format: intent.format || intent.operation,
          durationMs: Date.now() - started,
          inputBytes: sourceSize,
          outputBytes: result.size || 0,
        },
      });
      const fmt = intent.format || intent.operation || 'salida';
      return {
        reply: `Listo: ${result.filename} (${fmt}). Disponible unas horas para descargar.`,
        actions: [{ status: 'executed', tool: 'mediatools_convert_file', result }],
      };
    } catch (err) {
      const info = formatMediaError(err);
      recordEvent({
        type: 'conversion_fail',
        userId,
        meta: {
          tool: 'mediatools_convert_file',
          error: info.message,
          code: info.code,
          format: intent.format || intent.operation,
        },
      });
      return mediaErrorTurn('mediatools_convert_file', info);
    }
  }

  return null;
}

function mediaErrorTurn(tool, info) {
  return {
    reply: `${info.message}${info.hint ? ` ${info.hint}` : ''}`,
    pending: null,
    actions: [
      {
        status: 'error',
        tool,
        error: info.message,
        options: info.options,
        result: {
          mensaje: info.message,
          code: info.code,
          openUrl: info.openUrl,
          hint: info.hint || null,
        },
      },
    ],
  };
}
