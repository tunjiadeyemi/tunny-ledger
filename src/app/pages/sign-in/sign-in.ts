import { Component, computed, signal } from '@angular/core';
import { FormField, form, required } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-sign-in',
  imports: [FormField, RouterLink],
  host: { class: 'block min-h-dvh' },
  template: `
    <div class="flex min-h-dvh flex-col">
      <header class="border-b border-line">
        <div class="mx-auto flex max-w-4xl items-center justify-between px-5 py-4">
          <a routerLink="/wallet" class="font-serif text-2xl leading-none tracking-tight text-ink">
            Tunji Ledger
          </a>
          <a routerLink="/wallet" class="text-sm font-medium text-moss hover:text-moss-deep">
            Back to wallet
          </a>
        </div>
      </header>
      <main id="main" class="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-12" tabindex="-1">
        <p class="text-xs font-semibold tracking-[0.16em] text-muted uppercase">Account</p>
        <h1 class="mt-2 font-serif text-4xl tracking-tight text-ink">Sign in</h1>
        <p class="mt-3 text-muted">Use the email on your ledger account.</p>

        <form class="mt-8" (submit)="submit($event)" novalidate>
          <div>
            <label for="email" class="text-sm font-medium text-ink">Email</label>
            <input
              id="email"
              class="mt-1.5 w-full rounded-md border border-line bg-card px-3 py-2.5 text-ink"
              type="email"
              autocomplete="username"
              spellcheck="false"
              [formField]="signInForm.email"
              [attr.aria-invalid]="emailInvalid()"
              [attr.aria-describedby]="emailInvalid() ? 'email-error' : null"
            />
            @if (emailInvalid()) {
              <p id="email-error" class="mt-1.5 text-sm text-clay">Enter your email.</p>
            }
          </div>

          <div class="mt-5">
            <label for="password" class="text-sm font-medium text-ink">Password</label>
            <input
              id="password"
              class="mt-1.5 w-full rounded-md border border-line bg-card px-3 py-2.5 text-ink"
              type="password"
              autocomplete="current-password"
              [formField]="signInForm.password"
              [attr.aria-invalid]="passwordInvalid()"
              [attr.aria-describedby]="passwordInvalid() ? 'password-error' : null"
            />
            @if (passwordInvalid()) {
              <p id="password-error" class="mt-1.5 text-sm text-clay">Enter your password.</p>
            }
          </div>

          <button
            type="submit"
            class="mt-6 w-full rounded-md bg-moss px-4 py-2.5 text-sm font-semibold text-paper hover:bg-moss-deep"
          >
            Continue
          </button>
        </form>

        @if (notice()) {
          <p role="status" class="mt-4 text-sm text-muted">{{ notice() }}</p>
        }
      </main>
    </div>
  `,
})
export class SignIn {
  private readonly credentials = signal({ email: '', password: '' });
  protected readonly signInForm = form(this.credentials, (path) => {
    required(path.email);
    required(path.password);
  });
  protected readonly notice = signal('');
  protected readonly emailInvalid = computed(
    () => this.signInForm.email().touched() && this.signInForm.email().invalid(),
  );
  protected readonly passwordInvalid = computed(
    () => this.signInForm.password().touched() && this.signInForm.password().invalid(),
  );

  protected submit(event: Event): void {
    event.preventDefault();
    this.signInForm().markAsTouched();
    if (this.signInForm().invalid()) {
      this.notice.set('');
      return;
    }
    this.notice.set('Sign-in is not connected yet, so this form does not start a session.');
  }
}
