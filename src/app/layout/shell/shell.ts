import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { SessionStore } from '@/core/auth/session-store';
import { formatCents } from '@/shared/money';
import { WalletStore } from '@/wallet/wallet-store';

@Component({
  selector: 'app-shell',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  host: { class: 'block min-h-dvh' },
  template: `
    <div class="min-h-dvh">
      <header class="sticky top-0 z-10 border-b border-line bg-paper/95 backdrop-blur-sm">
        <div class="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
          <a routerLink="/wallet" class="font-serif text-2xl leading-none tracking-tight text-ink">
            Tunji Ledger
          </a>
          <div class="flex items-center gap-2">
            <nav class="flex items-center gap-1" aria-label="Ledger">
              <a
                routerLink="/wallet"
                routerLinkActive="is-active"
                ariaCurrentWhenActive="page"
                class="rounded-full px-3 py-1.5 text-sm font-medium text-muted [&.is-active]:bg-ink [&.is-active]:text-paper"
              >
                Wallet
              </a>
              <a
                routerLink="/send"
                routerLinkActive="is-active"
                ariaCurrentWhenActive="page"
                class="rounded-full px-3 py-1.5 text-sm font-medium text-muted [&.is-active]:bg-ink [&.is-active]:text-paper"
              >
                Send
              </a>
            </nav>
            @if (ledger.wallet(); as snapshot) {
              <span class="px-2 text-sm font-medium text-ink tabular-nums">
                {{ formatCents(snapshot.balanceCents) }}
              </span>
            }
            @if (session.account(); as account) {
              <span class="px-2 text-sm text-muted">{{ account.displayName }}</span>
              <button
                type="button"
                class="rounded-full px-3 py-1.5 text-sm font-semibold text-moss hover:text-moss-deep"
                (click)="signOut()"
              >
                Sign out
              </button>
            }
          </div>
        </div>
      </header>
      <main id="main" class="mx-auto max-w-4xl px-5 py-10" tabindex="-1">
        <router-outlet />
      </main>
    </div>
  `,
})
export class Shell {
  protected readonly session = inject(SessionStore);
  protected readonly ledger = inject(WalletStore);
  protected readonly formatCents = formatCents;
  private readonly router = inject(Router);

  protected signOut(): void {
    this.ledger.clear();
    this.session.clear();
    void this.router.navigateByUrl('/sign-in');
  }
}
