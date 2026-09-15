import test from 'node:test';
import assert from 'node:assert/strict';
import { toolsByName } from '../src/contracts/tools.js';
import { adapters, executeTool } from '../src/adapters/index.js';
import { inferQuickAction, inferOpenTarget } from '../src/intent/quick.js';
import { resolveLaunch } from '../src/identity/launch.js';
import { getAppCatalogEntry } from '../src/identity/catalog.js';
import { buildSystemPrompt } from '../src/prompts/system.js';
import {
  carmenSearch,
  carmenPcStatus,
  carmenListFolders,
  carmenOpenFile,
} from '../src/adapters/carmen.js';
import { buildCard } from '../src/present/cards.js';
import { humanToolLabel, phaseLabel, toolApp, toolAppKey } from '../src/present/labels.js';
import { isReadOnlyTool } from '../src/orchestrator/scrub.js';
import { buildQuickExamples } from '../src/lib/quickExamples.js';
import { linkAppAccount } from '../src/identity/linkers.js';
import { runWithIdentity } from '../src/identity/context.js';
import { handleTurn } from '../src/orchestrator/index.js';
import { foldText } from '../src/intent/phrases.js';

function expectTool(text, tool, extra = {}) {
  const got = inferQuickAction(text);
  assert.equal(got?.tool, tool, `"${text}" → ${got?.tool || 'null'} (esperaba ${tool})`);
  if (extra.app) assert.equal(got.args?.app, extra.app, text);
  if (extra.qIncludes) {
    const q = foldText(got.args?.q || '');
    assert.ok(q.includes(foldText(extra.qIncludes)), `"${text}" q="${got.args?.q}"`);
  }
}

test('Carmen está en el catálogo y se abre por PIN', () => {
  const entry = getAppCatalogEntry('carmen');
  assert.equal(entry.label, 'Carmen');
  assert.equal(entry.identifierField, 'pin');
  assert.equal(entry.loginPath, '/pair');
  assert.match(resolveLaunch('carmen', 'home').url, /carmen/);
  assert.match(resolveLaunch('carmen', 'archivos').url, /carmen/);
  assert.match(resolveLaunch('carmen', 'pc').url, /carmen/);
});

test('tools de Carmen tienen adaptador y son de lectura', () => {
  const names = ['carmen_pc_status', 'carmen_list_folders', 'carmen_search', 'carmen_open_file'];
  const map = toolsByName();
  for (const name of names) {
    assert.ok(map.has(name), name);
    assert.equal(typeof adapters[name], 'function', name);
    assert.equal(map.get(name).autonomy, 'auto', name);
    assert.equal(isReadOnlyTool(name), true, name);
    assert.equal(toolApp(name), 'Carmen');
    assert.equal(toolAppKey(name), 'carmen');
    assert.ok(humanToolLabel(name));
    assert.match(phaseLabel(name), /Carmen|archivo/i);
  }
});

test('abrir Carmen: todas las formas de pedir la app', () => {
  const phrases = [
    'abre Carmen',
    'Ábreme Carmen',
    'abrir carmen',
    'quiero ver Carmen',
    'llévame a Carmen',
    'enséñame Carmen',
    'muéstrame Carmen',
    'abre mis archivos',
    'quiero ver mis archivos',
    'abre los archivos del pc',
    'abre archivos del ordenador',
    'abre el windows',
    'llévame a mis archivos',
  ];
  for (const text of phrases) {
    expectTool(text, 'open_app', { app: 'carmen' });
    assert.equal(inferOpenTarget(text)?.app, 'carmen', text);
  }
});

test('estado del PC: todas las formas de preguntar si está encendido', () => {
  const phrases = [
    'está el PC encendido',
    '¿Está el pc en línea?',
    'pc online',
    'PC en línea',
    'Carmen conectada',
    'está Carmen conectada',
    'el pc está',
    '¿el PC está online?',
    'carmen está conectada ahora',
  ];
  for (const text of phrases) {
    expectTool(text, 'carmen_pc_status');
  }
});

test('carpetas: todas las formas de listar lo que ve Carmen', () => {
  const phrases = [
    'qué carpetas hay en el PC',
    'carpetas del pc',
    'qué ve carmen',
    'qué hay en carmen',
    '¿Qué carpetas hay en el PC?',
  ];
  for (const text of phrases) {
    expectTool(text, 'carmen_list_folders');
  }
});

test('buscar: verbos × ámbitos × objetos', () => {
  const verbs = ['busca', 'búscame', 'encuentra', 'dónde está', 'trae'];
  const scopes = ['en Carmen', 'en el PC', 'del PC', 'en Windows', 'en el ordenador'];
  const objects = [
    ['las facturas de marzo', 'factura'],
    ['el contrato', 'contrato'],
    ['el pdf', 'pdf'],
    ['fotos', 'foto'],
    ['el documento', 'documento'],
  ];
  for (const verb of verbs) {
    for (const scope of scopes) {
      for (const [object, needle] of objects) {
        expectTool(`${verb} ${object} ${scope}`, 'carmen_search', { qIncludes: needle });
        expectTool(`${verb} ${scope} ${object}`, 'carmen_search', { qIncludes: needle });
      }
    }
  }
});

test('buscar: enseña/muestra/abre un archivo concreto, no la app', () => {
  const phrases = [
    ['enséñame el contrato en el PC', 'contrato'],
    ['muéstrame las facturas en Carmen', 'factura'],
    ['ábreme ese pdf en el ordenador', 'pdf'],
    ['muéstrame las fotos del PC', 'foto'],
    ['el contrato en carmen', 'contrato'],
    ['facturas en el pc', 'factura'],
    ['pdf en windows', 'pdf'],
    ['Carmen, el documento de alquiler', 'documento'],
  ];
  for (const [text, needle] of phrases) {
    expectTool(text, 'carmen_search', { qIncludes: needle });
  }
});

test('buscar en Carmen sin qué: lista carpetas', () => {
  expectTool('busca en carmen', 'carmen_list_folders');
  expectTool('busca en el PC', 'carmen_list_folders');
});

test('no se come peticiones de otras apps ni búsquedas sin ámbito', () => {
  assert.equal(inferQuickAction('abre QueFalta')?.args?.app, 'quefalta');
  assert.equal(inferQuickAction('abre Easyout')?.args?.app, 'easyout');
  assert.equal(inferQuickAction('un vaso de agua')?.tool, 'igym_register_water');
  assert.notEqual(inferQuickAction('hoy me siento bien')?.tool?.startsWith('carmen_'), true);
  assert.notEqual(inferQuickAction('busca facturas')?.tool, 'carmen_search');
  assert.notEqual(inferQuickAction('dónde está el contrato')?.tool, 'carmen_search');
});

test('ejemplos rápidos incluyen Carmen al vincularla', () => {
  const examples = buildQuickExamples({ carmen: { token: 'x' } });
  assert.ok(examples.some((e) => /pc/i.test(e)));
});

test('el prompt nombra Carmen y sus tools', () => {
  const prompt = buildSystemPrompt({ dryRun: true, linkedLabels: ['Carmen'] });
  assert.match(prompt, /Carmen/);
  assert.match(prompt, /carmen_search/);
  assert.match(prompt, /carmen_pc_status/);
  assert.match(prompt, /código de 6 dígitos/);
});

test('PIN inválido no llama al hub', async () => {
  await assert.rejects(
    () => linkAppAccount('carmen', { identifier: '12' }),
    /6 dígitos/,
  );
  await assert.rejects(
    () => linkAppAccount('carmen', { pin: 'abcdef' }),
    /6 dígitos/,
  );
});

test('PIN válido empareja con Carmen', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /\/pair$/);
    const body = JSON.parse(init.body);
    assert.equal(body.pin, '482910');
    assert.equal(body.name, 'Gara');
    return {
      ok: true,
      json: async () => ({ token: 'carmen-device-token-xyz' }),
    };
  };
  try {
    const linked = await linkAppAccount('carmen', { identifier: '482-910' });
    assert.equal(linked.token, 'carmen-device-token-xyz');
    assert.equal(linked.remoteLabel, 'PC');
  } finally {
    globalThis.fetch = orig;
  }
});

test('adaptadores: dry-run, contexto, vacío, hits, ticket y descarga', async () => {
  const boom = async () => {
    throw new Error('no debería llamar');
  };

  assert.equal((await carmenPcStatus({ apiFetch: boom, dryRun: true })).dry_run, true);
  assert.equal((await carmenListFolders({ apiFetch: boom, dryRun: true })).dry_run, true);
  assert.equal((await carmenSearch({ q: 'x' }, { apiFetch: boom, dryRun: true })).dry_run, true);
  assert.equal(
    (await carmenOpenFile({ root: 'docs', path: 'a.pdf' }, { apiFetch: boom, dryRun: true })).dry_run,
    true,
  );

  const needQ = await carmenSearch({}, { apiFetch: boom, dryRun: false });
  assert.equal(needQ.needs_context, true);
  const needPath = await carmenOpenFile({}, { apiFetch: boom, dryRun: false });
  assert.equal(needPath.needs_context, true);

  const offline = await carmenPcStatus({
    apiFetch: async () => ({ hostname: 'PORTATIL', online: false, platform: 'win32' }),
    dryRun: false,
  });
  assert.equal(offline.online, false);
  assert.match(offline.mensaje, /fuera de línea|PORTATIL/);

  const online = await carmenPcStatus({
    apiFetch: async () => ({ hostname: 'PORTATIL', online: true }),
    dryRun: false,
  });
  assert.equal(online.online, true);
  assert.match(online.mensaje, /encendido/);

  const emptyFolders = await carmenListFolders({
    apiFetch: async () => ({ result: [] }),
    dryRun: false,
  });
  assert.deepEqual(emptyFolders.items, []);

  const folders = await carmenListFolders({
    apiFetch: async () => ({ result: [{ id: 'docs', label: 'Documentos' }] }),
    dryRun: false,
  });
  assert.equal(folders.items[0].name, 'Documentos');

  const noHits = await carmenSearch(
    { query: 'xyz' },
    { apiFetch: async () => ({ hits: [], interpretation: 'xyz' }), dryRun: false },
  );
  assert.equal(noHits.hits.length, 0);
  assert.match(noHits.mensaje, /no he encontrado/);

  const many = Array.from({ length: 12 }, (_, i) => ({
    name: `f${i}.pdf`,
    path: `f${i}.pdf`,
    root: 'docs',
    dir: false,
    size: 2048,
  }));
  const hits = await carmenSearch(
    { texto: 'pdf' },
    { apiFetch: async () => ({ hits: many, interpretation: 'pdf', usedAi: true }), dryRun: false },
  );
  assert.equal(hits.hits.length, 10);
  assert.match(hits.mensaje, /más en Carmen/);

  const missingTicket = await carmenOpenFile(
    { root: 'docs', path: 'a.pdf' },
    { apiFetch: async () => ({ url: '' }), dryRun: false },
  );
  assert.match(missingTicket.mensaje, /no pudo preparar/);

  const view = await carmenOpenFile(
    { root: 'docs', path: 'a.pdf' },
    { apiFetch: async () => ({ url: '/api/file?ticket=abc' }), dryRun: false },
  );
  assert.equal(view.type, 'open_app');
  assert.match(view.url, /\/api\/file\?ticket=abc/);
  assert.match(view.mensaje, /Abriendo/);

  const dl = await carmenOpenFile(
    { root: 'docs', file_path: 'a.pdf', download: true },
    { apiFetch: async () => ({ url: 'https://carmen.cristianvieracruz.es/api/file?ticket=z' }), dryRun: false },
  );
  assert.match(dl.mensaje, /traer/);
  assert.match(dl.url, /^https:\/\//);
});

test('tarjeta de búsqueda lista los archivos', () => {
  const card = buildCard({
    tool: 'carmen_search',
    status: 'executed',
    result: {
      mensaje: 'Encontré 2',
      hits: [
        { name: 'contrato.pdf', path: 'contrato.pdf' },
        { name: 'factura.pdf', path: 'factura.pdf' },
      ],
    },
  });
  assert.equal(card.app, 'Carmen');
  assert.ok(card.items.includes('contrato.pdf'));
});

test('tarjeta de abrir archivo lleva el enlace', () => {
  const card = buildCard({
    tool: 'carmen_open_file',
    status: 'executed',
    result: {
      type: 'open_app',
      label: 'Carmen',
      url: 'https://carmen.cristianvieracruz.es/api/file?ticket=1',
      mensaje: 'Abriendo contrato.pdf con Carmen.',
    },
  });
  assert.equal(card.type, 'open');
  assert.equal(card.openUrl, 'https://carmen.cristianvieracruz.es/api/file?ticket=1');
});

test('executeTool dry-run de las cuatro peticiones de Carmen', async () => {
  const prev = process.env.GARA_DRY_RUN;
  const { config } = await import('../src/config.js');
  const was = config.dryRun;
  config.dryRun = true;
  try {
    const status = await executeTool('carmen_pc_status', {});
    const folders = await executeTool('carmen_list_folders', {});
    const search = await executeTool('carmen_search', { q: 'contrato' });
    const file = await executeTool('carmen_open_file', { root: 'docs', path: 'a.pdf' });
    assert.equal(status.dry_run, true);
    assert.equal(folders.dry_run, true);
    assert.equal(search.dry_run, true);
    assert.equal(file.dry_run, true);
  } finally {
    config.dryRun = was;
    if (prev === undefined) delete process.env.GARA_DRY_RUN;
  }
});

test('handleTurn abre Carmen sin vínculo', async () => {
  const result = await runWithIdentity({ user: { id: 'u-carmen', name: 'Cris' }, links: {} }, () =>
    handleTurn({ text: 'abre Carmen' }),
  );
  const action = result.actions?.find((a) => a.tool === 'open_app' || a.toolName === 'open_app');
  assert.ok(action, JSON.stringify(result.actions || []));
  assert.equal(action.result?.app || action.result?.label, action.result?.app ? 'carmen' : 'Carmen');
  assert.match(String(action.result?.url || ''), /carmen/i);
});

test('handleTurn pide vincular Carmen si busca en el PC sin token', async () => {
  const { config } = await import('../src/config.js');
  const prevToken = config.apps.carmen.token;
  const prevDry = config.dryRun;
  config.apps.carmen.token = '';
  config.dryRun = false;
  try {
    const result = await runWithIdentity({ user: { id: 'u-carmen-2', name: 'Cris' }, links: {} }, () =>
      handleTurn({ text: 'busca el contrato en el PC' }),
    );
    const failed = (result.actions || []).find((a) => a.status === 'error' || a.code === 'APP_NOT_LINKED');
    assert.ok(failed || /vincular|Carmen/i.test(result.reply || ''), JSON.stringify(result));
  } finally {
    config.apps.carmen.token = prevToken;
    config.dryRun = prevDry;
  }
});
