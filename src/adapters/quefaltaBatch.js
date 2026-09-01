/**
 * Confirmación previa cuando hay varios productos en QueFalta.
 */

function quefaltaItems(args) {
  const rows = [
    ...(Array.isArray(args?.items) ? args.items : []),
    args?.producto ? { producto: args.producto, cantidad: args.cantidad } : null,
  ]
    .map((item) => ({
      producto: String(item?.producto || '').trim(),
      cantidad: Number(item?.cantidad) > 0 ? Number(item.cantidad) : 1,
    }))
    .filter((item) => item.producto);
  const seen = new Set();
  return rows.filter((item) => {
    const key = item.producto.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const LABELS = {
  quefalta_add_to_list: 'Añado esto a la lista de QueFalta',
  quefalta_add_to_pantry: 'Meto esto en la despensa de QueFalta',
  quefalta_register_purchase: 'Registro esta compra en QueFalta',
};

/**
 * @param {string} toolName
 * @param {object} args
 * @returns {object|null}
 */
export function maybeQuefaltaBatchConfirm(toolName, args = {}) {
  const items = quefaltaItems(args);
  if (items.length < 2 || args.quefalta_batch_confirmed) return null;
  const label = LABELS[toolName] || 'Confirmo estos productos en QueFalta';
  const preview = items.map((i) => (i.cantidad > 1 ? `${i.producto} ×${i.cantidad}` : i.producto));
  return {
    needs_context: true,
    reason: 'quefalta_batch_confirm',
    question: `¿${label}?`,
    options: ['Sí, confirmar todos', 'Cancelar'],
    draft: { ...args, items },
    _gara: {
      items: preview.map((producto) => ({ producto, nombre: producto })),
    },
  };
}
