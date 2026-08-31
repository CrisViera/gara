/**
 * Markdown seguro y reducido para burbujas de Gara.
 * Soporta: # / ## / ###, **negrita**, *cursiva*, _cursiva_, `código`, listas · / -,
 * tablas Markdown (| col | col |).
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

function isTableLine(rawLine) {
  const t = String(rawLine || '').trim();
  if (!t.includes('|')) return false;
  // Al menos una celda real (evita "a | b" suelto sin forma de tabla).
  const cells = splitCells(t);
  return cells.length >= 2;
}

function splitCells(line) {
  return String(line || '')
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function isSeparatorRow(cells) {
  return (
    Array.isArray(cells) &&
    cells.length > 0 &&
    cells.every((c) => /^:?-{2,}:?$/.test(String(c).replace(/\s/g, '')))
  );
}

function cellHtml(raw) {
  return inlineFormat(escapeHtml(String(raw || '').replace(/\s+/g, ' ').trim()));
}

/**
 * @param {string[]} lines
 * @returns {string}
 */
function renderTableBlock(lines) {
  const rows = lines.map(splitCells).filter((r) => r.length >= 1);
  if (rows.length < 2) return '';

  let header = rows[0];
  let bodyRows = rows.slice(1);
  if (bodyRows.length && isSeparatorRow(bodyRows[0])) {
    bodyRows = bodyRows.slice(1);
  }
  bodyRows = bodyRows.filter((r) => !isSeparatorRow(r));
  if (!bodyRows.length) return '';

  const colCount = Math.max(header.length, ...bodyRows.map((r) => r.length));
  while (header.length < colCount) header.push('');

  const labels = header.map((h) => String(h || '').replace(/\*\*/g, '').trim() || '—');

  const thead = `<thead><tr>${header
    .map((h) => `<th scope="col">${cellHtml(h)}</th>`)
    .join('')}</tr></thead>`;

  const tbody = `<tbody>${bodyRows
    .map((row) => {
      const cells = [...row];
      while (cells.length < colCount) cells.push('');
      return `<tr>${cells
        .map((c, i) => {
          const label = escapeHtml(labels[i] || '');
          return `<td data-label="${label}">${cellHtml(c)}</td>`;
        })
        .join('')}</tr>`;
    })
    .join('')}</tbody>`;

  return (
    `<div class="rt-table-wrap" role="region" aria-label="Tabla">` +
    `<table class="rt-table">${thead}${tbody}</table>` +
    `</div>`
  );
}

function renderLine(rawLine) {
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
}

/**
 * @param {string} raw
 * @returns {string} HTML seguro
 */
export function renderRichText(raw) {
  const text = String(raw || '');
  if (!text) return '';

  const lines = text.split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    if (isTableLine(lines[i])) {
      const block = [];
      while (i < lines.length && isTableLine(lines[i])) {
        block.push(lines[i]);
        i += 1;
      }
      const table = renderTableBlock(block);
      if (table) out.push(table);
      else {
        for (const line of block) out.push(renderLine(line));
      }
      continue;
    }
    out.push(renderLine(lines[i]));
    i += 1;
  }
  return out.join('');
}
