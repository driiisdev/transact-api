import { v4 as uuidv4 } from 'uuid';
import {
  CreateTransactionRequest,
  Transaction,
  TransactionStatus,
  TransactionType,
  AppError
} from '../types';
import { DatabaseManager } from '../models/db';

export abstract class TransactionProcessor {
  protected db: DatabaseManager;

  constructor(db: DatabaseManager) {
    this.db = db;
  }

  abstract validateTransaction(request: CreateTransactionRequest): Promise<void>;
  abstract processTransaction(
    request: CreateTransactionRequest,
    idempotencyKey: string
  ): Promise<Transaction>;
  abstract balanceImpact(amount: number): number;

  async execute(
    request: CreateTransactionRequest,
    idempotencyKey: string
  ): Promise<Transaction> {
    // Validate first
    await this.validateTransaction(request);
    
    // Process transaction
    return await this.processTransaction(request, idempotencyKey);
  }
}

export class PaymentProcessor extends TransactionProcessor {
  async validateTransaction(request: CreateTransactionRequest): Promise<void> {
    // Check account exists
    const exists = await this.db.accountExists(request.account_id);
    if (!exists) {
      throw new AppError('Account does not exist', 404);
    }

    // Validate amount
    if (request.amount <= 0) {
      throw new AppError('Payment amount must be greater than 0', 400);
    }

    // Check sufficient balance
    const currentBalance = await this.db.getAccountBalance(request.account_id);
    if (currentBalance < request.amount) {
      throw new AppError('Insufficient balance', 400);
    }

    // Check account status
    const account = await this.db.getAccount(request.account_id);
    if (account?.status !== 'ACTIVE') {
      throw new AppError('Account is not active', 400);
    }
  }

  async processTransaction(
    request: CreateTransactionRequest,
    idempotencyKey: string
  ): Promise<Transaction> {
    return await this.db.withTransaction(async (client) => {
      // Lock account row for update
      const accountResult = await client.query(
        'SELECT * FROM accounts WHERE id = $1 FOR UPDATE',
        [request.account_id]
      );
      
      const account = accountResult.rows[0];
      if (!account) {
        throw new AppError('Account not found', 404);
      }

      // Double-check balance with locked row
      if (account.balance < request.amount) {
        throw new AppError('Insufficient balance', 400);
      }

      // Create transaction record
      const transaction = await this.db.createTransaction(
        {
          account_id: request.account_id,
          amount: request.amount,
          type: TransactionType.PAYMENT,
          status: TransactionStatus.COMPLETED,
          idempotency_key: idempotencyKey,
          description: request.description,
          metadata: request.metadata,
          completed_at: new Date()
        },
        client
      );

      // Update balance
      const newBalance = account.balance + this.balanceImpact(request.amount);
      await this.db.updateAccountBalance(request.account_id, newBalance, client);

      // Create audit log
      await this.db.createAuditLog(
        {
          transaction_id: transaction.id,
          account_id: request.account_id,
          action: 'PAYMENT_PROCESSED',
          old_balance: account.balance,
          new_balance: newBalance,
          amount: request.amount
        },
        client
      );

      return transaction;
    });
  }

  balanceImpact(amount: number): number {
    return -amount; // Payment deducts from balance
  }
}

export class ProcessFeeProcessor extends TransactionProcessor {
  async validateTransaction(request: CreateTransactionRequest): Promise<void> {
    const exists = await this.db.accountExists(request.account_id);
    if (!exists) {
      throw new AppError('Account does not exist', 404);
    }

    if (request.amount <= 0) {
      throw new AppError('Processing fee must be greater than 0', 400);
    }

    const currentBalance = await this.db.getAccountBalance(request.account_id);
    if (currentBalance < request.amount) {
      throw new AppError('Insufficient balance for processing fee', 400);
    }

    const account = await this.db.getAccount(request.account_id);
    if (account?.status !== 'ACTIVE') {
      throw new AppError('Account is not active', 400);
    }
  }

  async processTransaction(
    request: CreateTransactionRequest,
    idempotencyKey: string
  ): Promise<Transaction> {
    return await this.db.withTransaction(async (client) => {
      const accountResult = await client.query(
        'SELECT * FROM accounts WHERE id = $1 FOR UPDATE',
        [request.account_id]
      );
      
      const account = accountResult.rows[0];
      if (!account) {
        throw new AppError('Account not found', 404);
      }

      if (account.balance < request.amount) {
        throw new AppError('Insufficient balance for processing fee', 400);
      }

      const transaction = await this.db.createTransaction(
        {
          account_id: request.account_id,
          amount: request.amount,
          type: TransactionType.PROCESS_FEE,
          status: TransactionStatus.COMPLETED,
          idempotency_key: idempotencyKey,
          description: request.description || 'Processing fee',
          metadata: request.metadata,
          completed_at: new Date()
        },
        client
      );

      const newBalance = account.balance + this.balanceImpact(request.amount);
      await this.db.updateAccountBalance(request.account_id, newBalance, client);

      await this.db.createAuditLog(
        {
          transaction_id: transaction.id,
          account_id: request.account_id,
          action: 'FEE_PROCESSED',
          old_balance: account.balance,
          new_balance: newBalance,
          amount: request.amount
        },
        client
      );

      return transaction;
    });
  }

  balanceImpact(amount: number): number {
    return -amount; // Fee deducts from balance
  }
}

export class RefundProcessor extends TransactionProcessor {
  async validateTransaction(request: CreateTransactionRequest): Promise<void> {
    const exists = await this.db.accountExists(request.account_id);
    if (!exists) {
      throw new AppError('Account does not exist', 404);
    }

    if (request.amount <= 0) {
      throw new AppError('Refund amount must be greater than 0', 400);
    }

    const account = await this.db.getAccount(request.account_id);
    if (account?.status === 'CLOSED') {
      throw new AppError('Cannot refund to closed account', 400);
    }
  }

  async processTransaction(
    request: CreateTransactionRequest,
    idempotencyKey: string
  ): Promise<Transaction> {
    return await this.db.withTransaction(async (client) => {
      const accountResult = await client.query(
        'SELECT * FROM accounts WHERE id = $1 FOR UPDATE',
        [request.account_id]
      );
      
      const account = accountResult.rows[0];
      if (!account) {
        throw new AppError('Account not found', 404);
      }

      const transaction = await this.db.createTransaction(
        {
          account_id: request.account_id,
          amount: request.amount,
          type: TransactionType.REFUND,
          status: TransactionStatus.COMPLETED,
          idempotency_key: idempotencyKey,
          description: request.description || 'Refund',
          metadata: request.metadata,
          completed_at: new Date()
        },
        client
      );

      const newBalance = account.balance + this.balanceImpact(request.amount);
      await this.db.updateAccountBalance(request.account_id, newBalance, client);

      await this.db.createAuditLog(
        {
          transaction_id: transaction.id,
          account_id: request.account_id,
          action: 'REFUND_PROCESSED',
          old_balance: account.balance,
          new_balance: newBalance,
          amount: request.amount
        },
        client
      );

      return transaction;
    });
  }

  balanceImpact(amount: number): number {
    return amount; // Refund adds to balance
  }
}

export class TransactionProcessorFactory {
  static getProcessor(
    type: TransactionType,
    db: DatabaseManager
  ): TransactionProcessor {
    switch (type) {
      case TransactionType.PAYMENT:
        return new PaymentProcessor(db);
      case TransactionType.PROCESS_FEE:
        return new ProcessFeeProcessor(db);
      case TransactionType.REFUND:
        return new RefundProcessor(db);
      default:
        throw new AppError(`Invalid transaction type: ${type}`, 400);
    }
  }
}
