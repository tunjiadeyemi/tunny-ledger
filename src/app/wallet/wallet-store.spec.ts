import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SessionStore } from '@/core/auth/session-store';
import { TransactionResponse, TransferResponse } from '@/core/http/ledger.models';
import { WalletStore } from './wallet-store';

function receipt(balanceCents: number): TransferResponse {
  return {
    id: 'transfer-1',
    recipient: 'Linden Market',
    amountCents: 1_250,
    balanceCents,
    createdAt: '2026-12-11T01:00:00.000Z',
    replayed: false,
    transaction: transaction('txn-linden', 'Linden Market'),
  };
}

function transaction(id: string, counterparty: string): TransactionResponse {
  return {
    id,
    postedAt: '2026-12-10T12:00:00.000Z',
    description: `Payment to ${counterparty}`,
    counterparty,
    amountCents: -1000,
    balanceAfterCents: 500_000,
    accountMask: '•••• 1822',
  };
}

describe('WalletStore', () => {
  let store: WalletStore;
  let httpMock: HttpTestingController;
  let session: SessionStore;

  function expectTransactions(query = '') {
    return httpMock.expectOne(
      (request) =>
        request.url === '/api/transactions' && (request.params.get('q') ?? '') === query,
    );
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    session = TestBed.inject(SessionStore);
    session.adopt({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresIn: 45,
      tokenType: 'Bearer',
      account: {
        email: 'ada@ledger.test',
        displayName: 'Ada Okonkwo',
        accountMask: '•••• 4412',
      },
    });
    store = TestBed.inject(WalletStore);
    httpMock = TestBed.inject(HttpTestingController);
    TestBed.flushEffects();
  });

  afterEach(() => {
    store.clear();
    httpMock.verify({ ignoreCancelled: true });
  });

  it('keeps one balance for every reader', () => {
    store.load();
    httpMock.expectOne('/api/wallet').flush({
      balanceCents: 513_729,
      currency: 'USD',
      accountMask: '•••• 4412',
    });
    expectTransactions().flush({
      items: [transaction('rent', 'Harbor Rent')],
      total: 1,
      limit: 40,
      offset: 0,
    });

    expect(store.wallet()?.balanceCents).toBe(513_729);
    expect(store.transactions().map((item) => item.id)).toEqual(['rent']);
    expect(store.status()).toBe('ready');
  });

  it('drops a slow activity response when the filter changes', () => {
    store.load();
    httpMock.expectOne('/api/wallet').flush({
      balanceCents: 513_729,
      currency: 'USD',
      accountMask: '•••• 4412',
    });
    const stale = expectTransactions();

    store.setQuery('harbor');
    expect(stale.cancelled).toBe(true);

    const current = expectTransactions('harbor');
    current.flush({
      items: [transaction('harbor', 'Harbor Rent')],
      total: 1,
      limit: 40,
      offset: 0,
    });

    expect(store.transactions().map((item) => item.id)).toEqual(['harbor']);
    expect(store.wallet()?.balanceCents).toBe(513_729);
  });

  it('keeps the last server balance until the transfer receipt replaces it', () => {
    store.load();
    httpMock.expectOne('/api/wallet').flush({
      balanceCents: 513_729,
      currency: 'USD',
      accountMask: '•••• 4412',
    });
    expectTransactions().flush({
      items: [transaction('rent', 'Harbor Rent')],
      total: 1,
      limit: 40,
      offset: 0,
    });

    store.load();
    const staleBalance = httpMock.expectOne('/api/wallet');
    const staleActivity = expectTransactions();
    store.beginTransfer({ recipient: 'Linden Market', amountCents: 1_250 });

    expect(store.pending()?.amountCents).toBe(1_250);
    expect(store.wallet()?.balanceCents).toBe(513_729);

    store.applyTransfer(receipt(500_000));

    expect(staleBalance.cancelled).toBe(true);
    expect(staleActivity.cancelled).toBe(true);
    expect(store.pending()).toBeNull();
    expect(store.wallet()?.balanceCents).toBe(500_000);
    expect(store.transactions().map((item) => item.id)).toEqual(['txn-linden', 'rent']);
  });

  it('drops a pending transfer without changing the balance', () => {
    store.load();
    httpMock.expectOne('/api/wallet').flush({
      balanceCents: 513_729,
      currency: 'USD',
      accountMask: '•••• 4412',
    });
    expectTransactions().flush({ items: [], total: 0, limit: 40, offset: 0 });
    store.beginTransfer({ recipient: 'Linden Market', amountCents: 1_250 });
    store.failTransfer();

    expect(store.pending()).toBeNull();
    expect(store.wallet()?.balanceCents).toBe(513_729);
  });

  it('clears the shared balance when the session ends', () => {
    store.load();
    const wallet = httpMock.expectOne('/api/wallet');
    const activity = expectTransactions();
    session.clear();
    TestBed.flushEffects();

    expect(wallet.cancelled).toBe(true);
    expect(activity.cancelled).toBe(true);
    expect(store.wallet()).toBeNull();
    expect(store.transactions()).toEqual([]);
  });
});
