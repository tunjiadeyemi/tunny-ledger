import { Component, computed, signal } from '@angular/core';
import { FormField, form, required } from '@angular/forms/signals';

@Component({
  selector: 'app-send',
  imports: [FormField],
  template: `
    <p class="text-xs font-semibold tracking-[0.16em] text-muted uppercase">Transfer</p>
    <h1 class="mt-2 font-serif text-4xl tracking-tight text-ink">Send</h1>
    <p class="mt-3 max-w-md text-muted">Pay another account from this ledger.</p>

    <form class="mt-8 max-w-md" (submit)="submit($event)" novalidate>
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
          [attr.aria-invalid]="amountInvalid()"
          [attr.aria-describedby]="amountInvalid() ? 'amount-error' : null"
        />
        @if (amountInvalid()) {
          <p id="amount-error" class="mt-1.5 text-sm text-clay">Enter an amount.</p>
        }
      </div>

      <button
        type="submit"
        class="mt-6 rounded-md bg-moss px-4 py-2.5 text-sm font-semibold text-paper hover:bg-moss-deep"
      >
        Review transfer
      </button>
    </form>

    @if (notice()) {
      <p role="status" class="mt-4 max-w-md text-sm text-muted">{{ notice() }}</p>
    }
  `,
})
export class Send {
  private readonly draft = signal({ recipient: '', amount: '' });
  protected readonly transferForm = form(this.draft, (path) => {
    required(path.recipient);
    required(path.amount);
  });
  protected readonly notice = signal('');
  protected readonly recipientInvalid = computed(
    () => this.transferForm.recipient().touched() && this.transferForm.recipient().invalid(),
  );
  protected readonly amountInvalid = computed(
    () => this.transferForm.amount().touched() && this.transferForm.amount().invalid(),
  );

  protected submit(event: Event): void {
    event.preventDefault();
    this.transferForm().markAsTouched();
    if (this.transferForm().invalid()) {
      this.notice.set('');
      return;
    }
    this.notice.set('Nothing was sent. Transfers are not connected yet.');
  }
}
