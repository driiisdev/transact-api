import { Request, Response, NextFunction } from 'express';
import { TransactionType } from '../types';

export const validateCreateTransaction = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const { account_id, amount, type } = req.body;

  // Check required fields
  if (!account_id) {
    return res.status(400).json({ error: 'account_id is required' });
  }

  if (amount === undefined || amount === null) {
    return res.status(400).json({ error: 'amount is required' });
  }

  if (!type) {
    return res.status(400).json({ error: 'type is required' });
  }

  // Validate amount
  if (typeof amount !== 'number' || amount <= 0) {
    return res.status(400).json({ error: 'amount must be a positive number' });
  }

  // Validate type
  if (!Object.values(TransactionType).includes(type)) {
    return res.status(400).json({
      error: `type must be one of: ${Object.values(TransactionType).join(', ')}`
    });
  }

  // Validate UUID format for account_id
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(account_id)) {
    return res.status(400).json({ error: 'account_id must be a valid UUID' });
  }

  next();
};
