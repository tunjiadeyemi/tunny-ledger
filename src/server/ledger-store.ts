export const DEMO_EMAIL = 'ada@ledger.test';
export const DEMO_PASSWORD = 'ledger-demo';
export const DEMO_DISPLAY_NAME = 'Ada Okonkwo';
export const DEMO_ACCOUNT_MASK = '•••• 4412';

export const ACCESS_TOKEN_TTL_MS = 45_000;
export const REFRESH_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

const OPENING_CENTS = 640_000;
const HISTORY_LENGTH = 2_000;
const PAYROLL_CENTS = 250_000;
const RENT_CENTS = 125_000;
const MAX_TRANSFER_CENTS = 1_000_000_00;

export interface LedgerAccount {
  email: string;
  displayName: string;
  accountMask: string;
}

export interface LedgerTransaction {
  id: string;
  postedAt: string;
  description: string;
  counterparty: string;
  amountCents: number;
  balanceAfterCents: number;
  accountMask: string;
}

export interface TransactionPage {
  items: LedgerTransaction[];
  total: number;
  limit: number;
  offset: number;
}

export interface WalletSnapshot {
  balanceCents: number;
  currency: 'USD';
  accountMask: string;
}

export interface Session {
  userId: string;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  account: LedgerAccount;
}

export interface TransferReceipt {
  id: string;
  recipient: string;
  amountCents: number;
  balanceCents: number;
  createdAt: string;
  replayed: boolean;
  transaction: LedgerTransaction;
}

export type SessionLookup = { userId: string } | 'missing' | 'expired';

export type TransferResult =
  | { ok: true; status: 200 | 201; receipt: TransferReceipt }
  | { ok: false; status: 400 | 409 | 422; error: string; message: string };

interface AccessRecord {
  userId: string;
  expiresAt: number;
}

interface RefreshRecord {
  userId: string;
  expiresAt: number;
}

interface StoredTransfer {
  userId: string;
  fingerprint: string;
  transaction: LedgerTransaction;
}

interface TransferCommand {
  recipient: string;
  amountCents: number;
  idempotencyKey: string;
}

const ACCOUNT: LedgerAccount = {
  email: DEMO_EMAIL,
  displayName: DEMO_DISPLAY_NAME,
  accountMask: DEMO_ACCOUNT_MASK,
};

const ACTIVITY = [
  { counterparty: 'Kite Coffee', description: 'Card purchase', mask: '•••• 1904' },
  { counterparty: 'Metro Transit', description: 'Transit pass', mask: '•••• 6621' },
  { counterparty: 'Linden Market', description: 'Groceries', mask: '•••• 3088' },
  { counterparty: 'City Power', description: 'Utility bill', mask: '•••• 5510' },
  { counterparty: 'Fieldnote Studio', description: 'Subscription', mask: '•••• 7742' },
  { counterparty: 'Harbor Books', description: 'Card purchase', mask: '•••• 2265' },
] as const;

export class LedgerStore {
  private balanceCents = 0;
  private readonly transactions: LedgerTransaction[] = [];
  private readonly accessTokens = new Map<string, AccessRecord>();
  private readonly refreshTokens = new Map<string, RefreshRecord>();
  private readonly expiredAccessTokens = new Set<string>();
  private readonly transfers = new Map<string, StoredTransfer>();

  constructor(private readonly now: () => number = Date.now) {
    this.transactions.push(...seedHistory(this.now()));
    this.balanceCents = this.transactions[0]?.balanceAfterCents ?? OPENING_CENTS;
  }

  login(email: string, password: string): Session | null {
    if (email.trim().toLowerCase() !== DEMO_EMAIL || password !== DEMO_PASSWORD) {
      return null;
    }
    return this.issueSession();
  }

  refresh(refreshToken: string): Session | null {
    const record = this.refreshTokens.get(refreshToken);
    if (!record) {
      return null;
    }
    if (record.expiresAt <= this.now()) {
      this.refreshTokens.delete(refreshToken);
      return null;
    }
    const accessToken = createToken();
    this.accessTokens.set(accessToken, {
      userId: record.userId,
      expiresAt: this.now() + ACCESS_TOKEN_TTL_MS,
    });
    return {
      userId: record.userId,
      accessToken,
      refreshToken,
      expiresIn: ACCESS_TOKEN_TTL_MS / 1000,
      account: ACCOUNT,
    };
  }

  readSession(accessToken: string): SessionLookup {
    if (this.expiredAccessTokens.has(accessToken)) {
      return 'expired';
    }
    const record = this.accessTokens.get(accessToken);
    if (!record) {
      return 'missing';
    }
    if (record.expiresAt <= this.now()) {
      this.markAccessExpired(accessToken);
      return 'expired';
    }
    return { userId: record.userId };
  }

  expireAccessToken(accessToken: string): void {
    this.markAccessExpired(accessToken);
  }

  wallet(): WalletSnapshot {
    return {
      balanceCents: this.balanceCents,
      currency: 'USD',
      accountMask: DEMO_ACCOUNT_MASK,
    };
  }

  listTransactions(query: { q: string; limit: number; offset: number }): TransactionPage {
    const needle = query.q.toLowerCase();
    const matched = needle
      ? this.transactions.filter((transaction) =>
          `${transaction.counterparty} ${transaction.description} ${transaction.accountMask}`
            .toLowerCase()
            .includes(needle),
        )
      : this.transactions;
    return {
      items: matched.slice(query.offset, query.offset + query.limit),
      total: matched.length,
      limit: query.limit,
      offset: query.offset,
    };
  }

  transfer(userId: string, command: TransferCommand): TransferResult {
    const recipient = command.recipient.trim();
    const key = command.idempotencyKey.trim();
    if (key.length < 8 || key.length > 200) {
      return {
        ok: false,
        status: 400,
        error: 'missing_idempotency_key',
        message: 'Send an Idempotency-Key between 8 and 200 characters.',
      };
    }
    if (!recipient || recipient.length > 80) {
      return {
        ok: false,
        status: 400,
        error: 'invalid_recipient',
        message: 'Enter the account you are paying.',
      };
    }
    if (
      !Number.isInteger(command.amountCents) ||
      command.amountCents < 1 ||
      command.amountCents > MAX_TRANSFER_CENTS
    ) {
      return {
        ok: false,
        status: 400,
        error: 'invalid_amount',
        message: 'Amount must be a whole number of cents.',
      };
    }

    const fingerprint = `${recipient}\n${command.amountCents}`;
    const existing = this.transfers.get(key);
    if (existing) {
      if (existing.userId !== userId || existing.fingerprint !== fingerprint) {
        return {
          ok: false,
          status: 409,
          error: 'idempotency_mismatch',
          message: 'This idempotency key was already used for a different transfer.',
        };
      }
      return {
        ok: true,
        status: 200,
        receipt: {
          id: existing.transaction.id,
          recipient,
          amountCents: command.amountCents,
          balanceCents: this.balanceCents,
          createdAt: existing.transaction.postedAt,
          replayed: true,
          transaction: existing.transaction,
        },
      };
    }

    if (command.amountCents > this.balanceCents) {
      return {
        ok: false,
        status: 422,
        error: 'insufficient_funds',
        message: 'The available balance does not cover this transfer.',
      };
    }

    this.balanceCents -= command.amountCents;
    const transaction: LedgerTransaction = {
      id: `txn-${createToken()}`,
      postedAt: new Date(this.now()).toISOString(),
      description: `Transfer to ${recipient}`,
      counterparty: recipient,
      amountCents: -command.amountCents,
      balanceAfterCents: this.balanceCents,
      accountMask: maskFor(recipient),
    };
    this.transactions.unshift(transaction);
    this.transfers.set(key, { userId, fingerprint, transaction });
    return {
      ok: true,
      status: 201,
      receipt: {
        id: transaction.id,
        recipient,
        amountCents: command.amountCents,
        balanceCents: this.balanceCents,
        createdAt: transaction.postedAt,
        replayed: false,
        transaction,
      },
    };
  }

  private markAccessExpired(accessToken: string): void {
    this.accessTokens.delete(accessToken);
    this.expiredAccessTokens.add(accessToken);
    if (this.expiredAccessTokens.size <= 100) {
      return;
    }
    const oldest = this.expiredAccessTokens.values().next().value;
    if (oldest) {
      this.expiredAccessTokens.delete(oldest);
    }
  }

  private issueSession(): Session {
    const userId = DEMO_EMAIL;
    const accessToken = createToken();
    const refreshToken = createToken();
    this.accessTokens.set(accessToken, {
      userId,
      expiresAt: this.now() + ACCESS_TOKEN_TTL_MS,
    });
    this.refreshTokens.set(refreshToken, {
      userId,
      expiresAt: this.now() + REFRESH_TOKEN_TTL_MS,
    });
    return {
      userId,
      accessToken,
      refreshToken,
      expiresIn: ACCESS_TOKEN_TTL_MS / 1000,
      account: ACCOUNT,
    };
  }
}

function seedHistory(now: number): LedgerTransaction[] {
  const random = mulberry32(0x1ed6e4);
  let balance = OPENING_CENTS;
  const chronological: LedgerTransaction[] = [];

  for (let index = 0; index < HISTORY_LENGTH; index += 1) {
    const activity = ACTIVITY[index % ACTIVITY.length];
    let description: string;
    let counterparty: string;
    let accountMask: string;
    let amountCents: number;

    if (index % 30 === 15) {
      counterparty = 'Harbor Rent';
      description = 'Monthly rent';
      accountMask = '•••• 7780';
      amountCents = -RENT_CENTS;
    } else if (index % 15 === 0) {
      counterparty = 'Northwind Payroll';
      description = 'Salary';
      accountMask = '•••• 2201';
      amountCents = PAYROLL_CENTS;
    } else if (activity) {
      counterparty = activity.counterparty;
      description = activity.description;
      accountMask = activity.mask;
      amountCents = -(800 + Math.floor(random() * 6_400));
    } else {
      continue;
    }

    balance += amountCents;
    chronological.push({
      id: `txn-${String(index + 1).padStart(4, '0')}`,
      postedAt: new Date(now - (HISTORY_LENGTH - index) * 24 * 60 * 60 * 1000).toISOString(),
      description,
      counterparty,
      amountCents,
      balanceAfterCents: balance,
      accountMask,
    });
  }

  return chronological.reverse();
}

function maskFor(label: string): string {
  let hash = 0;
  for (const char of label) {
    hash = (Math.imul(hash, 33) + char.charCodeAt(0)) >>> 0;
  }
  return `•••• ${String(hash % 10_000).padStart(4, '0')}`;
}

function createToken(): string {
  return globalThis.crypto.randomUUID().replaceAll('-', '');
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let next = Math.imul(state ^ (state >>> 15), 1 | state);
    next = (next + Math.imul(next ^ (next >>> 7), 61 | next)) ^ next;
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}
