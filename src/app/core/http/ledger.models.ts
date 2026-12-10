export interface LedgerAccount {
  email: string;
  displayName: string;
  accountMask: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
  account: LedgerAccount;
}

export interface WalletResponse {
  balanceCents: number;
  currency: 'USD';
  accountMask: string;
}

export interface TransactionResponse {
  id: string;
  postedAt: string;
  description: string;
  counterparty: string;
  amountCents: number;
  balanceAfterCents: number;
  accountMask: string;
}

export interface TransactionPageResponse {
  items: TransactionResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface TransferResponse {
  id: string;
  recipient: string;
  amountCents: number;
  balanceCents: number;
  createdAt: string;
  replayed: boolean;
  transaction: TransactionResponse;
}

export interface ApiErrorBody {
  error: string;
  message: string;
}
