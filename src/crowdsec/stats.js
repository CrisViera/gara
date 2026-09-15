const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const IPV6 = /^[0-9a-f:]+$/i;
const CIDR = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\/(?:3[0-2]|[12]?\d)$/;

const COUNTRIES = {
  ES: 'España',
  PT: 'Portugal',
  FR: 'Francia',
  DE: 'Alemania',
  IT: 'Italia',
  GB: 'Reino Unido',
  NL: 'Países Bajos',
  BE: 'Bélgica',
  US: 'EE. UU.',
  CN: 'China',
  RU: 'Rusia',
  IN: 'India',
  BR: 'Brasil',
  UA: 'Ucrania',
  PL: 'Polonia',
  TR: 'Turquía',
  JP: 'Japón',
  KR: 'Corea',
  SG: 'Singapur',
  HK: 'Hong Kong',
  VN: 'Vietnam',
  ID: 'Indonesia',
  IR: 'Irán',
  PK: 'Pakistán',
  RO: 'Rumanía',
  CZ: 'Chequia',
  CA: 'Canadá',
  MX: 'México',
  AR: 'Argentina',
  AU: 'Australia',
};

export function normalizeIp(raw) {
  const value = String(raw || '').trim().replace(/^\[|\]$/g, '');
  if (IPV4.test(value)) return value;
  if (value.includes(':') && IPV6.test(value) && value.length >= 3) return value;
  return '';
}

export function normalizeAllowTarget(raw) {
  const value = String(raw || '').trim();
  if (CIDR.test(value)) return value;
  return normalizeIp(value);
}

export function countryName(code) {
  const cn = String(code || '').trim().toUpperCase();
  if (!cn) return '';
  return COUNTRIES[cn] || cn;
}

export function scenarioKind(scenario) {
  const s = String(scenario || '').toLowerCase();
  if (/ssh|sshd|sshd-bf|ssh-slow/.test(s)) return 'ssh';
  if (/http|nginx|apache|wordpress|wp-|crawler|crawl|ban-http|http-probing|path-traversal|sql-injection|xss/.test(s)) {
    return 'http';
  }
  return 'otro';
}

export function kindLabel(kind) {
  if (kind === 'ssh') return 'SSH';
  if (kind === 'http') return 'Web';
  return 'Otro';
}

export function alertTime(alert) {
  const raw = alert?.at || alert?.start_at || alert?.created_at || alert?.StopAt || '';
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : 0;
}

export function buildDayTimeline(alerts = [], now = new Date()) {
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    count: 0,
    ssh: 0,
    http: 0,
    otro: 0,
  }));
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const startMs = start.getTime();
  for (const alert of alerts) {
    const t = alertTime(alert);
    if (!t || t < startMs) continue;
    const hour = new Date(t).getHours();
    const kind = scenarioKind(alert.scenario);
    hours[hour].count += 1;
    hours[hour][kind] += 1;
  }
  return hours;
}

export function buildRepeatOffenders(alerts = [], { minHits = 2, limit = 8 } = {}) {
  const map = new Map();
  for (const alert of alerts) {
    const ip = String(alert.ip || '').trim();
    if (!ip) continue;
    const prev = map.get(ip) || {
      ip,
      hits: 0,
      country: '',
      countryCode: '',
      asName: '',
      scenario: '',
      kind: 'otro',
      lastAt: '',
      lastMs: 0,
    };
    prev.hits += 1;
    const t = alertTime(alert);
    if (t >= prev.lastMs) {
      prev.lastMs = t;
      prev.lastAt = alert.at || '';
      prev.scenario = alert.scenario || prev.scenario;
      prev.kind = scenarioKind(prev.scenario);
      prev.countryCode = alert.countryCode || prev.countryCode;
      prev.country = alert.country || prev.country;
      prev.asName = alert.asName || prev.asName;
    }
    map.set(ip, prev);
  }
  return [...map.values()]
    .filter((row) => row.hits >= minHits)
    .sort((a, b) => b.hits - a.hits || b.lastMs - a.lastMs)
    .slice(0, limit)
    .map(({ lastMs, ...row }) => row);
}

export function ipv4ToInt(ip) {
  if (!IPV4.test(ip)) return null;
  return ip.split('.').reduce((acc, oct) => (acc << 8) + Number(oct), 0) >>> 0;
}

export function cidrContains(range, ip) {
  const value = String(range || '').trim();
  const target = String(ip || '').trim();
  if (!value || !target) return false;
  if (value === target) return true;
  if (!value.includes('/')) return false;
  const [base, bitsRaw] = value.split('/');
  const bits = Number(bitsRaw);
  const a = ipv4ToInt(base);
  const b = ipv4ToInt(target);
  if (a == null || b == null || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const shift = 32 - bits;
  if (shift === 32) return true;
  return (a >>> shift) === (b >>> shift);
}

export function targetMatches(entry, ip) {
  const value = String(entry?.value || entry || '').trim();
  return value === String(ip || '').trim() || cidrContains(value, ip);
}
