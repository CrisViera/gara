/**
 * Detección pura de SO / UI (Liquid Glass vs Material).
 * Compartida entre tests CI y el frontend (vía copia en platform.js).
 */

export function detectPlatform(ua = '', platform = '', maxTouchPoints = 0) {
  const agent = String(ua || '');
  const plat = String(platform || '');
  const iPadOs = plat === 'MacIntel' && Number(maxTouchPoints) > 1;
  const ios = /iPhone|iPad|iPod/i.test(agent) || iPadOs;
  const android = /Android/i.test(agent);
  const macos = !ios && /Mac/i.test(plat || agent);
  if (ios) return { os: 'ios', ui: 'glass' };
  if (android) return { os: 'android', ui: 'material' };
  if (macos) return { os: 'macos', ui: 'glass' };
  return { os: 'desktop', ui: 'material' };
}
