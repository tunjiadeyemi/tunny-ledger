import { Service, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';

import { EMPTY, Subject, catchError, filter, map, of, switchMap } from 'rxjs';

import { SessionStore } from '@/core/auth/session-store';
import { apiErrorMessage } from '@/core/http/api-error';
import { LedgerApi } from '@/core/http/ledger-api';
import { TransactionResponse, WalletResponse } from '@/core/http/ledger.models';

/**
 * One balance for the header and the wallet card.
 * A new activity search unsubscribes the previous one, so a slow response cannot overwrite a newer filter.
 */
@Service()
export class WalletStore {
  private readonly api = inject(LedgerApi);
  private readonly session = inject(SessionStore);
  private readonly balanceRequests = new Subject<void | null>();
  private readonly activityRequests = new Subject<string | null>();
  private balanceReady = false;
  private activityReady = false;
  private failed = false;

  readonly wallet = signal<WalletResponse | null>(null);
  readonly transactions = signal<TransactionResponse[]>([]);
  readonly query = signal('');
  readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  readonly errorMessage = signal('');
  readonly activityError = signal('');
  readonly activityPending = signal(false);

  constructor() {
    this.balanceRequests
      .pipe(
        switchMap((request) =>
          request === null
            ? EMPTY
            : this.api.wallet().pipe(
                map((wallet) => ({ ok: true as const, wallet })),
                catchError((error: unknown) => of({ ok: false as const, error })),
              ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        if (!result.ok) {
          if (this.wallet() === null) {
            this.failed = true;
            this.status.set('error');
            this.errorMessage.set(apiErrorMessage(result.error, 'The wallet could not be loaded.'));
          }
          return;
        }
        if (this.failed) {
          return;
        }
        this.wallet.set(result.wallet);
        this.balanceReady = true;
        this.markReady();
      });

    this.activityRequests
      .pipe(
        switchMap((query) =>
          query === null
            ? EMPTY
            : this.api.transactions(query).pipe(
                map((page) => ({ ok: true as const, items: page.items })),
                catchError((error: unknown) => of({ ok: false as const, error })),
              ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        this.activityPending.set(false);
        if (!result.ok) {
          if (!this.activityReady && this.wallet() === null) {
            this.failed = true;
            this.status.set('error');
            this.errorMessage.set(apiErrorMessage(result.error, 'The wallet could not be loaded.'));
          } else {
            this.activityError.set(apiErrorMessage(result.error, 'The activity could not be loaded.'));
          }
          return;
        }
        if (this.failed) {
          return;
        }
        this.transactions.set(result.items);
        this.activityError.set('');
        this.activityReady = true;
        this.markReady();
      });

    toObservable(this.session.signedIn)
      .pipe(
        filter((signedIn) => !signedIn),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.clear());
  }

  load(): void {
    this.failed = false;
    this.errorMessage.set('');
    this.activityError.set('');
    if (this.wallet() === null) {
      this.status.set('loading');
      this.balanceReady = false;
      this.activityReady = false;
    } else {
      this.activityPending.set(true);
    }
    this.balanceRequests.next();
    this.activityRequests.next(this.query().trim());
  }

  setQuery(query: string): void {
    this.query.set(query);
    this.activityError.set('');
    if (this.status() === 'ready') {
      this.activityPending.set(true);
    }
    this.activityRequests.next(query.trim());
  }

  retryActivity(): void {
    this.activityError.set('');
    this.activityPending.set(true);
    this.activityRequests.next(this.query().trim());
  }

  clear(): void {
    this.failed = false;
    this.balanceReady = false;
    this.activityReady = false;
    this.wallet.set(null);
    this.transactions.set([]);
    this.query.set('');
    this.status.set('loading');
    this.errorMessage.set('');
    this.activityError.set('');
    this.activityPending.set(false);
    this.balanceRequests.next(null);
    this.activityRequests.next(null);
  }

  private markReady(): void {
    if (this.balanceReady && this.activityReady) {
      this.status.set('ready');
    }
  }
}
