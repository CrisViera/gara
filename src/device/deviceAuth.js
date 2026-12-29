import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const TOKEN_PREFIX = 'gd_';

export function hashSecret(value) {
  return createHash('sha256').update(String(value || ''), 'utf8').digest('hex');
}

export function secretsEqual(a, b) {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function issueDeviceToken() {
  return `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
}

export function issueClaimToken() {
  return randomBytes(24).toString('base64url');
}

export function issueNonce() {
  return randomBytes(16).toString('hex');
}

const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function issuePairingCode() {
  const bytes = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    out += PAIR_ALPHABET[bytes[i] % PAIR_ALPHABET.length];
  }
  return out;
}

export function normalizePairingCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function bearerFromRequest(req) {
  const header = String(req?.headers?.authorization || '');
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  const alt = req?.headers?.['x-gara-device-token'];
  if (typeof alt === 'string' && alt.trim()) return alt.trim();
  const body = req?.body && typeof req.body === 'object' ? req.body : {};
  const fromBody = body.deviceToken || body.device_token;
  return typeof fromBody === 'string' ? fromBody.trim() : '';
}

export function looksLikeDeviceToken(token) {
  return String(token || '').startsWith(TOKEN_PREFIX) && String(token).length >= 20;
}
