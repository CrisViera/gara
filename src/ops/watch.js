import { dirname, join } from 'node:path';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { config } from '../config.js';
import { loadUsers } from '../identity/store.js';
import { isOpsOwner } from '../identity/capabilities.js';
import { crowdsecDashboard } from '../crowdsec/client.js';
import { openaiCostsDashboard } from '../openai/costs.js';
import { dispatchNotification } from '../push/dispatch.js';
import {
  crowdsecTone,
  crowdsecVolumeBucket,
  openaiTone,
  toneFingerprint,
  TONE_RANK,
} from './tone.js';
import { getHostView } from './hostSample.js';
import { hostHotKey } from './hostMetrics.js';

const COOLDOWN_MS = 45 * 60 * 1000;

function watchFile() {
  return join(dirname(config.identityFile), 'ops-watch.json');
}

function loadState() {
  try {
    const parsed = JSON.parse(readFileSync(watchFile(), 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
}

function saveState(state) {
  const file = watchFile();
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 2));
  renameSync(tmp, file);
}

export function shouldNotifyTone(prev = {}, tone, fingerprint, now = Date.now()) {
  const rank = TONE_RANK[tone?.level] || 0;
  if (rank < 1) return false;
  if (!prev.fingerprint) return true;
  if (fingerprint !== prev.fingerprint && rank >= (TONE_RANK[prev.level] || 0)) return true;
  if (rank > (TONE_RANK[prev.level] || 0)) return true;
  if (rank >= 2 && now - Number(prev.at || 0) >= COOLDOWN_MS) return true;
  return false;
}

async function notifyOwners(patch) {
  const owners = loadUsers().filter((u) => isOpsOwner(u));
  for (const user of owners) {
    await dispatchNotification(user.id, patch);
  }
  return owners.length;
}

export async function maybeNotifyOps({
  now = Date.now(),
  loadCrowdsec = crowdsecDashboard,
  loadOpenai = openaiCostsDashboard,
  notify = notifyOwners,
} = {}) {
  if (config.dryRun) return { crowdsec: null, openai: null, host: null };
  const owners = loadUsers().filter((u) => isOpsOwner(u));
  if (!owners.length) return { crowdsec: null, openai: null, host: null };

  const state = loadState();
  const sent = { crowdsec: false, openai: false, host: false };

  try {
    const dash = await loadCrowdsec({ force: true });
    const tone = crowdsecTone(dash);
    const local = (Number(dash?.bans?.local) || 0) + (Number(dash?.bans?.manual) || 0);
    const fingerprint = toneFingerprint(
      'crowdsec',
      tone,
      `${crowdsecVolumeBucket(dash?.alertsToday, local)}:${dash?.motor?.ok ? 'up' : 'down'}:${dash?.bouncer?.ok === false ? 'bouncer-down' : 'bouncer-ok'}`,
    );
    if (shouldNotifyTone(state.crowdsec, tone, fingerprint, now)) {
      await notify({
        title: 'Gara · Seguridad',
        body: `${tone.title}. ${tone.detail}`,
        tag: `ops-crowdsec-${tone.level}`,
        kind: 'ops',
        url: '/?ops=security',
      });
      state.crowdsec = { fingerprint, level: tone.level, at: now };
      sent.crowdsec = true;
    }
  } catch (err) {
    console.warn('[ops-watch] crowdsec', err?.message || err);
  }

  try {
    const costs = await loadOpenai({ days: 7, force: false });
    const tone = openaiTone(costs);
    const fingerprint = toneFingerprint('openai', tone, String(Math.round((costs?.today || 0) * 100)));
    if (shouldNotifyTone(state.openai, tone, fingerprint, now)) {
      await notify({
        title: 'Gara · OpenAI',
        body: `${tone.title}. ${tone.detail}`,
        tag: `ops-openai-${tone.level}`,
        kind: 'ops',
        url: '/?ops=openai',
      });
      state.openai = { fingerprint, level: tone.level, at: now };
      sent.openai = true;
    }
  } catch (err) {
    console.warn('[ops-watch] openai', err?.message || err);
  }

  try {
    const view = getHostView();
    if (view.current) {
      const tone = view.tone;
      const fingerprint = toneFingerprint('host', tone, hostHotKey(view.current));
      if (shouldNotifyTone(state.host, tone, fingerprint, now)) {
        await notify({
          title: 'Gara · Servidor',
          body: `${tone.title}. ${tone.detail}`,
          tag: `ops-host-${tone.level}`,
          kind: 'ops',
          url: '/?ops=host',
        });
        state.host = { fingerprint, level: tone.level, at: now };
        sent.host = true;
      }
    }
  } catch (err) {
    console.warn('[ops-watch] host', err?.message || err);
  }

  saveState(state);
  return sent;
}
