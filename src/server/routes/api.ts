import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  loginCustomer,
  logoutCustomer,
  registerCustomer,
} from '../controllers/authController.ts';
import {
  addCustomerVehicle,
  createCustomerAppointment,
  createCustomerServiceRequest,
  deleteCustomerVehicle,
  deleteOwnedAppointment,
  deleteOwnedServiceRequest,
  getCustomerAppointments,
  getCustomerPortalData,
  getCustomerRepairJobs,
  getCustomerServiceHistory,
  getCustomerServiceRequests,
  getOwnedAppointment,
  getOwnedRepairJob,
  getOwnedServiceHistoryRecord,
  getOwnedServiceRequest,
  getOwnedVehicle,
  listAuditLogsForAdmin,
  listCustomersForStaff,
  updateCustomerProfile,
} from '../controllers/customerController.ts';
import {
  enforceCustomerOwnership,
  enforceOwnedRecord,
  enforceVehicleOwnership,
  requireAuth,
  requireRole,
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

  // FR-10 Strictly Isolated Customer Routes (Profile, Vehicles, Service Requests, Appointments, Repair Jobs, Service History)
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

  // Customer Vehicles
  router.post(
    '/customers/:customerId/vehicles',
    requireAuth,
    enforceCustomerOwnership('customerId'),
    addCustomerVehicle,
  );
  router.get(
    '/vehicles/:vehicleId',
    requireAuth,
    enforceVehicleOwnership('vehicleId'),
    getOwnedVehicle,
  );
  router.delete(
    '/vehicles/:vehicleId',
    requireAuth,
    enforceVehicleOwnership('vehicleId'),
    deleteCustomerVehicle,
  );

  // Customer Service Requests
  router.get(
    '/customers/:customerId/service-requests',
    requireAuth,
    enforceCustomerOwnership('customerId'),
    getCustomerServiceRequests,
  );
  router.post(
    '/customers/:customerId/service-requests',
    requireAuth,
    enforceCustomerOwnership('customerId'),
    createCustomerServiceRequest,
  );
  router.get(
    '/service-requests/:requestId',
    requireAuth,
    enforceOwnedRecord('service_requests', 'requestId', 'service request'),
    getOwnedServiceRequest,
  );
  router.delete(
    '/service-requests/:requestId',
    requireAuth,
    enforceOwnedRecord('service_requests', 'requestId', 'service request'),
    deleteOwnedServiceRequest,
  );

  // Customer Appointment Requests
  router.get(
    '/customers/:customerId/appointments',
    requireAuth,
    enforceCustomerOwnership('customerId'),
    getCustomerAppointments,
  );
  router.post(
    '/customers/:customerId/appointments',
    requireAuth,
    enforceCustomerOwnership('customerId'),
    createCustomerAppointment,
  );
  router.get(
    '/appointments/:appointmentId',
    requireAuth,
    enforceOwnedRecord('appointment_requests', 'appointmentId', 'appointment request'),
    getOwnedAppointment,
  );
  router.delete(
    '/appointments/:appointmentId',
    requireAuth,
    enforceOwnedRecord('appointment_requests', 'appointmentId', 'appointment request'),
    deleteOwnedAppointment,
  );

  // Customer Repair Jobs & Service History
  router.get(
    '/customers/:customerId/repair-jobs',
    requireAuth,
    enforceCustomerOwnership('customerId'),
    getCustomerRepairJobs,
  );
  router.get(
    '/repair-jobs/:jobId',
    requireAuth,
    enforceOwnedRecord('repair_jobs', 'jobId', 'repair job'),
    getOwnedRepairJob,
  );
  router.get(
    '/customers/:customerId/service-history',
    requireAuth,
    enforceCustomerOwnership('customerId'),
    getCustomerServiceHistory,
  );
  router.get(
    '/service-history/:historyId',
    requireAuth,
    enforceOwnedRecord('service_history', 'historyId', 'service history'),
    getOwnedServiceHistoryRecord,
  );

  // Staff / Admin Protected Routes (Customers blocked with 403)
  router.get(
    '/staff/customers',
    requireAuth,
    requireRole('staff', 'admin'),
    listCustomersForStaff,
  );
  router.get(
    '/admin/audit-logs',
    requireAuth,
    requireRole('staff', 'admin'),
    listAuditLogsForAdmin,
  );

  // Fallback for unknown API routes
  router.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return router;
}
