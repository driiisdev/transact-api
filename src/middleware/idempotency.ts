import { Request, Response, NextFunction } from 'express';
import { DatabaseManager } from '../models/db';
import { AppError } from '../types';

const db = new DatabaseManager();

export const idempotencyMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const idempotencyKey = req.headers['idempotency-key'] as string;

  // Only enforce for POST requests
  if (req.method !== 'POST') {
    return next();
  }

  if (!idempotencyKey) {
    return res.status(400).json({
      error: 'Idempotency-Key header is required for POST requests'
    });
  }

  // Validate idempotency key format (should be UUID)
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(idempotencyKey)) {
    return res.status(400).json({
      error: 'Idempotency-Key must be a valid UUID v4'
    });
  }

  try {
    // Check if we have a cached response for this key
    const cachedResponse = await db.getIdempotencyCache(idempotencyKey);

    if (cachedResponse) {
      // Return cached response
      return res.status(cachedResponse.status_code).json(cachedResponse.response_data);
    }

    // Store idempotency key in request for later use
    (req as any).idempotencyKey = idempotencyKey;

    // Wrap res.json to cache successful responses
    const originalJson = res.json.bind(res);
    res.json = function (body: any) {
      const statusCode = res.statusCode;
      
      // Only cache successful responses (2xx)
      if (statusCode >= 200 && statusCode < 300) {
        db.setIdempotencyCache(
          idempotencyKey,
          body,
          statusCode,
          parseInt(process.env.IDEMPOTENCY_TTL_HOURS || '24')
        ).catch(err => {
          console.error('Failed to cache idempotency response:', err);
        });
      }

      return originalJson(body);
    };

    next();
  } catch (error) {
    next(error);
  }
};
