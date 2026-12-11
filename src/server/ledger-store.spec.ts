import { describe, expect, it } from 'vitest';

import {
  ACCESS_TOKEN_TTL_MS,
  DEMO_EMAIL,
  DEMO_PASSWORD,
  LedgerStore,
} from './ledger-store';

describe('LedgerStore', () => {
  it('keeps a reconciled history and a positive balance', () => {
    const store = new LedgerStore(() => Date.parse('2026-06-01T12:00:00.000Z'));
    const page = store.listTransactions({ q: '', limit: 2_000, offset: 0 });
    expect(page.total).toBe(2_000);
    expect(page.items).toHaveLength(2_000);

    let balance = 640_000;
    for (const transaction of [...page.items].reverse()) {
      balance += transaction.amountCents;
      expect(transaction.balanceAfterCents).toBe(balance);
    }
    expect(store.wallet().balanceCents).toBe(balance);
    expect(balance).toBeGreaterThan(100_000);
  });

  it('filters transactions by counterparty', () => {
    const store = new LedgerStore(() => Date.parse('2026-06-01T12:00:00.000Z'));
    const page = store.listTransactions({ q: 'harbor rent', limit: 50, offset: 0 });
    expect(page.total).toBeGreaterThan(0);
    expect(page.items.every((item) => item.counterparty === 'Harbor Rent')).toBe(true);
  });

  it('expires the access token and issues a new one from the refresh token', () => {
    let now = 1_700_000_000_000;
    const store = new LedgerStore(() => now);
    const session = store.login(DEMO_EMAIL, DEMO_PASSWORD);
    expect(session).not.toBeNull();
    expect(store.readSession(session!.accessToken)).toEqual({ userId: DEMO_EMAIL });

    now += ACCESS_TOKEN_TTL_MS + 1;
    expect(store.readSession(session!.accessToken)).toBe('expired');
    expect(store.readSession(session!.accessToken)).toBe('expired');

    const refreshed = store.refresh(session!.refreshToken);
    expect(refreshed?.accessToken).not.toBe(session!.accessToken);
    expect(store.readSession(refreshed!.accessToken)).toEqual({ userId: DEMO_EMAIL });
    expect(store.login('ada@ledger.test', 'wrong-password')).toBeNull();
  });

  it('debits once when the same idempotency key is submitted again', () => {
    const store = new LedgerStore(() => Date.parse('2026-06-01T12:00:00.000Z'));
    const session = store.login(DEMO_EMAIL, DEMO_PASSWORD)!;
    const before = store.wallet().balanceCents;
    const first = store.transfer(session.userId, {
      recipient: 'Linden Market',
      amountCents: 2_500,
      idempotencyKey: 'transfer-key-001',
    });
    const second = store.transfer(session.userId, {
      recipient: 'Linden Market',
      amountCents: 2_500,
      idempotencyKey: 'transfer-key-001',
    });

    expect(first.ok && first.status).toBe(201);
    expect(second.ok && second.receipt.replayed).toBe(true);
    expect(store.wallet().balanceCents).toBe(before - 2_500);
    if (first.ok && second.ok) {
      expect(second.receipt.id).toBe(first.receipt.id);
      expect(second.receipt.balanceCents).toBe(before - 2_500);
    }
  });

  it('rejects a reused key for a different transfer without moving money', () => {
    const store = new LedgerStore(() => Date.parse('2026-06-01T12:00:00.000Z'));
    const session = store.login(DEMO_EMAIL, DEMO_PASSWORD)!;
    store.transfer(session.userId, {
      recipient: 'Linden Market',
      amountCents: 2_500,
      idempotencyKey: 'transfer-key-002',
    });
    const balance = store.wallet().balanceCents;
    const mismatch = store.transfer(session.userId, {
      recipient: 'Linden Market',
      amountCents: 9_999,
      idempotencyKey: 'transfer-key-002',
    });

    expect(mismatch).toMatchObject({ ok: false, status: 409, error: 'idempotency_mismatch' });
    expect(store.wallet().balanceCents).toBe(balance);
  });

  it('does not remember a transfer that failed for insufficient funds', () => {
    const store = new LedgerStore(() => Date.parse('2026-06-01T12:00:00.000Z'));
    const session = store.login(DEMO_EMAIL, DEMO_PASSWORD)!;
    const balance = store.wallet().balanceCents;
    const failed = store.transfer(session.userId, {
      recipient: 'Linden Market',
      amountCents: balance + 1,
      idempotencyKey: 'transfer-key-003',
    });
    const paid = store.transfer(session.userId, {
      recipient: 'Linden Market',
      amountCents: 1_000,
      idempotencyKey: 'transfer-key-003',
    });

    expect(failed).toMatchObject({ ok: false, status: 422, error: 'insufficient_funds' });
    expect(paid.ok && paid.status).toBe(201);
    expect(store.wallet().balanceCents).toBe(balance - 1_000);
  });
});
