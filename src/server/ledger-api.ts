import express, { type NextFunction, type Request, type Response, Router } from 'express';

import { LedgerStore } from './ledger-store';

/**
 * Ledger API mounted at /api.
 *
 * POST /api/auth/login      { email, password }
 * POST /api/auth/refresh    { refreshToken }
 * GET  /api/wallet
 * GET  /api/transactions?q=&limit=&offset=
 * POST /api/transfers       Idempotency-Key header, { recipient, amountCents }
 *
 * Send X-Chaos: delay | error | expire | off.
 * With no header, GETs are sometimes slow and sometimes 500.
 * Access tokens expire after 45 seconds. A repeated Idempotency-Key
 * returns the original transfer and does not debit the balance again.
 */
export function createLedgerRouter(store = new LedgerStore()): Router {
  const router = Router();
  router.use(express.json({ limit: '16kb' }));
  router.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (isBodyError(error, 'entity.parse.failed')) {
      res.status(400).json({ error: 'invalid_json', message: 'Request body must be JSON.' });
      return;
    }
    if (isBodyError(error, 'entity.too.large')) {
      res.status(413).json({ error: 'body_too_large', message: 'Request body is too large.' });
      return;
    }
    next(error);
  });

  router.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  router.use((req, res, next) => {
    void applyChaos(store, req, res, next);
  });

  router.post('/auth/login', (req, res) => {
    const body = record(req.body);
    const email = stringField(body, 'email');
    const password = stringField(body, 'password');
    const session = store.login(email, password);
    if (!session) {
      res.status(401).json({
        error: 'invalid_credentials',
        message: 'That email and password do not match a ledger account.',
      });
      return;
    }
    res.json(publicSession(session));
  });

  router.post('/auth/refresh', (req, res) => {
    const refreshToken = stringField(record(req.body), 'refreshToken');
    const session = store.refresh(refreshToken);
    if (!session) {
      res.status(401).json({
        error: 'token_expired',
        message: 'The refresh token is missing or expired. Sign in again.',
      });
      return;
    }
    res.json(publicSession(session));
  });

  router.get('/wallet', (req, res) => {
    if (!requireAccess(store, req, res) || failRead(req, res)) {
      return;
    }
    res.json(store.wallet());
  });

  router.get('/transactions', (req, res) => {
    if (!requireAccess(store, req, res) || failRead(req, res)) {
      return;
    }
    res.json(store.listTransactions(readPage(req)));
  });

  router.post('/transfers', (req, res) => {
    const userId = requireAccess(store, req, res);
    if (!userId) {
      return;
    }
    const body = record(req.body);
    const amount = body?.['amountCents'];
    const result = store.transfer(userId, {
      recipient: stringField(body, 'recipient'),
      amountCents: typeof amount === 'number' ? amount : Number.NaN,
      idempotencyKey: req.header('idempotency-key') ?? '',
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, message: result.message });
      return;
    }
    res.status(result.status).json(result.receipt);
  });

  router.use((_req, res) => {
    res.status(404).json({ error: 'not_found', message: 'No ledger endpoint matches this path.' });
  });

  return router;
}

function publicSession(session: {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  account: { email: string; displayName: string; accountMask: string };
}): {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
  account: { email: string; displayName: string; accountMask: string };
} {
  return {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresIn: session.expiresIn,
    tokenType: 'Bearer',
    account: session.account,
  };
}

function requireAccess(store: LedgerStore, req: Request, res: Response): string | null {
  const token = bearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'unauthorized', message: 'Sign in to continue.' });
    return null;
  }
  const session = store.readSession(token);
  if (session === 'missing') {
    res.status(401).json({ error: 'unauthorized', message: 'Sign in to continue.' });
    return null;
  }
  if (session === 'expired') {
    res.status(401).json({ error: 'token_expired', message: 'The access token expired.' });
    return null;
  }
  return session.userId;
}

async function applyChaos(
  store: LedgerStore,
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const mode = readChaosMode(req);
  if (mode === 'invalid') {
    res.status(400).json({
      error: 'invalid_chaos',
      message: 'X-Chaos must be delay, error, expire, or off.',
    });
    return;
  }
  if (mode === 'off') {
    next();
    return;
  }
  if (mode === 'delay') {
    await delay(1_500);
    next();
    return;
  }
  if (mode === 'error') {
    res.status(500).json({
      error: 'upstream_unavailable',
      message: 'The ledger service failed before completing the request.',
    });
    return;
  }
  if (mode === 'expire') {
    const token = bearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'unauthorized', message: 'Sign in to continue.' });
      return;
    }
    store.expireAccessToken(token);
    res.status(401).json({ error: 'token_expired', message: 'The access token expired.' });
    return;
  }
  if (req.method === 'GET') {
    if (Math.random() < 0.3) {
      await delay(400 + Math.floor(Math.random() * 700));
    }
  }
  next();
}

function failRead(req: Request, res: Response): boolean {
  if (readChaosMode(req) !== null || Math.random() >= 0.12) {
    return false;
  }
  res.status(500).json({
    error: 'upstream_unavailable',
    message: 'The ledger service failed while reading.',
  });
  return true;
}

function readChaosMode(req: Request): 'delay' | 'error' | 'expire' | 'off' | 'invalid' | null {
  const header = req.header('x-chaos');
  if (header === undefined || header === '') {
    return null;
  }
  if (header === 'delay' || header === 'error' || header === 'expire' || header === 'off') {
    return header;
  }
  return 'invalid';
}

function readPage(req: Request): { q: string; limit: number; offset: number } {
  const limit = wholeNumber(req.query['limit'], 40, 1, 2_000);
  const offset = wholeNumber(req.query['offset'], 0, 0, 10_000);
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
  return { q, limit, offset };
}

function wholeNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    return fallback;
  }
  const parsed = Number(value);
  return Math.min(Math.max(parsed, min), max);
}

function bearerToken(req: Request): string {
  const header = req.header('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function stringField(body: Record<string, unknown> | null, key: string): string {
  const value = body?.[key];
  return typeof value === 'string' ? value : '';
}

function isBodyError(error: unknown, type: string): boolean {
  return typeof error === 'object' && error !== null && 'type' in error && error.type === type;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
