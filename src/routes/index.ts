import { Router } from 'express';
import {
  createTransaction,
  getBalance,
  getTransactions,
  getTransaction
} from '../controllers/transactionController';
import { validateCreateTransaction } from '../middleware/validator';
import { idempotencyMiddleware } from '../middleware/idempotency';

const router = Router();

// Health check
router.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Transaction routes
router.post(
  '/transactions',
  idempotencyMiddleware,
  validateCreateTransaction,
  createTransaction
);

router.get('/transactions/:transactionId', getTransaction);
router.get('/transactions', getTransactions);

// Account routes
router.get('/accounts/:accountId/balance', getBalance);
router.get('/accounts/:accountId/transactions', getTransactions);

export default router;
