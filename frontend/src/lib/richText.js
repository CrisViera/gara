/**
 * Markdown seguro y reducido para burbujas de Gara.
 * Soporta: # / ## / ###, **negrita**, *cursiva*, _cursiva_, `código`, listas ·
 */

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlineFormat(escaped) {
  return String(escaped || '')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em>$1</em>')
    .replace(/(?<!\w)_(.+?)_(?!\w)/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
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
      const h3 = /^###\s+(.+)$/.exec(rawLine.trim());
      const h2 = /^##\s+(.+)$/.exec(rawLine.trim());
      const h1 = /^#\s+(.+)$/.exec(rawLine.trim());
      if (h3) {
        kind = 'h3';
        body = h3[1];
      } else if (h2) {
        kind = 'h2';
        body = h2[1];
      } else if (h1) {
        kind = 'h1';
        body = h1[1];
      } else if (/^\s*[·•]\s+/.test(rawLine)) {
        kind = 'li';
        body = rawLine.trim();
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
