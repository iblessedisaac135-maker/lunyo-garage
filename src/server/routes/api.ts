import { Router } from 'express';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import {
  DatabaseNotConfiguredError,
  getDatabasePoolDiagnostics,
  isDatabaseConfigured,
  queryOne,
} from '../db/database.ts';
import {
  bootstrapFirstAdmin,
  forgotPassword,
  getAdminBootstrapStatus,
  getCurrentSession,
  loginCustomer,
  logoutCustomer,
  registerCustomer,
  resetPassword,
  validatePasswordResetToken,
} from '../controllers/authController.ts';
import {
  addCustomerVehicle,
  cancelCustomerEmailChange,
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
  requestCustomerEmailChange,
  updateCustomerProfile,
  verifyCustomerEmailChange,
} from '../controllers/customerController.ts';
import {
  assignJobMechanic,
  changeOwnWorkshopEmail,
  changeOwnWorkshopPassword,
  createJobCard,
  createPublicInquiry,
  createStaffAccount,
  getJobCardUpdates,
  getWorkshopOverview,
  listAdministratorsForAdmin,
  listSystemRolesAndPermissions,
  listWorkshopStaff,
  updateAppointmentStatus,
  updateInquiryStatus,
  updateJobCard,
  updateServiceRequestStatus,
  updateStaffAccount,
} from '../controllers/staffController.ts';
import { loginRateLimitMiddleware } from '../middleware/loginRateLimit.ts';
import {
  enforceCustomerOwnership,
  enforceMechanicJobAccess,
  enforceOwnedRecord,
  enforceVehicleOwnership,
  requireAuth,
  requireRole,
} from '../middleware/ownershipGuard.ts';
import { passwordResetRateLimitMiddleware } from '../middleware/passwordResetRateLimit.ts';
import { consumeRateLimitBucket } from '../middleware/rateLimitStore.ts';
import { extractClientIp } from '../utils/sessionCookie.ts';

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => unknown | Promise<unknown>,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function rateLimitAuth(maxAttempts: number, windowMs: number): RequestHandler {
  return asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const ip = extractClientIp(req);
    const check = await consumeRateLimitBucket(
      `auth-route:${ip}:${req.path}`,
      maxAttempts,
      windowMs,
    );

    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfterSec));
      res.status(429).json({
        error: 'Too many attempts from this connection. Please wait a minute and try again.',
      });
      return;
    }

    next();
  });
}

export function createApiRouter() {
  const router = Router();

  // Prevent browser or intermediary caching of private auth and customer API responses
  router.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  // Safe health & database readiness check (never exposes connection strings or secrets)
  router.get(
    '/health',
    asyncHandler(async (_req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({
          ok: false,
          service: 'Entebbe Central Garage API',
          database: 'not_configured',
          pool: getDatabasePoolDiagnostics(),
        });
        return;
      }

      const startedAt = Date.now();
      try {
        await queryOne<{ ok: number }>('SELECT 1 AS ok');
        res.status(200).json({
          ok: true,
          service: 'Entebbe Central Garage API',
          database: 'connected',
          latencyMs: Date.now() - startedAt,
          pool: getDatabasePoolDiagnostics(),
        });
      } catch (error) {
        if (error instanceof DatabaseNotConfiguredError) {
          res.status(503).json({
            ok: false,
            service: 'Entebbe Central Garage API',
            database: 'not_configured',
            pool: getDatabasePoolDiagnostics(),
          });
          return;
        }
        console.error('Database health check failed:', error);
        res.setHeader('Retry-After', '3');
        res.status(503).json({
          ok: false,
          service: 'Entebbe Central Garage API',
          database: 'unreachable',
          latencyMs: Date.now() - startedAt,
          pool: getDatabasePoolDiagnostics(),
        });
      }
    }),
  );

  // Public inquiry submission (saved directly to contact_inquiries table)
  router.post('/inquiries', rateLimitAuth(15, 60_000), asyncHandler(createPublicInquiry));

  // Public registration, login, password reset & token-based email change confirmation endpoints
  router.post('/auth/register', rateLimitAuth(25, 60_000), asyncHandler(registerCustomer));
  router.get(
    '/auth/admin-bootstrap/status',
    rateLimitAuth(30, 60_000),
    asyncHandler(getAdminBootstrapStatus),
  );
  router.post(
    '/auth/admin-bootstrap',
    rateLimitAuth(10, 60_000),
    asyncHandler(bootstrapFirstAdmin),
  );
  router.post(
    '/auth/login',
    asyncHandler(loginRateLimitMiddleware),
    asyncHandler(loginCustomer),
  );
  router.post(
    '/auth/forgot-password',
    asyncHandler(passwordResetRateLimitMiddleware),
    asyncHandler(forgotPassword),
  );
  router.post(
    '/auth/reset-password/validate',
    rateLimitAuth(30, 60_000),
    asyncHandler(validatePasswordResetToken),
  );
  router.post('/auth/reset-password', rateLimitAuth(20, 60_000), asyncHandler(resetPassword));
  router.post(
    '/auth/verify-email-change',
    rateLimitAuth(25, 60_000),
    asyncHandler(verifyCustomerEmailChange),
  );

  // Authenticated session check & logout
  router.get('/auth/session', asyncHandler(requireAuth), asyncHandler(getCurrentSession));
  router.post('/auth/logout', asyncHandler(requireAuth), asyncHandler(logoutCustomer));

  // FR-10 Strictly Isolated Customer Routes
  router.get(
    '/customers/:customerId',
    asyncHandler(requireAuth),
    asyncHandler(enforceCustomerOwnership('customerId')),
    asyncHandler(getCustomerPortalData),
  );
  router.patch(
    '/customers/:customerId',
    asyncHandler(requireAuth),
    asyncHandler(enforceCustomerOwnership('customerId')),
    asyncHandler(updateCustomerProfile),
  );
  router.post(
    '/customers/:customerId/email-change-request',
    rateLimitAuth(10, 15 * 60_000),
    asyncHandler(requireAuth),
    asyncHandler(enforceCustomerOwnership('customerId')),
    asyncHandler(requestCustomerEmailChange),
  );
  router.delete(
    '/customers/:customerId/email-change-request',
    asyncHandler(requireAuth),
    asyncHandler(enforceCustomerOwnership('customerId')),
    asyncHandler(cancelCustomerEmailChange),
  );

  // Customer Vehicles
  router.post(
    '/customers/:customerId/vehicles',
    asyncHandler(requireAuth),
    asyncHandler(enforceCustomerOwnership('customerId')),
    asyncHandler(addCustomerVehicle),
  );
  router.get(
    '/vehicles/:vehicleId',
    asyncHandler(requireAuth),
    asyncHandler(enforceVehicleOwnership('vehicleId')),
    asyncHandler(getOwnedVehicle),
  );
  router.delete(
    '/vehicles/:vehicleId',
    asyncHandler(requireAuth),
    asyncHandler(enforceVehicleOwnership('vehicleId')),
    asyncHandler(deleteCustomerVehicle),
  );

  // Customer Service Requests
  router.get(
    '/customers/:customerId/service-requests',
    asyncHandler(requireAuth),
    asyncHandler(enforceCustomerOwnership('customerId')),
    asyncHandler(getCustomerServiceRequests),
  );
  router.post(
    '/customers/:customerId/service-requests',
    asyncHandler(requireAuth),
    asyncHandler(enforceCustomerOwnership('customerId')),
    asyncHandler(createCustomerServiceRequest),
  );
  router.get(
    '/service-requests/:requestId',
    asyncHandler(requireAuth),
    asyncHandler(enforceOwnedRecord('service_requests', 'requestId', 'service request')),
    asyncHandler(getOwnedServiceRequest),
  );
  router.delete(
    '/service-requests/:requestId',
    asyncHandler(requireAuth),
    asyncHandler(enforceOwnedRecord('service_requests', 'requestId', 'service request')),
    asyncHandler(deleteOwnedServiceRequest),
  );

  // Customer Appointment Requests
  router.get(
    '/customers/:customerId/appointments',
    asyncHandler(requireAuth),
    asyncHandler(enforceCustomerOwnership('customerId')),
    asyncHandler(getCustomerAppointments),
  );
  router.post(
    '/customers/:customerId/appointments',
    asyncHandler(requireAuth),
    asyncHandler(enforceCustomerOwnership('customerId')),
    asyncHandler(createCustomerAppointment),
  );
  router.get(
    '/appointments/:appointmentId',
    asyncHandler(requireAuth),
    asyncHandler(enforceOwnedRecord('appointment_requests', 'appointmentId', 'appointment request')),
    asyncHandler(getOwnedAppointment),
  );
  router.delete(
    '/appointments/:appointmentId',
    asyncHandler(requireAuth),
    asyncHandler(enforceOwnedRecord('appointment_requests', 'appointmentId', 'appointment request')),
    asyncHandler(deleteOwnedAppointment),
  );

  // Customer Repair Jobs & Service History
  router.get(
    '/customers/:customerId/repair-jobs',
    asyncHandler(requireAuth),
    asyncHandler(enforceCustomerOwnership('customerId')),
    asyncHandler(getCustomerRepairJobs),
  );
  router.get(
    '/repair-jobs/:jobId',
    asyncHandler(requireAuth),
    asyncHandler(enforceOwnedRecord('repair_jobs', 'jobId', 'repair job')),
    asyncHandler(getOwnedRepairJob),
  );
  router.get(
    '/customers/:customerId/service-history',
    asyncHandler(requireAuth),
    asyncHandler(enforceCustomerOwnership('customerId')),
    asyncHandler(getCustomerServiceHistory),
  );
  router.get(
    '/service-history/:historyId',
    asyncHandler(requireAuth),
    asyncHandler(enforceOwnedRecord('service_history', 'historyId', 'service history')),
    asyncHandler(getOwnedServiceHistoryRecord),
  );

  // Workshop Operations & Staff / Admin RBAC Routes (Customers blocked with 403)
  router.get(
    '/workshop/overview',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('mechanic', 'manager', 'admin', 'super_admin', 'staff')),
    asyncHandler(getWorkshopOverview),
  );
  router.get(
    '/workshop/staff',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('manager', 'admin', 'super_admin', 'staff')),
    asyncHandler(listWorkshopStaff),
  );
  router.post(
    '/workshop/jobs',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('manager', 'admin', 'super_admin', 'staff')),
    asyncHandler(createJobCard),
  );
  router.patch(
    '/workshop/jobs/:jobId/assign',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('manager', 'admin', 'super_admin', 'staff')),
    asyncHandler(assignJobMechanic),
  );
  router.patch(
    '/workshop/jobs/:jobId',
    asyncHandler(requireAuth),
    asyncHandler(enforceMechanicJobAccess('jobId')),
    asyncHandler(updateJobCard),
  );
  router.get(
    '/workshop/jobs/:jobId/updates',
    asyncHandler(requireAuth),
    asyncHandler(enforceMechanicJobAccess('jobId')),
    asyncHandler(getJobCardUpdates),
  );
  router.patch(
    '/workshop/service-requests/:requestId/status',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('manager', 'admin', 'super_admin', 'staff')),
    asyncHandler(updateServiceRequestStatus),
  );
  router.patch(
    '/workshop/appointments/:appointmentId/status',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('manager', 'admin', 'super_admin', 'staff')),
    asyncHandler(updateAppointmentStatus),
  );
  router.patch(
    '/workshop/inquiries/:inquiryId/status',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('manager', 'admin', 'super_admin', 'staff')),
    asyncHandler(updateInquiryStatus),
  );

  router.get(
    '/staff/customers',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('manager', 'staff', 'admin', 'super_admin')),
    asyncHandler(listCustomersForStaff),
  );

  // Authenticated Workshop & Administrator Own Account Security (Password & Email updates)
  router.post(
    '/workshop/account/change-password',
    rateLimitAuth(10, 15 * 60_000),
    asyncHandler(requireAuth),
    asyncHandler(requireRole('mechanic', 'manager', 'admin', 'super_admin', 'staff')),
    asyncHandler(changeOwnWorkshopPassword),
  );
  router.patch(
    '/workshop/account/email',
    rateLimitAuth(10, 15 * 60_000),
    asyncHandler(requireAuth),
    asyncHandler(requireRole('mechanic', 'manager', 'admin', 'super_admin', 'staff')),
    asyncHandler(changeOwnWorkshopEmail),
  );

  // Administrator-Only Account Provisioning, Role Matrix & Security Audit Routes
  router.get(
    '/admin/administrators',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('admin', 'super_admin')),
    asyncHandler(listAdministratorsForAdmin),
  );
  router.get(
    '/admin/roles',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('admin', 'super_admin')),
    asyncHandler(listSystemRolesAndPermissions),
  );
  router.post(
    '/admin/staff',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('admin', 'super_admin')),
    asyncHandler(createStaffAccount),
  );
  router.patch(
    '/admin/staff/:staffUserId',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('admin', 'super_admin')),
    asyncHandler(updateStaffAccount),
  );
  router.get(
    '/admin/audit-logs',
    asyncHandler(requireAuth),
    asyncHandler(requireRole('admin', 'super_admin')),
    asyncHandler(listAuditLogsForAdmin),
  );

  // Fallback for unknown API routes
  router.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return router;
}
