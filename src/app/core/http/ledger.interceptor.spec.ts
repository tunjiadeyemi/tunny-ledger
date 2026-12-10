import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionStore } from '@/core/auth/session-store';
import { LedgerApi } from './ledger-api';
import { LEDGER_RETRY_DELAYS_MS, ledgerInterceptor } from './ledger.interceptor';
import { AuthResponse } from './ledger.models';

function waitForTimers(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function auth(accessToken: string, refreshToken: string): AuthResponse {
  return {
    accessToken,
    refreshToken,
    expiresIn: 45,
    tokenType: 'Bearer',
    account: {
      email: 'ada@ledger.test',
      displayName: 'Ada Okonkwo',
      accountMask: '•••• 4412',
    },
  };
}

describe('ledgerInterceptor', () => {
  let api: LedgerApi;
  let httpMock: HttpTestingController;
  let session: SessionStore;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LEDGER_RETRY_DELAYS_MS, useValue: [0, 0] },
        provideHttpClient(withInterceptors([ledgerInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    api = TestBed.inject(LedgerApi);
    httpMock = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionStore);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('sends the in-memory access token and leaves login unauthenticated', () => {
    session.adopt(auth('access-1', 'refresh-1'));
    api.wallet().subscribe();
    const wallet = httpMock.expectOne('/api/wallet');
    expect(wallet.request.headers.get('Authorization')).toBe('Bearer access-1');
    wallet.flush({ balanceCents: 100, currency: 'USD', accountMask: '•••• 4412' });

    api.login('ada@ledger.test', 'nope').subscribe({ error: () => undefined });
    const login = httpMock.expectOne('/api/auth/login');
    expect(login.request.headers.has('Authorization')).toBe(false);
    login.flush(
      { error: 'invalid_credentials', message: 'That email and password do not match a ledger account.' },
      { status: 401, statusText: 'Unauthorized' },
    );
    httpMock.expectNone('/api/auth/refresh');
  });

  it('refreshes once when two requests are rejected together', () => {
    session.adopt(auth('expired', 'refresh-1'));
    const seen: string[] = [];
    api.wallet().subscribe((wallet) => seen.push(`wallet:${wallet.balanceCents}`));
    api.transactions().subscribe((page) => seen.push(`transactions:${page.total}`));

    const rejected = httpMock.match((request) => request.url !== '/api/auth/refresh');
    expect(rejected).toHaveLength(2);
    for (const request of rejected) {
      request.flush(
        { error: 'token_expired', message: 'The access token expired.' },
        { status: 401, statusText: 'Unauthorized' },
      );
    }

    const refresh = httpMock.expectOne('/api/auth/refresh');
    expect(refresh.request.body).toEqual({ refreshToken: 'refresh-1' });
    expect(refresh.request.headers.has('Authorization')).toBe(false);
    refresh.flush(auth('fresh', 'refresh-1'));

    const retried = httpMock.match((request) => request.url !== '/api/auth/refresh');
    expect(retried.map((request) => request.request.headers.get('Authorization'))).toEqual([
      'Bearer fresh',
      'Bearer fresh',
    ]);
    retried[0]?.flush({ balanceCents: 640_000, currency: 'USD', accountMask: '•••• 4412' });
    retried[1]?.flush({ items: [], total: 120, limit: 40, offset: 0 });
    expect(seen).toEqual(['wallet:640000', 'transactions:120']);
    expect(session.accessToken()).toBe('fresh');
  });

  it('retries a GET after a 500 and does not retry a transfer', async () => {
    session.adopt(auth('access-1', 'refresh-1'));
    let balance = 0;
    api.wallet().subscribe((wallet) => {
      balance = wallet.balanceCents;
    });

    httpMock.expectOne('/api/wallet').flush(
      { error: 'upstream_unavailable', message: 'The ledger service failed while reading.' },
      { status: 500, statusText: 'Server Error' },
    );
    await waitForTimers();
    httpMock.expectOne('/api/wallet').flush({
      balanceCents: 500,
      currency: 'USD',
      accountMask: '•••• 4412',
    });
    expect(balance).toBe(500);

    let failed = false;
    api.transfer({ recipient: 'Linden Market', amountCents: 100 }, 'transfer-key-0001').subscribe({
      error: () => {
        failed = true;
      },
    });
    httpMock.expectOne('/api/transfers').flush(
      { error: 'upstream_unavailable', message: 'The ledger service failed before completing the request.' },
      { status: 500, statusText: 'Server Error' },
    );
    await waitForTimers();
    httpMock.expectNone('/api/transfers');
    expect(failed).toBe(true);
  });

  it('signs out when the refresh token is rejected', () => {
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    session.adopt(auth('expired', 'refresh-1'));
    api.wallet().subscribe({ error: () => undefined });

    httpMock.expectOne('/api/wallet').flush(
      { error: 'token_expired', message: 'The access token expired.' },
      { status: 401, statusText: 'Unauthorized' },
    );
    httpMock.expectOne('/api/auth/refresh').flush(
      { error: 'token_expired', message: 'The refresh token is missing or expired. Sign in again.' },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(session.signedIn()).toBe(false);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/sign-in');
  });
});
