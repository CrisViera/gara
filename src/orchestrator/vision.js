import { config } from '../config.js';
import { getOptionalChatClient } from '../llm/client.js';

function normalizeMeal(tipo) {
  if (tipo === 'comida') return 'almuerzo';
  if (
    ['desayuno', 'almuerzo', 'merienda', 'cena', 'pre_entreno', 'post_entreno', 'snack'].includes(tipo)
  ) {
    return tipo;
  }
  return 'snack';
}

function normalizeItem(raw) {
  if (!raw?.alimento) return null;
  const unidad = ['g', 'ud', 'ml', 'porcion'].includes(raw.unidad) ? raw.unidad : 'ud';
  const cantidad = Number(raw.cantidad);
  return {
    alimento: String(raw.alimento).slice(0, 80),
    cantidad: Number.isFinite(cantidad) && cantidad > 0 ? cantidad : 1,
    unidad,
  };
}

/**
 * Interpreta una foto de comida. Devuelve todos los alimentos visibles.
 */
export async function describeFoodImage(dataUrl) {
  const client = getOptionalChatClient();
  if (!client || !dataUrl) return null;
  const model = config.llmVisionModel;
  try {
    const completion = await client.chat.completions.create({
      model,
      temperature: 0.2,
      max_tokens: 320,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Eres Gara. Identifica TODOS los alimentos y bebidas visibles para registrarlos en iGym. No inventes marcas ni variedades que no se vean (si ves queso, di queso, no majorero). Responde SOLO un JSON: {"items":[{"alimento":"nombre en español","cantidad":numero,"unidad":"g"|"ud"|"ml"|"porcion"}],"tipo_comida":"desayuno"|"comida"|"cena"|"snack"}. Si no ves comida, {"items":[]}.',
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
    const items = (Array.isArray(parsed.items) ? parsed.items : [parsed])
      .map(normalizeItem)
      .filter(Boolean)
      .slice(0, 12);
    if (!items.length) return null;
    const tipo_comida = normalizeMeal(parsed.tipo_comida);
    return {
      ...items[0],
      tipo_comida,
      items,
    };
  } catch {
    return null;
  }
}
