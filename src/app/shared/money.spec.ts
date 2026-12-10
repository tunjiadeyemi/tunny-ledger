import { describe, expect, it } from 'vitest';

import { dollarsToCents, formatCents } from './money';

describe('dollarsToCents', () => {
  it('converts dollar entries into integer cents', () => {
    expect(dollarsToCents('25')).toBe(2_500);
    expect(dollarsToCents('25.5')).toBe(2_550);
    expect(dollarsToCents('25.50')).toBe(2_550);
    expect(dollarsToCents('0.01')).toBe(1);
  });

  it('rejects blank, fractional cents, and zero', () => {
    expect(dollarsToCents('')).toBeNull();
    expect(dollarsToCents('25.501')).toBeNull();
    expect(dollarsToCents('0')).toBeNull();
    expect(dollarsToCents('0.00')).toBeNull();
    expect(dollarsToCents('12.3.4')).toBeNull();
  });
});

describe('formatCents', () => {
  it('prints a signed dollar amount from integer cents', () => {
    expect(formatCents(2_550)).toBe('$25.50');
    expect(formatCents(-1_250_00)).toBe('-$1,250.00');
  });
});
