import Groq from 'groq-sdk';
import { config } from '../config.js';

let client;

function getClient() {
  if (!config.groqApiKey) return null;
  if (!client) {
    client = new Groq({
      apiKey: config.groqApiKey,
      timeout: config.groqTimeoutMs,
      maxRetries: 0,
    });
  }
  return client;
}

/**
 * Interpreta una foto de comida. Devuelve { alimento, cantidad, unidad, tipo_comida } o null.
 */
export async function describeFoodImage(dataUrl) {
  const groq = getClient();
  if (!groq || !dataUrl) return null;
  const model = config.groqVisionModel;
  try {
    const completion = await groq.chat.completions.create({
      model,
      temperature: 0.2,
      max_tokens: 220,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Eres Gara. Identifica el alimento principal de la foto para registrarlo en iGym. Responde SOLO un JSON: {"alimento":"nombre en español","cantidad":numero,"unidad":"g"|"ud"|"ml"|"porcion","tipo_comida":"desayuno"|"comida"|"cena"|"snack"}. Si no ves comida, {"alimento":null}.',
            },
            { type: 'image_url', image_url: { url: dataUrl } },
          ],
        },
      ],
    });
    const raw = completion.choices[0]?.message?.content || '';
    const json = raw.match(/\{[\s\S]*\}/)?.[0];
    if (!json) return null;
    const parsed = JSON.parse(json);
    if (!parsed?.alimento) return null;
    const unidad = ['g', 'ud', 'ml', 'porcion'].includes(parsed.unidad) ? parsed.unidad : 'ud';
    const cantidad = Number(parsed.cantidad);
    return {
      alimento: String(parsed.alimento).slice(0, 80),
      cantidad: Number.isFinite(cantidad) && cantidad > 0 ? cantidad : 1,
      unidad,
      tipo_comida: ['desayuno', 'almuerzo', 'merienda', 'cena', 'pre_entreno', 'post_entreno', 'snack', 'comida'].includes(
        parsed.tipo_comida,
      )
        ? parsed.tipo_comida === 'comida'
          ? 'almuerzo'
          : parsed.tipo_comida
        : 'snack',
    };
  } catch {
    return null;
  }
}
