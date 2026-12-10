import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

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

    <section aria-labelledby="balance-heading" class="mt-8 rounded-xl border border-line bg-card px-6 py-7">
      <h2 id="balance-heading" class="text-sm font-medium text-muted">Available balance</h2>
      <p class="mt-3 font-serif text-5xl tracking-tight text-ink tabular-nums">—</p>
      <p class="mt-3 max-w-md text-sm text-muted">No balance yet. Figures load in the browser with the session.</p>
    </section>

    <section aria-labelledby="activity-heading" class="mt-10">
      <h2 id="activity-heading" class="font-serif text-2xl tracking-tight text-ink">Activity</h2>
      <p class="mt-4 border-t border-line pt-4 text-muted">No transactions yet.</p>
    </section>
  `,
})
export class Wallet {}
