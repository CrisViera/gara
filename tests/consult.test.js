import test from 'node:test';
import assert from 'node:assert/strict';
import { inferConsult } from '../src/intent/consult.js';
import { summarizeNutricion, summarizeWorkouts } from '../src/adapters/igymSummaries.js';
import { toolsByName } from '../src/contracts/tools.js';
import { buildSystemPrompt } from '../src/prompts/system.js';

test('tools incluyen quitar de la lista', () => {
  assert.ok(toolsByName().has('quefalta_remove_from_list'));
});

test('inferConsult lee en todas las apps y no escribe', () => {
  assert.equal(inferConsult('como me he sentido hoy')?.tool, 'mindra_list_emotions');
  assert.equal(inferConsult('qué he comido hoy')?.tool, 'igym_get_nutricion_hoy');
  assert.equal(inferConsult('cómo voy de macros')?.tool, 'igym_get_nutricion_hoy');
  assert.equal(inferConsult('qué entrené hoy')?.tool, 'igym_list_workout');
  assert.equal(inferConsult('qué hay en la despensa')?.tool, 'quefalta_query_stock');
  assert.equal(inferConsult('qué tengo que comprar')?.tool, 'quefalta_query_shopping_list');
  assert.equal(inferConsult('qué falta')?.tool, 'quefalta_query_shopping_list');
  assert.equal(inferConsult('qué poemas tengo')?.tool, 'musametrica_list_recent_poems');
  assert.equal(inferConsult('qué tareas hay')?.tool, 'questly_list_pending_tasks');
  assert.equal(inferConsult('qué puedo cocinar')?.tool, 'quefalta_query_menu');
  assert.equal(inferConsult('ideas para cenar')?.tool, 'quefalta_query_menu');
  assert.equal(inferConsult('dime qué falta')?.tool, 'quefalta_query_shopping_list');
  assert.equal(inferConsult('consulta la lista')?.tool, 'quefalta_query_shopping_list');
  assert.equal(inferConsult('qué queda en la nevera')?.tool, 'quefalta_query_stock');
  assert.equal(inferConsult('stock bajo')?.tool, 'quefalta_query_stock');
  assert.equal(inferConsult('qué ceno con lo que hay')?.tool, 'quefalta_kitchen_action');
  assert.equal(inferConsult('tareas pendientes en Questly')?.tool, 'questly_list_pending_tasks');
  assert.equal(inferConsult('cuánto costó la leche')?.tool, 'quefalta_query_price');
  assert.equal(inferConsult('hay que comprar arroz'), null);
  assert.equal(inferConsult('qué notas tengo')?.tool, 'mindra_list_notes');
  assert.equal(inferConsult('qué premios hay')?.tool, 'questly_list_rewards');
  assert.equal(inferConsult('qué sonetos tengo')?.args?.category, 'soneto');
  assert.equal(inferConsult('qué he nadado')?.tool, 'igym_list_swim');
  assert.equal(inferConsult('cuánto peso')?.tool, 'igym_get_metrics');
  assert.equal(inferConsult('qué hay que aprobar')?.tool, 'questly_list_reviews');
});

test('inferConsult no intercepta registros ni abrir app', () => {
  assert.equal(inferConsult('hoy estoy triste'), null);
  assert.equal(inferConsult('falta leche'), null);
  assert.equal(inferConsult('abre QueFalta'), null);
  assert.equal(inferConsult('quiero ver mis emociones'), null);
  assert.equal(inferConsult('registra 8 repeticiones de press inclinado con 30 kg'), null);
});

test('summarizeNutricion resume kcal y proteína', () => {
  const out = summarizeNutricion({
    data: {
      consumido_hoy: { calorias: 1200, proteinas_g: 80 },
      macros_objetivo: { calorias: 2200, proteinas_g: 140 },
      agua: { ml: 500, objetivo_ml: 2000 },
    },
  });
  assert.match(out.mensaje, /\*\*1200\*\* de 2200 kcal/);
  assert.match(out.mensaje, /iGym/);
  assert.match(out.mensaje, /\n/);
});

test('summarizeNutricion lista comidas por tipo', () => {
  const out = summarizeNutricion(
    {
      data: {
        consumido_hoy: { calorias: 2009, proteinas_g: 93.3, carbohidratos_g: 287.2 },
        macros_objetivo: { calorias: 2828, proteinas_g: 126 },
      },
    },
    {
      data: [
        { tipo_comida: 'desayuno', nombre: 'Bocadillo', gramos: 200, calorias: 912 },
        { tipo_comida: 'almuerzo', nombre: 'Macarrones con Tomate frito', calorias: 610 },
        { tipo_comida: 'cena', nombre: 'Pechuga empanada air fryer', calorias: 360 },
      ],
    },
  );
  assert.match(out.mensaje, /\*\*2009\*\* de 2828 kcal/);
  assert.match(out.mensaje, /## Desayuno\n· \*\*Bocadillo\*\*/);
  assert.match(out.mensaje, /## Almuerzo\n· \*\*Macarrones con Tomate frito\*\*/);
  assert.match(out.mensaje, /## Cena\n· \*\*Pechuga empanada/);
  assert.equal(out.meals.length, 3);
});

test('summarizeNutricion puede filtrar una comida', () => {
  const out = summarizeNutricion(
    { data: { consumido_hoy: { calorias: 500 } } },
    {
      data: [
        { tipo_comida: 'desayuno', nombre: 'Sándwich mixto', gramos: 180, calorias: 420 },
        { tipo_comida: 'desayuno', nombre: 'Café con Leche Galao', gramos: 200, calorias: 80 },
        { tipo_comida: 'cena', nombre: 'Ensalada', calorias: 200 },
      ],
    },
    { focusTipo: 'desayuno' },
  );
  assert.match(out.mensaje, /## En iGym, desayuno/);
  assert.match(out.mensaje, /· \*\*Sándwich mixto\*\* · 180 g · \*420 kcal\*/);
  assert.match(out.mensaje, /· \*\*Café con Leche Galao\*\*/);
  assert.doesNotMatch(out.mensaje, /Ensalada/);
  assert.equal(out.meals.length, 1);
});

test('inferConsult entiende qué desayuné', () => {
  assert.equal(inferConsult('qué desayuné')?.tool, 'igym_get_nutricion_hoy');
  assert.equal(inferConsult('qué desayuné')?.args?.tipo_comida, 'desayuno');
  assert.equal(inferConsult('qué cené')?.args?.tipo_comida, 'cena');
});

test('summarizeWorkouts lista series de hoy', () => {
  const out = summarizeWorkouts({
    data: [
      {
        inicio: '2026-08-21T10:00:00Z',
        series: [
          {
            numero_serie: 1,
            repeticiones_realizadas: 8,
            peso_usado: 30,
            ejercicio: { nombre: 'Press banca inclinado' },
          },
        ],
      },
    ],
  });
  assert.match(out.mensaje, /Press banca inclinado/);
  assert.match(out.mensaje, /8 reps/);
  assert.match(out.mensaje, /Hoy en iGym/);
});

test('el prompt enseña consultar vs registrar en todas las apps', () => {
  const prompt = buildSystemPrompt({ dryRun: true });
  assert.match(prompt, /PREGUNTA/);
  assert.match(prompt, /igym_list_workout/);
  assert.match(prompt, /quefalta_query_stock/);
  assert.match(prompt, /questly_list_pending_tasks/);
  assert.match(prompt, /ítem por línea/);
});
