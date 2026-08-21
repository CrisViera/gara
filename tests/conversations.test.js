import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../src/config.js';
import { encryptJson, decryptJson } from '../src/identity/crypto.js';
import { listConversations, replaceConversations } from '../src/conversations/store.js';

const dir = mkdtempSync(join(tmpdir(), 'gara-conv-'));
const prevFile = config.identityFile;
config.identityFile = join(dir, 'identity.json');

test.after(() => {
  config.identityFile = prevFile;
  rmSync(dir, { recursive: true, force: true });
});

test('encryptJson no deja el texto en claro', () => {
  const envelope = encryptJson([{ text: 'hoy estoy triste' }]);
  assert.equal(envelope.alg, 'aes-256-gcm');
  assert.doesNotMatch(JSON.stringify(envelope), /triste/);
  assert.deepEqual(decryptJson(envelope), [{ text: 'hoy estoy triste' }]);
});

test('replaceConversations guarda cifrado en disco', () => {
  const userId = 'user-1';
  replaceConversations(userId, [
    {
      id: 'c1',
      title: 'Lista de la compra',
      messages: [{ id: 'm1', role: 'user', text: 'falta leche' }],
    },
  ]);
  const raw = readFileSync(join(dir, 'conversations', `${userId}.json`), 'utf8');
  assert.doesNotMatch(raw, /leche/);
  assert.doesNotMatch(raw, /Lista de la compra/);
  const listed = listConversations(userId);
  assert.equal(listed[0].title, 'Lista de la compra');
  assert.match(listed[0].messages[0].text, /leche/);
});

test('replaceConversations con lista vacía borra los chats', () => {
  const userId = 'user-wipe-chats';
  replaceConversations(userId, [
    { id: 'gone', title: 'Para borrar', messages: [{ id: 'm', role: 'user', text: 'adiós' }] },
  ]);
  assert.equal(listConversations(userId).length, 1);
  replaceConversations(userId, []);
  assert.equal(listConversations(userId).length, 0);
});

test('migra conversaciones antiguas en claro', () => {
  const userId = 'user-legacy';
  const file = join(dir, 'conversations', `${userId}.json`);
  mkdirSync(join(dir, 'conversations'), { recursive: true });
  writeFileSync(
    file,
    JSON.stringify([
      {
        id: 'old',
        title: 'Chat viejo',
        messages: [{ id: 'm', role: 'user', text: 'secreto en claro' }],
      },
    ]),
  );
  const listed = listConversations(userId);
  assert.equal(listed[0].title, 'Chat viejo');
  const raw = readFileSync(file, 'utf8');
  assert.doesNotMatch(raw, /secreto en claro/);
  assert.match(raw, /aes-256-gcm/);
});
