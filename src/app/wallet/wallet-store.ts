import { Service, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';

import { EMPTY, Subject, catchError, filter, map, of, switchMap } from 'rxjs';

import { SessionStore } from '@/core/auth/session-store';
import { apiErrorMessage } from '@/core/http/api-error';
import { LedgerApi } from '@/core/http/ledger-api';
import { TransactionResponse, TransferResponse, WalletResponse } from '@/core/http/ledger.models';

export interface PendingTransfer {
  recipient: string;
  amountCents: number;
}

interface BalanceTicket {
  generation: number;
}

interface ActivityTicket extends BalanceTicket {
  query: string;
}

/**
 * One balance for the header and the wallet card.
 * A new activity search unsubscribes the previous one, so a slow response cannot overwrite a newer filter.
 * A transfer bumps the generation, so a balance read that started earlier is ignored.
 */
@Service()
export class WalletStore {
  private readonly api = inject(LedgerApi);
  private readonly session = inject(SessionStore);
  private readonly balanceRequests = new Subject<BalanceTicket | null>();
  private readonly activityRequests = new Subject<ActivityTicket | null>();
  private balanceGeneration = 0;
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
  readonly pending = signal<PendingTransfer | null>(null);

  constructor() {
    this.balanceRequests
      .pipe(
        switchMap((request) =>
          request === null
            ? EMPTY
            : this.api.wallet().pipe(
                map((wallet) => ({ ok: true as const, generation: request.generation, wallet })),
                catchError((error: unknown) =>
                  of({ ok: false as const, generation: request.generation, error }),
                ),
              ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        if (result.generation !== this.balanceGeneration) {
          return;
        }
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
        switchMap((request) =>
          request === null
            ? EMPTY
            : this.api.transactions(request.query, 2_000).pipe(
                map((page) => ({
                  ok: true as const,
                  generation: request.generation,
                  items: page.items,
                })),
                catchError((error: unknown) =>
                  of({ ok: false as const, generation: request.generation, error }),
                ),
              ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        if (result.generation !== this.balanceGeneration) {
          return;
        }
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
    this.balanceRequests.next({ generation: this.balanceGeneration });
    this.activityRequests.next({ generation: this.balanceGeneration, query: this.query().trim() });
  }

  setQuery(query: string): void {
    this.query.set(query);
    this.activityError.set('');
    if (this.status() === 'ready') {
      this.activityPending.set(true);
    }
    this.activityRequests.next({ generation: this.balanceGeneration, query: query.trim() });
  }

  retryActivity(): void {
    this.activityError.set('');
    this.activityPending.set(true);
    this.activityRequests.next({
      generation: this.balanceGeneration,
      query: this.query().trim(),
    });
  }

  /** Shows the transfer as pending without changing the balance. */
  beginTransfer(transfer: PendingTransfer): void {
    this.pending.set(transfer);
  }

  /** Drops the pending transfer. The last server balance stays. */
  failTransfer(): void {
    this.pending.set(null);
  }

  /**
   * Replaces the pending transfer with the server receipt.
   * Balance reads started before this call are ignored.
   */
  applyTransfer(receipt: TransferResponse): void {
    this.balanceGeneration += 1;
    this.balanceRequests.next(null);
    this.activityRequests.next(null);
    this.pending.set(null);
    this.failed = false;
    this.activityPending.set(false);
    this.activityError.set('');
    const accountMask = this.wallet()?.accountMask ?? this.session.account()?.accountMask ?? '';
    this.wallet.set({
      balanceCents: receipt.balanceCents,
      currency: 'USD',
      accountMask,
    });
    this.balanceReady = true;
    if (this.matchesQuery(receipt.transaction)) {
      const rest = this.transactions().filter((item) => item.id !== receipt.transaction.id);
      this.transactions.set([receipt.transaction, ...rest]);
    }
    this.activityReady = true;
    this.status.set('ready');
  }

  clear(): void {
    this.balanceGeneration += 1;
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
    this.pending.set(null);
    this.balanceRequests.next(null);
    this.activityRequests.next(null);
  }

  private matchesQuery(transaction: TransactionResponse): boolean {
    const needle = this.query().trim().toLowerCase();
    if (!needle) {
      return true;
    }
    return `${transaction.counterparty} ${transaction.description} ${transaction.accountMask}`
      .toLowerCase()
      .includes(needle);
  }

  private markReady(): void {
    if (this.balanceReady && this.activityReady) {
      this.status.set('ready');
    }
  }
}
