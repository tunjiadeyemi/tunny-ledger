import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { SessionStore } from './session-store';

export const requireSession: CanActivateFn = () => {
  const session = inject(SessionStore);
  if (session.signedIn()) {
    return true;
  }
  return inject(Router).createUrlTree(['/sign-in']);
};

export const redirectSignedIn: CanActivateFn = () => {
  const session = inject(SessionStore);
  if (!session.signedIn()) {
    return true;
  }
  return inject(Router).createUrlTree(['/wallet']);
};
