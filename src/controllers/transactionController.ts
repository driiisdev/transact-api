import { Request, Response, NextFunction } from 'express';
import { DatabaseManager } from '../models/db';
import { TransactionProcessorFactory } from '../services/transaction';
import {
  CreateTransactionRequest,
  TransactionResponse,
  BalanceResponse,
  RouteParams,
  AppError
} from '../types';

const db = new DatabaseManager();

export const createTransaction = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const request: CreateTransactionRequest = req.body;
    const idempotencyKey = (req as any).idempotencyKey;

    // Check if transaction with this idempotency key already exists
    const existingTransaction = await db.getTransactionByIdempotencyKey(
      idempotencyKey
    );

    if (existingTransaction) {
      // Return existing transaction (idempotent response)
      const response: TransactionResponse = {
        id: existingTransaction.id,
        account_id: existingTransaction.account_id,
        amount: parseFloat(existingTransaction.amount.toString()),
        type: existingTransaction.type,
        status: existingTransaction.status,
        description: existingTransaction.description,
        created_at: existingTransaction.created_at.toISOString(),
        completed_at: existingTransaction.completed_at?.toISOString()
      };

      return res.status(200).json(response);
    }

    // Get appropriate processor
    const processor = TransactionProcessorFactory.getProcessor(
      request.type,
      db
    );

    // Execute transaction
    const transaction = await processor.execute(request, idempotencyKey);

    // Format response
    const response: TransactionResponse = {
      id: transaction.id,
      account_id: transaction.account_id,
      amount: parseFloat(transaction.amount.toString()),
      type: transaction.type,
      status: transaction.status,
      description: transaction.description,
      created_at: transaction.created_at.toISOString(),
      completed_at: transaction.completed_at?.toISOString()
    };

    res.status(201).json(response);
  } catch (error) {
    next(error);
  }
};

export const getBalance = async (
  req: Request<RouteParams>,
  res: Response,
  next: NextFunction
) => {
  try {
    const { accountId } = req.params;

    const account = await db.getAccount(accountId);

    if (!account) {
      throw new AppError('Account not found', 404);
    }

    const response: BalanceResponse = {
      account_id: account.id,
      balance: parseFloat(account.balance.toString()),
      currency: account.currency
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
};

export const getTransactions = async (
  req: Request<RouteParams>,
  res: Response,
  next: NextFunction
) => {
  try {
    const { accountId } = req.params;

    if (accountId) {
      const exists = await db.accountExists(accountId);
      if (!exists) {
        throw new AppError('Account not found', 404);
      }
    }

    const transactions = await db.getTransactions(accountId);

    const response = transactions.map(t => ({
      id: t.id,
      account_id: t.account_id,
      amount: parseFloat(t.amount.toString()),
      type: t.type,
      status: t.status,
      description: t.description,
      created_at: t.created_at.toISOString(),
      completed_at: t.completed_at?.toISOString()
    }));

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
};

export const getTransaction = async (
  req: Request<RouteParams>,
  res: Response,
  next: NextFunction
) => {
  try {
    const { transactionId } = req.params;

    const transaction = await db.getTransaction(transactionId);

    if (!transaction) {
      throw new AppError('Transaction not found', 404);
    }

    const response: TransactionResponse = {
      id: transaction.id,
      account_id: transaction.account_id,
      amount: parseFloat(transaction.amount.toString()),
      type: transaction.type,
      status: transaction.status,
      description: transaction.description,
      created_at: transaction.created_at.toISOString(),
      completed_at: transaction.completed_at?.toISOString()
    };

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
};
