import { Request, Response, NextFunction } from 'express';
import { AppError } from '../types';

export const errorHandler = (
  err: Error | AppError,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  console.error('Error:', err);

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      status: err.statusCode
    });
  }

  // PostgreSQL errors
  if ('code' in err) {
    const pgError = err as any;
    
    // Unique constraint violation
    if (pgError.code === '23505') {
      return res.status(409).json({
        error: 'Duplicate entry - this transaction may have already been processed',
        status: 409
      });
    }

    // Foreign key constraint violation
    if (pgError.code === '23503') {
      return res.status(400).json({
        error: 'Invalid reference - account may not exist',
        status: 400
      });
    }

    // Check constraint violation
    if (pgError.code === '23514') {
      return res.status(400).json({
        error: 'Invalid data - check constraints violated',
        status: 400
      });
    }
  }

  // Default error
  res.status(500).json({
    error: 'Internal server error',
    status: 500
  });
};
