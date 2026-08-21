/**
 * Catálogo de tools Gara (OpenAI/Groq function-calling).
 */

/** @typedef {'auto' | 'confirm' | 'never'} AutonomyLevel */

/**
 * @typedef {object} ToolDef
 * @property {string} name
 * @property {string} app
 * @property {AutonomyLevel} autonomy
 * @property {string} description
 * @property {object} parameters
 */

/** @type {ToolDef[]} */
export const TOOLS = [
  {
    name: 'ask_clarification',
    app: 'gara',
    autonomy: 'auto',
    description:
      'Pregunta al usuario cuando falta un dato imprescindible o el mensaje podría mapear a varias apps. No preguntes lo obvio (si habla de series/reps/kilos, ya es entrenamiento iGym).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        question: { type: 'string', description: 'Pregunta breve en español' },
        options: {
          type: 'array',
          items: { type: 'string' },
          minItems: 2,
          maxItems: 5,
          description: 'Hasta 5 opciones concretas (apps o acciones), nombres legibles',
        },
      },
      required: ['question', 'options'],
    },
  },
  {
    name: 'open_app',
    app: 'gara',
    autonomy: 'auto',
    description:
      'Abre la web/PWA de una app del ecosistema. Úsalo cuando el usuario quiere VER, ABRIR o ir a una app (no cuando quiere registrar un dato). «quiero ver mis emociones» → mindra + screen emotions. «abre QueFalta» → quefalta. No lo uses para «hoy estoy triste» (eso es registrar en Mindra).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        app: {
          type: 'string',
          enum: ['mindra', 'igym', 'quefalta', 'musametrica', 'questly'],
          description: 'App a abrir. Emociones → mindra. Despensa/compra → quefalta. Gym → igym.',
        },
        screen: {
          type: ['string', 'null'],
          description:
            'Pantalla opcional: emotions, nutricion, entrenamiento, home. Si no aplica, home.',
        },
      },
      required: ['app'],
    },
  },
  {
    name: 'mindra_create_emotion',
    app: 'mindra',
    autonomy: 'auto',
    description:
      'Registra una emoción SOLO cuando el usuario AFIRMA cómo se siente ahora («estoy triste», «me siento ansioso»). NUNCA si PREGUNTA cómo se ha sentido, qué emociones tuvo hoy o pide un resumen: eso es mindra_list_emotions.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        emotion: {
          type: 'string',
          description: 'Nombre de la emoción en español (ej. tristeza, ansiedad, alegría)',
        },
        intensity: {
          type: 'integer',
          minimum: 1,
          maximum: 10,
          description: 'Intensidad 1-10. Si no la indica, usa 5.',
        },
        trigger: { type: ['string', 'null'], description: 'Qué lo disparó, si se menciona' },
        notes: {
          type: ['string', 'null'],
          description: 'Nota libre; puede incluir el mensaje original',
        },
      },
      required: ['emotion', 'intensity'],
    },
  },
  {
    name: 'mindra_list_emotions',
    app: 'mindra',
    autonomy: 'auto',
    description:
      'Consulta emociones YA registradas en Mindra (solo lectura). Úsalo para «cómo me he sentido hoy», «qué emociones tuve», «resumen de hoy/ayer/semana». No registra nada.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        period: {
          type: 'string',
          enum: ['today', 'yesterday', 'week'],
          description: 'today si dice hoy o no precisa; yesterday; week si habla de la semana.',
        },
      },
      required: [],
    },
  },
  {
    name: 'mindra_get_weekly_report',
    app: 'mindra',
    autonomy: 'auto',
    description: 'Informe semanal de Mindra (solo lectura). Para «cómo me he sentido hoy» usa mindra_list_emotions, no este.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'mindra_create_crisis_event',
    app: 'mindra',
    autonomy: 'never',
    description:
      'NO usar automáticamente. Registrar crisis emocional grave. Gara debe bloquear y derivar a la UI de Mindra.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        type: { type: 'string' },
        severity: { type: 'integer', minimum: 1, maximum: 10 },
        description: { type: 'string' },
      },
      required: ['type', 'severity', 'description'],
    },
  },
  {
    name: 'igym_get_nutricion_hoy',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Resumen nutricional del día (consumido vs objetivo). Solo lectura. «qué he comido hoy», «cómo voy de macros», «cuánta agua». NUNCA registres comida ni agua con esta tool.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'igym_register_water',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Registra consumo de agua en iGym. Solo si AFIRMA que bebió («he bebido un vaso»). Si PREGUNTA cuánta agua lleva, usa igym_get_nutricion_hoy.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ml: {
          type: 'integer',
          minimum: 50,
          maximum: 2000,
          description: 'Mililitros. Si dice un vaso, usa 250.',
        },
      },
      required: ['ml'],
    },
  },
  {
    name: 'igym_register_consumo',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Registra un alimento consumido. «he comido pollo». Si PREGUNTA qué ha comido hoy, usa igym_get_nutricion_hoy. Si llega de una foto, el sistema ya habrá pedido confirmación.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        alimento: { type: 'string', description: 'Nombre del alimento' },
        cantidad: { type: 'number', exclusiveMinimum: 0 },
        unidad: {
          type: 'string',
          enum: ['g', 'ml', 'ud', 'porcion'],
          description: 'Unidad de la cantidad',
        },
        tipo_comida: {
          type: 'string',
          enum: ['desayuno', 'almuerzo', 'merienda', 'cena', 'pre_entreno', 'post_entreno', 'snack'],
          description: 'Momento del día; por defecto snack',
        },
      },
      required: ['alimento', 'cantidad', 'unidad'],
    },
  },
  {
    name: 'igym_start_workout',
    app: 'igym',
    autonomy: 'confirm',
    description:
      'Inicia un entrenamiento vacío. Si el usuario ya da una serie (reps, kilos, ejercicio), usa igym_register_serie.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        rutina_id: {
          type: ['integer', 'null'],
          description: 'ID de rutina si se conoce; null para sesión genérica',
        },
        notas: { type: ['string', 'null'] },
      },
      required: [],
    },
  },
  {
    name: 'igym_register_serie',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Registra una serie de entrenamiento en iGym (ejercicio + repeticiones + peso). El usuario está entrenando aunque no lo diga. Si PREGUNTA qué entrenó o qué series hizo, usa igym_list_workout. Si no hay sesión en curso, el sistema preguntará antes de abrir una.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ejercicio: {
          type: 'string',
          description: 'Nombre del ejercicio tal como lo dijo (ej. press inclinado)',
        },
        repeticiones: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Repeticiones de esa serie',
        },
        peso_kg: {
          type: ['number', 'null'],
          description: 'Peso en kilos si lo menciona',
        },
        numero_serie: {
          type: ['integer', 'null'],
          minimum: 1,
          description: 'Número de serie si lo indica; si no, se calcula',
        },
        ejercicio_id: {
          type: ['integer', 'null'],
          description: 'ID de catálogo si ya se resolvió en un turno anterior',
        },
        start_if_needed: {
          type: 'boolean',
          description:
            'true solo si el usuario ya aceptó abrir un entrenamiento porque no había ninguno en curso',
        },
      },
      required: ['ejercicio', 'repeticiones'],
    },
  },
  {
    name: 'igym_list_workout',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Consulta entrenamientos y series YA registrados (solo lectura). «qué entrené hoy», «qué series hice». No registra nada.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        period: {
          type: 'string',
          enum: ['today'],
          description: 'Por ahora solo today.',
        },
      },
      required: [],
    },
  },
  {
    name: 'quefalta_add_to_list',
    app: 'quefalta',
    autonomy: 'auto',
    description:
      'Añade producto(s) a la lista de la compra. «falta leche». Si PREGUNTA qué hay en la lista o qué tiene que comprar, usa quefalta_query_shopping_list.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              producto: { type: 'string' },
              cantidad: { type: 'number', exclusiveMinimum: 0, default: 1 },
            },
            required: ['producto'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'quefalta_query_stock',
    app: 'quefalta',
    autonomy: 'auto',
    description:
      'Consulta stock: total, bajo, o de un producto. «qué hay en la despensa», «hay leche». No añade nada a la lista.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        mode: { type: 'string', enum: ['total', 'bajo', 'especifico'] },
        producto: {
          type: ['string', 'null'],
          description: 'Obligatorio si mode=especifico',
        },
      },
      required: ['mode'],
    },
  },
  {
    name: 'quefalta_query_shopping_list',
    app: 'quefalta',
    autonomy: 'auto',
    description:
      'Muestra la lista de la compra pendiente (solo lectura). «qué tengo que comprar», «qué falta» sin nombrar un producto. No añade ítems.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'quefalta_remove_from_list',
    app: 'quefalta',
    autonomy: 'auto',
    description:
      'Quita producto(s) de la lista de la compra porque ya los compró. «he comprado leche», «márcalo comprado». NO gasta stock de la despensa: eso es quefalta_register_consumption.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              producto: { type: 'string' },
            },
            required: ['producto'],
          },
        },
        producto: { type: 'string', description: 'Atajo si solo hay un producto' },
      },
      required: [],
    },
  },
  {
    name: 'quefalta_register_consumption',
    app: 'quefalta',
    autonomy: 'auto',
    description: 'Registra gasto/consumo de despensa (GASTO_DIRECTO). Ej: «me tomé una leche». No lo uses si ha COMPRADO un producto de la lista: usa quefalta_remove_from_list.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        producto: { type: 'string' },
        cantidad: { type: 'number', exclusiveMinimum: 0, default: 1 },
        motivo: {
          type: 'string',
          enum: ['consumido', 'caducado', 'pudrido_estropeado'],
          default: 'consumido',
        },
      },
      required: ['producto'],
    },
  },
  {
    name: 'quefalta_clear_shopping_list',
    app: 'quefalta',
    autonomy: 'confirm',
    description: 'Vacía toda la lista de la compra. Requiere confirmación.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        confirmed: {
          type: 'boolean',
          description: 'true solo si el usuario ya dijo que sí en este turno',
        },
      },
      required: ['confirmed'],
    },
  },
  {
    name: 'quefalta_clear_pantry',
    app: 'quefalta',
    autonomy: 'confirm',
    description: 'Pone a cero toda la despensa. Requiere confirmación explícita.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        confirmed: { type: 'boolean' },
      },
      required: ['confirmed'],
    },
  },

  // --- MusaMetrica ---
  {
    name: 'musametrica_list_recent_poems',
    app: 'musametrica',
    autonomy: 'auto',
    description:
      'Lista poemas recientes (solo lectura). «qué poemas tengo». No crea poemas.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
      },
      required: [],
    },
  },
  {
    name: 'musametrica_create_poem',
    app: 'musametrica',
    autonomy: 'confirm',
    description:
      'Crea un poema vacío. «escribe un soneto». Si PREGUNTA qué poemas hay, usa musametrica_list_recent_poems.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        category: {
          type: 'string',
          enum: ['romance', 'soneto', 'oda', 'elegia', 'libre'],
        },
        title: { type: 'string' },
        confirmed: { type: 'boolean' },
      },
      required: ['category', 'title', 'confirmed'],
    },
  },

  // --- Questly ---
  {
    name: 'questly_list_pending_tasks',
    app: 'questly',
    autonomy: 'auto',
    description:
      'Lista tareas pendientes (solo lectura). «qué tareas tengo». No las marca como hechas.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'questly_complete_task',
    app: 'questly',
    autonomy: 'confirm',
    description:
      'Marca una tarea como completada. Si PREGUNTA qué tareas hay, usa questly_list_pending_tasks.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        task_id: { type: 'integer', exclusiveMinimum: 0 },
        confirmed: { type: 'boolean' },
      },
      required: ['task_id', 'confirmed'],
    },
  },
];

export function toolsByName() {
  return new Map(TOOLS.map((t) => [t.name, t]));
}

export function toLlmTools(includeNever = false) {
  return TOOLS.filter((t) => includeNever || t.autonomy !== 'never').map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: `[${t.app}|${t.autonomy}] ${t.description}`,
      parameters: t.parameters,
    },
  }));
}
