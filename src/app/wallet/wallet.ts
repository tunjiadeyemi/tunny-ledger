import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { formatCents } from '@/shared/money';
import { WalletStore } from './wallet-store';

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

    @if (store.status() === 'loading') {
      <p role="status" class="mt-8 text-muted">Loading your balance…</p>
    } @else if (store.status() === 'error') {
      <div class="mt-8 rounded-xl border border-line bg-card px-6 py-7" role="alert">
        <p class="text-clay">{{ store.errorMessage() }}</p>
        <button
          type="button"
          class="mt-4 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper"
          (click)="store.load()"
        >
          Try again
        </button>
      </div>
    } @else if (store.wallet(); as snapshot) {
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
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div class="flex items-baseline gap-3">
            <h2 id="activity-heading" class="font-serif text-2xl tracking-tight text-ink">Activity</h2>
            <p class="text-sm text-muted tabular-nums">{{ store.transactions().length }}</p>
          </div>
          <div class="w-full sm:w-64">
            <label for="activity-filter" class="text-sm font-medium text-ink">Filter</label>
            <input
              id="activity-filter"
              class="mt-1.5 w-full rounded-md border border-line bg-card px-3 py-2 text-ink"
              type="search"
              autocomplete="off"
              spellcheck="false"
              placeholder="Name or description"
              [value]="store.query()"
              (input)="onFilter($event)"
            />
          </div>
        </div>
        @if (store.activityPending()) {
          <p role="status" class="mt-3 text-sm text-muted">Updating activity…</p>
        }
        @if (store.activityError()) {
          <div class="mt-3" role="alert">
            <p class="text-clay">{{ store.activityError() }}</p>
            <button
              type="button"
              class="mt-3 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper"
              (click)="store.retryActivity()"
            >
              Try again
            </button>
          </div>
        }
        @if (store.transactions().length === 0 && !store.pending()) {
          <p class="mt-4 border-t border-line pt-4 text-muted">
            {{ store.query().trim() ? 'No transactions match that filter.' : 'No transactions yet.' }}
          </p>
        } @else {
          <ul class="mt-4 border-t border-line">
            @if (store.pending(); as pending) {
              <li class="flex items-baseline justify-between gap-4 border-b border-line py-3">
                <div>
                  <p class="text-ink">{{ pending.recipient }}</p>
                  <p class="text-sm text-muted">Pending</p>
                </div>
                <p class="font-medium text-ink tabular-nums">{{ formatCents(-pending.amountCents) }}</p>
              </li>
            }
            @for (transaction of store.transactions(); track transaction.id) {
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
  protected readonly store = inject(WalletStore);
  private readonly postedOnFormat = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  });

  protected readonly formatCents = formatCents;

  constructor() {
    this.store.load();
  }

  protected onFilter(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      this.store.setQuery(target.value);
    }
  }

  protected postedOn(iso: string): string {
    return this.postedOnFormat.format(new Date(iso));
  }
}
