const WEATHER = {
  0: 'despejado',
  1: 'mayormente despejado',
  2: 'parcialmente nublado',
  3: 'nublado',
  45: 'niebla',
  48: 'niebla',
  51: 'llovizna',
  61: 'lluvia',
  63: 'lluvia',
  65: 'lluvia intensa',
  71: 'nieve',
  80: 'chubascos',
  95: 'tormenta',
};

export function sanitizeCoords(raw) {
  const lat = Number(raw?.lat ?? raw?.latitude);
  const lon = Number(raw?.lon ?? raw?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const accuracy = Number(raw?.accuracy);
  return {
    lat,
    lon,
    accuracy: Number.isFinite(accuracy) ? accuracy : null,
  };
}

export function labelFromNominatim(data) {
  const a = data?.address || {};
  const locality = a.city || a.town || a.village || a.municipality || a.county || '';
  const area = a.suburb || a.neighbourhood || a.city_district || a.hamlet || '';
  const country = a.country || '';
  const parts = [];
  if (area && area !== locality) parts.push(area);
  if (locality) parts.push(locality);
  if (country) parts.push(country);
  return parts.join(', ') || String(data?.display_name || '').split(',').slice(0, 3).join(',').trim();
}

export function weatherPhrase(code, tempC) {
  const sky = WEATHER[Number(code)] || WEATHER[Math.trunc(Number(code))] || '';
  if (tempC == null && !sky) return '';
  if (tempC != null && sky) return `${Math.round(tempC)} °C, ${sky}`;
  if (tempC != null) return `${Math.round(tempC)} °C`;
  return sky;
}

/**
 * Respuesta directa de sitio/tiempo sin pasar por el LLM
 * (evita la negativa «no tengo acceso a datos en tiempo real»).
 */
export function formatPlaceReply(text, place, userName = '') {
  const name = String(userName || '').trim();
  const voc = name ? `${name}, ` : '';
  const label = String(place?.label || '').trim();
  const weather = String(place?.weather || '').trim();
  const summary = String(place?.summary || '').trim();
  const t = String(text || '').toLowerCase();
  const wantsWhere = /dónde estoy|donde estoy|dónde ando|donde ando|mi ubicación|ubicacion/.test(t);
  const wantsWeather =
    /tiempo|clima|temperatura|calor|frío|frio|llueve|lloviendo|llover/.test(t) || !wantsWhere;

  if (wantsWhere && !wantsWeather) {
    if (label) return `${voc}estás por ${label}.`;
    if (summary) return `${voc}${summary}.`;
  }
  if (wantsWeather && weather && label) {
    return `${voc}ahora mismo por ${label} hay unos ${weather}.`;
  }
  if (wantsWeather && weather) {
    return `${voc}ahora mismo hace ${weather}.`;
  }
  if (summary) return `${voc}${summary}.`;
  if (label) return `${voc}te ubico cerca de ${label}, pero no he podido leer el tiempo ahora.`;
  return `${voc}tengo tu zona, pero no he podido completar el tiempo. ¿Lo intentamos otra vez?`;
}

async function fetchJson(url, headers = {}, ms = 2500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Añade barrio/ciudad y tiempo actual. No envía las coordenadas exactas al modelo.
 * @param {{ lat: number, lon: number, accuracy?: number|null }} coords
 */
export async function enrichLocation(coords) {
  const base = sanitizeCoords(coords);
  if (!base) return null;

  const [geo, weather] = await Promise.all([
    fetchJson(
      `https://nominatim.openstreetmap.org/reverse?lat=${base.lat}&lon=${base.lon}&format=json&zoom=14&addressdetails=1`,
      { 'User-Agent': 'GaraPersonalAssistant/0.1', 'Accept-Language': 'es' },
    ),
    fetchJson(
      `https://api.open-meteo.com/v1/forecast?latitude=${base.lat}&longitude=${base.lon}&current=temperature_2m,weather_code&timezone=auto`,
    ),
  ]);

  const label = labelFromNominatim(geo) || '';
  const current = weather?.current || {};
  const weatherText = weatherPhrase(current.weather_code, current.temperature_2m);

  return {
    ...base,
    label,
    weather: weatherText,
    summary: [label, weatherText].filter(Boolean).join('. '),
  };
}
