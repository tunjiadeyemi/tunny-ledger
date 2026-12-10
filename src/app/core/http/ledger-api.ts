import { HttpClient } from '@angular/common/http';
import { Service, inject } from '@angular/core';

import { Observable, map, tap } from 'rxjs';

import { SessionStore } from '@/core/auth/session-store';
import {
  AuthResponse,
  TransactionPageResponse,
  TransferResponse,
  WalletResponse,
} from './ledger.models';

@Service()
export class LedgerApi {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionStore);

  login(email: string, password: string): Observable<void> {
    return this.http.post<AuthResponse>('/api/auth/login', { email, password }).pipe(
      tap((response) => this.session.adopt(response)),
      map(() => undefined),
    );
  }

  wallet(): Observable<WalletResponse> {
    return this.http.get<WalletResponse>('/api/wallet');
  }

  transactions(limit = 40): Observable<TransactionPageResponse> {
    return this.http.get<TransactionPageResponse>('/api/transactions', {
      params: { limit },
    });
  }

  transfer(
    body: { recipient: string; amountCents: number },
    idempotencyKey: string,
  ): Observable<TransferResponse> {
    return this.http.post<TransferResponse>('/api/transfers', body, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }
}
