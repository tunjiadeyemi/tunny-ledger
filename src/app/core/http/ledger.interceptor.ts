import {
  HttpContextToken,
  HttpErrorResponse,
  HttpEvent,
  HttpInterceptorFn,
  HttpRequest,
} from '@angular/common/http';
import { InjectionToken, inject } from '@angular/core';
import { Router } from '@angular/router';

import { Observable, catchError, retry, switchMap, throwError, timer } from 'rxjs';

import { SessionStore } from '@/core/auth/session-store';

const ALREADY_REFRESHED = new HttpContextToken<boolean>(() => false);

export const LEDGER_RETRY_DELAYS_MS = new InjectionToken<readonly number[]>('LEDGER_RETRY_DELAYS_MS', {
  factory: () => [300, 900],
});

/**
 * Attaches the in-memory access token.
 * A 401 refreshes once, and every request waiting on that 401 shares the refresh.
 * GETs retry a 500 or a dropped connection. A transfer POST is never retried.
 */
export const ledgerInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/') || isAuthRequest(req.url)) {
    return next(req);
  }

  const session = inject(SessionStore);
  const router = inject(Router);
  const retryDelays = inject(LEDGER_RETRY_DELAYS_MS);

  const send = (request: HttpRequest<unknown>, refreshed: boolean): Observable<HttpEvent<unknown>> => {
    const token = session.accessToken();
    const authed = request.clone({
      setHeaders: token ? { Authorization: `Bearer ${token}` } : {},
      context: request.context.set(ALREADY_REFRESHED, refreshed),
    });
    return next(authed).pipe(
      retry({
        count: retryDelays.length,
        delay: (error, attempt) => {
          if (!canRetryGet(request, error)) {
            return throwError(() => error);
          }
          return timer(retryDelays[attempt - 1] ?? 0);
        },
      }),
    );
  };

  return send(req, req.context.get(ALREADY_REFRESHED)).pipe(
    catchError((error: unknown) => {
      if (!shouldRefresh(req, error, session)) {
        return throwError(() => error);
      }
      return session.refresh().pipe(
        catchError((refreshError: unknown) => {
          session.clear();
          void router.navigateByUrl('/sign-in');
          return throwError(() => refreshError);
        }),
        switchMap(() =>
          send(req, true).pipe(
            catchError((error: unknown) => {
              if (error instanceof HttpErrorResponse && error.status === 401) {
                session.clear();
                void router.navigateByUrl('/sign-in');
              }
              return throwError(() => error);
            }),
          ),
        ),
      );
    }),
  );
};

function isAuthRequest(url: string): boolean {
  return url.startsWith('/api/auth/');
}

function canRetryGet(request: HttpRequest<unknown>, error: unknown): boolean {
  if (request.method !== 'GET' || !(error instanceof HttpErrorResponse)) {
    return false;
  }
  return error.status === 0 || error.status === 500 || error.status === 502 || error.status === 503;
}

function shouldRefresh(request: HttpRequest<unknown>, error: unknown, session: SessionStore): boolean {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 401 &&
    !request.context.get(ALREADY_REFRESHED) &&
    session.signedIn()
  );
}
