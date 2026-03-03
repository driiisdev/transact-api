export enum TransactionType {
  PAYMENT = 'PAYMENT',
  PROCESS_FEE = 'PROCESS_FEE',
  REFUND = 'REFUND',
  TRANSFER = 'TRANSFER'
}

export enum TransactionStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  REVERSED = 'REVERSED'
}

export enum AccountStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  CLOSED = 'CLOSED'
}

export interface Account {
  id: string;
  name: string;
  email: string;
  balance: number;
  currency: string;
  status: AccountStatus;
  created_at: Date;
  updated_at: Date;
}

export interface Transaction {
  id: string;
  account_id: string;
  amount: number;
  type: TransactionType;
  status: TransactionStatus;
  idempotency_key: string;
  description?: string;
  metadata?: Record<string, any>;
  created_at: Date;
  completed_at?: Date;
}

export interface RouteParams {
  accountId: string;
  transactionId: string;
}

export interface CreateTransactionRequest {
  account_id: string;
  amount: number;
  type: TransactionType;
  description?: string;
  metadata?: Record<string, any>;
}

export interface TransactionResponse {
  id: string;
  account_id: string;
  amount: number;
  type: TransactionType;
  status: TransactionStatus;
  description?: string;
  created_at: string;
  completed_at?: string;
}

export interface BalanceResponse {
  account_id: string;
  balance: number;
  currency: string;
}

export interface AuditLog {
  id: string;
  transaction_id?: string;
  account_id: string;
  action: string;
  old_balance?: number;
  new_balance?: number;
  amount?: number;
  user_id?: string;
  ip_address?: string;
  metadata?: Record<string, any>;
  created_at: Date;
}

export interface IdempotencyCache {
  idempotency_key: string;
  response_data: any;
  status_code: number;
  created_at: Date;
  expires_at: Date;
}

export class AppError extends Error {
  constructor(
    public message: string,
    public statusCode: number = 500,
    public isOperational: boolean = true
  ) {
    super(message);
    Object.setPrototypeOf(this, AppError.prototype);
  }
}
