import test from 'node:test';
import assert from 'node:assert/strict';
import { userFacingReply } from '../src/orchestrator/index.js';

test('userFacingReply usa el mensaje de iGym sin otra llamada al modelo', () => {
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
