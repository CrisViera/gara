import test from 'node:test';
import assert from 'node:assert/strict';
import { decorateAction, emitReplyChunks, enrichPending } from '../src/present/cards.js';
import { inferUndo } from '../src/intent/undo.js';
import { humanToolLabel } from '../src/present/labels.js';
import { userFacingReply } from '../src/orchestrator/index.js';
import { undoAction } from '../src/adapters/undo.js';

test('decorateAction crea tarjeta de serie con deshacer', () => {
  const action = decorateAction({
    status: 'executed',
    tool: 'igym_register_serie',
    result: {
      mensaje: 'Serie 1 de Press: 8 reps con 30 kg en iGym.',
      _gara: { ejercicio: 'Press', repeticiones: 8, peso_kg: 30, numero_serie: 1, entrenamiento_id: 9 },
    },
  });
  assert.equal(action.card.type, 'workout');
  assert.equal(action.card.app, 'iGym');
  assert.match(action.card.items[0], /Press/);
  assert.equal(action.undo.tool, 'igym_register_serie');
  assert.equal(action.undo.app, 'iGym');
});

test('decorateAction crea tarjeta torrent con barra y sin checkboxes', () => {
  const action = decorateAction({
    status: 'executed',
    tool: 'carmen_torrent_status',
    result: {
      ok: true,
      client: 'utorrent',
      active: 1,
      done: 0,
      count: 2,
      mensaje: 'En µTorrent: 1 bajando, 0 listos.\n· línea fea',
      items: [
        {
          hash: 'ABC',
          name: 'Harry Potter y la Piedra Filosofal (2001)',
          progress: 12,
          status: 'iniciado',
          size: 2649198840,
          downSpeed: 32000,
        },
        {
          hash: 'DEF',
          name: 'Otra peli',
          progress: 82,
          status: 'pausado',
          size: 1000,
          downSpeed: 0,
        },
      ],
    },
  });
  assert.equal(action.card.type, 'torrent');
  assert.equal(action.card.title, 'Descargas');
  assert.equal(action.card.checks.length, 0);
  assert.equal(action.card.items.length, 0);
  assert.equal(action.card.torrents.length, 2);
  assert.equal(action.card.torrents[0].progress, 12);
  assert.equal(action.card.torrents[0].status, 'Bajando');
  assert.match(action.card.torrents[0].speedLabel, /\/s$/);
  assert.equal(action.card.torrentStats.active, 1);
  assert.ok(!action.card.body.includes('·'));
});

test('decorateAction crea tarjeta de emociones de lectura sin undo', () => {
  const action = decorateAction({
    status: 'executed',
    tool: 'mindra_list_emotions',
    result: {
      mensaje: 'En Mindra, hoy registraste tristeza.',
      emotions: [{ emotion: 'tristeza', intensity: 6 }],
    },
  });
  assert.equal(action.card.type, 'emotion');
  assert.equal(action.undo, null);
  assert.match(action.card.items[0], /tristeza/);
});

test('decorateAction expone descarga y mime en Media Tools', () => {
  const action = decorateAction({
    status: 'executed',
    tool: 'mediatools_convert_file',
    result: {
      mensaje: 'Conversión lista: foto.png.',
      filename: 'foto.png',
      mime: 'image/png',
      downloadPath: '/api/downloads/abc',
    },
  });
  assert.equal(action.card.type, 'media');
  assert.equal(action.card.downloadUrl, '/api/downloads/abc');
  assert.equal(action.card.downloadMime, 'image/png');
});

test('enrichPending añade etiqueta humana', () => {
  const pending = enrichPending({
    toolName: 'igym_register_consumo',
    arguments: { alimento: 'arroz' },
  });
  assert.equal(pending.app, 'iGym');
  assert.equal(pending.label, humanToolLabel('igym_register_consumo'));
});

test('emitReplyChunks parte el texto', () => {
  const parts = [];
  emitReplyChunks('Hola Cris', (e) => parts.push(e.delta));
  assert.equal(parts.join(''), 'Hola Cris');
  assert.ok(parts.length >= 2);
});

test('inferUndo reconoce frases cortas', () => {
  assert.equal(inferUndo('deshaz'), true);
  assert.equal(inferUndo('Deshacer lo último'), true);
  assert.equal(inferUndo('borra eso'), true);
  assert.equal(inferUndo('hoy me siento triste'), false);
});

test('userFacingReply sigue funcionando tras el wrap de handleTurn', () => {
  const reply = userFacingReply({
    actions: [
      {
        status: 'executed',
        tool: 'igym_register_serie',
        result: { mensaje: 'Serie 1 de Press banca inclinado: 8 reps con 30 kg en iGym.' },
      },
    ],
  });
  assert.match(reply, /Press banca inclinado/);
});

test('userFacingReply llama a la persona por su nombre al aclarar', async () => {
  const { runWithIdentity } = await import('../src/identity/context.js');
  const reply = runWithIdentity({ user: { name: 'Cristhian Viera' } }, () =>
    userFacingReply({
      actions: [
        {
          status: 'needs_context',
          tool: 'igym_register_serie',
          result: {
            question: '¿Empiezo un entrenamiento libre?',
            options: ['Sí', 'No'],
          },
        },
      ],
    }),
  );
  assert.match(reply, /Cristhian/);
  assert.match(reply, /entrenamiento libre/);
});

test('userFacingReply no añade coletilla tras un mensaje de tool', async () => {
  const { runWithIdentity } = await import('../src/identity/context.js');
  const reply = runWithIdentity({ user: { name: 'Cristhian Viera' } }, () =>
    userFacingReply({
      actions: [
        {
          status: 'executed',
          tool: 'igym_register_serie',
          result: { mensaje: 'Serie 1 de Press en iGym.' },
        },
      ],
    }),
  );
  assert.equal(reply, 'Serie 1 de Press en iGym.');
  assert.doesNotMatch(reply, /Seguimos/);
});

test('userFacingReply no enseña la ruta del proxy de QueFalta', () => {
  const reply = userFacingReply({
    actions: [
      {
        status: 'error',
        tool: 'quefalta_add_to_list',
        code: 'PRODUCTO_NO_RECONOCIDO',
        error: 'No reconozco «leche de almendras» en QueFalta. Prueba el nombre del ticket o ábrelo y créalo ahí.',
      },
    ],
  });
  assert.match(reply, /leche de almendras/);
  assert.doesNotMatch(reply, /\/gara\/proxy/);
});

test('undo en dry-run no llama APIs', async () => {
  const result = await undoAction({
    tool: 'mindra_create_emotion',
    result: { dry_run: true, id: 1 },
  });
  assert.equal(result.undone, true);
  assert.match(result.mensaje, /Simulación|Mindra|deshar/i);
});

test('undo quefalta_remove_from_list revierte en dry-run', async () => {
  const result = await undoAction({
    tool: 'quefalta_remove_from_list',
    result: { dry_run: true, _gara: { items: [{ producto: 'leche' }] } },
  });
  assert.equal(result.undone, true);
});

test('undo igym_register_swim / carmen_torrent_pause / gara_set_reminder en dry-run', async () => {
  for (const tool of ['igym_register_swim', 'carmen_torrent_pause', 'gara_set_reminder', 'easyout_add_expense']) {
    const result = await undoAction({
      tool,
      result: { dry_run: true, _gara: { id: 1, hash: 'A'.repeat(40) } },
    });
    assert.equal(result.undone, true, tool);
  }
});

test('buildUndoHint mezcla arguments y _gara', async () => {
  const { buildUndoHint } = await import('../src/present/cards.js');
  const hint = buildUndoHint({
    status: 'executed',
    tool: 'mindra_couple_task',
    arguments: { action: 'create' },
    result: { _gara: { id: 42 } },
  });
  assert.equal(hint.arguments.action, 'create');
  assert.equal(hint.arguments.id, 42);
});

test('handleTurn emite phase y done por SSE', async () => {
  const { handleTurn } = await import('../src/orchestrator/index.js');
  const types = [];
  const phases = [];
  const result = await handleTurn({
    text: '',
    onEvent: (e) => {
      types.push(e.type);
      if (e.type === 'phase') phases.push(e.phase);
    },
  });
  assert.match(result.reply, /Cuéntame|necesitas/);
  assert.ok(types.includes('phase'));
  assert.ok(types.includes('done'));
  assert.ok(types.includes('token'));
  assert.ok(phases.some((p) => /Interpretando|Escribiendo|Pensando/i.test(String(p || ''))));
});

test('buildGreeting sin identidad invita a vincular', async () => {
  const { buildGreeting } = await import('../src/present/greeting.js');
  const g = await buildGreeting();
  assert.match(g.reply, /Buen[oa]/);
  assert.equal(g.context.empty, true);
});
