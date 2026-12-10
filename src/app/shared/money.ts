const MAX_CENTS = 100_000_000;

/** Parses a dollar entry such as "25" or "25.50" into integer cents. */
export function dollarsToCents(value: string): number | null {
  const match = /^(\d+)\.(\d{1,2})$|^(\d+)$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const whole = Number(match[1] ?? match[3]);
  const fraction = match[2] ? Number(match[2].padEnd(2, '0')) : 0;
  const cents = whole * 100 + fraction;
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > MAX_CENTS) {
    return null;
  }
  return cents;
}

export function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  const whole = Math.trunc(absolute / 100).toLocaleString('en-US');
  const fraction = String(absolute % 100).padStart(2, '0');
  return `${sign}$${whole}.${fraction}`;
}
