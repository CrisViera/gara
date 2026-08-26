import test from 'node:test';
import assert from 'node:assert/strict';
import { userFacingReply } from '../src/orchestrator/index.js';

test('userFacingReply usa el mensaje de iGym sin coletilla fija', () => {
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
  assert.match(reply, /iGym/);
  assert.doesNotMatch(reply, /Seguimos con algo más/);
});

test('userFacingReply conserva saltos de línea del resumen', () => {
  const reply = userFacingReply({
    actions: [
      {
        status: 'executed',
        tool: 'igym_get_nutricion_hoy',
        result: {
          mensaje: '**Hoy en iGym vas así:**\n**2009** de 2828 kcal\n\n## Desayuno\n· **Bocadillo** · *912 kcal*',
        },
      },
    ],
  });
  assert.match(reply, /\*\*Hoy en iGym vas así:\*\*\n\*\*2009\*\*/);
  assert.match(reply, /## Desayuno\n· \*\*Bocadillo\*\*/);
});

test('userFacingReply pregunta con opciones si falta contexto', () => {
  const reply = userFacingReply({
    actions: [
      {
        status: 'needs_context',
        tool: 'igym_register_serie',
        result: {
          question: '¿Empiezo un entrenamiento libre y apunto esta serie?',
          options: ['Sí, empieza y apunta la serie', 'Ahora no, cancélalo'],
        },
      },
    ],
  });
  assert.match(reply, /entrenamiento libre/);
  assert.match(reply, /Sí, empieza/);
});
