import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../src/config.js';
import { AppNotLinkedError, assertAppConfigured, getAppAuthHeaders } from '../src/auth/index.js';
import { clearIdentity, enterIdentity, getIdentity, refreshIdentityLinks, runWithIdentity } from '../src/identity/context.js';
import { encryptSecret, decryptSecret } from '../src/identity/crypto.js';
import {
  findUserByEmail,
  listPublicLinks,
  registerUser,
  upsertLink,
  verifyUserPassword,
} from '../src/identity/store.js';
import { issueSession, readSession } from '../src/identity/session.js';
import { buildSystemPrompt } from '../src/prompts/system.js';

const dir = mkdtempSync(join(tmpdir(), 'gara-identity-'));
const prevFile = config.identityFile;
config.identityFile = join(dir, 'identity.json');

test.after(() => {
  config.identityFile = prevFile;
  clearIdentity();
  rmSync(dir, { recursive: true, force: true });
});

test('cifra y descifra secretos del vault', () => {
  const cipher = encryptSecret('token-secreto');
  assert.notEqual(cipher, 'token-secreto');
  assert.equal(decryptSecret(cipher), 'token-secreto');
});

test('extractToken encuentra token anidado', async () => {
  const { extractToken } = await import('../src/identity/linkers.js');
  assert.equal(extractToken({ token: 'abc12345' }), 'abc12345');
  assert.equal(extractToken({ data: { access_token: 'tok-anidado-largo' } }), 'tok-anidado-largo');
  assert.equal(extractToken({ user: { email: 'a@b.c' } }), null);
});

test('registro e inicio de sesión de Gara', async () => {
  const user = await registerUser({
    name: 'Cris',
    email: 'cris@example.com',
    password: 'clave-gara-1',
  });
  assert.equal(user.email, 'cris@example.com');
  assert.equal(findUserByEmail('cris@example.com')?.email, 'cris@example.com');

  const ok = await verifyUserPassword('cris@example.com', 'clave-gara-1');
  assert.ok(ok);
  const bad = await verifyUserPassword('cris@example.com', 'otra');
  assert.equal(bad, null);

  const token = issueSession(user);
  const payload = readSession(token);
  assert.equal(payload.sub, user.id);
});

test('vínculos se guardan cifrados y se listan sin token', async () => {
  const user = findUserByEmail('cris@example.com');
  const publicLink = upsertLink(user.id, 'mindra', {
    token: 'mindra-token',
    remoteUserId: 9,
    remoteEmail: 'cris@mindra.test',
    remoteLabel: 'Cris',
    role: 'parent',
  });
  assert.equal(publicLink.remoteEmail, 'cris@mindra.test');
  assert.equal(publicLink.token, undefined);
  assert.equal(publicLink.meta.role, 'parent');

  const links = listPublicLinks(user.id);
  assert.equal(links.mindra.remoteEmail, 'cris@mindra.test');
  assert.equal(links.igym, null);
});

test('getAppAuthHeaders usa el token vinculado de la sesión', () => {
  enterIdentity({
    user: { id: 'u1', email: 'a@b.c', name: 'A' },
    links: { mindra: { token: 'linked-mindra' } },
  });
  const headers = getAppAuthHeaders('mindra');
  assert.equal(headers.Authorization, 'Bearer linked-mindra');
  clearIdentity();
});

test('assertAppConfigured exige vínculo si hay sesión', () => {
  const prevDry = config.dryRun;
  config.dryRun = false;
  enterIdentity({
    user: { id: 'u1', email: 'a@b.c', name: 'A' },
    links: {},
  });
  assert.throws(() => assertAppConfigured('questly'), AppNotLinkedError);
  config.dryRun = prevDry;
  clearIdentity();
});

test('recarga el vínculo desde disco si la sesión lo perdió', async () => {
  const user = findUserByEmail('cris@example.com');
  upsertLink(user.id, 'igym', {
    token: 'igym-token-vivo',
    remoteUserId: 1,
    remoteLabel: 'cris',
  });
  const prevDry = config.dryRun;
  config.dryRun = false;
  enterIdentity({
    user: { id: user.id, email: user.email, name: 'Cris' },
    links: {},
  });
  refreshIdentityLinks();
  assert.equal(getIdentity()?.links?.igym?.token, 'igym-token-vivo');
  assert.doesNotThrow(() => assertAppConfigured('igym'));
  const headers = getAppAuthHeaders('igym');
  assert.equal(headers.Authorization, 'Bearer igym-token-vivo');
  config.dryRun = prevDry;
  clearIdentity();
});

test('runWithIdentity conserva el contexto tras un await', async () => {
  await runWithIdentity(
    {
      user: { id: 'u-run', email: 'a@b.c', name: 'A' },
      links: { igym: { token: 'after-await' } },
    },
    async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      assert.equal(getIdentity()?.links?.igym?.token, 'after-await');
    },
  );
});

test('el prompt incluye las apps vinculadas', () => {
  const prompt = buildSystemPrompt({
    linkedLabels: ['iGym'],
    unlinkedLabels: ['Mindra'],
  });
  assert.match(prompt, /Vinculadas ahora: iGym/);
  assert.match(prompt, /Sin vincular: Mindra/);
  assert.doesNotMatch(prompt, /Si una app no está vinculada, dilo con claridad/);
});

test('el prompt usa el nombre de la persona', () => {
  const prompt = buildSystemPrompt({ userName: 'Cris' });
  assert.match(prompt, /se llama Cris/);
  assert.match(prompt, /Tú eres Gara/);
  assert.match(prompt, /Cris, lo he apuntado/);
});
