import { Router } from 'express';
import { readConversion } from '../adapters/mediatools.js';
import { requireGaraApiKey } from '../auth/index.js';
import { requireGaraSession } from '../identity/session.js';

const router = Router();

router.use(requireGaraApiKey);
router.use(requireGaraSession);

router.get('/downloads/:id', async (req, res) => {
  try {
    const hit = await readConversion(req.garaUser.id, req.params.id);
    if (!hit) {
      return res.status(404).json({ error: 'Archivo no encontrado o caducado.' });
    }
    res.setHeader('Content-Type', hit.mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${hit.filename.replace(/"/g, '')}"`);
    res.send(hit.buffer);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Error al descargar.' });
  }
});

export default router;
