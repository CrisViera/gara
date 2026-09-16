function money(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  return v.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
}

export async function easyoutGetAvailable({ apiFetch, dryRun }) {
  if (dryRun) {
    return {
      dry_run: true,
      mensaje: 'Dry-run: consultaría cuánto puedes gastar en Easyout.',
    };
  }
  const data = await apiFetch('easyout', '/v1/cashflow');
  const today = data?.available_today ?? data?.available;
  const plan = data?.month_budget ?? data?.budget_available;
  const daily = data?.safe_daily ?? data?.daily_pace;
  const bits = [
    today != null ? `Hoy puedes gastar ${money(today)}` : null,
    plan != null ? `del plan del mes quedan ${money(plan)}` : null,
    daily != null && Number(daily) > 0 ? `≈ ${money(daily)}/día` : null,
  ].filter(Boolean);
  return {
    app: 'easyout',
    available_today: today,
    month_budget: plan,
    daily_pace: daily,
    days_remaining: data?.days_remaining,
    message: data?.message || null,
    mensaje: bits.join('; ') || data?.message || 'Ya tengo tu cifra de Easyout.',
  };
}

export async function easyoutAddExpense(args = {}, { apiFetch, dryRun }) {
  const description = String(args.description || args.concepto || 'Gasto').trim() || 'Gasto';
  const amount = Math.abs(Number(args.amount ?? args.importe));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { needs_context: true, question: '¿Cuánto has gastado?', await: 'amount' };
  }
  if (dryRun) {
    return {
      dry_run: true,
      mensaje: `Dry-run: apuntaría ${money(amount)} (${description}) en Easyout.`,
    };
  }
  const kind = String(args.kind || 'variable').toLowerCase();
  const body = {
    description: description.slice(0, 500),
    amount,
    kind: ['fixed', 'variable', 'savings'].includes(kind) ? kind : 'variable',
    source: 'manual',
    charged: args.charged !== false,
    booked_at: args.booked_at || new Date().toISOString().slice(0, 10),
  };

  const data = await apiFetch('easyout', '/v1/transactions', { method: 'POST', body });
  return {
    app: 'easyout',
    id: data?.id,
    description,
    amount: -amount,
    mensaje: `Apuntado en Easyout: ${description} · ${money(amount)}.`,
    _gara: { id: data?.id || null },
  };
}

export async function easyoutAddIncome(args = {}, { apiFetch, dryRun }) {
  const description = String(args.description || args.concepto || 'Ingreso').trim() || 'Ingreso';
  const amount = Math.abs(Number(args.amount ?? args.importe));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { needs_context: true, question: '¿Cuánto has ingresado?', await: 'amount' };
  }
  if (dryRun) {
    return {
      dry_run: true,
      mensaje: `Dry-run: apuntaría un ingreso de ${money(amount)} en Easyout.`,
    };
  }
  const body = {
    description: description.slice(0, 500),
    amount,
    kind: 'income',
    source: 'manual',
    charged: true,
    booked_at: args.booked_at || new Date().toISOString().slice(0, 10),
  };

  const data = await apiFetch('easyout', '/v1/transactions', { method: 'POST', body });
  return {
    app: 'easyout',
    id: data?.id,
    description,
    amount,
    mensaje: `Ingreso apuntado en Easyout: ${description} · ${money(amount)}.`,
    _gara: { id: data?.id || null },
  };
}
