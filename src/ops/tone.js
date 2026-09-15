export const TONE_RANK = {
  idle: 0,
  ok: 0,
  alert: 1,
  warning: 2,
  critical: 3,
};

/** Un VPS público ve ~100 alertas/día de escáneres. Urgencia solo si se dispara de verdad. */
export const CROWDSEC_SURGE_ALERTS = 200;
export const CROWDSEC_SURGE_LOCAL = 50;
export const CROWDSEC_NOISY_ALERTS = 40;
export const CROWDSEC_NOISY_LOCAL = 12;

export function crowdsecVolumeBucket(alerts = 0, local = 0) {
  const a = Number(alerts) || 0;
  const l = Number(local) || 0;
  if (a >= CROWDSEC_SURGE_ALERTS || l >= CROWDSEC_SURGE_LOCAL) return 'surge';
  if (a >= CROWDSEC_NOISY_ALERTS || l >= CROWDSEC_NOISY_LOCAL) return 'noisy';
  if (a >= 1 || l >= 1) return 'hits';
  return 'quiet';
}

export function crowdsecTone(data = {}) {
  if (!data.configured) {
    return {
      level: 'idle',
      title: 'Sin conectar',
      detail: 'CrowdSec aún no está enlazado a Gara.',
    };
  }
  if (!data.motor?.ok) {
    return {
      level: 'critical',
      title: 'Urgencia: el motor no responde',
      detail: 'Gara no llega a CrowdSec. Los bans pueden no estar aplicándose.',
    };
  }
  const alerts = Number(data.alertsToday) || 0;
  const local = (Number(data.bans?.local) || 0) + (Number(data.bans?.manual) || 0);
  const volume = crowdsecVolumeBucket(alerts, local);
  if (volume === 'surge') {
    return {
      level: 'critical',
      title: 'Urgencia: el VPS está bajo ataque',
      detail: `${alerts} alertas hoy y ${local} bans locales o manuales. Eso ya no es el ruido de siempre.`,
    };
  }
  if (data.bouncer?.ok === false) {
    return {
      level: 'warning',
      title: 'Advertencia: el cortafuegos no recoge los bans',
      detail: data.bouncer.detail || 'El motor responde, pero el bouncer no está aplicando las decisiones.',
    };
  }
  if (volume === 'noisy') {
    return {
      level: 'warning',
      title: 'Advertencia: hay escáneres, CrowdSec los corta',
      detail: `${alerts} detecciones hoy. Ruido típico de un VPS a la vista, no un ataque dirigido.`,
    };
  }
  if (volume === 'hits') {
    return {
      level: 'alert',
      title: 'Alerta: CrowdSec ha cortado intentos',
      detail: `${alerts} alerta${alerts === 1 ? '' : 's'} hoy. Nada grave de momento.`,
    };
  }
  return {
    level: 'ok',
    title: 'Tranquilo',
    detail: 'Sin detecciones de hoy. El motor está activo.',
  };
}

export function openaiTone(data = {}) {
  if (!data.configured) {
    return {
      level: 'idle',
      title: 'Sin conectar',
      detail: 'Falta la clave de administración de OpenAI.',
    };
  }
  const today = Number(data.today) || 0;
  const avg = (Number(data.last7) || 0) / 7;
  if (avg >= 0.2 && today >= avg * 3) {
    return {
      level: 'critical',
      title: 'Urgencia: gasto de hoy disparado',
      detail: `Hoy van $${today.toFixed(2)} frente a una media de $${avg.toFixed(2)} al día.`,
    };
  }
  if (avg >= 0.08 && today >= avg * 1.8) {
    return {
      level: 'warning',
      title: 'Advertencia: hoy gastas más de lo normal',
      detail: `Hoy $${today.toFixed(2)}. La media de 7 días es $${avg.toFixed(2)}.`,
    };
  }
  if (avg >= 0.03 && today >= avg * 1.3) {
    return {
      level: 'alert',
      title: 'Alerta: el gasto de hoy va alto',
      detail: `Hoy $${today.toFixed(2)}. Vigílalo si no esperabas más uso.`,
    };
  }
  return {
    level: 'ok',
    title: 'Gasto estable',
    detail: `Hoy $${today.toFixed(2)}. Dentro de lo habitual.`,
  };
}

export function toneFingerprint(kind, tone, extra = '') {
  return `${kind}:${tone?.level || 'idle'}:${extra}`;
}
