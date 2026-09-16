import { config } from '../config.js';
import { getOptionalChatClient, withProviderParams } from '../llm/client.js';

function carmenAppUrl() {
  return String(config.apps.carmen?.appUrl || 'https://carmen.cristianvieracruz.es').replace(/\/$/, '');
}

function formatBytes(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let x = v;
  while (x >= 1024 && i < units.length - 1) {
    x /= 1024;
    i += 1;
  }
  return `${x.toFixed(i ? 1 : 0)} ${units[i]}`;
}

function hitLine(hit) {
  const where = [hit.root, hit.path].filter(Boolean).join('/');
  const kind = hit.dir ? 'carpeta' : formatBytes(hit.size) || 'archivo';
  return `· ${hit.name} (${kind})${where ? ` — ${where}` : ''}`;
}

export function titleFromMagnet(url) {
  try {
    const m = String(url || '').match(/[?&]dn=([^&]+)/i);
    if (!m) return '';
    return cleanReleaseName(decodeURIComponent(m[1].replace(/\+/g, ' ')));
  } catch {
    return '';
  }
}

export function hashFromMagnet(url) {
  const m = String(url || '').match(/xt=urn:btih:([a-fA-F0-9]{40}|[a-zA-Z2-7]{32})/i);
  if (!m) return '';
  const raw = m[1];
  if (/^[a-fA-F0-9]{40}$/.test(raw)) return raw.toUpperCase();
  return '';
}

export function cleanReleaseName(name) {
  let s = String(name || '').trim();
  if (!s) return '';
  s = s.replace(/\+/g, ' ');
  s = s.replace(/\.(torrent)$/i, '');
  s = s.replace(/[._]/g, ' ');
  s = s.replace(
    /\b(1080p|720p|2160p|4k|bluray|bdrip|brrip|webrip|web-dl|hdrip|x264|x265|h264|h265|aac|dts|ac3|xvid|castellano|spanish|latino|dual|repack|proper|extended|directors cut)\b/gi,
    ' ',
  );
  s = s.replace(/\s{2,}/g, ' ').trim();
  const year = s.match(/\b(19|20)\d{2}\b/);
  if (year && !/\(\d{4}\)/.test(s)) {
    s = s.replace(year[0], '').replace(/\s{2,}/g, ' ').trim();
    s = `${s} (${year[0]})`;
  }
  return s.slice(0, 120);
}

export function extractTorrentLink(text = '') {
  const raw = String(text || '');
  const magnet = raw.match(/magnet:\?[^\s<>"']+/i);
  if (magnet) return magnet[0].replace(/[),.;]+$/, '');
  const httpTorrent = raw.match(/https?:\/\/[^\s<>"']+\.torrent(?:\?[^\s<>"']*)?/i);
  if (httpTorrent) return httpTorrent[0].replace(/[),.;]+$/, '');
  return '';
}

async function polishTitle(rawTitle, url) {
  const local = cleanReleaseName(rawTitle) || titleFromMagnet(url) || 'esta descarga';
  const client = getOptionalChatClient({ timeoutMs: Math.min(config.llmTimeoutMs || 20000, 7000) });
  if (!client || local === 'esta descarga') return { title: local, source: 'local' };
  try {
    const completion = await client.chat.completions.create(
      withProviderParams({
        model: config.llmChatModel || config.llmModel,
        temperature: 0.2,
        max_tokens: 60,
        messages: [
          {
            role: 'system',
            content:
              'Eres Gara. Devuelve SOLO el título limpio de una película/serie en español, corto y natural, con año entre paréntesis si se ve claro. Sin comillas, sin markdown, sin explicación.',
          },
          {
            role: 'user',
            content: `Nombre sucio de release o magnet:\n${local}\n\nSi no puedes mejorar, repite exactamente: ${local}`,
          },
        ],
      }),
    );
    const out = String(completion.choices?.[0]?.message?.content || '')
      .trim()
      .replace(/^["'«»]+|["'«»]+$/g, '')
      .slice(0, 120);
    if (!out || /no (puedo|sé)|error/i.test(out)) return { title: local, source: 'local' };
    return { title: out, source: 'llm' };
  } catch {
    return { title: local, source: 'local' };
  }
}

function rpc(apiFetch, method, params = {}) {
  return apiFetch('carmen', '/rpc', { method: 'POST', body: { method, params } });
}

function unwrap(data) {
  return data?.result ?? data;
}

export async function carmenPcStatus({ apiFetch, dryRun }) {
  if (dryRun) {
    return {
      dry_run: true,
      app: 'carmen',
      mensaje: 'Dry-run: consultaría si el PC de Carmen está en línea.',
    };
  }
  const data = await apiFetch('carmen', '/session');
  const hostname = data?.hostname || 'PC';
  const online = Boolean(data?.online);
  const platform = data?.platform || '';
  const lastHint = data?.lastSeen
    ? ` Última vez: ${new Date(data.lastSeen).toLocaleString('es-ES')}.`
    : '';
  return {
    app: 'carmen',
    hostname,
    platform,
    online,
    lastSeen: data?.lastSeen || null,
    mensaje: online
      ? `Carmen ve **${hostname}** encendido${platform ? ` (${platform})` : ''}.`
      : `Carmen no ve el PC ahora mismo (${hostname} fuera de línea).${lastHint} Puedo dejar cosas en cola y reintentarlas cuando vuelva.`,
  };
}

export async function carmenListFolders({ apiFetch, dryRun }) {
  if (dryRun) {
    return {
      dry_run: true,
      app: 'carmen',
      mensaje: 'Dry-run: listaría las carpetas del PC en Carmen.',
    };
  }
  const data = await apiFetch('carmen', '/rpc', { method: 'POST', body: { method: 'roots' } });
  const roots = Array.isArray(data?.result) ? data.result : [];
  if (!roots.length) {
    return {
      app: 'carmen',
      items: [],
      mensaje: 'Carmen no tiene carpetas permitidas en este PC.',
    };
  }
  return {
    app: 'carmen',
    items: roots.map((r) => ({ name: r.label || r.id, id: r.id })),
    mensaje: `Carpetas de Carmen:\n${roots.map((r) => `· ${r.label || r.id}`).join('\n')}`,
  };
}

export async function carmenSearch(args = {}, { apiFetch, dryRun }) {
  const q = String(args.q || args.query || args.texto || '').trim().slice(0, 200);
  if (!q) {
    return { needs_context: true, question: '¿Qué archivo busco en el PC?', await: 'q' };
  }
  if (dryRun) {
    return {
      dry_run: true,
      app: 'carmen',
      q,
      mensaje: `Dry-run: buscaría «${q}» en Carmen.`,
    };
  }
  const data = await apiFetch('carmen', '/search', { method: 'POST', body: { q } });
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  if (!hits.length) {
    return {
      app: 'carmen',
      q,
      hits: [],
      items: [],
      interpretation: data?.interpretation || q,
      mensaje: `En Carmen no he encontrado nada para «${q}».`,
    };
  }
  const shown = hits.slice(0, 10);
  return {
    app: 'carmen',
    q,
    usedAi: Boolean(data?.usedAi),
    interpretation: data?.interpretation || q,
    hits: shown,
    items: shown.map((h) => ({ name: h.name, path: h.path, root: h.root, dir: h.dir })),
    mensaje: `${data?.interpretation || q}\n${shown.map(hitLine).join('\n')}${
      hits.length > shown.length ? `\n· …y ${hits.length - shown.length} más en Carmen.` : ''
    }`,
  };
}

export async function carmenOpenFile(args = {}, { apiFetch, dryRun }) {
  const root = String(args.root || '').trim();
  const filePath = String(args.path || args.file_path || '').trim();
  const download = args.download === true;
  if (!root || !filePath) {
    return {
      needs_context: true,
      question: '¿Qué archivo del PC quieres abrir? Dime el nombre o búscala antes en Carmen.',
      await: 'path',
    };
  }
  if (dryRun) {
    return {
      dry_run: true,
      app: 'carmen',
      root,
      path: filePath,
      mensaje: `Dry-run: abriría ${filePath} en Carmen.`,
    };
  }
  const data = await apiFetch('carmen', '/file-ticket', {
    method: 'POST',
    body: { root, path: filePath, dl: download },
  });
  const rel = String(data?.url || '');
  if (!rel) {
    return { app: 'carmen', mensaje: 'Carmen no pudo preparar el archivo.' };
  }
  const url = rel.startsWith('http') ? rel : `${carmenAppUrl()}${rel.startsWith('/') ? rel : `/${rel}`}`;
  return {
    app: 'carmen',
    type: 'open_app',
    label: 'Carmen',
    url,
    root,
    path: filePath,
    mensaje: download ? `Listo para traer ${filePath} desde Carmen.` : `Abriendo ${filePath} con Carmen.`,
  };
}

export async function carmenTorrentDetect({ apiFetch, dryRun } = {}) {
  if (dryRun) {
    return { dry_run: true, app: 'carmen', mensaje: 'Dry-run: miraría si la Web UI del torrent responde en el PC.' };
  }
  const data = unwrap(await rpc(apiFetch, 'torrentDetect'));
  return { app: 'carmen', ...data, mensaje: data?.mensaje || 'He mirado el cliente torrent del PC.' };
}

export async function carmenTorrentStatus({ apiFetch, dryRun } = {}) {
  if (dryRun) {
    return { dry_run: true, app: 'carmen', mensaje: 'Dry-run: miraría cómo van las descargas torrent.' };
  }
  const data = unwrap(await rpc(apiFetch, 'torrentStatus'));
  const items = Array.isArray(data?.items) ? data.items : [];
  return {
    app: 'carmen',
    ...data,
    items,
    mensaje: data?.mensaje || (items.length ? `${items.length} en cola.` : 'No hay nada en cola ahora.'),
  };
}

export async function carmenTorrentList(args = {}, { apiFetch, dryRun } = {}) {
  const filter = String(args.filter || args.q || '')
    .trim()
    .slice(0, 120);
  if (dryRun) {
    return {
      dry_run: true,
      app: 'carmen',
      mensaje: `Dry-run: listaría torrents${filter ? ` con «${filter}»` : ''}.`,
    };
  }
  const data = unwrap(await rpc(apiFetch, 'torrentList', filter ? { filter } : {}));
  const items = Array.isArray(data?.items) ? data.items : [];
  const shown = items.slice(0, 12);
  return {
    app: 'carmen',
    ...data,
    items: shown,
    mensaje: data?.mensaje || (shown.length ? `Hay ${shown.length} torrents.` : 'No hay torrents en cola.'),
  };
}

export async function carmenTorrentAdd(args = {}, { apiFetch, dryRun } = {}) {
  const url =
    String(args.url || args.magnet || args.link || '').trim() ||
    extractTorrentLink(args.text || args.userText || '');
  if (!url) {
    return {
      needs_context: true,
      question: 'Pégame el magnet o el enlace .torrent y te digo qué veo antes de bajarlo.',
      await: 'url',
    };
  }

  const polished = await polishTitle(args.title || titleFromMagnet(url), url);
  const title = polished.title;

  if (args.confirmed !== true) {
    return {
      needs_confirmation: true,
      app: 'carmen',
      url,
      title,
      titleSource: polished.source,
      mensaje: `He visto «${title}». ¿Lo meto en la cola de µTorrent/BitTorrent del PC? Di «sí» y lo lanzo, o «no» y lo dejamos.`,
    };
  }

  if (dryRun) {
    return {
      dry_run: true,
      app: 'carmen',
      url,
      title,
      mensaje: `Dry-run: añadiría «${title}» al cliente torrent del PC.`,
      _gara: { hash: hashFromMagnet(url), title, url },
    };
  }

  const data = unwrap(await rpc(apiFetch, 'torrentAdd', { url }));
  const hash = data?.hash || hashFromMagnet(url);
  return {
    app: 'carmen',
    ...data,
    title: data?.title || title,
    mensaje: data?.mensaje || `«${title}» ya está en cola en el PC.`,
    _gara: { hash, title: data?.title || title, url },
  };
}

export async function carmenTorrentPause(args = {}, { apiFetch, dryRun } = {}) {
  const resolved = await resolveTorrentRef(args, { apiFetch, dryRun });
  if (resolved.needs_context) return resolved;
  const { hash, name } = resolved;
  if (dryRun) return { dry_run: true, app: 'carmen', mensaje: `Dry-run: pausaría «${name || hash.slice(0, 8)}…».`, _gara: { hash, name } };
  const data = unwrap(await rpc(apiFetch, 'torrentPause', { hash }));
  return {
    app: 'carmen',
    ...data,
    mensaje: data?.mensaje || `He pausado «${name || hash.slice(0, 8)}…».`,
    _gara: { hash: data?.hash || hash, name },
  };
}

export async function carmenTorrentResume(args = {}, { apiFetch, dryRun } = {}) {
  const resolved = await resolveTorrentRef(args, { apiFetch, dryRun });
  if (resolved.needs_context) return resolved;
  const { hash, name } = resolved;
  if (dryRun) return { dry_run: true, app: 'carmen', mensaje: `Dry-run: reanudaría «${name || hash.slice(0, 8)}…».`, _gara: { hash, name } };
  const data = unwrap(await rpc(apiFetch, 'torrentResume', { hash }));
  return {
    app: 'carmen',
    ...data,
    mensaje: data?.mensaje || `He reanudado «${name || hash.slice(0, 8)}…».`,
    _gara: { hash: data?.hash || hash, name },
  };
}

export async function carmenTorrentRemove(args = {}, { apiFetch, dryRun } = {}) {
  const deleteFiles = args.delete_files === true || args.deleteData === true;
  const resolved = await resolveTorrentRef(args, { apiFetch, dryRun });
  if (resolved.needs_context) return resolved;
  const { hash, name } = resolved;
  if (args.confirmed !== true) {
    const label = name || `${hash.slice(0, 8)}…`;
    return {
      needs_confirmation: true,
      app: 'carmen',
      hash,
      name: label,
      delete_files: deleteFiles,
      mensaje: deleteFiles
        ? `Vas a borrar «${label}» de la cola y también los archivos del disco. ¿Lo hago? Di «sí» o «no».`
        : `Quito «${label}» de la cola pero dejo los archivos en el PC. ¿De acuerdo? Di «sí» o «no».`,
    };
  }
  if (dryRun) {
    return {
      dry_run: true,
      app: 'carmen',
      mensaje: `Dry-run: quitaría «${name || hash.slice(0, 8)}…»${deleteFiles ? ' con archivos' : ''}.`,
    };
  }
  const data = unwrap(await rpc(apiFetch, 'torrentRemove', { hash, deleteData: deleteFiles }));
  return {
    app: 'carmen',
    ...data,
    mensaje:
      data?.mensaje ||
      (deleteFiles
        ? `He quitado «${name || hash.slice(0, 8)}…» y sus archivos.`
        : `He quitado «${name || hash.slice(0, 8)}…» de la cola.`),
    _gara: { hash, name },
  };
}

async function resolveTorrentRef(args = {}, { apiFetch, dryRun } = {}) {
  let hash = String(args.hash || '')
    .trim()
    .toUpperCase();
  let name = String(args.title || args.name || '').trim();
  const query = String(args.query || args.q || name || '')
    .trim()
    .slice(0, 160);

  if (/^[0-9A-F]{40}$/.test(hash)) {
    return { hash, name: name || hash.slice(0, 8) };
  }

  if (!query && !hash) {
    return { needs_context: true, question: '¿Cuál? Dime el nombre o pégame el hash.', await: 'query' };
  }

  if (dryRun) {
    return { hash: hash || 'A'.repeat(40), name: name || query || 'torrent' };
  }

  const data = unwrap(await rpc(apiFetch, 'torrentList', query && !hash ? { filter: query } : {}));
  const items = Array.isArray(data?.items) ? data.items : [];
  if (!items.length) {
    return {
      needs_context: true,
      question: query
        ? `No encontré ningún torrent parecido a «${query}». ¿Cuál es?`
        : 'No hay torrents en cola ahora.',
      await: 'query',
    };
  }

  const q = query.toLowerCase();
  const exactHash = items.find((t) => String(t.hash || '').toUpperCase() === hash);
  const exactName = items.find((t) => String(t.name || '').toLowerCase() === q);
  const partial = items.filter((t) => String(t.name || '').toLowerCase().includes(q));
  const picked = exactHash || exactName || (partial.length === 1 ? partial[0] : null);

  if (!picked && partial.length >= 2) {
    return {
      needs_context: true,
      reason: 'ambiguous_torrent',
      question: `Hay varios parecidos a «${query}». ¿Cuál?`,
      options: partial.map((t) => t.name).slice(0, 5),
      await: 'query',
    };
  }
  if (!picked) {
    return {
      needs_context: true,
      question: `No encontré «${query}» en la cola. ¿Me das el nombre exacto?`,
      await: 'query',
    };
  }
  return { hash: String(picked.hash).toUpperCase(), name: picked.name || name || query };
}
