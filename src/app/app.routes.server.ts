import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Wallet and send will hold session data (balance, token). Render them in the
 * browser so a prerendered response never includes account figures.
 */
export const serverRoutes: ServerRoute[] = [
  { path: 'wallet', renderMode: RenderMode.Client },
  { path: 'send', renderMode: RenderMode.Client },
  { path: '**', renderMode: RenderMode.Prerender },
];
