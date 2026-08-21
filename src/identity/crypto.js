import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { config } from '../config.js';

function vaultKey() {
  const secret = config.identityVaultKey || config.jwtSecret;
  return scryptSync(String(secret), 'gara-identity-vault', 32);
}

export function encryptSecret(plain) {
  if (!plain) return '';
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', vaultKey(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function decryptSecret(payload) {
  if (!payload) return '';
  const [ivH, tagH, encH] = String(payload).split(':');
  if (!ivH || !tagH || !encH) {
    throw new Error('Secreto cifrado inválido');
  }
  const decipher = createDecipheriv('aes-256-gcm', vaultKey(), Buffer.from(ivH, 'hex'));
  decipher.setAuthTag(Buffer.from(tagH, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(encH, 'hex')), decipher.final()]).toString('utf8');
}

export function isEncryptedEnvelope(value) {
  return Boolean(
    value &&
      typeof value === 'object' &&
      value.v === 1 &&
      value.alg === 'aes-256-gcm' &&
      value.iv &&
      value.tag &&
      value.data,
  );
}

export function encryptJson(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', vaultKey(), iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: enc.toString('base64'),
  };
}

export function decryptJson(envelope) {
  if (!isEncryptedEnvelope(envelope)) {
    throw new Error('Sobre cifrado inválido');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    vaultKey(),
    Buffer.from(String(envelope.iv), 'base64'),
  );
  decipher.setAuthTag(Buffer.from(String(envelope.tag), 'base64'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(String(envelope.data), 'base64')),
    decipher.final(),
  ]).toString('utf8');
  return JSON.parse(plain);
}

