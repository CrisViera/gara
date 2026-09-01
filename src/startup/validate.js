import { config } from '../config.js';

/**
 * Falla al arrancar en producción si faltan secretos o dry-run está activo.
 */
export function validateStartup(cfg = config) {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) return;

  const errors = [];
  if (cfg.dryRun) {
    errors.push('GARA_DRY_RUN no puede ser true en producción');
  }
  if (!cfg.llmApiKey) {
    errors.push('Falta OPENAI_API_KEY o GROQ_API_KEY');
  }
  if (!cfg.jwtSecret || cfg.jwtSecret === 'gara-dev-jwt-change-me' || cfg.jwtSecret.length < 24) {
    errors.push('GARA_JWT_SECRET debe ser un secreto fuerte (≥24 caracteres)');
  }
  if (!cfg.identityVaultKey || cfg.identityVaultKey.length < 16) {
    errors.push('GARA_VAULT_KEY es obligatorio en producción');
  }

  if (errors.length) {
    throw new Error(`Validación de arranque:\n- ${errors.join('\n- ')}`);
  }
}
