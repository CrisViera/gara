import { config } from '../config.js';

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
  return {
    app: 'carmen',
    hostname,
    platform: data?.platform || '',
    online,
    mensaje: online
      ? `Carmen ve **${hostname}** encendido.`
      : `Carmen no ve el PC ahora mismo (${hostname} está fuera de línea).`,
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
