import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { forkJoin } from 'rxjs';

import { apiErrorMessage } from '@/core/http/api-error';
import { LedgerApi } from '@/core/http/ledger-api';
import { TransactionResponse, WalletResponse } from '@/core/http/ledger.models';
import { formatCents } from '@/shared/money';

type LoadStatus = 'loading' | 'ready' | 'error';

@Component({
  selector: 'app-wallet',
  imports: [RouterLink],
  template: `
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-xs font-semibold tracking-[0.16em] text-muted uppercase">Overview</p>
        <h1 class="mt-2 font-serif text-4xl tracking-tight text-ink">Wallet</h1>
      </div>
      <a
        routerLink="/send"
        class="rounded-md bg-moss px-4 py-2.5 text-sm font-semibold text-paper hover:bg-moss-deep"
      >
        Send money
      </a>
    </div>

    @if (status() === 'loading') {
      <p role="status" class="mt-8 text-muted">Loading your balance…</p>
    } @else if (status() === 'error') {
      <div class="mt-8 rounded-xl border border-line bg-card px-6 py-7" role="alert">
        <p class="text-clay">{{ errorMessage() }}</p>
        <button
          type="button"
          class="mt-4 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper"
          (click)="load()"
        >
          Try again
        </button>
      </div>
    } @else if (wallet(); as snapshot) {
      <section
        aria-labelledby="balance-heading"
        class="mt-8 rounded-xl border border-line bg-card px-6 py-7"
      >
        <h2 id="balance-heading" class="text-sm font-medium text-muted">Available balance</h2>
        <p class="mt-3 font-serif text-5xl tracking-tight text-ink tabular-nums">
          {{ formatCents(snapshot.balanceCents) }}
        </p>
        <p class="mt-3 text-sm text-muted">{{ snapshot.accountMask }}</p>
      </section>

      <section aria-labelledby="activity-heading" class="mt-10">
        <h2 id="activity-heading" class="font-serif text-2xl tracking-tight text-ink">Activity</h2>
        @if (transactions().length === 0) {
          <p class="mt-4 border-t border-line pt-4 text-muted">No transactions yet.</p>
        } @else {
          <ul class="mt-4 border-t border-line">
            @for (transaction of transactions(); track transaction.id) {
              <li class="flex items-baseline justify-between gap-4 border-b border-line py-3">
                <div>
                  <p class="text-ink">{{ transaction.counterparty }}</p>
                  <p class="text-sm text-muted">
                    {{ transaction.description }} · {{ transaction.accountMask }} ·
                    {{ postedOn(transaction.postedAt) }}
                  </p>
                </div>
                <p
                  class="font-medium tabular-nums"
                  [class.text-moss]="transaction.amountCents > 0"
                  [class.text-ink]="transaction.amountCents < 0"
                >
                  {{ formatCents(transaction.amountCents) }}
                </p>
              </li>
            }
          </ul>
        }
      </section>
    }
  `
})
export class Wallet {
  private readonly api = inject(LedgerApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly postedOnFormat = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric'
  });

  protected readonly formatCents = formatCents;
  protected readonly status = signal<LoadStatus>('loading');
  protected readonly errorMessage = signal('');
  protected readonly wallet = signal<WalletResponse | null>(null);
  protected readonly transactions = signal<TransactionResponse[]>([]);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.status.set('loading');
    this.errorMessage.set('');
    forkJoin({
      wallet: this.api.wallet(),
      activity: this.api.transactions()
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ wallet, activity }) => {
          this.wallet.set(wallet);
          this.transactions.set(activity.items);
          this.status.set('ready');
        },
        error: (error: unknown) => {
          this.status.set('error');
          this.errorMessage.set(apiErrorMessage(error, 'The wallet could not be loaded.'));
        }
      });
  }

  protected postedOn(iso: string): string {
    return this.postedOnFormat.format(new Date(iso));
  }
}
