/**
 * Detecta iOS/iPadOS, Android o escritorio y fija data-os / data-ui
 * antes de pintar, para Liquid Glass vs Material.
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

export function applyPlatform(target = typeof document !== 'undefined' ? document.documentElement : null) {
  if (!target || typeof navigator === 'undefined') return detectPlatform();
  const info = detectPlatform(
    navigator.userAgent,
    navigator.userAgentData?.platform || navigator.platform,
    navigator.maxTouchPoints || 0,
  );
  target.dataset.os = info.os;
  target.dataset.ui = info.ui;
  target.classList.toggle('is-glass', info.ui === 'glass');
  target.classList.toggle('is-material', info.ui === 'material');
  const bar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (bar) bar.setAttribute('content', info.ui === 'glass' ? 'black-translucent' : 'default');
  return info;
}
