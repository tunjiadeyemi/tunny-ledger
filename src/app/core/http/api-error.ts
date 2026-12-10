import { HttpErrorResponse } from '@angular/common/http';

export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  if (error.status === 0) {
    return 'The ledger could not be reached.';
  }
  const message = errorBodyMessage(error.error);
  return message || fallback;
}

function errorBodyMessage(body: unknown): string {
  if (typeof body !== 'object' || body === null || !('message' in body)) {
    return '';
  }
  return typeof body.message === 'string' ? body.message : '';
}
