import { Pool, PoolClient } from 'pg';
import pool from '../config/database';
import {
  Account,
  Transaction,
  AuditLog,
  TransactionStatus,
  IdempotencyCache,
  AppError
} from '../types';

export class DatabaseManager {
  private pool: Pool;

  constructor() {
    this.pool = pool;
  }

  // Account operations
  async accountExists(accountId: string): Promise<boolean> {
    const result = await this.pool.query(
      'SELECT 1 FROM accounts WHERE id = $1',
      [accountId]
    );
    return result.rows.length > 0;
  }

  async getAccount(accountId: string): Promise<Account | null> {
    const result = await this.pool.query(
      'SELECT * FROM accounts WHERE id = $1',
      [accountId]
    );
    return result.rows[0] || null;
  }

  async getAccountBalance(accountId: string): Promise<number> {
    const result = await this.pool.query(
      'SELECT balance FROM accounts WHERE id = $1',
      [accountId]
    );
    return result.rows[0]?.balance || 0;
  }

  async updateAccountBalance(
    accountId: string,
    newBalance: number,
    client?: PoolClient
  ): Promise<void> {
    const executor = client || this.pool;
    await executor.query(
      'UPDATE accounts SET balance = $1, updated_at = NOW() WHERE id = $2',
      [newBalance, accountId]
    );
  }

  // Transaction operations
  async getTransactionByIdempotencyKey(
    idempotencyKey: string
  ): Promise<Transaction | null> {
    const result = await this.pool.query(
      'SELECT * FROM transactions WHERE idempotency_key = $1',
      [idempotencyKey]
    );
    return result.rows[0] || null;
  }

  async getTransaction(transactionId: string): Promise<Transaction | null> {
    const result = await this.pool.query(
      'SELECT * FROM transactions WHERE id = $1',
      [transactionId]
    );
    return result.rows[0] || null;
  }

  async getTransactions(accountId?: string): Promise<Transaction[]> {
    let query = 'SELECT * FROM transactions';
    const params: any[] = [];

    if (accountId) {
      query += ' WHERE account_id = $1';
      params.push(accountId);
    }

    query += ' ORDER BY created_at DESC';

    const result = await this.pool.query(query, params);
    return result.rows;
  }

  async createTransaction(
    transaction: Omit<Transaction, 'id' | 'created_at'>,
    client?: PoolClient
  ): Promise<Transaction> {
    const executor = client || this.pool;
    
    const result = await executor.query(
      `INSERT INTO transactions (
        account_id, amount, type, status, idempotency_key, 
        description, metadata, completed_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *`,
      [
        transaction.account_id,
        transaction.amount,
        transaction.type,
        transaction.status,
        transaction.idempotency_key,
        transaction.description || null,
        transaction.metadata ? JSON.stringify(transaction.metadata) : null,
        transaction.completed_at || null
      ]
    );

    return result.rows[0];
  }

  async updateTransactionStatus(
    transactionId: string,
    status: TransactionStatus,
    client?: PoolClient
  ): Promise<void> {
    const executor = client || this.pool;
    
    const completedAt = status === TransactionStatus.COMPLETED ? 'NOW()' : 'NULL';
    
    await executor.query(
      `UPDATE transactions 
       SET status = $1, completed_at = ${completedAt}
       WHERE id = $2`,
      [status, transactionId]
    );
  }

  // Audit log operations
  async createAuditLog(
    auditLog: Omit<AuditLog, 'id' | 'created_at'>,
    client?: PoolClient
  ): Promise<AuditLog> {
    const executor = client || this.pool;
    
    const result = await executor.query(
      `INSERT INTO audit_logs (
        transaction_id, account_id, action, old_balance, 
        new_balance, amount, user_id, ip_address, metadata
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [
        auditLog.transaction_id || null,
        auditLog.account_id,
        auditLog.action,
        auditLog.old_balance || null,
        auditLog.new_balance || null,
        auditLog.amount || null,
        auditLog.user_id || null,
        auditLog.ip_address || null,
        auditLog.metadata ? JSON.stringify(auditLog.metadata) : null
      ]
    );

    return result.rows[0];
  }

  // Idempotency cache operations
  async getIdempotencyCache(
    idempotencyKey: string
  ): Promise<IdempotencyCache | null> {
    const result = await this.pool.query(
      `SELECT * FROM idempotency_cache 
       WHERE idempotency_key = $1 AND expires_at > NOW()`,
      [idempotencyKey]
    );
    return result.rows[0] || null;
  }

  async setIdempotencyCache(
    idempotencyKey: string,
    responseData: any,
    statusCode: number,
    ttlHours: number = 24
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO idempotency_cache (
        idempotency_key, response_data, status_code, expires_at
      ) VALUES ($1, $2, $3, NOW() + INTERVAL '${ttlHours} hours')
      ON CONFLICT (idempotency_key) DO UPDATE
      SET response_data = $2, status_code = $3, expires_at = NOW() + INTERVAL '${ttlHours} hours'`,
      [idempotencyKey, JSON.stringify(responseData), statusCode]
    );
  }

  async cleanExpiredIdempotencyCache(): Promise<void> {
    await this.pool.query('SELECT clean_expired_idempotency_cache()');
  }

  // Transaction wrapper for atomic operations
  async withTransaction<T>(
    callback: (client: PoolClient) => Promise<T>
  ): Promise<T> {
    const client = await this.pool.connect();
    
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
