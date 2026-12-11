import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormField, form, required } from '@angular/forms/signals';

import { finalize } from 'rxjs';

import { apiErrorMessage } from '@/core/http/api-error';
import { LedgerApi } from '@/core/http/ledger-api';
import { ApiErrorBody, TransferResponse } from '@/core/http/ledger.models';
import { dollarsToCents, formatCents } from '@/shared/money';
import { WalletStore } from '@/wallet/wallet-store';

@Component({
  selector: 'app-send',
  imports: [FormField],
  template: `
    <p class="text-xs font-semibold tracking-[0.16em] text-muted uppercase">Transfer</p>
    <h1 class="mt-2 font-serif text-4xl tracking-tight text-ink">Send</h1>
    <p class="mt-3 max-w-md text-muted">Pay another account from this ledger. Amounts are in dollars.</p>

    <form class="mt-8 max-w-md" (submit)="submit($event)" novalidate [attr.aria-busy]="submitting()">
      <div>
        <label for="recipient" class="text-sm font-medium text-ink">Account</label>
        <input
          id="recipient"
          class="mt-1.5 w-full rounded-md border border-line bg-card px-3 py-2.5 text-ink"
          type="text"
          autocomplete="off"
          spellcheck="false"
          [formField]="transferForm.recipient"
          [attr.aria-invalid]="recipientInvalid()"
          [attr.aria-describedby]="recipientInvalid() ? 'recipient-error' : null"
        />
        @if (recipientInvalid()) {
          <p id="recipient-error" class="mt-1.5 text-sm text-clay">Enter an account.</p>
        }
      </div>

      <div class="mt-5">
        <label for="amount" class="text-sm font-medium text-ink">Amount</label>
        <input
          id="amount"
          class="mt-1.5 w-full rounded-md border border-line bg-card px-3 py-2.5 text-ink tabular-nums"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          placeholder="0.00"
          [formField]="transferForm.amount"
          [attr.aria-invalid]="amountInvalid() || amountFormatError()"
          [attr.aria-describedby]="amountDescribedBy()"
        />
        @if (amountInvalid()) {
          <p id="amount-error" class="mt-1.5 text-sm text-clay">Enter an amount.</p>
        } @else if (amountFormatError()) {
          <p id="amount-format-error" class="mt-1.5 text-sm text-clay">
            Enter dollars and cents, such as 25.00.
          </p>
        }
      </div>

      <button
        type="submit"
        class="mt-6 rounded-md bg-moss px-4 py-2.5 text-sm font-semibold text-paper hover:bg-moss-deep disabled:opacity-60"
        [disabled]="submitting()"
      >
        {{ submitting() ? 'Sending…' : 'Send' }}
      </button>
    </form>

    @if (errorMessage()) {
      <p role="alert" class="mt-4 max-w-md text-sm text-clay">{{ errorMessage() }}</p>
    }
    @if (receipt(); as sent) {
      <p role="status" class="mt-4 max-w-md text-sm text-ink">
        @if (sent.replayed) {
          This transfer was already sent. Your balance is {{ formatCents(sent.balanceCents) }}.
        } @else {
          Sent {{ formatCents(sent.amountCents) }} to {{ sent.recipient }}. Your balance is
          {{ formatCents(sent.balanceCents) }}.
        }
      </p>
    } @else if (ledger.pending(); as pending) {
      <p role="status" class="mt-4 max-w-md text-sm text-muted">
        Sending {{ formatCents(pending.amountCents) }} to {{ pending.recipient }}…
      </p>
    }
  `,
})
export class Send {
  private readonly api = inject(LedgerApi);
  private readonly ledger = inject(WalletStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly draft = signal({ recipient: '', amount: '' });
  private idempotencyKey = crypto.randomUUID();

  protected readonly formatCents = formatCents;
  protected readonly transferForm = form(this.draft, (path) => {
    required(path.recipient);
    required(path.amount);
  });
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly amountFormatError = signal(false);
  protected readonly receipt = signal<TransferResponse | null>(null);
  protected readonly recipientInvalid = computed(
    () => this.transferForm.recipient().touched() && this.transferForm.recipient().invalid(),
  );
  protected readonly amountInvalid = computed(
    () => this.transferForm.amount().touched() && this.transferForm.amount().invalid(),
  );
  protected readonly amountDescribedBy = computed(() => {
    if (this.amountInvalid()) {
      return 'amount-error';
    }
    return this.amountFormatError() ? 'amount-format-error' : null;
  });

  protected submit(event: Event): void {
    event.preventDefault();
    this.transferForm().markAsTouched();
    this.receipt.set(null);
    if (this.transferForm().invalid() || this.submitting()) {
      this.amountFormatError.set(false);
      return;
    }
    const amountCents = dollarsToCents(this.transferForm.amount().value());
    if (amountCents === null) {
      this.amountFormatError.set(true);
      this.errorMessage.set('');
      return;
    }

    const recipient = this.transferForm.recipient().value().trim();
    this.submitting.set(true);
    this.amountFormatError.set(false);
    this.errorMessage.set('');
    this.ledger.beginTransfer({ recipient, amountCents });
    this.api
      .transfer({ recipient, amountCents }, this.idempotencyKey)
      .pipe(
        finalize(() => this.submitting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (receipt) => {
          this.ledger.applyTransfer(receipt);
          this.receipt.set(receipt);
          this.idempotencyKey = crypto.randomUUID();
          this.transferForm().reset({ recipient: '', amount: '' });
        },
        error: (error: unknown) => {
          this.ledger.failTransfer();
          this.errorMessage.set(apiErrorMessage(error, 'The transfer could not be sent.'));
          if (isIdempotencyMismatch(error)) {
            this.idempotencyKey = crypto.randomUUID();
          }
        },
      });
  }
}

function isIdempotencyMismatch(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    typeof error.error === 'object' &&
    error.error !== null &&
    (error.error as ApiErrorBody).error === 'idempotency_mismatch'
  );
}
