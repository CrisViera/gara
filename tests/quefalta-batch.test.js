import test from 'node:test';
import assert from 'node:assert/strict';
import { maybeQuefaltaBatchConfirm } from '../src/adapters/quefaltaBatch.js';

test('maybeQuefaltaBatchConfirm pide confirmación con varios productos', () => {
  const hit = maybeQuefaltaBatchConfirm('quefalta_add_to_list', {
    items: [{ producto: 'leche' }, { producto: 'pan' }, { producto: 'huevos' }],
  });
  assert.equal(hit?.reason, 'quefalta_batch_confirm');
  assert.match(hit?.question || '', /lista de QueFalta/i);
  assert.deepEqual(hit?.options, ['Sí, confirmar todos', 'Cancelar']);
  assert.deepEqual(
    hit?._gara?.items?.map((i) => i.producto),
    ['leche', 'pan', 'huevos'],
  );
});

test('maybeQuefaltaBatchConfirm no intercepta un solo producto', () => {
  assert.equal(
    maybeQuefaltaBatchConfirm('quefalta_add_to_list', {
      items: [{ producto: 'leche' }],
    }),
    null,
  );
});

test('maybeQuefaltaBatchConfirm respeta quefalta_batch_confirmed', () => {
  assert.equal(
    maybeQuefaltaBatchConfirm('quefalta_register_purchase', {
      items: [{ producto: 'leche' }, { producto: 'pan' }],
      quefalta_batch_confirmed: true,
    }),
    null,
  );
});

test('maybeQuefaltaBatchConfirm deduplica productos', () => {
  const hit = maybeQuefaltaBatchConfirm('quefalta_add_to_pantry', {
    items: [{ producto: 'arroz' }, { producto: 'Arroz' }, { producto: 'lentejas' }],
  });
  assert.deepEqual(
    hit?._gara?.items?.map((i) => i.producto),
    ['arroz', 'lentejas'],
  );
});
