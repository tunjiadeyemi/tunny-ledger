import { Routes } from '@angular/router';

import { redirectSignedIn, requireSession } from '@/auth/session.guard';

export const routes: Routes = [
  {
    path: 'sign-in',
    title: 'Sign in · Tunji Ledger',
    canActivate: [redirectSignedIn],
    loadComponent: () => import('./pages/sign-in/sign-in').then((m) => m.SignIn),
  },
  {
    path: '',
    canActivate: [requireSession],
    loadComponent: () => import('./layout/shell/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'wallet' },
      {
        path: 'wallet',
        title: 'Wallet · Tunji Ledger',
        loadComponent: () => import('./pages/wallet/wallet').then((m) => m.Wallet),
      },
      {
        path: 'send',
        title: 'Send · Tunji Ledger',
        loadComponent: () => import('./pages/send/send').then((m) => m.Send),
      },
    ],
  },
  { path: '**', redirectTo: 'wallet' },
];
