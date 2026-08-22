import { config } from '../config.js';

export function formatMediaError(err) {
  const msg = String(err?.message || err || 'Error desconocido');
  const lower = msg.toLowerCase();
  const appUrl = config.apps.mediatools?.appUrl || 'https://mediatools.cristianvieracruz.es';

  if (/fetch failed|econnrefused|enotfound|network|timeout|abort/.test(lower)) {
    return {
      message: 'Media Tools no responde en este momento.',
      code: 'MEDIA_TOOLS_DOWN',
      options: ['Reintentar', 'Abrir Media Tools'],
      openUrl: appUrl,
      hint: 'Comprueba que el servicio Media Tools esté levantado.',
    };
  }
  if (/no configurado|media_tools_api/.test(lower)) {
    return {
      message: 'Media Tools no está configurado en el servidor.',
      code: 'MEDIA_TOOLS_CONFIG',
      options: ['Abrir Media Tools'],
      openUrl: appUrl,
    };
  }
  if (/libreoffice|docx|pdf-to-docx/.test(lower)) {
    return {
      message: msg,
      code: 'MEDIA_DOC_UNSUPPORTED',
      options: ['Abrir Media Tools', 'Reintentar'],
      openUrl: appUrl,
      hint: 'Algunas conversiones de documentos requieren LibreOffice en el servidor.',
    };
  }
  if (/too large|413|demasiado grande|20 mb/.test(lower)) {
    return {
      message: 'El archivo supera el límite del chat (20 MB).',
      code: 'MEDIA_TOO_LARGE',
      options: ['Abrir Media Tools'],
      openUrl: appUrl,
      hint: 'En Media Tools puedes convertir archivos más grandes.',
    };
  }
  return {
    message: msg,
    code: 'MEDIA_ERROR',
    options: ['Reintentar', 'Abrir Media Tools'],
    openUrl: appUrl,
  };
}
