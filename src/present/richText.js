/**
 * Markdown seguro y reducido para burbujas de Gara.
 * Soporta: # / ## / ###, **negrita**, *cursiva*, _cursiva_, `código`, listas · / -
 * Sin lookbehind (compatibilidad Safari / WebKit).
 * Fuente para tests CI del backend. Mantener alineado con frontend/src/lib/richText.js.
 */

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlineFormat(escaped) {
  let s = String(escaped || '');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  s = s.replace(/_([^_\n]+)_/g, '<em>$1</em>');
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  return s;
}

function isListLine(rawLine) {
  return /^\s*(?:[·•]|\-|\*|–|—)\s+\S/.test(rawLine);
}

function listBody(rawLine) {
  return String(rawLine || '')
    .trim()
    .replace(/^(?:[·•]|\-|\*|–|—)\s+/, '· ');
}

/**
 * @param {string} raw
 * @returns {string} HTML seguro
 */
export function renderRichText(raw) {
  const text = String(raw || '');
  if (!text) return '';

  return text
    .split('\n')
    .map((line) => {
      const rawLine = String(line);
      if (!rawLine.trim()) return '<div class="rt-gap" aria-hidden="true"></div>';

      let kind = 'p';
      let body = rawLine;
      const trimmed = rawLine.trim();
      const h3 = /^###\s+(.+)$/.exec(trimmed);
      const h2 = /^##\s+(.+)$/.exec(trimmed);
      const h1 = /^#\s+(.+)$/.exec(trimmed);
      if (h3) {
        kind = 'h3';
        body = h3[1];
      } else if (h2) {
        kind = 'h2';
        body = h2[1];
      } else if (h1) {
        kind = 'h1';
        body = h1[1];
      } else if (isListLine(rawLine)) {
        kind = 'li';
        body = listBody(rawLine);
      }

      const html = inlineFormat(escapeHtml(body));
      if (kind === 'h1') return `<div class="rt-h1">${html}</div>`;
      if (kind === 'h2') return `<div class="rt-h2">${html}</div>`;
      if (kind === 'h3') return `<div class="rt-h3">${html}</div>`;
      if (kind === 'li') return `<div class="rt-li">${html}</div>`;
      return `<div class="rt-p">${html}</div>`;
    })
    .join('');
}
