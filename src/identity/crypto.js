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
