import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVisuals,
  visualsFromMacros,
  visualsFromMarkdownTables,
  visualsFromMeals,
} from '../src/present/visuals.js';

test('visualsFromMacros genera barras de progreso', () => {
  const v = visualsFromMacros({ kcal: 2009, kcalObj: 2828, prot: 80, protObj: 126 });
  assert.equal(v.length, 1);
  assert.equal(v[0].kind, 'progress');
  assert.equal(v[0].items.length, 2);
});

test('visualsFromMeals genera barras por comida', () => {
  const v = visualsFromMeals([
    { label: 'Desayuno', items: [{ nombre: 'Bocadillo', calorias: 900 }] },
    { label: 'Cena', items: [{ nombre: 'Pechuga', calorias: 360 }] },
  ]);
  assert.equal(v[0].kind, 'bars');
  assert.equal(v[0].items.length, 2);
});

test('visualsFromMarkdownTables parsea balance nutricional', () => {
  const text = `**Balance del desayuno**
| Alimento | Calorías | Proteína | Carbohidratos | Grasas |
| --- | --- | --- | --- | --- |
| Ensalada de pasta | 210 kcal | 6 g | 30 g | 5 g |
| Café con leche | 70 kcal | 5 g | 9 g | 2 g |
| **Total** | **280 kcal** | **11 g** | **39 g** | **7 g** |`;
  const v = visualsFromMarkdownTables(text);
  assert.ok(v.some((x) => x.kind === 'bars'));
  assert.ok(v.some((x) => x.kind === 'donut'));
});

test('buildVisuals combina tools y texto del modelo', () => {
  const reply = `| Alimento | Calorías |
| --- | --- |
| Pan | 120 kcal |
| Queso | 90 kcal |`;
  const v = buildVisuals({
    actions: [
      {
        status: 'executed',
        result: {
          macros: { kcal: 280, kcalObj: 700 },
        },
      },
    ],
    reply,
  });
  assert.ok(v.some((x) => x.kind === 'progress'));
  assert.ok(v.some((x) => x.kind === 'bars'));
});
