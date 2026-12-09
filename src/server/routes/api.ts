import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  loginCustomer,
  logoutCustomer,
  registerCustomer,
} from '../controllers/authController.ts';
import {
  addCustomerVehicle,
  deleteCustomerVehicle,
  getCustomerPortalData,
  updateCustomerProfile,
} from '../controllers/customerController.ts';
import {
  enforceCustomerOwnership,
  enforceVehicleOwnership,
  requireAuth,
} from '../middleware/ownershipGuard.ts';

const authAttemptBuckets = new Map<string, { count: number; resetAtMs: number }>();

function rateLimitAuth(maxAttempts: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const existing = authAttemptBuckets.get(key);

    if (!existing || now > existing.resetAtMs) {
      authAttemptBuckets.set(key, { count: 1, resetAtMs: now + windowMs });
      next();
      return;
    }

    if (existing.count >= maxAttempts) {
      res.status(429).json({
        error: 'Too many attempts from this connection. Please wait a minute and try again.',
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

export function createApiRouter() {
  const router = Router();

  // Public registration & login endpoints
  router.post('/auth/register', rateLimitAuth(25, 60_000), registerCustomer);
  router.post('/auth/login', rateLimitAuth(30, 60_000), loginCustomer);

  // Authenticated logout
  router.post('/auth/logout', requireAuth, logoutCustomer);

  // FR-10 Strictly Isolated Customer Routes
  router.get(
    '/customers/:customerId',
    requireAuth,
    enforceCustomerOwnership('customerId'),
    getCustomerPortalData,
  );
  router.patch(
    '/customers/:customerId',
    requireAuth,
    enforceCustomerOwnership('customerId'),
    updateCustomerProfile,
  );
  router.post(
    '/customers/:customerId/vehicles',
    requireAuth,
    enforceCustomerOwnership('customerId'),
    addCustomerVehicle,
  );
  router.delete(
    '/vehicles/:vehicleId',
    requireAuth,
    enforceVehicleOwnership('vehicleId'),
    deleteCustomerVehicle,
  );

  // Fallback for unknown API routes
  router.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return router;
}
