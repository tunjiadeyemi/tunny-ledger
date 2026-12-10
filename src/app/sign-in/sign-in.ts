import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormField, form, required } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';

import { finalize } from 'rxjs';

import { apiErrorMessage } from '@/core/http/api-error';
import { LedgerApi } from '@/core/http/ledger-api';

@Component({
  selector: 'app-sign-in',
  imports: [FormField, RouterLink],
  host: { class: 'block min-h-dvh' },
  template: `
    <div class="flex min-h-dvh flex-col">
      <header class="border-b border-line">
        <div class="mx-auto flex max-w-4xl items-center px-5 py-4">
          <a routerLink="/sign-in" class="font-serif text-2xl leading-none tracking-tight text-ink">
            Tunji Ledger
          </a>
        </div>
      </header>
      <main
        id="main"
        class="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-12"
        tabindex="-1"
      >
        <p class="text-xs font-semibold tracking-[0.16em] text-muted uppercase">Account</p>
        <h1 class="mt-2 font-serif text-4xl tracking-tight text-ink">Sign in</h1>
        <p class="mt-3 text-muted">Use the email on your ledger account.</p>

        <form class="mt-8" (submit)="submit($event)" novalidate [attr.aria-busy]="submitting()">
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
            class="mt-6 w-full rounded-md bg-moss px-4 py-2.5 text-sm font-semibold text-paper hover:bg-moss-deep disabled:opacity-60"
            [disabled]="submitting()"
          >
            {{ submitting() ? 'Signing in…' : 'Continue' }}
          </button>
        </form>

        @if (errorMessage()) {
          <p role="alert" class="mt-4 text-sm text-clay">{{ errorMessage() }}</p>
        }

        <p class="mt-6 text-sm text-muted">
          Demo account <span class="text-ink">ada@ledger.test</span> / ledger-demo
        </p>
      </main>
    </div>
  `,
})
export class SignIn {
  private readonly api = inject(LedgerApi);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly credentials = signal({ email: '', password: '' });

  protected readonly signInForm = form(this.credentials, (path) => {
    required(path.email);
    required(path.password);
  });
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly emailInvalid = computed(
    () => this.signInForm.email().touched() && this.signInForm.email().invalid(),
  );
  protected readonly passwordInvalid = computed(
    () => this.signInForm.password().touched() && this.signInForm.password().invalid(),
  );

  protected submit(event: Event): void {
    event.preventDefault();
    this.signInForm().markAsTouched();
    if (this.signInForm().invalid() || this.submitting()) {
      return;
    }
    this.submitting.set(true);
    this.errorMessage.set('');
    this.api
      .login(this.signInForm.email().value().trim(), this.signInForm.password().value())
      .pipe(
        finalize(() => this.submitting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => void this.router.navigateByUrl('/wallet'),
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof HttpErrorResponse
              ? apiErrorMessage(error, 'Sign-in failed.')
              : 'Sign-in failed.',
          );
        },
      });
  }
}
