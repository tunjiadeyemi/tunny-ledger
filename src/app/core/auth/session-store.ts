import { HttpBackend, HttpClient } from '@angular/common/http';
import { Service, computed, inject, signal } from '@angular/core';

import { Observable, finalize, map, shareReplay, tap, throwError } from 'rxjs';

import { AuthResponse, LedgerAccount } from '@/core/http/ledger.models';

/** Access and refresh tokens stay in memory. Reloading the page signs the user out. */
@Service()
export class SessionStore {
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly accessTokenState = signal<string | null>(null);
  private readonly refreshTokenState = signal<string | null>(null);
  private readonly accountState = signal<LedgerAccount | null>(null);
  private refreshInFlight: Observable<string> | null = null;

  readonly accessToken = this.accessTokenState.asReadonly();
  readonly account = this.accountState.asReadonly();
  readonly signedIn = computed(() => this.refreshTokenState() !== null);

  adopt(response: AuthResponse): void {
    this.accessTokenState.set(response.accessToken);
    this.refreshTokenState.set(response.refreshToken);
    this.accountState.set(response.account);
  }

  clear(): void {
    this.accessTokenState.set(null);
    this.refreshTokenState.set(null);
    this.accountState.set(null);
    this.refreshInFlight = null;
  }

  /** One refresh request, shared by every caller that arrives while it is in flight. */
  refresh(): Observable<string> {
    const refreshToken = this.refreshTokenState();
    if (!refreshToken) {
      return throwError(() => new Error('No refresh token'));
    }
    this.refreshInFlight ??= this.http.post<AuthResponse>('/api/auth/refresh', { refreshToken }).pipe(
      tap((response) => this.adopt(response)),
      map((response) => response.accessToken),
      finalize(() => {
        this.refreshInFlight = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.refreshInFlight;
  }
}
