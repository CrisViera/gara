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
    name: 'request_location',
    app: 'gara',
    autonomy: 'auto',
    description:
      'Pide permiso de ubicación del dispositivo. Úsalo si pregunta dónde está, el tiempo, sitios cerca, o si la zona ayudaría Y en el contexto AÚN NO hay ubicación. Si ya aparece una zona o el tiempo en el sistema, no lo uses.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        reason: {
          type: ['string', 'null'],
          description: 'Por qué la pides, en una frase (tiempo, sitios cerca, dónde está).',
        },
      },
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
          enum: ['mindra', 'igym', 'quefalta', 'musametrica', 'questly', 'mediatools', 'fck', 'easyout', 'carmen'],
          description:
            'App a abrir. Emociones → mindra. Despensa → quefalta. Gym → igym. Estudio/exámenes UNED → fck. Dinero/gastos → easyout. Archivos del PC Windows → carmen.',
        },
        screen: {
          type: ['string', 'null'],
          description:
            'Pantalla opcional. Mindra: emotions, notes… iGym: nutricion, entrenamiento. FCK: home/subjects. Easyout: home. Carmen: home. Default home.',
        },
        subject_id: {
          type: ['string', 'null'],
          description: 'Solo FCK: id de asignatura para abrir esa carpeta.',
        },
        exam_id: {
          type: ['string', 'null'],
          description: 'Solo FCK: id de examen (con subject_id) para abrir el examen.',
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
      'Registra una o varias emociones SOLO cuando el usuario AFIRMA cómo se siente ahora («estoy triste», «triste y ansioso»). Obligatorios: emoción + intensidad 1-10. Trigger y notes opcionales: no inventes. Si falta intensidad, omítela para que Gara pregunte. NUNCA si PREGUNTA cómo se ha sentido: eso es mindra_list_emotions.',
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
          description:
            'Intensidad 1-10. Si el usuario NO la indica, NO inventes un 5: omite el campo para que Gara pregunte.',
        },
        trigger: { type: ['string', 'null'], description: 'Qué lo disparó, si se menciona' },
        notes: {
          type: ['string', 'null'],
          description: 'Nota libre; puede incluir el mensaje original',
        },
        emotions: {
          type: 'array',
          minItems: 1,
          maxItems: 6,
          description: 'Varias emociones a la vez («triste y ansioso»)',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              emotion: { type: 'string' },
              intensity: { type: 'integer', minimum: 1, maximum: 10 },
              trigger: { type: ['string', 'null'] },
              notes: { type: ['string', 'null'] },
            },
            required: ['emotion'],
          },
        },
      },
      required: [],
    },
  },
  {
    name: 'mindra_list_emotions',
    app: 'mindra',
    autonomy: 'auto',
    description:
      'Consulta emociones YA registradas en Mindra (solo lectura). Úsalo para «cómo me he sentido hoy», «qué emociones tuve», «resumen de hoy/ayer/semana». No registra nada. No borra.',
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
    name: 'mindra_delete_emotions',
    app: 'mindra',
    autonomy: 'auto',
    description:
      'BORRA emociones en Mindra de verdad (DELETE por id). «elimina las emociones de hoy», «borra todo lo de hoy» (emociones), «limpia Mindra de hoy». period: today|yesterday|week|all. Para all pide confirmación. NUNCA digas que borraste si no usas esta tool.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        period: {
          type: 'string',
          enum: ['today', 'yesterday', 'week', 'all'],
          description: 'today por defecto. all = historial completo (requiere confirmed).',
        },
        confirmed: {
          type: 'boolean',
          description: 'Obligatorio true solo si period=all.',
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
    name: 'mindra_list_notes',
    app: 'mindra',
    autonomy: 'auto',
    description:
      'Lista notas de Mindra (solo lectura). «qué notas tengo», «mis notas de Mindra». No crea notas ni registra emociones.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'mindra_create_note',
    app: 'mindra',
    autonomy: 'auto',
    description:
      'Crea una nota en Mindra. Obligatorios: title + content. Tag opcional. Si falta alguno, omítelo para que Gara pregunte. No es una emoción: si dice cómo se siente, usa mindra_create_emotion.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        title: { type: 'string', description: 'Título breve' },
        content: { type: 'string', description: 'Texto de la nota' },
        tag: { type: ['string', 'null'] },
      },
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
    name: 'igym_register_creatine',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Registra creatina en iGym. «he tomado creatina». Si no dice gramos, usa 5. No lo uses para comida ni agua.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        gramos: {
          type: 'number',
          minimum: 0.5,
          maximum: 20,
          description: 'Gramos. Por defecto 5.',
        },
      },
      required: [],
    },
  },
  {
    name: 'igym_register_consumo',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Registra comida en iGym. Si hay VARIOS alimentos o una bebida, usa items (todos). Un bocadillo/sándwich se descompone: pan + cada ingrediente + bebida. No sustituyas el alimento por una variedad o marca no dicha (queso tierno ≠ queso majorero). Si PREGUNTA qué ha comido hoy, usa igym_get_nutricion_hoy.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 12,
          description: 'Todos los alimentos y bebidas a registrar',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              alimento: {
                type: 'string',
                description: 'Nombre tal como lo dijo el usuario, sin cambiar la variedad',
              },
              cantidad: { type: 'number', exclusiveMinimum: 0 },
              unidad: { type: 'string', enum: ['g', 'ml', 'ud', 'porcion'] },
            },
            required: ['alimento', 'cantidad', 'unidad'],
          },
        },
        alimento: {
          type: 'string',
          description: 'Un solo alimento (mejor usa items si hay más de uno)',
        },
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
      required: [],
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
    name: 'igym_create_workout_plan',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Pide a iGym que GENERE con IA una tabla/rutina y la guarde (y abra el entrenamiento de hoy si no hay uno en curso). «hazme una tabla de espalda y tríceps para hoy», «rutina de pecho». No lo uses para apuntar series ya hechas (igym_register_serie) ni para preguntar qué entrenó (igym_list_workout).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        descripcion: {
          type: 'string',
          description: 'Pedido en español, con grupos musculares y si es para hoy',
        },
        nombre: {
          type: ['string', 'null'],
          description: 'Nombre de la tabla si el usuario lo dice',
        },
      },
      required: ['descripcion'],
    },
  },
  {
    name: 'igym_register_serie',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Registra una o varias series en iGym (ejercicio + repeticiones + peso). Si hay varios ejercicios o «3 series», usa series. El nombre del ejercicio tal como lo dijo (press inclinado ≠ press banca). Si PREGUNTA qué entrenó, usa igym_list_workout.',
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
        series: {
          type: 'array',
          minItems: 1,
          maxItems: 8,
          description: 'Varias series o repeticiones del mismo ejercicio',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              ejercicio: { type: 'string' },
              repeticiones: { type: 'integer', minimum: 1, maximum: 100 },
              peso_kg: { type: ['number', 'null'] },
              numero_serie: { type: ['integer', 'null'] },
            },
            required: ['ejercicio', 'repeticiones'],
          },
        },
      },
      required: [],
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
    name: 'igym_register_swim',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Registra una sesión de natación YA hecha. «he nadado 1000 m de crol». Distancia en metros. No es comida ni series de gym.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        distancia_m: { type: 'integer', minimum: 25, maximum: 20000 },
        estilo: {
          type: 'string',
          enum: ['crol', 'espalda', 'braza', 'mariposa', 'combinado', 'libre'],
        },
        notas: { type: ['string', 'null'] },
      },
      required: ['distancia_m'],
    },
  },
  {
    name: 'igym_list_swim',
    app: 'igym',
    autonomy: 'auto',
    description: 'Lista sesiones de natación (solo lectura). «qué he nadado».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'igym_register_distance',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Registra running, bici, caminata o remo ya hecho. «he corrido 5 km», «he hecho 20 km en bici».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        deporte: { type: 'string', enum: ['running', 'ciclismo', 'caminata', 'remo'] },
        distancia_m: { type: 'integer', minimum: 100, maximum: 200000 },
        notas: { type: ['string', 'null'] },
      },
      required: ['deporte', 'distancia_m'],
    },
  },
  {
    name: 'igym_register_metrics',
    app: 'igym',
    autonomy: 'auto',
    description: 'Apunta peso u otras medidas corporales. «peso 74 kg». Si PREGUNTA el peso, usa igym_get_metrics.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        peso: { type: ['number', 'null'] },
        altura: { type: ['number', 'null'] },
        grasa_corporal: { type: ['number', 'null'] },
        musculo: { type: ['number', 'null'] },
        cintura_cm: { type: ['number', 'null'] },
      },
      required: [],
    },
  },
  {
    name: 'igym_get_metrics',
    app: 'igym',
    autonomy: 'auto',
    description: 'Última métrica corporal (solo lectura). «cuánto peso», «mi última talla».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'igym_list_challenges',
    app: 'igym',
    autonomy: 'auto',
    description: 'Lista retos de iGym (solo lectura). «qué retos tengo».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'igym_accept_challenge',
    app: 'igym',
    autonomy: 'auto',
    description: 'Acepta un reto por título. «acepto el reto de press».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string' },
      },
      required: ['query'],
    },
  },
  {
    name: 'igym_get_wearables',
    app: 'igym',
    autonomy: 'auto',
    description: 'Resumen de wearables (pasos, sueño). Solo lectura. No conecta dispositivos.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'igym_finish_workout',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Cierra el entrenamiento en curso en iGym. «he terminado de entrenar», «cierra el entrenamiento». No lo uses para consultar series (igym_list_workout).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'quefalta_add_to_list',
    app: 'quefalta',
    autonomy: 'auto',
    description:
      'Añade TODOS los productos nombrados a la lista. «falta leche y pan». No sustituyas por una marca (leche ≠ leche de almendras). Si PREGUNTA qué hay en la lista, usa quefalta_query_shopping_list.',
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
    name: 'quefalta_add_to_pantry',
    app: 'quefalta',
    autonomy: 'auto',
    description:
      'Mete productos en la DESPENSA (inventario), no en la lista. «añade leche a la despensa», «mete pan en la nevera». «añade X» sin decir lista → despensa. Si es para comprar, usa quefalta_add_to_list.',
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
    name: 'quefalta_register_purchase',
    app: 'quefalta',
    autonomy: 'auto',
    description:
      'El usuario YA compró productos: súmalos a la despensa Y quítalos de la lista. «he comprado leche y pan». No es un gasto (eso es quefalta_register_consumption).',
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
      'Consulta stock: total, bajo, o de producto(s). «qué hay en la despensa», «hay leche y pan». Si nombra varios, consúltalos todos.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        mode: { type: 'string', enum: ['total', 'bajo', 'especifico'] },
        producto: {
          type: ['string', 'null'],
          description: 'Obligatorio si mode=especifico y no hay items',
        },
        items: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: { producto: { type: 'string' } },
            required: ['producto'],
          },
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
      'Quita TODOS los productos nombrados de la lista porque ya los compró. «he comprado leche y pan». NO gasta stock: eso es quefalta_register_consumption.',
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
    description:       'Registra gasto de despensa. Si nombra varios, usa items. «me tomé la leche y los huevos». No lo uses si ha COMPRADO algo de la lista: usa quefalta_remove_from_list.',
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
        producto: { type: 'string' },
        cantidad: { type: 'number', exclusiveMinimum: 0, default: 1 },
        motivo: {
          type: 'string',
          enum: ['consumido', 'caducado', 'pudrido_estropeado'],
          default: 'consumido',
        },
      },
      required: [],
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
  {
    name: 'quefalta_query_menu',
    app: 'quefalta',
    autonomy: 'auto',
    description:
      'Sugiere qué cocinar con lo que hay en la despensa. «qué puedo cocinar», «ideas para cenar». Solo lectura.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'quefalta_query_price',
    app: 'quefalta',
    autonomy: 'auto',
    description:
      'Consulta el último precio de UN producto. «cuánto costó la leche». No registra compras.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        producto: { type: 'string' },
      },
      required: ['producto'],
    },
  },

  // --- MusaMetrica ---
  {
    name: 'musametrica_list_recent_poems',
    app: 'musametrica',
    autonomy: 'auto',
    description:
      'Lista poemas (solo lectura). «qué poemas tengo», «qué sonetos tengo». Si nombra categoría (soneto, romance, oda, elegia, libre), filtra. No crea poemas.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
        category: {
          type: ['string', 'null'],
          enum: ['romance', 'soneto', 'oda', 'elegia', 'libre'],
        },
      },
      required: [],
    },
  },
  {
    name: 'musametrica_get_poem',
    app: 'musametrica',
    autonomy: 'auto',
    description:
      'Lee el contenido de un poema por título. «lee el soneto de primavera», «enséñame el poema X». No crea ni reescribe.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string', description: 'Título o fragmento' },
        category: {
          type: ['string', 'null'],
          enum: ['romance', 'soneto', 'oda', 'elegia', 'libre'],
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'musametrica_create_poem',
    app: 'musametrica',
    autonomy: 'confirm',
    description:
      'Crea un poema en MusaMetrica y ESCRIBE el texto (no lo dejes vacío). «escribe un soneto sobre el mar». Si el usuario dicta versos, úsalos en content. Si PREGUNTA qué poemas hay, lista; si pide leer uno, musametrica_get_poem.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        category: {
          type: 'string',
          enum: ['romance', 'soneto', 'oda', 'elegia', 'libre'],
        },
        title: { type: 'string' },
        topic: { type: 'string', description: 'Tema si no dicta el poema' },
        content: { type: 'string', description: 'Versos si el usuario los dicta' },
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
    autonomy: 'auto',
    description:
      'Marca como hechas las tareas de Questly que el usuario AFIRMA haber hecho. Empareja por título («la del cole», «deberes»). Si nombra varias, márcatelas todas. No inventes un id. Si PREGUNTA qué hay, usa questly_list_pending_tasks.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        queries: {
          type: 'array',
          minItems: 1,
          items: { type: 'string' },
          description: 'Textos con los que buscar el título (cole, compra, deberes, todas)',
        },
        items: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              query: { type: 'string' },
              title: { type: 'string' },
              task_id: { type: ['integer', 'null'] },
            },
            required: [],
          },
        },
        query: { type: 'string', description: 'Un solo título o fragmento' },
        title: { type: 'string' },
        task_id: { type: ['integer', 'null'] },
      },
      required: [],
    },
  },
  {
    name: 'questly_list_rewards',
    app: 'questly',
    autonomy: 'auto',
    description:
      'Lista recompensas y puntos del hijo (solo lectura). «qué premios hay», «cuántos puntos tengo». No canjea.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'questly_redeem_reward',
    app: 'questly',
    autonomy: 'confirm',
    description:
      'Canjea una recompensa de Questly por nombre. «quiero canjear el rato de tablet». Requiere confirmación. Si PREGUNTA qué premios hay, usa questly_list_rewards.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string', description: 'Nombre o fragmento del premio' },
        confirmed: { type: 'boolean' },
      },
      required: ['query', 'confirmed'],
    },
  },
  {
    name: 'questly_list_history',
    app: 'questly',
    autonomy: 'auto',
    description:
      'Historial de tareas hechas en Questly (solo lectura). «qué tareas he hecho», «historial de Questly».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'questly_create_task',
    app: 'questly',
    autonomy: 'confirm',
    description:
      'Crea una tarea (cuenta PADRE). «ponle a Lucas recoger la habitación». Si hay varios hijos y no nombra a quién, pregunta. Cuenta hijo: no uses esta tool.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        title: { type: 'string' },
        child: { type: 'string', description: 'Nombre del hijo' },
        points: { type: 'integer', minimum: 1, maximum: 1000 },
        due_date: { type: 'string', description: 'YYYY-MM-DD; hoy si no se dice' },
        description: { type: ['string', 'null'] },
        confirmed: { type: 'boolean' },
      },
      required: ['title', 'confirmed'],
    },
  },
  {
    name: 'questly_list_reviews',
    app: 'questly',
    autonomy: 'auto',
    description:
      'Lista revisiones pendientes del padre: tareas hechas y canjes. «qué hay que aprobar». Cuenta hijo: no aplica.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'questly_review_item',
    app: 'questly',
    autonomy: 'confirm',
    description:
      'Aprueba o rechaza una revisión por nombre. «aprueba los deberes», «rechaza el canje de tablet».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string' },
        decision: { type: 'string', enum: ['approved', 'rejected'] },
        confirmed: { type: 'boolean' },
      },
      required: ['query', 'decision', 'confirmed'],
    },
  },
  {
    name: 'gara_set_reminder',
    app: 'gara',
    autonomy: 'auto',
    description:
      'Crea un aviso o recordatorio en Gara (no en las otras apps). «recuérdame creatina a las 10», «avísame en 20 minutos». No lo uses para hábitos (desayuno habitual); eso es memoria.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        text: { type: 'string', description: 'Qué hay que recordar, breve' },
        hour: { type: ['number', 'null'], description: 'Hora 0-23 si es a una hora' },
        minute: { type: ['number', 'null'], description: 'Minutos 0-59' },
        in_minutes: { type: ['number', 'null'], description: 'Dentro de N minutos (aviso único)' },
        once: { type: 'boolean', description: 'true si solo una vez' },
      },
      required: ['text'],
    },
  },
  {
    name: 'device_create_reminder',
    app: 'iphone',
    autonomy: 'confirm',
    description:
      'Crea un recordatorio EN EL IPHONE (app Recordatorios) vía el atajo Gara Bridge. Úsalo SOLO si el usuario dice explícitamente «en mi iPhone», «en el móvil», «recordatorio del iPhone» o equivalente. NUNCA lo uses para avisos internos de Gara: eso es gara_set_reminder. No declares que ya está creado hasta que el atajo confirme.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        text: { type: 'string', description: 'Qué recordar' },
        hour: { type: ['number', 'null'] },
        minute: { type: ['number', 'null'] },
        in_minutes: { type: ['number', 'null'] },
        due_at: { type: ['string', 'null'], description: 'Fecha ISO si se conoce' },
        notes: { type: ['string', 'null'] },
        confirmed: { type: 'boolean' },
      },
      required: ['text'],
    },
  },
  {
    name: 'device_create_alarm',
    app: 'iphone',
    autonomy: 'confirm',
    description:
      'Crea una alarma EN EL IPHONE (Reloj) vía Gara Bridge. Solo si dice «alarma del teléfono», «alarma en el iPhone» o equivalente. No es un aviso interno de Gara.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        hour: { type: ['number', 'null'] },
        minute: { type: ['number', 'null'] },
        label: { type: ['string', 'null'] },
        confirmed: { type: 'boolean' },
      },
      required: [],
    },
  },
  {
    name: 'device_start_timer',
    app: 'iphone',
    autonomy: 'confirm',
    description:
      'Arranca un temporizador EN EL IPHONE vía Gara Bridge. Solo si pide el temporizador del móvil/iPhone.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        minutes: { type: ['number', 'null'] },
        seconds: { type: ['number', 'null'] },
        label: { type: ['string', 'null'] },
        confirmed: { type: 'boolean' },
      },
      required: [],
    },
  },
  {
    name: 'device_create_calendar_event',
    app: 'iphone',
    autonomy: 'confirm',
    description:
      'Crea un evento en el calendario DEL IPHONE vía Gara Bridge. Solo si pide el calendario del iPhone/móvil.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        title: { type: ['string', 'null'] },
        hour: { type: ['number', 'null'] },
        minute: { type: ['number', 'null'] },
        start_at: { type: ['string', 'null'] },
        duration_minutes: { type: ['number', 'null'] },
        notes: { type: ['string', 'null'] },
        confirmed: { type: 'boolean' },
      },
      required: [],
    },
  },
  {
    name: 'device_show_notification',
    app: 'iphone',
    autonomy: 'confirm',
    description:
      'Muestra una notificación EN EL IPHONE vía Gara Bridge. Solo si pide una notificación del iPhone/móvil.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        title: { type: ['string', 'null'] },
        body: { type: ['string', 'null'] },
        confirmed: { type: 'boolean' },
      },
      required: [],
    },
  },
  {
    name: 'device_get_battery',
    app: 'iphone',
    autonomy: 'auto',
    description:
      'Pide al iPhone la batería vía Gara Bridge. Solo si pregunta por la batería del iPhone/móvil. El resultado llega cuando el atajo responde.',
    parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'device_status',
    app: 'iphone',
    autonomy: 'auto',
    description:
      'Dice si hay un iPhone vinculado al Bridge y cuándo se vio por última vez. «está vinculado mi iPhone».',
    parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'device_list_commands',
    app: 'iphone',
    autonomy: 'auto',
    description:
      'Lista órdenes recientes del iPhone y si se ejecutaron, fallaron o caducaron. «¿se creó el recordatorio del iPhone?».',
    parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'gara_list_reminders',
    app: 'gara',
    autonomy: 'auto',
    description: 'Lista los avisos pendientes. «qué recordatorios tengo».',
    parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'gara_cancel_reminder',
    app: 'gara',
    autonomy: 'auto',
    description: 'Cancela un aviso por texto. «cancela el recordatorio de creatina».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    name: 'igym_adjust_workout',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Edita la tabla de hoy en iGym: quitar/sustituir/añadir ejercicio, 3x8, deload, 25 min, casa/hotel, favorito, repetir ayer, abrir día del plan. No para apuntar series ya hechas.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['remove', 'replace', 'add', 'set_volume', 'deload', 'time_limit', 'equipment', 'favorite', 'repeat_yesterday', 'from_plan', 'explain'],
        },
        ejercicio: { type: ['string', 'null'] },
        reemplazo: { type: ['string', 'null'] },
        series: { type: ['number', 'null'] },
        repeticiones: { type: ['number', 'null'] },
        minutos: { type: ['number', 'null'] },
        material: { type: ['string', 'null'] },
        descripcion: { type: ['string', 'null'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'igym_manage_plan',
    app: 'igym',
    autonomy: 'confirm',
    description:
      'Plan semanal de iGym: PPL, comidas de la semana, activar, duplicar, día de descanso, pasar lista de compra a QueFalta.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['week_split', 'generate_meals', 'activate', 'duplicate', 'rest_day', 'shopping_from_plan'],
        },
        nombre: { type: ['string', 'null'] },
        descripcion: { type: ['string', 'null'] },
        dias: { type: ['number', 'null'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'igym_create_cardio_session',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Deja lista una sesión de natación, running, bici, yoga o pádel en iGym. «sesión de 1500 m de crol», «8x50», «running 8 km», «30 min de yoga». No para «he nadado» (eso es igym_register_swim).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        deporte: { type: 'string' },
        descripcion: { type: ['string', 'null'] },
        distancia_m: { type: ['number', 'null'] },
        minutos: { type: ['number', 'null'] },
        estilo: { type: ['string', 'null'] },
        repeticiones: { type: ['number', 'null'] },
        intervalo_m: { type: ['number', 'null'] },
        nombre: { type: ['string', 'null'] },
      },
      required: ['deporte'],
    },
  },
  {
    name: 'igym_nutrition_action',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Nutrición con IA: snack por proteína que falta, cena con kcal restantes, receta, comer fuera estimado, desayuno de siempre, borrar último consumo.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['snack_gap', 'dinner_budget', 'generate_recipe', 'affinity', 'eating_out', 'usual_breakfast', 'delete_last', 'toggle_plan_meals', 'replicate_meals'],
        },
        descripcion: { type: ['string', 'null'] },
        tipo_comida: { type: ['string', 'null'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'igym_progress_action',
    app: 'igym',
    autonomy: 'auto',
    description:
      'Progreso iGym: informe semanal, ranks, sync wearables, aceptar reto, cerrar con resumen IA, ánimo, limpiar vacíos, copiar amigo.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['weekly_report', 'ranks', 'wearables_sync', 'challenge', 'finish_summary', 'cheer', 'clean_empty', 'copy_friend'],
        },
        query: { type: ['string', 'null'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'quefalta_kitchen_action',
    app: 'quefalta',
    autonomy: 'auto',
    description:
      'Cocina y casa: menú con despensa, qué falta para una receta, ticket por voz, caducidad, umbral, lista de siempre, leer lista en el súper, tachar, tirar, barbacoa.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['cook_and_list', 'recipe_gaps', 'ticket', 'expiry', 'threshold', 'usual_list', 'read_list', 'check_off', 'thrown', 'bbq', 'set_qty'],
        },
        descripcion: { type: ['string', 'null'] },
        producto: { type: ['string', 'null'] },
        fecha: { type: ['string', 'null'] },
        cantidad: { type: ['number', 'null'] },
        supermercado: { type: ['string', 'null'] },
        receta: { type: ['string', 'null'] },
        texto: { type: ['string', 'null'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'mindra_thought_record',
    app: 'mindra',
    autonomy: 'auto',
    description:
      'Registro de pensamiento (CBT) en Mindra. Obligatorios: situation, automatic_thought, emotion, intensity (0-10). No inventes emoción «malestar» ni intensidad 6. Evidencia/alternativa opcionales.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        automatic_thought: { type: ['string', 'null'] },
        descripcion: { type: ['string', 'null'] },
        situation: { type: ['string', 'null'] },
        emotion: { type: ['string', 'null'] },
        intensity: { type: ['number', 'null'] },
        evidence_for: { type: ['string', 'null'] },
        evidence_against: { type: ['string', 'null'] },
        alternative_thought: { type: ['string', 'null'] },
        outcome: { type: ['string', 'null'] },
      },
      required: [],
    },
  },
  {
    name: 'mindra_couple_task',
    app: 'mindra',
    autonomy: 'auto',
    description:
      'Diario de pareja en Mindra. Create: solo title obligatorio; gestos, necesidades y escalas 0-10 opcionales. No inventes campos opcionales.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: { type: 'string', enum: ['create', 'list'] },
        title: { type: ['string', 'null'] },
        descripcion: { type: ['string', 'null'] },
        what_i_did_for_partner: { type: ['string', 'null'] },
        what_partner_did_for_me: { type: ['string', 'null'] },
        what_i_need: { type: ['string', 'null'] },
        my_emotions_after: { type: ['string', 'null'] },
        partner_emotions_perceived: { type: ['string', 'null'] },
        connection_level: { type: ['number', 'null'] },
        satisfaction_level: { type: ['number', 'null'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'mindra_couple_plan',
    app: 'mindra',
    autonomy: 'auto',
    description:
      'Planes de pareja en Mindra. Create: title (+ behavior) obligatorios. Intention/need/ritual con defaults Mindra si faltan. No inventes consentimiento ni intimidad aquí.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: { type: 'string', enum: ['create', 'list', 'complete', 'review', 'postpone', 'update', 'delete'] },
        plan_id: { type: ['number', 'null'] },
        title: { type: ['string', 'null'] },
        descripcion: { type: ['string', 'null'] },
        behavior: { type: ['string', 'null'] },
        intention: {
          type: ['string', 'null'],
          description: 'repair|connect|decide|play|share_load|celebrate|other',
        },
        need_covered: {
          type: ['string', 'null'],
          description: 'security|closeness|appreciation|autonomy|fun|practical_support|other',
        },
        success_criteria: { type: ['string', 'null'] },
        risks: { type: ['string', 'null'] },
        plan_b: { type: ['string', 'null'] },
        proposed_by: { type: ['string', 'null'] },
        ritual_type: { type: ['string', 'null'] },
        scheduled_for: { type: ['string', 'null'] },
        status: { type: ['string', 'null'] },
        commitment_level: { type: ['number', 'null'] },
        review_helped: { type: ['boolean', 'null'] },
        review_notes: { type: ['string', 'null'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'mindra_intimacy',
    app: 'mindra',
    autonomy: 'auto',
    description:
      'Intimidad en Mindra. Create: intimacy_type + consent obligatorios. NUNCA asumas consent=yes. Escalas (presencia/satisfacción) opcionales.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: { type: 'string', enum: ['create', 'list', 'update', 'delete'] },
        entry_id: { type: ['number', 'null'] },
        descripcion: { type: ['string', 'null'] },
        intimacy_type: {
          type: ['string', 'null'],
          description: 'emotional|physical|sexual|mixed',
        },
        initiative: { type: ['string', 'null'] },
        consent: {
          type: ['string', 'null'],
          description: 'yes|ambiguous|none|pressured',
        },
        limits_respected: { type: ['string', 'null'] },
        desire_self: { type: ['number', 'null'] },
        desire_partner_perceived: { type: ['number', 'null'] },
        presence: { type: ['number', 'null'] },
        satisfaction: { type: ['number', 'null'] },
        what_helped: { type: ['string', 'null'] },
        what_hindered: { type: ['string', 'null'] },
        aftercare_note: { type: ['string', 'null'] },
        emotion_after: { type: ['string', 'null'] },
        notes: { type: ['string', 'null'] },
        is_private: { type: ['boolean', 'null'] },
        occurred_at: { type: ['string', 'null'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'questly_parent_plan',
    app: 'questly',
    autonomy: 'auto',
    description:
      'Lote de padre en Questly: semana de tareas, premio, aprobar todo, rechazar canje, tarea repetible.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['week_batch', 'create_reward', 'approve_all', 'reject_redeem', 'recurring', 'pause_school'],
        },
        descripcion: { type: ['string', 'null'] },
        child: { type: ['string', 'null'] },
        title: { type: ['string', 'null'] },
        points: { type: ['number', 'null'] },
        query: { type: ['string', 'null'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'musametrica_revise_poem',
    app: 'musametrica',
    autonomy: 'confirm',
    description: 'Continúa, corrige métrica o pasa a soneto un poema en MusaMetrica.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: { type: 'string', enum: ['continue', 'fix_meter', 'to_form'] },
        query: { type: ['string', 'null'] },
        titulo: { type: ['string', 'null'] },
        descripcion: { type: ['string', 'null'] },
        texto: { type: ['string', 'null'] },
        categoria: { type: ['string', 'null'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'mediatools_get_capabilities',
    app: 'mediatools',
    autonomy: 'auto',
    description:
      'Consulta qué conversiones admite Media Tools (audio, vídeo, imagen, Word↔PDF). «qué formatos puedes convertir».',
    parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'mediatools_convert_youtube',
    app: 'mediatools',
    autonomy: 'auto',
    description:
      'Extrae audio de un enlace de YouTube a MP3 u otro formato (mp3, m4a, flac…). El usuario debe pegar la URL.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        url: { type: 'string', description: 'URL completa de YouTube' },
        format: {
          type: ['string', 'null'],
          description: 'Salida: mp3, m4a, aac, ogg, opus, flac, wav. Por defecto mp3.',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'mediatools_convert_file',
    app: 'mediatools',
    autonomy: 'auto',
    description:
      'Convierte el archivo que el usuario acaba de adjuntar en el chat. Solo si hay adjunto en este turno.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        format: { type: ['string', 'null'], description: 'mp3, webp, png, pdf, docx…' },
        kind: { type: ['string', 'null'], enum: ['video', 'audio', 'image', 'document', null] },
        operation: {
          type: ['string', 'null'],
          enum: ['docx-to-pdf', 'pdf-to-docx', null],
          description: 'Solo documentos Word/PDF',
        },
      },
      required: [],
    },
  },
  {
    name: 'gara_prepare_day',
    app: 'gara',
    autonomy: 'auto',
    description:
      'Briefing del día: nutrición, entreno, stock bajo. «prepara el día», «qué toca hoy», «estamos en el coche».',
    parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'gara_set_habit',
    app: 'gara',
    autonomy: 'auto',
    description:
      'Hábitos: lunes sin gym, hora del briefing, modo viaje, avisos de agua/pasos/creatina.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['skip_gym_day', 'briefing_hour', 'briefing_off', 'travel_mode', 'conditional_water', 'conditional_steps', 'post_breakfast_creatine'],
        },
        dia: { type: ['string', 'null'] },
        hour: { type: ['number', 'null'] },
        minute: { type: ['number', 'null'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'fck_list_subjects',
    app: 'fck',
    autonomy: 'auto',
    description: 'Lista asignaturas/carpetas de estudio en FCK BORING STUDY. «qué asignaturas tengo», «mis materias».',
    parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'fck_create_subject',
    app: 'fck',
    autonomy: 'auto',
    description: 'Crea una asignatura (carpeta) en FCK. «crea la asignatura Historia de la Ciencia».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string' },
        description: { type: ['string', 'null'] },
        icon: { type: ['string', 'null'] },
      },
      required: ['name'],
    },
  },
  {
    name: 'fck_upload_document',
    app: 'fck',
    autonomy: 'auto',
    description:
      'Sube un PDF/TXT adjunto del chat a FCK como apuntes (NOTES) o modelo de examen UNED (EXAM_MODEL). El usuario debe adjuntar el archivo.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        subject_name: { type: ['string', 'null'] },
        subject_id: { type: ['string', 'null'] },
        doc_type: { type: 'string', enum: ['NOTES', 'EXAM_MODEL'] },
        title: { type: ['string', 'null'] },
      },
      required: ['doc_type'],
    },
  },
  {
    name: 'fck_generate_exam',
    app: 'fck',
    autonomy: 'auto',
    description:
      'Genera un examen estilo UNED con IA a partir de apuntes + modelos subidos. «genera un examen de Ciencia».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        subject_name: { type: ['string', 'null'] },
        subject_id: { type: ['string', 'null'] },
        question_count: { type: ['number', 'null'] },
      },
      required: [],
    },
  },
  {
    name: 'fck_from_failures',
    app: 'fck',
    autonomy: 'auto',
    description: 'Genera un examen centrado en respuestas falladas. «repite con mis fallos».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        subject_name: { type: ['string', 'null'] },
        subject_id: { type: ['string', 'null'] },
        question_count: { type: ['number', 'null'] },
      },
      required: [],
    },
  },
  {
    name: 'fck_list_exams',
    app: 'fck',
    autonomy: 'auto',
    description: 'Lista exámenes de una asignatura con última nota si hay.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        subject_name: { type: ['string', 'null'] },
        subject_id: { type: ['string', 'null'] },
      },
      required: [],
    },
  },
  {
    name: 'fck_get_exam',
    app: 'fck',
    autonomy: 'auto',
    description:
      'Obtiene las preguntas de un examen para hacerlo en el chat de Gara (sin revelar correctas). Luego usa fck_submit_exam.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        exam_id: { type: 'string' },
      },
      required: ['exam_id'],
    },
  },
  {
    name: 'fck_submit_exam',
    app: 'fck',
    autonomy: 'auto',
    description:
      'Entrega respuestas y devuelve nota + corrección. answers puede ser texto «1:a 2:c 3:b» o mapa questionId→letra.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        exam_id: { type: 'string' },
        answers: {
          type: ['string', 'object'],
          description: 'Mapa {questionId: "a"} o string «1:a 2:c…» / «a,c,b,d»',
        },
      },
      required: ['exam_id', 'answers'],
    },
  },
  {
    name: 'fck_last_result',
    app: 'fck',
    autonomy: 'auto',
    description: 'Última nota/corrección de una asignatura. «cómo me fue en Ciencia».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        subject_name: { type: ['string', 'null'] },
        subject_id: { type: ['string', 'null'] },
      },
      required: [],
    },
  },
  {
    name: 'easyout_get_available',
    app: 'easyout',
    autonomy: 'auto',
    description:
      'Consulta cuánto puedes gastar hoy / del plan en Easyout. «cuánto me queda», «puedo gastar», «cómo voy de dinero».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'easyout_add_expense',
    app: 'easyout',
    autonomy: 'auto',
    description:
      'Apunta un gasto en Easyout. «he gastado 12 en café», «apunta 40 de gasolina». Obligatorio: amount. description recomendada.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        amount: { type: ['number', 'null'], description: 'Importe en euros (positivo)' },
        description: { type: ['string', 'null'], description: 'Concepto del gasto' },
        kind: {
          type: ['string', 'null'],
          description: 'variable | fixed | savings. Default variable.',
        },
        booked_at: { type: ['string', 'null'], description: 'Fecha ISO YYYY-MM-DD opcional' },
      },
      required: [],
    },
  },
  {
    name: 'easyout_add_income',
    app: 'easyout',
    autonomy: 'auto',
    description:
      'Apunta un ingreso en Easyout. «me han pagado 1200 de nómina», «ingreso 50». Obligatorio: amount.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        amount: { type: ['number', 'null'], description: 'Importe en euros (positivo)' },
        description: { type: ['string', 'null'], description: 'Concepto del ingreso' },
        booked_at: { type: ['string', 'null'], description: 'Fecha ISO YYYY-MM-DD opcional' },
      },
      required: [],
    },
  },
  {
    name: 'carmen_pc_status',
    app: 'carmen',
    autonomy: 'auto',
    description:
      'Dice si el PC de Carmen está en línea. «está el PC encendido», «Carmen está conectada».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'carmen_list_folders',
    app: 'carmen',
    autonomy: 'auto',
    description:
      'Lista las carpetas permitidas del PC en Carmen. «qué carpetas hay en el PC», «qué ve Carmen».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'carmen_search',
    app: 'carmen',
    autonomy: 'auto',
    description:
      'Busca archivos en el PC Windows vía Carmen. «busca las facturas de marzo en el PC», «encuentra el contrato en Carmen». Obligatorio: q.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        q: { type: ['string', 'null'], description: 'Qué buscar (nombre, tipo o descripción)' },
      },
      required: [],
    },
  },
  {
    name: 'carmen_open_file',
    app: 'carmen',
    autonomy: 'auto',
    description:
      'Prepara un enlace para ver o traer un archivo del PC vía Carmen. Usa root y path de un resultado de carmen_search. «ábreme ese PDF», «tráeme el contrato».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        root: { type: ['string', 'null'], description: 'Id de carpeta raíz de Carmen' },
        path: { type: ['string', 'null'], description: 'Ruta relativa del archivo' },
        download: { type: ['boolean', 'null'], description: 'true para descargar; false para ver' },
      },
      required: [],
    },
  },
  {
    name: 'carmen_torrent_detect',
    app: 'carmen',
    autonomy: 'auto',
    description:
      'Comprueba si µTorrent/BitTorrent Web UI responde en el PC de Carmen. «está lista la web ui del torrent», «tienes utorrent».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'carmen_torrent_status',
    app: 'carmen',
    autonomy: 'auto',
    description:
      'Resumen de descargas torrent en el PC. «cómo van las descargas», «qué torrents están bajando».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'carmen_torrent_list',
    app: 'carmen',
    autonomy: 'auto',
    description:
      'Lista la cola de torrents del PC. «qué torrents hay», «lista de descargas». Opcional: filter.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        filter: { type: ['string', 'null'], description: 'Filtrar por nombre' },
      },
      required: [],
    },
  },
  {
    name: 'carmen_torrent_add',
    app: 'carmen',
    autonomy: 'auto',
    description:
      'Añade un magnet o URL .torrent a µTorrent/BitTorrent del PC vía Carmen. SIEMPRE pide confirmación humana antes (el sistema lo hace). «descarga este magnet», o cuando el usuario pega magnet:?… Obligatorio: url.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        url: { type: ['string', 'null'], description: 'magnet: o https://…torrent' },
        title: { type: ['string', 'null'], description: 'Título limpio opcional' },
        confirmed: { type: ['boolean', 'null'], description: 'true solo tras el sí del usuario' },
      },
      required: [],
    },
  },
  {
    name: 'carmen_torrent_pause',
    app: 'carmen',
    autonomy: 'auto',
    description: 'Pausa un torrent por hash o nombre. «pausa ubuntu», «pausa esa descarga».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        hash: { type: ['string', 'null'], description: 'Hash 40 hex del torrent' },
        query: { type: ['string', 'null'], description: 'Nombre o fragmento para buscar en la cola' },
        title: { type: ['string', 'null'] },
      },
      required: [],
    },
  },
  {
    name: 'carmen_torrent_resume',
    app: 'carmen',
    autonomy: 'auto',
    description: 'Reanuda un torrent por hash o nombre. «sigue bajando ubuntu», «reanuda esa descarga».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        hash: { type: ['string', 'null'], description: 'Hash 40 hex del torrent' },
        query: { type: ['string', 'null'], description: 'Nombre o fragmento' },
        title: { type: ['string', 'null'] },
      },
      required: [],
    },
  },
  {
    name: 'carmen_torrent_remove',
    app: 'carmen',
    autonomy: 'auto',
    description:
      'Quita un torrent de la cola (por hash o nombre). Pide confirmación. Si delete_files=true también borra archivos. «quita ese torrent», «cancela la descarga», «borra la descarga y los archivos».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        hash: { type: ['string', 'null'], description: 'Hash 40 hex' },
        query: { type: ['string', 'null'], description: 'Nombre o fragmento' },
        title: { type: ['string', 'null'], description: 'Nombre para el mensaje' },
        delete_files: { type: ['boolean', 'null'], description: 'true = borrar también del disco' },
        confirmed: { type: ['boolean', 'null'], description: 'true solo tras el sí' },
      },
      required: [],
    },
  },
  {
    name: 'crowdsec_status',
    app: 'crowdsec',
    autonomy: 'auto',
    description:
      'Resumen de CrowdSec: si el motor está activo, cuántos bans hay y alertas de hoy. «cuántos bans», «estado de CrowdSec», «alertas de seguridad del VPS».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
      required: [],
    },
  },
  {
    name: 'crowdsec_lookup',
    app: 'crowdsec',
    autonomy: 'auto',
    description:
      'Mira si una IP está baneada en CrowdSec. «está bloqueada 1.2.3.4».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ip: { type: ['string', 'null'], description: 'IPv4 o IPv6' },
      },
      required: [],
    },
  },
  {
    name: 'crowdsec_unban',
    app: 'crowdsec',
    autonomy: 'confirm',
    description:
      'Quita el ban de una IP en CrowdSec. «desbloquea 1.2.3.4». Pide confirmación.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ip: { type: ['string', 'null'], description: 'IP a desbloquear' },
      },
      required: [],
    },
  },
  {
    name: 'crowdsec_ban',
    app: 'crowdsec',
    autonomy: 'confirm',
    description:
      'Banea una IP en CrowdSec. «bloquea 1.2.3.4 cuatro horas». Pide confirmación.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ip: { type: ['string', 'null'], description: 'IP a bloquear' },
        duration: { type: ['string', 'null'], description: 'Duración CrowdSec, p. ej. 4h, 24h, 7d' },
        reason: { type: ['string', 'null'], description: 'Motivo corto' },
      },
      required: [],
    },
  },
  {
    name: 'openai_costs',
    app: 'openai',
    autonomy: 'auto',
    description:
      'Consulta el gasto de la organización en OpenAI (Costs API). «cuánto he gastado en OpenAI», «gasto de la API». No uses esto para Easyout.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        days: { type: ['number', 'null'], description: '7, 30 o 90. Default 30.' },
      },
      required: [],
    },
  },
  {
    name: 'gara_house_health',
    app: 'gara',
    autonomy: 'auto',
    description:
      'Estado de las apps de la casa (responden / caídas / sin vincular) y pedidos en cola. «cómo está la casa», «qué apps fallan», «health».',
    parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'gara_list_pending',
    app: 'gara',
    autonomy: 'auto',
    description:
      'Lista pedidos en cola que fallaron y esperan reintento. «qué hay pendiente», «pedidos en cola».',
    parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'gara_retry_pending',
    app: 'gara',
    autonomy: 'auto',
    description:
      'Reintenta pedidos en cola. «reintenta lo pendiente», «reintenta el pedido X».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        id: { type: ['string', 'null'], description: 'Id de un pedido concreto' },
        limit: { type: ['number', 'null'], description: 'Máximo a reintentar (default 3)' },
      },
      required: [],
    },
  },
  {
    name: 'gara_cancel_pending',
    app: 'gara',
    autonomy: 'auto',
    description: 'Cancela un pedido en cola por id. «cancela el pedido abc».',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        id: { type: ['string', 'null'], description: 'Id del pedido' },
      },
      required: [],
    },
  },
  {
    name: 'gara_reliability_status',
    app: 'gara',
    autonomy: 'auto',
    description: 'Flags de fiabilidad (cola, circuit, solo lectura…). «modo solo lectura», «estado de fiabilidad».',
    parameters: { type: 'object', additionalProperties: false, properties: {}, required: [] },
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
