import { Router } from 'express';
import { requireGaraApiKey } from '../auth/index.js';
import { fetchMediaHealth } from '../adapters/mediatools.js';
import { config } from '../config.js';

const router = Router();

router.use(requireGaraApiKey);

router.get('/media/capabilities', async (_req, res) => {
  try {
    const health = await fetchMediaHealth();
    res.json({
      ok: health.ok,
      appUrl: config.apps.mediatools?.appUrl || null,
      formats: health.formats || [],
      imageFormats: health.imageFormats || [],
      documentOperations: health.documentOperations || [],
      libreOffice: health.libreOffice,
      sharp: health.sharp,
      presets: {
        audio: ['mp3', 'm4a', 'aac', 'ogg', 'flac', 'wav'],
        image: ['png', 'webp', 'jpg', 'avif'],
        document: ['pdf', 'docx'],
      },
    });
  } catch (err) {
    res.status(503).json({
      ok: false,
      error: err.message,
      appUrl: config.apps.mediatools?.appUrl || null,
      presets: {
        audio: ['mp3'],
        image: ['png', 'webp'],
        document: ['pdf'],
      },
    });
  }
});

export default router;
