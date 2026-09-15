#!/usr/bin/env node
/**
 * Otorga una capability a un usuario por email (persistido en identity.json).
 * Uso: node scripts/grant-capability.js email@dominio.com [capability]
 * Capabilities: analytics | analytics:product | analytics:ops | analytics:users
 * CrowdSec y OpenAI no se otorgan por capability: van por GARA_OPS_EMAILS.
 */
import { grantCapability } from '../src/identity/store.js';
import { CAPABILITIES } from '../src/identity/capabilities.js';

const email = process.argv[2];
const capability = process.argv[3] || CAPABILITIES.ANALYTICS;

if (!email) {
  console.error('Uso: node scripts/grant-capability.js <email> [capability]');
  process.exit(1);
}

try {
  const user = grantCapability(email, capability);
  console.log(`OK: ${user.email} → capabilities [${user.capabilities.join(', ')}]`);
} catch (err) {
  console.error(err.message || err);
  process.exit(1);
}
