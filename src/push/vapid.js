import webpush from 'web-push';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from '../config.js';

let cached = null;

function vapidFile() {
  return join(dirname(config.identityFile), 'vapid.json');
}

function loadFile() {
  try {
    const parsed = JSON.parse(readFileSync(vapidFile(), 'utf8'));
    if (parsed?.publicKey && parsed?.privateKey) return parsed;
  } catch {
    /* ignore */
  }
  return null;
}

function saveFile(keys) {
  const file = vapidFile();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(keys, null, 2));
  return keys;
}

export function getVapidKeys() {
  if (cached) return cached;

  if (config.vapidPublicKey && config.vapidPrivateKey) {
    cached = {
      publicKey: config.vapidPublicKey,
      privateKey: config.vapidPrivateKey,
    };
    return cached;
  }

  const fromFile = loadFile();
  if (fromFile) {
    cached = fromFile;
    return cached;
  }

  if (process.env.NODE_ENV === 'production') return null;

  const generated = webpush.generateVAPIDKeys();
  cached = saveFile(generated);
  console.log(`[push] VAPID generadas en ${vapidFile()} (solo desarrollo)`);
  return cached;
}

export function getPublicVapidKey() {
  return getVapidKeys()?.publicKey || '';
}
