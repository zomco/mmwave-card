const NUMERIC_LITERAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** Positive finite centimetres, or null when the HA state is not a bare number. */
export function finiteCentimetres(
  state: { state: string; attributes?: Record<string, unknown> } | undefined,
): number | null {
  if (!state) return null;
  const raw = typeof state.state === 'string' ? state.state.trim() : '';
  if (!raw || !NUMERIC_LITERAL.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = String(state.attributes?.unit_of_measurement ?? '')
    .trim()
    .toLowerCase();
  if (unit === 'cm' || unit === '') return value;
  if (unit === 'm') return value * 100;
  if (unit === 'mm') return value / 10;
  return null;
}
