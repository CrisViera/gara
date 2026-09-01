import test from 'node:test';
import assert from 'node:assert/strict';
import { inferQuickAction, inferOpenTarget, inferMixedQuickActions } from '../src/intent/quick.js';

test('inferQuickAction apunta agua sin LLM', () => {
  const hit = inferQuickAction('Apunta un vaso de agua');
  assert.equal(hit.tool, 'igym_register_water');
  assert.equal(hit.args.ml, 250);
});

test('inferQuickAction abre Mindra', () => {
  const hit = inferQuickAction('Abre Mindra');
  assert.equal(hit.tool, 'open_app');
  assert.equal(hit.args.app, 'mindra');
});

test('inferQuickAction anota compra en despensa y lista', () => {
  const hit = inferQuickAction('He comprado leche y pan');
  assert.equal(hit.tool, 'quefalta_register_purchase');
  assert.deepEqual(
    hit.args.items.map((i) => i.producto),
    ['leche', 'pan'],
  );
});

test('inferQuickAction no gasta despensa al comprar', () => {
  assert.notEqual(inferQuickAction('He comprado huevos')?.tool, 'quefalta_register_consumption');
});

test('inferOpenTarget distingue nutrición', () => {
  assert.equal(inferOpenTarget('abre iGym nutrición').screen, 'nutricion');
});

test('inferQuickAction no intercepta preguntas de agua', () => {
  assert.equal(inferQuickAction('cuánta agua llevo'), null);
});

test('inferQuickAction detecta contento como emoción de Mindra', () => {
  const hit = inferQuickAction(
    'me siento contento porque a mi novia le ha parecido una buena idea algo que dije',
  );
  assert.equal(hit.tool, 'mindra_create_emotion');
  assert.match(hit.args.notes, /novia/i);
});

test('inferQuickAction crea nota de Mindra', () => {
  const hit = inferQuickAction('nota de mindra: hoy me ayudó respirar antes de discutir');
  assert.equal(hit.tool, 'mindra_create_note');
  assert.match(hit.args.content, /respirar/i);
});

test('inferQuickAction prioriza nota explícita sobre emoción', () => {
  const hit = inferQuickAction('anota en mindra: quedé contento con la conversación');
  assert.equal(hit.tool, 'mindra_create_note');
});

test('inferQuickAction registra emoción aunque diga en mindra', () => {
  assert.equal(inferQuickAction('apunta que estoy contento en mindra')?.tool, 'mindra_create_emotion');
});

test('inferQuickAction detecta estoy alegre', () => {
  assert.equal(inferQuickAction('estoy alegre')?.tool, 'mindra_create_emotion');
});

test('inferMixedQuickActions combina comida y emoción', () => {
  const mixed = inferMixedQuickActions('desayuné pan con queso y estoy triste');
  assert.ok(mixed);
  assert.equal(mixed[0].tool, 'igym_register_consumo');
  assert.equal(mixed[1].tool, 'mindra_create_emotion');
  assert.match(mixed[1].args.emotion || mixed[1].args.emotions?.[0]?.emotion || '', /triste/i);
});

test('inferMixedQuickActions combina comida y agua', () => {
  const mixed = inferMixedQuickActions('he desayunado tostadas y apunta un vaso de agua');
  assert.ok(mixed);
  assert.equal(mixed[0].tool, 'igym_register_consumo');
  assert.equal(mixed[1].tool, 'igym_register_water');
});

test('inferMixedQuickActions no duplica acción única', () => {
  assert.equal(inferMixedQuickActions('estoy triste'), null);
  assert.equal(inferMixedQuickActions('desayuné pan'), null);
});

test('inferQuickAction mete arroz en despensa', () => {
  const hit = inferQuickAction('añade arroz a la despensa');
  assert.equal(hit.tool, 'quefalta_add_to_pantry');
  assert.deepEqual(hit.args.items.map((i) => i.producto), ['arroz']);
});

test('inferQuickAction abre QueFalta sin confundir con falta', () => {
  const hit = inferQuickAction('abre QueFalta');
  assert.equal(hit.tool, 'open_app');
  assert.equal(hit.args.app, 'quefalta');
});

test('inferQuickAction abre Questly aunque diga questly', () => {
  const hit = inferQuickAction('abre Questly');
  assert.equal(hit.tool, 'open_app');
  assert.equal(hit.args.app, 'questly');
});

test('inferQuickAction añade hay que comprar a la lista', () => {
  const hit = inferQuickAction('hay que comprar arroz');
  assert.equal(hit.tool, 'quefalta_add_to_list');
  assert.deepEqual(hit.args.items.map((i) => i.producto), ['arroz']);
});

test('inferQuickAction quita de la lista y gasta despensa', () => {
  assert.equal(inferQuickAction('quita leche de la lista')?.tool, 'quefalta_remove_from_list');
  assert.equal(inferQuickAction('me tomé la leche de la despensa')?.tool, 'quefalta_register_consumption');
  assert.equal(inferQuickAction('guarda café en el inventario')?.tool, 'quefalta_add_to_pantry');
});

test('inferQuickAction detecta alivio y preocupación', () => {
  assert.equal(inferQuickAction('me siento aliviado')?.args?.emotion, 'alivio');
  assert.equal(inferQuickAction('estoy preocupado')?.args?.emotion, 'preocupación');
});
