import { Pool as NeonPool } from '@neondatabase/serverless';
import type { Request, Response } from 'express';
import { Hono } from 'hono';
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
} from '../src/server/controllers/authController.ts';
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
} from '../src/server/controllers/customerController.ts';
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
} from '../src/server/controllers/staffController.ts';
import {
  DatabaseNotConfiguredError,
  getDatabasePoolDiagnostics,
  isDatabaseConfigured,
  queryOne,
  resolveDatabaseConnectionString,
  runWithRequestDatabasePool,
  type QueryableDatabasePool,
} from '../src/server/db/database.ts';
import { loginRateLimitMiddleware } from '../src/server/middleware/loginRateLimit.ts';
import {
  enforceCustomerOwnership,
  enforceMechanicJobAccess,
  enforceOwnedRecord,
  enforceVehicleOwnership,
  requireAuth,
  requireRole,
} from '../src/server/middleware/ownershipGuard.ts';
import { passwordResetRateLimitMiddleware } from '../src/server/middleware/passwordResetRateLimit.ts';
import { expressRoute, rateLimitAuth } from './expressAdapter.ts';

export interface CloudflareEnv {
  DATABASE_URL?: string;
  POSTGRES_URL?: string;
  POSTGRES_PRISMA_URL?: string;
  POSTGRESQL_URL?: string;
  NEON_DATABASE_URL?: string;
  DATABASE_PRIVATE_URL?: string;
  PG_URL?: string;
  ADMIN_SETUP_SECRET?: string;
  APP_URL?: string;
  URL?: string;
  EMAIL_VERIFICATION_WEBHOOK_URL?: string;
  EMAIL_VERIFICATION_API_KEY?: string;
  PASSWORD_RESET_WEBHOOK_URL?: string;
  PASSWORD_RESET_API_KEY?: string;
  ASSETS?: {
    fetch(request: globalThis.Request): Promise<globalThis.Response>;
  };
}

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

const SYNCED_ENV_KEYS = [
  'DATABASE_URL',
  'POSTGRES_URL',
  'POSTGRES_PRISMA_URL',
  'POSTGRESQL_URL',
  'NEON_DATABASE_URL',
  'DATABASE_PRIVATE_URL',
  'PG_URL',
  'ADMIN_SETUP_SECRET',
  'APP_URL',
  'URL',
  'EMAIL_VERIFICATION_WEBHOOK_URL',
  'EMAIL_VERIFICATION_API_KEY',
  'PASSWORD_RESET_WEBHOOK_URL',
  'PASSWORD_RESET_API_KEY',
] as const;

const DB_ENV_KEYS = [
  'DATABASE_URL',
  'POSTGRES_URL',
  'POSTGRES_PRISMA_URL',
  'POSTGRESQL_URL',
  'NEON_DATABASE_URL',
  'DATABASE_PRIVATE_URL',
  'PG_URL',
] as const;

function syncWorkerEnvToProcess(env: CloudflareEnv): void {
  const procEnv = process.env;
  for (const key of SYNCED_ENV_KEYS) {
    const value = env[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      procEnv[key] = value;
    } else {
      delete procEnv[key];
    }
  }
}

function hasAnyDatabaseEnvBinding(env: CloudflareEnv): boolean {
  for (const key of DB_ENV_KEYS) {
    const value = env[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return true;
    }
  }
  return false;
}

function resolveWorkerDatabaseUrl(env: CloudflareEnv): string | null {
  if (!hasAnyDatabaseEnvBinding(env)) {
    return null;
  }
  return resolveDatabaseConnectionString();
}

const api = new Hono<{ Bindings: CloudflareEnv }>();

// Health check
api.get(
  '/health',
  expressRoute(async (_req: Request, res: Response) => {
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

// Public inquiry submission
api.post('/inquiries', expressRoute(rateLimitAuth(15, 60_000), createPublicInquiry));

// Public authentication, registration, admin bootstrap, password reset & email change verification
api.post('/auth/register', expressRoute(rateLimitAuth(25, 60_000), registerCustomer));
api.get(
  '/auth/admin-bootstrap/status',
  expressRoute(rateLimitAuth(30, 60_000), getAdminBootstrapStatus),
);
api.post(
  '/auth/admin-bootstrap',
  expressRoute(rateLimitAuth(10, 60_000), bootstrapFirstAdmin),
);
api.post('/auth/login', expressRoute(loginRateLimitMiddleware, loginCustomer));
api.post('/auth/forgot-password', expressRoute(passwordResetRateLimitMiddleware, forgotPassword));
api.post(
  '/auth/reset-password/validate',
  expressRoute(rateLimitAuth(30, 60_000), validatePasswordResetToken),
);
api.post('/auth/reset-password', expressRoute(rateLimitAuth(20, 60_000), resetPassword));
api.post(
  '/auth/verify-email-change',
  expressRoute(rateLimitAuth(25, 60_000), verifyCustomerEmailChange),
);

// Authenticated session check & logout
api.get('/auth/session', expressRoute(requireAuth, getCurrentSession));
api.post('/auth/logout', expressRoute(requireAuth, logoutCustomer));

// Strictly isolated customer routes
api.get(
  '/customers/:customerId',
  expressRoute(requireAuth, enforceCustomerOwnership('customerId'), getCustomerPortalData),
);
api.patch(
  '/customers/:customerId',
  expressRoute(requireAuth, enforceCustomerOwnership('customerId'), updateCustomerProfile),
);
api.post(
  '/customers/:customerId/email-change-request',
  expressRoute(
    rateLimitAuth(10, 15 * 60_000),
    requireAuth,
    enforceCustomerOwnership('customerId'),
    requestCustomerEmailChange,
  ),
);
api.delete(
  '/customers/:customerId/email-change-request',
  expressRoute(
    requireAuth,
    enforceCustomerOwnership('customerId'),
    cancelCustomerEmailChange,
  ),
);

// Customer vehicles
api.post(
  '/customers/:customerId/vehicles',
  expressRoute(requireAuth, enforceCustomerOwnership('customerId'), addCustomerVehicle),
);
api.get(
  '/vehicles/:vehicleId',
  expressRoute(requireAuth, enforceVehicleOwnership('vehicleId'), getOwnedVehicle),
);
api.delete(
  '/vehicles/:vehicleId',
  expressRoute(requireAuth, enforceVehicleOwnership('vehicleId'), deleteCustomerVehicle),
);

// Customer service requests
api.get(
  '/customers/:customerId/service-requests',
  expressRoute(requireAuth, enforceCustomerOwnership('customerId'), getCustomerServiceRequests),
);
api.post(
  '/customers/:customerId/service-requests',
  expressRoute(
    requireAuth,
    enforceCustomerOwnership('customerId'),
    createCustomerServiceRequest,
  ),
);
api.get(
  '/service-requests/:requestId',
  expressRoute(
    requireAuth,
    enforceOwnedRecord('service_requests', 'requestId', 'service request'),
    getOwnedServiceRequest,
  ),
);
api.delete(
  '/service-requests/:requestId',
  expressRoute(
    requireAuth,
    enforceOwnedRecord('service_requests', 'requestId', 'service request'),
    deleteOwnedServiceRequest,
  ),
);

// Customer appointment requests
api.get(
  '/customers/:customerId/appointments',
  expressRoute(requireAuth, enforceCustomerOwnership('customerId'), getCustomerAppointments),
);
api.post(
  '/customers/:customerId/appointments',
  expressRoute(requireAuth, enforceCustomerOwnership('customerId'), createCustomerAppointment),
);
api.get(
  '/appointments/:appointmentId',
  expressRoute(
    requireAuth,
    enforceOwnedRecord('appointment_requests', 'appointmentId', 'appointment request'),
    getOwnedAppointment,
  ),
);
api.delete(
  '/appointments/:appointmentId',
  expressRoute(
    requireAuth,
    enforceOwnedRecord('appointment_requests', 'appointmentId', 'appointment request'),
    deleteOwnedAppointment,
  ),
);

// Customer repair jobs & service history
api.get(
  '/customers/:customerId/repair-jobs',
  expressRoute(requireAuth, enforceCustomerOwnership('customerId'), getCustomerRepairJobs),
);
api.get(
  '/repair-jobs/:jobId',
  expressRoute(
    requireAuth,
    enforceOwnedRecord('repair_jobs', 'jobId', 'repair job'),
    getOwnedRepairJob,
  ),
);
api.get(
  '/customers/:customerId/service-history',
  expressRoute(requireAuth, enforceCustomerOwnership('customerId'), getCustomerServiceHistory),
);
api.get(
  '/service-history/:historyId',
  expressRoute(
    requireAuth,
    enforceOwnedRecord('service_history', 'historyId', 'service history'),
    getOwnedServiceHistoryRecord,
  ),
);

// Workshop operations & staff / admin RBAC routes
api.get(
  '/workshop/overview',
  expressRoute(
    requireAuth,
    requireRole('mechanic', 'manager', 'admin', 'super_admin', 'staff'),
    getWorkshopOverview,
  ),
);
api.get(
  '/workshop/staff',
  expressRoute(
    requireAuth,
    requireRole('manager', 'admin', 'super_admin', 'staff'),
    listWorkshopStaff,
  ),
);
api.post(
  '/workshop/jobs',
  expressRoute(requireAuth, requireRole('manager', 'admin', 'super_admin', 'staff'), createJobCard),
);
api.patch(
  '/workshop/jobs/:jobId/assign',
  expressRoute(
    requireAuth,
    requireRole('manager', 'admin', 'super_admin', 'staff'),
    assignJobMechanic,
  ),
);
api.patch(
  '/workshop/jobs/:jobId',
  expressRoute(requireAuth, enforceMechanicJobAccess('jobId'), updateJobCard),
);
api.get(
  '/workshop/jobs/:jobId/updates',
  expressRoute(requireAuth, enforceMechanicJobAccess('jobId'), getJobCardUpdates),
);
api.patch(
  '/workshop/service-requests/:requestId/status',
  expressRoute(
    requireAuth,
    requireRole('manager', 'admin', 'super_admin', 'staff'),
    updateServiceRequestStatus,
  ),
);
api.patch(
  '/workshop/appointments/:appointmentId/status',
  expressRoute(
    requireAuth,
    requireRole('manager', 'admin', 'super_admin', 'staff'),
    updateAppointmentStatus,
  ),
);
api.patch(
  '/workshop/inquiries/:inquiryId/status',
  expressRoute(
    requireAuth,
    requireRole('manager', 'admin', 'super_admin', 'staff'),
    updateInquiryStatus,
  ),
);

api.get(
  '/staff/customers',
  expressRoute(
    requireAuth,
    requireRole('manager', 'staff', 'admin', 'super_admin'),
    listCustomersForStaff,
  ),
);

// Authenticated workshop & administrator own account security
api.post(
  '/workshop/account/change-password',
  expressRoute(
    rateLimitAuth(10, 15 * 60_000),
    requireAuth,
    requireRole('mechanic', 'manager', 'admin', 'super_admin', 'staff'),
    changeOwnWorkshopPassword,
  ),
);
api.patch(
  '/workshop/account/email',
  expressRoute(
    rateLimitAuth(10, 15 * 60_000),
    requireAuth,
    requireRole('mechanic', 'manager', 'admin', 'super_admin', 'staff'),
    changeOwnWorkshopEmail,
  ),
);

// Administrator-only account provisioning, role matrix & audit routes
api.get(
  '/admin/administrators',
  expressRoute(requireAuth, requireRole('admin', 'super_admin'), listAdministratorsForAdmin),
);
api.get(
  '/admin/roles',
  expressRoute(requireAuth, requireRole('admin', 'super_admin'), listSystemRolesAndPermissions),
);
api.post(
  '/admin/staff',
  expressRoute(requireAuth, requireRole('admin', 'super_admin'), createStaffAccount),
);
api.patch(
  '/admin/staff/:staffUserId',
  expressRoute(requireAuth, requireRole('admin', 'super_admin'), updateStaffAccount),
);
api.get(
  '/admin/audit-logs',
  expressRoute(requireAuth, requireRole('admin', 'super_admin'), listAuditLogsForAdmin),
);

// Fallback for unknown API routes
api.all('*', () =>
  new globalThis.Response(JSON.stringify({ error: 'API endpoint not found.' }), {
    status: 404,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      Pragma: 'no-cache',
      Expires: '0',
    },
  }),
);

const app = new Hono<{ Bindings: CloudflareEnv }>();
app.route('/api', api);

export default {
  async fetch(
    request: globalThis.Request,
    env: CloudflareEnv = {},
    ctx?: WorkerExecutionContext,
  ): Promise<globalThis.Response> {
    const url = new URL(request.url);
    const isApiRequest = url.pathname === '/api' || url.pathname.startsWith('/api/');

    if (!isApiRequest) {
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return new globalThis.Response('Not Found', { status: 404 });
    }

    syncWorkerEnvToProcess(env);

    const connectionString = resolveWorkerDatabaseUrl(env);
    const pool = connectionString
      ? (new NeonPool({
          connectionString,
          max: 3,
          connectionTimeoutMillis: 10_000,
          idleTimeoutMillis: 5_000,
        }) as unknown as QueryableDatabasePool)
      : null;

    try {
      return await runWithRequestDatabasePool(
        pool,
        async () => app.fetch(request, env, ctx as never),
        { skipSchemaSync: true },
      );
    } finally {
      if (pool) {
        const closePromise = pool.end().catch(() => {
          // Ignore pool cleanup errors after response completion
        });
        if (ctx?.waitUntil) {
          ctx.waitUntil(closePromise);
        } else {
          await closePromise;
        }
      }
    }
  },
};
