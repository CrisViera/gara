import { getIdentity } from '../identity/context.js';
import { userHasCrowdsec } from '../identity/capabilities.js';
import { config } from '../config.js';
import {
  crowdsecBan,
  crowdsecCanWrite,
  crowdsecConfigured,
  crowdsecDashboard,
  crowdsecLookup,
  crowdsecUnban,
} from '../crowdsec/client.js';

function assertCrowdsecAccess() {
  if (config.dryRun) return;
  const user = getIdentity()?.user;
  if (!userHasCrowdsec(user)) {
    const err = new Error('No tienes permiso para CrowdSec.');
    err.code = 'FORBIDDEN';
    throw err;
  }
}

export async function crowdsecStatus() {
  assertCrowdsecAccess();
  if (config.dryRun) {
    return { dry_run: true, app: 'crowdsec', mensaje: 'Dry-run: consultaría CrowdSec.' };
  }
  const data = await crowdsecDashboard();
  return { app: 'crowdsec', ...data };
}

export async function crowdsecSearchIp(args = {}) {
  assertCrowdsecAccess();
  const ip = args.ip || args.query || '';
  if (config.dryRun) {
    return { dry_run: true, app: 'crowdsec', mensaje: `Dry-run: miraría si ${ip || 'esa IP'} está baneada.` };
  }
  return { app: 'crowdsec', ...(await crowdsecLookup(ip)) };
}

export async function crowdsecRemoveBan(args = {}) {
  assertCrowdsecAccess();
  const ip = args.ip || '';
  if (config.dryRun) {
    return { dry_run: true, app: 'crowdsec', mensaje: `Dry-run: quitaría el ban de ${ip || 'esa IP'}.` };
  }
  return { app: 'crowdsec', ...(await crowdsecUnban(ip)) };
}

export async function crowdsecAddBan(args = {}) {
  assertCrowdsecAccess();
  const ip = args.ip || '';
  if (config.dryRun) {
    return {
      dry_run: true,
      app: 'crowdsec',
      mensaje: `Dry-run: bloquearía ${ip || 'esa IP'} ${args.duration || '4h'}.`,
    };
  }
  return {
    app: 'crowdsec',
    ...(await crowdsecBan(ip, { duration: args.duration, reason: args.reason })),
  };
}

export { crowdsecConfigured, crowdsecCanWrite };
