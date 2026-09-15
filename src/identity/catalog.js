export const ECOSYSTEM_APPS = [
  {
    key: 'mindra',
    label: 'Mindra',
    linkRequired: true,
    loginPath: '/auth/login',
    identifierField: 'email',
    identifierLabel: 'Email de Mindra',
    hint: 'La contraseña puede ser distinta a la de Gara.',
    defaultAppUrl: 'https://mindra.cristianvieracruz.es',
    screens: {
      home: '/',
      emotions: '/emotions',
      notes: '/notes',
      reports: '/reports',
      crisis: '/crisis',
      couple: '/couple-tasks',
      plans: '/couple-plans',
      intimacy: '/intimacy',
    },
  },
  {
    key: 'igym',
    label: 'iGym',
    loginPath: '/login',
    identifierField: 'usuario',
    identifierLabel: 'Usuario de iGym',
    hint: 'iGym usa usuario, no necesariamente el email. La contraseña puede ser distinta.',
    defaultAppUrl: 'https://igym.cristianvieracruz.es',
    screens: {
      home: '/dashboard',
      nutricion: '/nutricion',
      entrenamiento: '/entrenamiento-activo',
    },
  },
  {
    key: 'quefalta',
    label: 'QueFalta',
    loginPath: '/auth/login',
    identifierField: 'email',
    identifierLabel: 'Email de QueFalta',
    hint: 'La contraseña puede ser distinta a la de Gara.',
    defaultAppUrl: 'https://quefalta.cristianvieracruz.es',
    screens: {
      home: '/',
    },
  },
  {
    key: 'musametrica',
    label: 'MusaMetrica',
    loginPath: '/auth/login',
    identifierField: 'email',
    identifierLabel: 'Email de MusaMetrica',
    hint: 'La contraseña puede ser distinta a la de Gara.',
    defaultAppUrl: 'https://musametrica.cristianvieracruz.es',
    screens: {
      home: '/',
    },
  },
  {
    key: 'questly',
    label: 'Questly',
    loginPath: '/auth/login',
    identifierField: 'email',
    identifierLabel: 'Email de Questly',
    hint: 'La contraseña puede ser distinta a la de Gara.',
    defaultAppUrl: 'https://questly.cristianvieracruz.es',
    screens: {
      home: '/',
    },
  },
  {
    key: 'fck',
    label: 'FCK BORING STUDY',
    loginPath: '/auth/login',
    identifierField: 'email',
    identifierLabel: 'Email de FCK BORING STUDY',
    hint: 'Misma cuenta que en fckboringstudy.cristianvieracruz.es. La contraseña puede ser distinta a la de Gara.',
    defaultAppUrl: 'https://fckboringstudy.cristianvieracruz.es',
    screens: {
      home: '/dashboard',
      subjects: '/dashboard',
      subject: '/dashboard/subjects',
      exam: '/dashboard',
    },
  },
  {
    key: 'easyout',
    label: 'Easyout',
    loginPath: '/v1/auth/login',
    identifierField: 'email',
    identifierLabel: 'Email de Easyout',
    hint: 'Misma cuenta que en easyout.cristianvieracruz.es. La contraseña puede ser distinta a la de Gara.',
    defaultAppUrl: 'https://easyout.cristianvieracruz.es',
    screens: {
      home: '/',
      calendar: '/',
      moves: '/',
    },
  },
  {
    key: 'carmen',
    label: 'Carmen',
    loginPath: '/pair',
    identifierField: 'pin',
    identifierLabel: 'Clave de casa (6 dígitos)',
    hint: 'Si ya usas Carmen en el teléfono: menú → «Conectar Gara u otro teléfono» → «Abrir en Gara», o escribe aquí esa clave. No hace falta el número del PC.',
    defaultAppUrl: 'https://carmen.cristianvieracruz.es',
    screens: {
      home: '/',
    },
  },
  {
    key: 'mediatools',
    label: 'Media Tools',
    linkRequired: false,
    defaultAppUrl: 'https://mediatools.cristianvieracruz.es',
    screens: {
      home: '/',
    },
  },
];

export const APP_KEYS = ECOSYSTEM_APPS.map((a) => a.key);

const SCREEN_ALIASES = {
  inicio: 'home',
  home: 'home',
  emociones: 'emotions',
  emocion: 'emotions',
  emotion: 'emotions',
  'mis emociones': 'emotions',
  bienestar: 'emotions',
  notas: 'notes',
  informe: 'reports',
  reportes: 'reports',
  crisis: 'crisis',
  pareja: 'couple',
  diario: 'couple',
  'diario de pareja': 'couple',
  planes: 'plans',
  'planes de pareja': 'plans',
  'plan de pareja': 'plans',
  intimidad: 'intimacy',
  nutricion: 'nutricion',
  comida: 'nutricion',
  macros: 'nutricion',
  entrenamiento: 'entrenamiento',
  gym: 'entrenamiento',
  despensa: 'home',
  compra: 'home',
  lista: 'home',
  poemas: 'home',
  tareas: 'home',
  estudio: 'home',
  estudiar: 'home',
  examenes: 'home',
  examen: 'exam',
  asignaturas: 'subjects',
  asignatura: 'subject',
  apuntes: 'subjects',
  disponible: 'home',
  easyout: 'home',
  gastos: 'home',
  calendario: 'calendar',
  movimientos: 'moves',
  carmen: 'home',
  archivos: 'home',
  pc: 'home',
  windows: 'home',
};

export function getAppCatalogEntry(appKey) {
  return ECOSYSTEM_APPS.find((a) => a.key === appKey) || null;
}

/** Etiquetas de apps con/sin token usable en esta sesión. */
export function describeLinkStatus(links = {}) {
  const linkedLabels = [];
  const unlinkedLabels = [];
  for (const app of ECOSYSTEM_APPS) {
    if (app.linkRequired === false) continue;
    if (links[app.key]?.token) linkedLabels.push(app.label);
    else unlinkedLabels.push(app.label);
  }
  return { linkedLabels, unlinkedLabels };
}

export function normalizeScreen(appKey, screen) {
  const entry = getAppCatalogEntry(appKey);
  const raw = String(screen || 'home').trim().toLowerCase();
  const alias = SCREEN_ALIASES[raw] || raw;
  const screens = entry?.screens || { home: '/' };
  if (screens[alias]) return alias;
  if (screens.home) return 'home';
  return 'home';
}

export function publicCatalog() {
  return ECOSYSTEM_APPS.filter((a) => a.linkRequired !== false).map(
    ({ key, label, identifierField, identifierLabel, hint }) => ({
      key,
      label,
      identifierField,
      identifierLabel,
      hint,
    }),
  );
}
