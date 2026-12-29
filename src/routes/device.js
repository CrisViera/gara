import { Router } from 'express';
import { requireGaraApiKey } from '../auth/index.js';
import { requireGaraSession } from '../identity/session.js';
import { bearerFromRequest } from '../device/deviceAuth.js';
import {
  consumePairingCode,
  createPairingCode,
  findActiveDeviceByToken,
  listDevices,
  publicDevice,
  revokeDevice,
  touchDevice,
} from '../device/deviceStore.js';
import {
  claimNextCommand,
  completeCommand,
  listUserCommands,
} from '../device/commandStore.js';
import { rateLimit } from '../device/rateLimit.js';

const router = Router();

function sendError(res, err) {
  const status = err.status || 500;
  return res.status(status).json({
    error: err.message || 'Error del iPhone Bridge',
    code: err.code || 'DEVICE_ERROR',
  });
}

function clientKey(req) {
  return String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'ip')
    .split(',')[0]
    .trim();
}

function requireDevice(req, res, next) {
  try {
    rateLimit({ key: `dev:${clientKey(req)}`, limit: 60, windowMs: 60_000 });
    const token = bearerFromRequest(req);
    const device = findActiveDeviceByToken(token);
    if (!device) {
      return res.status(401).json({
        error: 'Token de dispositivo no válido o revocado.',
        code: 'DEVICE_AUTH_INVALID',
      });
    }
    req.garaDevice = touchDevice(device.id) || device;
    return next();
  } catch (err) {
    return sendError(res, err);
  }
}

router.post('/device/pair', (req, res) => {
  try {
    rateLimit({ key: `pair:${clientKey(req)}`, limit: 10, windowMs: 60_000 });
    const paired = consumePairingCode(req.body?.code, { name: req.body?.name });
    res.status(201).json({
      ok: true,
      device: paired.device,
      token: paired.token,
    });
  } catch (err) {
    return sendError(res, err);
  }
});

function sendNextCommand(req, res) {
  try {
    const claimed = claimNextCommand(req.garaDevice.id);
    if (!claimed) {
      return res.json({ ok: true, command: null });
    }
    return res.json({ ok: true, command: claimed.command });
  } catch (err) {
    return sendError(res, err);
  }
}

router.get('/device/commands/next', requireDevice, sendNextCommand);
router.post('/device/commands/next', requireDevice, sendNextCommand);

router.post('/device/commands/:id/result', requireDevice, (req, res) => {
  try {
    const body = req.body || {};
    const done = completeCommand({
      deviceId: req.garaDevice.id,
      commandId: req.params.id,
      nonce: body.nonce,
      claimToken: body.claimToken || body.claim_token,
      ok: body.ok !== false && body.success !== false,
      result: {
        ok: body.ok !== false && body.success !== false,
        message: body.message || body.mensaje,
        battery: body.battery,
        detail: body.detail,
      },
    });
    return res.json({ ok: true, command: done });
  } catch (err) {
    return sendError(res, err);
  }
});

router.post('/device/heartbeat', requireDevice, (req, res) => {
  res.json({
    ok: true,
    device: publicDevice(req.garaDevice),
  });
});

router.get('/devices', requireGaraApiKey, requireGaraSession, (req, res) => {
  res.json({
    devices: listDevices(req.garaUser.id),
    commands: listUserCommands(req.garaUser.id, { limit: 8 }),
  });
});

router.post('/devices/pair-code', requireGaraApiKey, requireGaraSession, (req, res) => {
  try {
    const pairing = createPairingCode(req.garaUser.id, { name: req.body?.name });
    res.status(201).json({
      code: pairing.code,
      expiresAt: pairing.expiresAt,
      ttlMs: pairing.ttlMs,
    });
  } catch (err) {
    return sendError(res, err);
  }
});

router.delete('/devices/:id', requireGaraApiKey, requireGaraSession, (req, res) => {
  const revoked = revokeDevice(req.garaUser.id, req.params.id);
  if (!revoked) {
    return res.status(404).json({ error: 'Dispositivo no encontrado.', code: 'DEVICE_NOT_FOUND' });
  }
  res.json({ ok: true, device: revoked, devices: listDevices(req.garaUser.id) });
});

export default router;
