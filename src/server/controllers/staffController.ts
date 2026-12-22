import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  DatabaseNotConfiguredError,
  DatabaseTemporarilyUnavailableError,
  isUniqueViolation,
  query,
  queryOne,
  runInTransaction,
} from '../db/database.ts';
import type { AuthenticatedRequest } from '../middleware/ownershipGuard.ts';
import { getNowEat } from '../utils/eatTime.ts';
import { generateSessionToken, hashPassword, verifyPassword } from '../utils/password.ts';
import { extractClientIp, setSessionCookie } from '../utils/sessionCookie.ts';
import {
  normalizePhone,
  validateEmailAddress,
  validateFullName,
} from '../../shared/validation.ts';
import {
  validateAppointmentStatusUpdate,
  validateAssignMechanicRequest,
  validateChangeOwnEmailRequest,
  validateChangeOwnPasswordRequest,
  validateCreateJobCardRequest,
  validateCreateStaffRequest,
  validateServiceRequestStatusUpdate,
  validateUpdateJobCardRequest,
  validateUpdateStaffRequest,
} from '../validators/staffValidator.ts';

const VALID_INQUIRY_STATUSES = new Set(['New', 'Contacted', 'Converted', 'Archived']);

function mapStaffRow(row: Record<string, unknown>) {
  return {
    user_id: Number(row.user_id),
    staff_code: String(row.staff_code),
    admin_code: row.admin_code ? String(row.admin_code) : null,
    full_name: String(row.full_name),
    email: String(row.email),
    phone_e164: String(row.phone_e164),
    role: String(row.role),
    status: String(row.status),
    job_title: String(row.job_title),
    specialization: row.specialization ? String(row.specialization) : null,
    department: row.department ? String(row.department) : null,
    created_at_eat_display: String(row.created_at_eat_display),
    last_login_at_eat_display: row.last_login_at_eat_display
      ? String(row.last_login_at_eat_display)
      : null,
  };
}

function mapJobCardRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    customer_id: Number(row.customer_id),
    customer_name: row.customer_name ? String(row.customer_name) : null,
    customer_code: row.customer_code ? String(row.customer_code) : null,
    customer_phone: row.customer_phone ? String(row.customer_phone) : null,
    vehicle_id: row.vehicle_id !== null && row.vehicle_id !== undefined ? Number(row.vehicle_id) : null,
    vehicle_plate: row.vehicle_plate ? String(row.vehicle_plate) : null,
    vehicle_make_model: row.vehicle_make_model ? String(row.vehicle_make_model) : null,
    service_request_id:
      row.service_request_id !== null && row.service_request_id !== undefined
        ? Number(row.service_request_id)
        : null,
    appointment_id:
      row.appointment_id !== null && row.appointment_id !== undefined
        ? Number(row.appointment_id)
        : null,
    assigned_mechanic_user_id:
      row.assigned_mechanic_user_id !== null && row.assigned_mechanic_user_id !== undefined
        ? Number(row.assigned_mechanic_user_id)
        : null,
    assigned_mechanic_name: row.assigned_mechanic_name ? String(row.assigned_mechanic_name) : null,
    job_code: String(row.job_code),
    title: String(row.title),
    diagnosis_notes: row.diagnosis_notes ? String(row.diagnosis_notes) : null,
    work_notes: row.work_notes ? String(row.work_notes) : null,
    priority: String(row.priority || 'Normal'),
    estimated_cost_ugx:
      row.estimated_cost_ugx !== null && row.estimated_cost_ugx !== undefined
        ? Number(row.estimated_cost_ugx)
        : null,
    status: String(row.status),
    created_at_eat_display: row.created_at_eat_display ? String(row.created_at_eat_display) : null,
    updated_at_eat_iso: String(row.updated_at_eat_iso),
    updated_at_eat_display: String(row.updated_at_eat_display),
  };
}

// --- Public Contact Inquiry Persistence ---

export async function createPublicInquiry(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const raw = req.body;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    res.status(400).json({ error: 'Invalid inquiry payload.' });
    return;
  }

  const body = raw as Record<string, unknown>;
  const fieldErrors: Record<string, string> = {};

  const nameCheck = validateFullName(typeof body.full_name === 'string' ? body.full_name : '');
  if (!nameCheck.valid && nameCheck.error) {
    fieldErrors.fullName = nameCheck.error;
  }

  const phoneCheck = normalizePhone(typeof body.phone === 'string' ? body.phone : '');
  if (!phoneCheck.valid && phoneCheck.error) {
    fieldErrors.phone = phoneCheck.error;
  }

  let email: string | null = null;
  if (typeof body.email === 'string' && body.email.trim()) {
    const emailCheck = validateEmailAddress(body.email);
    if (!emailCheck.valid && emailCheck.error) {
      fieldErrors.email = emailCheck.error;
    } else {
      email = emailCheck.sanitized;
    }
  }

  const serviceCategory =
    typeof body.service_category === 'string'
      ? body.service_category.trim().replace(/\s+/g, ' ')
      : '';
  if (!serviceCategory || serviceCategory.length < 2 || serviceCategory.length > 120) {
    fieldErrors.serviceCategory = 'Please select the service you need.';
  }

  const notes =
    typeof body.notes === 'string' ? body.notes.trim().replace(/\s+/g, ' ') : '';
  if (!notes || notes.length < 3 || notes.length > 1200) {
    fieldErrors.notes = 'Please briefly describe the issue or service request (3–1200 chars).';
  }

  let vehicleSummary: string | null = null;
  if (typeof body.vehicle_details === 'string' && body.vehicle_details.trim()) {
    vehicleSummary = body.vehicle_details.trim().replace(/\s+/g, ' ').slice(0, 120);
  }

  let preferredDate: string | null = null;
  if (typeof body.preferred_date === 'string' && body.preferred_date.trim()) {
    const d = body.preferred_date.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      preferredDate = d;
    }
  }

  let preferredTime: string | null = null;
  if (typeof body.preferred_time === 'string' && body.preferred_time.trim()) {
    preferredTime = body.preferred_time.trim().slice(0, 40);
  }

  if (Object.keys(fieldErrors).length > 0 || !phoneCheck.e164) {
    res.status(400).json({
      error: 'Please review the highlighted fields before submitting your inquiry.',
      fieldErrors,
    });
    return;
  }

  const nowEat = getNowEat();
  const randSuffix = crypto.randomInt(1000, 9999);

  try {
    const created = await runInTransaction(async (client) => {
      const insertRes = await client.query<{ id: string | number }>(
        `INSERT INTO contact_inquiries (
          reference_code,
          full_name,
          phone_e164,
          email,
          vehicle_summary,
          service_category,
          preferred_date,
          preferred_time,
          notes,
          status,
          created_at_eat_iso,
          created_at_eat_display,
          updated_at_eat_iso,
          updated_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'New', $10, $11, $12, $13)
        RETURNING id`,
        [
          `ECG-TMP-${Date.now()}-${randSuffix}`,
          nameCheck.sanitized,
          phoneCheck.e164,
          email,
          vehicleSummary,
          serviceCategory,
          preferredDate,
          preferredTime,
          notes,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const id = Number(insertRes.rows[0].id);
      const referenceCode = `ECG-INQ-${String(id).padStart(4, '0')}`;
      await client.query('UPDATE contact_inquiries SET reference_code = $1 WHERE id = $2', [
        referenceCode,
        id,
      ]);

      return { id, referenceCode };
    });

    res.status(201).json({
      message: 'Service inquiry saved with Entebbe Central Garage.',
      inquiry: {
        id: created.id,
        referenceId: created.referenceCode,
        fullName: nameCheck.sanitized,
        phone: phoneCheck.e164,
        email: email || '',
        vehicleDetails: vehicleSummary || 'Not specified',
        serviceCategory,
        preferredDate: preferredDate || 'Flexible',
        preferredTime: preferredTime ? `${preferredTime} EAT` : 'Flexible',
        notes,
        submittedAtEAT: nowEat.display,
      },
    });
  } catch (error) {
    if (
      error instanceof DatabaseNotConfiguredError ||
      error instanceof DatabaseTemporarilyUnavailableError
    ) {
      next(error);
      return;
    }
    next(error);
  }
}

// --- Workshop Overview (Role-Scoped: Mechanic vs Manager/Admin) ---

export async function getWorkshopOverview(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authUser = req.authUser!;
  const isMechanicOnly = authUser.role === 'mechanic';

  try {
    if (isMechanicOnly) {
      const jobsRes = await query<Record<string, unknown>>(
        `SELECT
          rj.*,
          c.full_name AS customer_name,
          c.account_code AS customer_code,
          c.phone_e164 AS customer_phone,
          v.plate_number AS vehicle_plate,
          v.make_model AS vehicle_make_model,
          u.full_name AS assigned_mechanic_name
        FROM repair_jobs rj
        INNER JOIN customers c ON c.id = rj.customer_id
        LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
        LEFT JOIN users u ON u.id = rj.assigned_mechanic_user_id
        WHERE rj.assigned_mechanic_user_id = $1
        ORDER BY
          CASE rj.priority WHEN 'Critical' THEN 1 WHEN 'Urgent' THEN 2 ELSE 3 END,
          rj.id DESC`,
        [authUser.userId],
      );

      res.status(200).json({
        role: authUser.role,
        repairJobs: jobsRes.rows.map(mapJobCardRow),
        mechanics: [],
        serviceRequests: [],
        appointments: [],
        inquiries: [],
        customers: [],
      });
      return;
    }

    const [jobsRes, mechanicsRes, requestsRes, appointmentsRes, inquiriesRes, customersRes] =
      await Promise.all([
        query<Record<string, unknown>>(
          `SELECT
            rj.*,
            c.full_name AS customer_name,
            c.account_code AS customer_code,
            c.phone_e164 AS customer_phone,
            v.plate_number AS vehicle_plate,
            v.make_model AS vehicle_make_model,
            u.full_name AS assigned_mechanic_name
          FROM repair_jobs rj
          INNER JOIN customers c ON c.id = rj.customer_id
          LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
          LEFT JOIN users u ON u.id = rj.assigned_mechanic_user_id
          ORDER BY rj.id DESC
          LIMIT 150`,
        ),
        query<Record<string, unknown>>(
          `SELECT
            u.id AS user_id,
            COALESCE(sp.staff_code, a.admin_code, 'ECG-STF-' || lpad(u.id::text, 4, '0')) AS staff_code,
            a.admin_code,
            u.full_name,
            u.email,
            u.phone_e164,
            u.role,
            u.status,
            COALESCE(sp.job_title, a.job_title, initcap(replace(u.role, '_', ' '))) AS job_title,
            sp.specialization,
            a.department,
            u.created_at_eat_display,
            COALESCE(a.last_login_at_eat_display, u.last_login_at_eat_display) AS last_login_at_eat_display
          FROM users u
          LEFT JOIN staff_profiles sp ON sp.user_id = u.id
          LEFT JOIN administrators a ON a.user_id = u.id
          WHERE u.role IN ('mechanic', 'manager', 'admin', 'super_admin', 'staff')
          ORDER BY u.id DESC`,
        ),
        query<Record<string, unknown>>(
          `SELECT
            sr.id,
            sr.customer_id,
            c.full_name AS customer_name,
            c.account_code AS customer_code,
            sr.vehicle_id,
            v.plate_number AS vehicle_plate,
            sr.service_type,
            sr.description,
            sr.status,
            sr.created_at_eat_display
          FROM service_requests sr
          INNER JOIN customers c ON c.id = sr.customer_id
          LEFT JOIN vehicles v ON v.id = sr.vehicle_id AND v.customer_id = sr.customer_id
          ORDER BY sr.id DESC
          LIMIT 100`,
        ),
        query<Record<string, unknown>>(
          `SELECT
            ar.id,
            ar.customer_id,
            c.full_name AS customer_name,
            c.account_code AS customer_code,
            ar.vehicle_id,
            v.plate_number AS vehicle_plate,
            ar.preferred_date,
            ar.preferred_time,
            ar.reason,
            ar.status,
            ar.created_at_eat_display
          FROM appointment_requests ar
          INNER JOIN customers c ON c.id = ar.customer_id
          LEFT JOIN vehicles v ON v.id = ar.vehicle_id AND v.customer_id = ar.customer_id
          ORDER BY ar.id DESC
          LIMIT 100`,
        ),
        query<Record<string, unknown>>(
          `SELECT
            id,
            reference_code,
            full_name,
            phone_e164,
            email,
            vehicle_summary,
            service_category,
            preferred_date,
            preferred_time,
            notes,
            status,
            created_at_eat_display,
            updated_at_eat_display
          FROM contact_inquiries
          ORDER BY id DESC
          LIMIT 100`,
        ),
        query<Record<string, unknown>>(
          `SELECT
            c.id,
            c.account_code,
            c.full_name,
            c.phone_e164,
            c.email,
            c.home_area,
            c.created_at_eat_display,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', v.id,
                  'plate_number', v.plate_number,
                  'make_model', v.make_model,
                  'vehicle_year', v.vehicle_year
                )
                ORDER BY v.id DESC
              ) FILTER (WHERE v.id IS NOT NULL),
              '[]'::json
            ) AS vehicles
          FROM customers c
          LEFT JOIN vehicles v ON v.customer_id = c.id
          GROUP BY c.id
          ORDER BY c.id DESC
          LIMIT 100`,
        ),
      ]);

    res.status(200).json({
      role: authUser.role,
      repairJobs: jobsRes.rows.map(mapJobCardRow),
      staff: mechanicsRes.rows.map(mapStaffRow),
      mechanics: mechanicsRes.rows
        .filter((r) => (r.role === 'mechanic' || r.role === 'staff') && r.status === 'active')
        .map(mapStaffRow),
      serviceRequests: requestsRes.rows.map((r) => ({
        ...r,
        id: Number(r.id),
        customer_id: Number(r.customer_id),
        vehicle_id: r.vehicle_id !== null ? Number(r.vehicle_id) : null,
      })),
      appointments: appointmentsRes.rows.map((r) => ({
        ...r,
        id: Number(r.id),
        customer_id: Number(r.customer_id),
        vehicle_id: r.vehicle_id !== null ? Number(r.vehicle_id) : null,
      })),
      inquiries: inquiriesRes.rows.map((r) => ({ ...r, id: Number(r.id) })),
      customers: customersRes.rows.map((r) => ({ ...r, id: Number(r.id) })),
    });
  } catch (error) {
    next(error);
  }
}

// --- Job Cards & Mechanic Progress Updates ---

export async function createJobCard(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const validation = validateCreateJobCardRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const actor = req.authUser!;
  const clientIp = extractClientIp(req);
  const {
    customerId,
    vehicleId,
    serviceRequestId,
    appointmentId,
    assignedMechanicUserId,
    title,
    diagnosisNotes,
    workNotes,
    priority,
    estimatedCostUgx,
  } = validation.data;

  try {
    const customerRow = await queryOne<{ id: string | number }>(
      'SELECT id FROM customers WHERE id = $1 LIMIT 1',
      [customerId],
    );
    if (!customerRow) {
      res.status(404).json({
        error: 'Customer account not found.',
        fieldErrors: { customer_id: 'Selected customer does not exist.' },
      });
      return;
    }

    if (vehicleId !== null) {
      const vehicleRow = await queryOne<{ id: string | number }>(
        'SELECT id FROM vehicles WHERE id = $1 AND customer_id = $2 LIMIT 1',
        [vehicleId, customerId],
      );
      if (!vehicleRow) {
        res.status(400).json({
          error: 'Selected vehicle does not belong to this customer.',
          fieldErrors: { vehicle_id: 'Vehicle must belong to the selected customer.' },
        });
        return;
      }
    }

    if (assignedMechanicUserId !== null) {
      const mechRow = await queryOne<{ id: string | number; role: string; status: string }>(
        "SELECT id, role, status FROM users WHERE id = $1 AND role IN ('mechanic', 'staff') LIMIT 1",
        [assignedMechanicUserId],
      );
      if (!mechRow || mechRow.status !== 'active') {
        res.status(400).json({
          error: 'Selected mechanic account must be an active workshop mechanic.',
          fieldErrors: { assigned_mechanic_user_id: 'Select an active mechanic.' },
        });
        return;
      }
    }

    const nowEat = getNowEat();

    const createdJob = await runInTransaction(async (client) => {
      const insertRes = await client.query<{ id: string | number }>(
        `INSERT INTO repair_jobs (
          customer_id,
          vehicle_id,
          service_request_id,
          appointment_id,
          assigned_mechanic_user_id,
          assigned_by_user_id,
          job_code,
          title,
          diagnosis_notes,
          work_notes,
          priority,
          estimated_cost_ugx,
          status,
          created_at_eat_iso,
          created_at_eat_display,
          updated_at_eat_iso,
          updated_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'Open', $13, $14, $15, $16)
        RETURNING id`,
        [
          customerId,
          vehicleId,
          serviceRequestId,
          appointmentId,
          assignedMechanicUserId,
          actor.userId,
          `ECG-TMP-${Date.now()}`,
          title,
          diagnosisNotes,
          workNotes,
          priority,
          estimatedCostUgx,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const jobId = Number(insertRes.rows[0].id);
      const jobCode = `ECG-JOB-${String(jobId).padStart(4, '0')}`;

      await client.query('UPDATE repair_jobs SET job_code = $1 WHERE id = $2', [jobCode, jobId]);

      await client.query(
        `INSERT INTO job_card_updates (
          repair_job_id,
          actor_user_id,
          previous_status,
          new_status,
          progress_note,
          recorded_at_eat_iso,
          recorded_at_eat_display
        ) VALUES ($1, $2, NULL, 'Open', $3, $4, $5)`,
        [
          jobId,
          actor.userId,
          assignedMechanicUserId
            ? `Job card opened and assigned to mechanic #${assignedMechanicUserId}.`
            : 'Job card opened at workshop desk.',
          nowEat.iso,
          nowEat.display,
        ],
      );

      if (serviceRequestId !== null) {
        await client.query(
          "UPDATE service_requests SET status = 'Approved' WHERE id = $1 AND customer_id = $2",
          [serviceRequestId, customerId],
        );
      } else if (vehicleId !== null) {
        await client.query(
          "UPDATE service_requests SET status = 'Approved' WHERE customer_id = $1 AND vehicle_id = $2 AND status IN ('Submitted', 'Reviewed')",
          [customerId, vehicleId],
        );
      }

      if (appointmentId !== null) {
        await client.query(
          "UPDATE appointment_requests SET status = 'Confirmed' WHERE id = $1 AND customer_id = $2",
          [appointmentId, customerId],
        );
      } else if (vehicleId !== null) {
        await client.query(
          "UPDATE appointment_requests SET status = 'Confirmed' WHERE customer_id = $1 AND vehicle_id = $2 AND status IN ('Pending', 'Rescheduled')",
          [customerId, vehicleId],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, 'JOB_CARD_CREATED', $3, $4, $5, $6)`,
        [
          actor.userId,
          customerId,
          `Created job card ${jobCode} (${title}).`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const fetchRes = await client.query<Record<string, unknown>>(
        `SELECT
          rj.*,
          c.full_name AS customer_name,
          c.account_code AS customer_code,
          c.phone_e164 AS customer_phone,
          v.plate_number AS vehicle_plate,
          v.make_model AS vehicle_make_model,
          u.full_name AS assigned_mechanic_name
        FROM repair_jobs rj
        INNER JOIN customers c ON c.id = rj.customer_id
        LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
        LEFT JOIN users u ON u.id = rj.assigned_mechanic_user_id
        WHERE rj.id = $1`,
        [jobId],
      );

      return fetchRes.rows[0];
    });

    res.status(201).json({
      message: 'Repair job card created.',
      repairJob: mapJobCardRow(createdJob),
    });
  } catch (error) {
    next(error);
  }
}

export async function assignJobMechanic(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const jobId = Number(req.params.jobId);
  if (!Number.isInteger(jobId) || jobId <= 0) {
    res.status(400).json({ error: 'Invalid repair job card reference.' });
    return;
  }

  const validation = validateAssignMechanicRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { assignedMechanicUserId } = validation.data;
  const actor = req.authUser!;
  const clientIp = extractClientIp(req);
  const nowEat = getNowEat();

  try {
    const jobRow = await queryOne<{
      id: string | number;
      customer_id: string | number;
      job_code: string;
      status: string;
    }>('SELECT id, customer_id, job_code, status FROM repair_jobs WHERE id = $1 LIMIT 1', [
      jobId,
    ]);

    if (!jobRow) {
      res.status(404).json({ error: 'Repair job card not found.' });
      return;
    }

    let mechanicName: string | null = null;
    if (assignedMechanicUserId !== null) {
      const mech = await queryOne<{ id: string | number; full_name: string; status: string }>(
        "SELECT id, full_name, status FROM users WHERE id = $1 AND role IN ('mechanic', 'staff') LIMIT 1",
        [assignedMechanicUserId],
      );
      if (!mech || mech.status !== 'active') {
        res.status(400).json({
          error: 'Assigned user must be an active workshop mechanic.',
          fieldErrors: { assigned_mechanic_user_id: 'Invalid or inactive mechanic.' },
        });
        return;
      }
      mechanicName = mech.full_name;
    }

    await runInTransaction(async (client) => {
      await client.query(
        `UPDATE repair_jobs
         SET assigned_mechanic_user_id = $1,
             assigned_by_user_id = $2,
             updated_at_eat_iso = $3,
             updated_at_eat_display = $4
         WHERE id = $5`,
        [assignedMechanicUserId, actor.userId, nowEat.iso, nowEat.display, jobId],
      );

      await client.query(
        `INSERT INTO job_card_updates (
          repair_job_id,
          actor_user_id,
          previous_status,
          new_status,
          progress_note,
          recorded_at_eat_iso,
          recorded_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          jobId,
          actor.userId,
          jobRow.status,
          jobRow.status,
          mechanicName
            ? `Assigned job card to mechanic ${mechanicName}.`
            : 'Cleared mechanic assignment on job card.',
          nowEat.iso,
          nowEat.display,
        ],
      );

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, 'JOB_MECHANIC_ASSIGNED', $3, $4, $5, $6)`,
        [
          actor.userId,
          Number(jobRow.customer_id),
          `Updated mechanic assignment on ${jobRow.job_code} to ${mechanicName || 'Unassigned'}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );
    });

    res.status(200).json({
      message: mechanicName
        ? `Job card assigned to ${mechanicName}.`
        : 'Mechanic unassigned from job card.',
    });
  } catch (error) {
    next(error);
  }
}

export async function updateJobCard(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const jobId = Number(req.params.jobId);
  const actor = req.authUser!;
  const validation = validateUpdateJobCardRequest(req.body);

  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const updates = validation.data;

  // Mechanics can update technical status/notes, but cannot override priority or pricing estimates
  if (
    actor.role === 'mechanic' &&
    (updates.priority !== undefined || updates.estimatedCostUgx !== undefined)
  ) {
    res.status(403).json({
      error: 'Only workshop managers or administrators can modify priority or cost estimates.',
    });
    return;
  }

  const clientIp = extractClientIp(req);
  const nowEat = getNowEat();

  try {
    const existing = await queryOne<{
      id: string | number;
      customer_id: string | number;
      vehicle_id: string | number | null;
      service_request_id: string | number | null;
      appointment_id: string | number | null;
      job_code: string;
      title: string;
      status: string;
      diagnosis_notes: string | null;
      work_notes: string | null;
      priority: string;
      estimated_cost_ugx: number | null;
      started_at_eat_iso: string | null;
      completed_at_eat_iso: string | null;
    }>('SELECT * FROM repair_jobs WHERE id = $1 LIMIT 1', [jobId]);

    if (!existing) {
      res.status(404).json({ error: 'Repair job card not found.' });
      return;
    }

    const nextStatus = updates.status ?? existing.status;
    const nextDiagnosis =
      updates.diagnosisNotes !== undefined ? updates.diagnosisNotes : existing.diagnosis_notes;
    const nextWorkNotes =
      updates.workNotes !== undefined ? updates.workNotes : existing.work_notes;
    const nextPriority = updates.priority ?? existing.priority;
    const nextCost =
      updates.estimatedCostUgx !== undefined
        ? updates.estimatedCostUgx
        : existing.estimated_cost_ugx;

    const startedAt =
      existing.started_at_eat_iso ||
      (nextStatus === 'In Progress' || nextStatus === 'Completed' || nextStatus === 'Delivered'
        ? nowEat.iso
        : null);
    const completedAt =
      existing.completed_at_eat_iso ||
      (nextStatus === 'Completed' || nextStatus === 'Delivered' ? nowEat.iso : null);

    const updatedJob = await runInTransaction(async (client) => {
      await client.query(
        `UPDATE repair_jobs
         SET status = $1,
             diagnosis_notes = $2,
             work_notes = $3,
             priority = $4,
             estimated_cost_ugx = $5,
             started_at_eat_iso = $6,
             completed_at_eat_iso = $7,
             updated_at_eat_iso = $8,
             updated_at_eat_display = $9
         WHERE id = $10`,
        [
          nextStatus,
          nextDiagnosis,
          nextWorkNotes,
          nextPriority,
          nextCost,
          startedAt,
          completedAt,
          nowEat.iso,
          nowEat.display,
          jobId,
        ],
      );

      const noteText =
        updates.progressNote ||
        (nextStatus !== existing.status
          ? `Status updated from ${existing.status} to ${nextStatus}.`
          : 'Updated technical inspection and repair notes.');

      await client.query(
        `INSERT INTO job_card_updates (
          repair_job_id,
          actor_user_id,
          previous_status,
          new_status,
          progress_note,
          recorded_at_eat_iso,
          recorded_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          jobId,
          actor.userId,
          existing.status,
          nextStatus,
          noteText,
          nowEat.iso,
          nowEat.display,
        ],
      );

      // Auto-sync any linked or matching pending intake requests when repair progresses or finishes
      const existingCustomerId = Number(existing.customer_id);
      const existingVehicleId = existing.vehicle_id !== null ? Number(existing.vehicle_id) : null;
      const existingRequestId =
        existing.service_request_id !== null ? Number(existing.service_request_id) : null;
      const existingAppointmentId =
        existing.appointment_id !== null ? Number(existing.appointment_id) : null;

      if (
        nextStatus === 'In Progress' ||
        nextStatus === 'Completed' ||
        nextStatus === 'Delivered'
      ) {
        if (existingRequestId !== null) {
          await client.query(
            "UPDATE service_requests SET status = 'Approved' WHERE id = $1 AND customer_id = $2 AND status IN ('Submitted', 'Reviewed')",
            [existingRequestId, existingCustomerId],
          );
        } else if (
          existingVehicleId !== null &&
          (nextStatus === 'Completed' || nextStatus === 'Delivered')
        ) {
          await client.query(
            "UPDATE service_requests SET status = 'Approved' WHERE customer_id = $1 AND vehicle_id = $2 AND status IN ('Submitted', 'Reviewed')",
            [existingCustomerId, existingVehicleId],
          );
        }

        if (existingAppointmentId !== null) {
          await client.query(
            "UPDATE appointment_requests SET status = 'Confirmed' WHERE id = $1 AND customer_id = $2 AND status IN ('Pending', 'Rescheduled')",
            [existingAppointmentId, existingCustomerId],
          );
        } else if (
          existingVehicleId !== null &&
          (nextStatus === 'Completed' || nextStatus === 'Delivered')
        ) {
          await client.query(
            "UPDATE appointment_requests SET status = 'Confirmed' WHERE customer_id = $1 AND vehicle_id = $2 AND status IN ('Pending', 'Rescheduled')",
            [existingCustomerId, existingVehicleId],
          );
        }
      }

      // Sync completed/delivered repair job directly into customer's service_history
      if (nextStatus === 'Completed' || nextStatus === 'Delivered') {
        const summary = [
          `${existing.job_code}: ${existing.title}`,
          nextWorkNotes ? `Work: ${nextWorkNotes}` : null,
          nextDiagnosis ? `Diagnosis: ${nextDiagnosis}` : null,
        ]
          .filter(Boolean)
          .join(' · ');

        await client.query(
          `INSERT INTO service_history (
            customer_id,
            vehicle_id,
            repair_job_id,
            service_type,
            status,
            summary,
            recorded_at_eat_iso,
            recorded_at_eat_display
          ) VALUES ($1, $2, $3, $4, 'Completed', $5, $6, $7)
          ON CONFLICT (repair_job_id) WHERE repair_job_id IS NOT NULL
          DO UPDATE SET
            summary = EXCLUDED.summary,
            recorded_at_eat_iso = EXCLUDED.recorded_at_eat_iso,
            recorded_at_eat_display = EXCLUDED.recorded_at_eat_display`,
          [
            existingCustomerId,
            existingVehicleId,
            jobId,
            existing.title,
            summary,
            nowEat.iso,
            nowEat.display,
          ],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, 'JOB_CARD_UPDATED', $3, $4, $5, $6)`,
        [
          actor.userId,
          Number(existing.customer_id),
          `Updated job card ${existing.job_code} (status: ${nextStatus}).`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const fetchRes = await client.query<Record<string, unknown>>(
        `SELECT
          rj.*,
          c.full_name AS customer_name,
          c.account_code AS customer_code,
          c.phone_e164 AS customer_phone,
          v.plate_number AS vehicle_plate,
          v.make_model AS vehicle_make_model,
          u.full_name AS assigned_mechanic_name
        FROM repair_jobs rj
        INNER JOIN customers c ON c.id = rj.customer_id
        LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
        LEFT JOIN users u ON u.id = rj.assigned_mechanic_user_id
        WHERE rj.id = $1`,
        [jobId],
      );

      return fetchRes.rows[0];
    });

    const responseMessage =
      nextStatus === 'Completed' && existing.status !== 'Completed'
        ? `${existing.job_code} marked Completed — customer can now see it as Ready for Pickup, and Service History is updated.`
        : nextStatus === 'Delivered' && existing.status !== 'Delivered'
          ? `${existing.job_code} marked Delivered — customer Service History is up to date.`
          : nextStatus !== existing.status
            ? `${existing.job_code} updated to ${nextStatus}.`
            : 'Job card updated successfully.';

    res.status(200).json({
      message: responseMessage,
      repairJob: mapJobCardRow(updatedJob),
    });
  } catch (error) {
    next(error);
  }
}

export async function getJobCardUpdates(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const jobId = Number(req.params.jobId);

  try {
    const result = await query<Record<string, unknown>>(
      `SELECT
        jcu.id,
        jcu.repair_job_id,
        jcu.previous_status,
        jcu.new_status,
        jcu.progress_note,
        jcu.recorded_at_eat_display,
        u.full_name AS actor_name,
        u.role AS actor_role
      FROM job_card_updates jcu
      LEFT JOIN users u ON u.id = jcu.actor_user_id
      WHERE jcu.repair_job_id = $1
      ORDER BY jcu.id DESC`,
      [jobId],
    );

    res.status(200).json({
      updates: result.rows.map((r) => ({
        ...r,
        id: Number(r.id),
        repair_job_id: Number(r.repair_job_id),
      })),
    });
  } catch (error) {
    next(error);
  }
}

// --- Service Requests, Appointments & Inquiries Status Updates (Manager / Admin) ---

export async function updateServiceRequestStatus(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const requestId = Number(req.params.requestId);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    res.status(400).json({ error: 'Invalid service request reference.' });
    return;
  }

  const validation = validateServiceRequestStatusUpdate(req.body);
  if (validation.valid === false) {
    res.status(400).json({ error: validation.message, fieldErrors: validation.fieldErrors });
    return;
  }

  const actor = req.authUser!;
  const nowEat = getNowEat();
  const clientIp = extractClientIp(req);

  try {
    const row = await queryOne<{ id: string | number; customer_id: string | number }>(
      'SELECT id, customer_id FROM service_requests WHERE id = $1 LIMIT 1',
      [requestId],
    );
    if (!row) {
      res.status(404).json({ error: 'Service request not found.' });
      return;
    }

    await runInTransaction(async (client) => {
      await client.query(
        'UPDATE service_requests SET status = $1, reviewed_by_user_id = $2, reviewed_at_eat_iso = $3 WHERE id = $4',
        [validation.data.status, actor.userId, nowEat.iso, requestId],
      );

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, 'SERVICE_REQUEST_STATUS_UPDATED', $3, $4, $5, $6)`,
        [
          actor.userId,
          Number(row.customer_id),
          `Updated service request #${requestId} status to ${validation.data.status}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );
    });

    res.status(200).json({ message: 'Service request status updated.' });
  } catch (error) {
    next(error);
  }
}

export async function updateAppointmentStatus(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const appointmentId = Number(req.params.appointmentId);
  if (!Number.isInteger(appointmentId) || appointmentId <= 0) {
    res.status(400).json({ error: 'Invalid appointment reference.' });
    return;
  }

  const validation = validateAppointmentStatusUpdate(req.body);
  if (validation.valid === false) {
    res.status(400).json({ error: validation.message, fieldErrors: validation.fieldErrors });
    return;
  }

  const actor = req.authUser!;
  const nowEat = getNowEat();
  const clientIp = extractClientIp(req);

  try {
    const row = await queryOne<{ id: string | number; customer_id: string | number }>(
      'SELECT id, customer_id FROM appointment_requests WHERE id = $1 LIMIT 1',
      [appointmentId],
    );
    if (!row) {
      res.status(404).json({ error: 'Appointment request not found.' });
      return;
    }

    await runInTransaction(async (client) => {
      await client.query(
        'UPDATE appointment_requests SET status = $1, reviewed_by_user_id = $2, reviewed_at_eat_iso = $3 WHERE id = $4',
        [validation.data.status, actor.userId, nowEat.iso, appointmentId],
      );

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, 'APPOINTMENT_STATUS_UPDATED', $3, $4, $5, $6)`,
        [
          actor.userId,
          Number(row.customer_id),
          `Updated appointment #${appointmentId} status to ${validation.data.status}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );
    });

    res.status(200).json({ message: 'Appointment status updated.' });
  } catch (error) {
    next(error);
  }
}

export async function updateInquiryStatus(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const inquiryId = Number(req.params.inquiryId);
  if (!Number.isInteger(inquiryId) || inquiryId <= 0) {
    res.status(400).json({ error: 'Invalid inquiry reference.' });
    return;
  }

  const statusRaw =
    typeof req.body?.status === 'string' ? req.body.status.trim() : '';
  if (!VALID_INQUIRY_STATUSES.has(statusRaw)) {
    res.status(400).json({
      error: "Status must be 'New', 'Contacted', 'Converted', or 'Archived'.",
    });
    return;
  }

  const actor = req.authUser!;
  const nowEat = getNowEat();

  try {
    const result = await query(
      `UPDATE contact_inquiries
       SET status = $1,
           handled_by_user_id = $2,
           updated_at_eat_iso = $3,
           updated_at_eat_display = $4
       WHERE id = $5`,
      [statusRaw, actor.userId, nowEat.iso, nowEat.display, inquiryId],
    );

    if ((result.rowCount ?? 0) === 0) {
      res.status(404).json({ error: 'Inquiry record not found.' });
      return;
    }

    res.status(200).json({ message: 'Inquiry status updated.' });
  } catch (error) {
    next(error);
  }
}

// --- Staff & Mechanic Account Administration (Admin Only for mutations) ---

export async function listWorkshopStaff(
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await query<Record<string, unknown>>(
      `SELECT
        u.id AS user_id,
        COALESCE(sp.staff_code, a.admin_code, 'ECG-STF-' || lpad(u.id::text, 4, '0')) AS staff_code,
        a.admin_code,
        u.full_name,
        u.email,
        u.phone_e164,
        u.role,
        u.status,
        COALESCE(sp.job_title, a.job_title, initcap(replace(u.role, '_', ' '))) AS job_title,
        sp.specialization,
        a.department,
        u.created_at_eat_display,
        COALESCE(a.last_login_at_eat_display, u.last_login_at_eat_display) AS last_login_at_eat_display
      FROM users u
      LEFT JOIN staff_profiles sp ON sp.user_id = u.id
      LEFT JOIN administrators a ON a.user_id = u.id
      WHERE u.role IN ('mechanic', 'manager', 'admin', 'super_admin', 'staff')
      ORDER BY u.id DESC`,
    );

    res.status(200).json({ staff: result.rows.map(mapStaffRow) });
  } catch (error) {
    next(error);
  }
}

export async function listAdministratorsForAdmin(
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await query<Record<string, unknown>>(
      `SELECT
        a.id,
        a.admin_code,
        a.user_id,
        a.full_name,
        a.email,
        a.phone_e164,
        a.role_key,
        sr.display_name AS role_display_name,
        a.job_title,
        a.department,
        a.status,
        a.created_by_user_id,
        a.created_at_eat_iso,
        a.created_at_eat_display,
        a.last_login_at_eat_iso,
        a.last_login_at_eat_display,
        a.last_login_ip
      FROM administrators a
      LEFT JOIN system_roles sr ON sr.role_key = a.role_key
      ORDER BY a.id ASC`,
    );

    res.status(200).json({
      administrators: result.rows.map((row) => ({
        id: Number(row.id),
        admin_code: String(row.admin_code),
        user_id: Number(row.user_id),
        full_name: String(row.full_name),
        email: String(row.email),
        phone_e164: String(row.phone_e164),
        role_key: String(row.role_key),
        role_display_name: row.role_display_name ? String(row.role_display_name) : String(row.role_key),
        job_title: String(row.job_title),
        department: String(row.department),
        status: String(row.status),
        created_by_user_id:
          row.created_by_user_id !== null && row.created_by_user_id !== undefined
            ? Number(row.created_by_user_id)
            : null,
        created_at_eat_iso: String(row.created_at_eat_iso),
        created_at_eat_display: String(row.created_at_eat_display),
        last_login_at_eat_iso: row.last_login_at_eat_iso ? String(row.last_login_at_eat_iso) : null,
        last_login_at_eat_display: row.last_login_at_eat_display
          ? String(row.last_login_at_eat_display)
          : null,
        last_login_ip: row.last_login_ip ? String(row.last_login_ip) : null,
      })),
    });
  } catch (error) {
    next(error);
  }
}

export async function listSystemRolesAndPermissions(
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const [rolesRes, permsRes] = await Promise.all([
      query<Record<string, unknown>>(
        'SELECT role_key, display_name, hierarchy_level, description FROM system_roles ORDER BY hierarchy_level DESC',
      ),
      query<Record<string, unknown>>(
        'SELECT role_key, permission_key, description FROM role_permissions ORDER BY id ASC',
      ),
    ]);

    const permsByRole = new Map<string, Array<{ permission_key: string; description: string }>>();
    for (const p of permsRes.rows) {
      const key = String(p.role_key);
      const list = permsByRole.get(key) ?? [];
      list.push({
        permission_key: String(p.permission_key),
        description: String(p.description),
      });
      permsByRole.set(key, list);
    }

    res.status(200).json({
      roles: rolesRes.rows.map((r) => ({
        role_key: String(r.role_key),
        display_name: String(r.display_name),
        hierarchy_level: Number(r.hierarchy_level),
        description: String(r.description),
        permissions: permsByRole.get(String(r.role_key)) ?? [],
      })),
    });
  } catch (error) {
    next(error);
  }
}

export async function createStaffAccount(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const validation = validateCreateStaffRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { fullName, phoneE164, email, role, jobTitle, specialization, department, password } =
    validation.data;
  const actor = req.authUser!;
  const clientIp = extractClientIp(req);

  if ((role === 'admin' || role === 'super_admin') && actor.role !== 'super_admin') {
    await query(
      `INSERT INTO audit_logs (
        actor_user_id,
        target_customer_id,
        action,
        details,
        ip_address,
        occurred_at_eat_iso,
        occurred_at_eat_display
      ) VALUES ($1, NULL, 'ACCESS_DENIED_ADMIN_PROVISION', $2, $3, $4, $5)`,
      [
        actor.userId,
        `Blocked non-super-admin user #${actor.userId} (${actor.role}) from creating '${role}' account for ${email}.`,
        clientIp,
        getNowEat().iso,
        getNowEat().display,
      ],
    ).catch(() => {});

    res.status(403).json({
      error: 'Only a Super Administrator can provision Administrator or Super Administrator accounts.',
      fieldErrors: { role: 'Super Administrator role required to create administrator accounts.' },
    });
    return;
  }

  try {
    const duplicate = await queryOne<{ id: string | number; email: string; phone_e164: string }>(
      'SELECT id, email, phone_e164 FROM users WHERE email = $1 OR phone_e164 = $2 LIMIT 1',
      [email, phoneE164],
    );
    if (duplicate) {
      const fieldErrors: Record<string, string> = {};
      if (duplicate.email === email) fieldErrors.email = 'Email is already registered.';
      if (duplicate.phone_e164 === phoneE164) {
        fieldErrors.phone = 'Phone number is already registered.';
      }
      res.status(409).json({
        error: 'An account already exists with those contact details.',
        fieldErrors,
      });
      return;
    }

    const passwordHash = await hashPassword(password);
    const nowEat = getNowEat();

    const created = await runInTransaction(async (client) => {
      const actorAdminRow = await client.query<{ id: string | number }>(
        'SELECT id FROM administrators WHERE user_id = $1 LIMIT 1',
        [actor.userId],
      );
      const actorAdminId =
        actorAdminRow.rows.length > 0 ? Number(actorAdminRow.rows[0].id) : null;

      const userRes = await client.query<{ id: string | number }>(
        `INSERT INTO users (
          full_name,
          email,
          phone_e164,
          password_hash,
          role,
          status,
          created_by_user_id,
          created_at_eat_iso,
          created_at_eat_display,
          updated_at_eat_iso,
          updated_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, 'active', $6, $7, $8, $9, $10)
        RETURNING id`,
        [
          fullName,
          email,
          phoneE164,
          passwordHash,
          role,
          actor.userId,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const userId = Number(userRes.rows[0].id);
      const prefix =
        role === 'mechanic'
          ? 'ECG-MEC'
          : role === 'manager'
            ? 'ECG-MGR'
            : role === 'super_admin'
              ? 'ECG-SUP'
              : 'ECG-ADM';
      const staffCode = `${prefix}-${String(userId).padStart(4, '0')}`;

      await client.query(
        `INSERT INTO staff_profiles (
          user_id,
          staff_code,
          full_name,
          phone_e164,
          email,
          job_title,
          specialization,
          managed_by_admin_id,
          created_at_eat_iso,
          created_at_eat_display,
          updated_at_eat_iso,
          updated_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          userId,
          staffCode,
          fullName,
          phoneE164,
          email,
          jobTitle,
          specialization,
          actorAdminId,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
        ],
      );

      let adminCode: string | null = null;
      const resolvedDept =
        department ||
        (role === 'super_admin'
          ? 'Executive & Workshop Governance'
          : 'Workshop Administration');

      if (role === 'admin' || role === 'super_admin') {
        adminCode = staffCode;
        await client.query(
          `INSERT INTO administrators (
            admin_code,
            user_id,
            full_name,
            email,
            phone_e164,
            role_key,
            job_title,
            department,
            status,
            created_by_user_id,
            created_at_eat_iso,
            created_at_eat_display,
            updated_at_eat_iso,
            updated_at_eat_display
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9, $10, $11, $12, $13)`,
          [
            adminCode,
            userId,
            fullName,
            email,
            phoneE164,
            role,
            jobTitle,
            resolvedDept,
            actor.userId,
            nowEat.iso,
            nowEat.display,
            nowEat.iso,
            nowEat.display,
          ],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, NULL, $2, $3, $4, $5, $6)`,
        [
          actor.userId,
          role === 'admin' || role === 'super_admin'
            ? 'ADMIN_ACCOUNT_CREATED'
            : 'STAFF_ACCOUNT_CREATED',
          `Created ${role} account ${staffCode} for ${fullName} (${email}).`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );

      return {
        user_id: userId,
        staff_code: staffCode,
        admin_code: adminCode,
        full_name: fullName,
        email,
        phone_e164: phoneE164,
        role,
        status: 'active',
        job_title: jobTitle,
        specialization,
        department: adminCode ? resolvedDept : null,
        created_at_eat_display: nowEat.display,
        last_login_at_eat_display: null,
      };
    });

    res.status(201).json({
      message: `${role === 'super_admin' ? 'Super Administrator' : role.charAt(0).toUpperCase() + role.slice(1)} account created.`,
      staffMember: created,
    });
  } catch (error) {
    if (
      error instanceof DatabaseNotConfiguredError ||
      error instanceof DatabaseTemporarilyUnavailableError
    ) {
      next(error);
      return;
    }
    if (isUniqueViolation(error)) {
      res.status(409).json({ error: 'Email or phone number is already registered.' });
      return;
    }
    next(error);
  }
}

export async function updateStaffAccount(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const staffUserId = Number(req.params.staffUserId);
  if (!Number.isInteger(staffUserId) || staffUserId <= 0) {
    res.status(400).json({ error: 'Invalid staff account identifier.' });
    return;
  }

  const validation = validateUpdateStaffRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const actor = req.authUser!;
  const updates = validation.data;
  const clientIp = extractClientIp(req);
  const nowEat = getNowEat();

  if (
    staffUserId === actor.userId &&
    ((updates.status && updates.status !== 'active') || (updates.role && updates.role !== actor.role))
  ) {
    res.status(400).json({
      error: 'Administrators cannot deactivate, suspend, or demote their own active administrator session.',
    });
    return;
  }

  try {
    const existing = await queryOne<{
      id: string | number;
      role: string;
      status: string;
      full_name: string;
      email: string;
      phone_e164: string;
    }>(
      "SELECT id, role, status, full_name, email, phone_e164 FROM users WHERE id = $1 AND role != 'customer' LIMIT 1",
      [staffUserId],
    );

    if (!existing) {
      res.status(404).json({ error: 'Staff account not found.' });
      return;
    }

    const involvesPrivilegedAdmin =
      existing.role === 'super_admin' ||
      existing.role === 'admin' ||
      updates.role === 'super_admin' ||
      updates.role === 'admin';
    if (involvesPrivilegedAdmin && actor.role !== 'super_admin') {
      res.status(403).json({
        error: 'Only a Super Administrator can modify Administrator or Super Administrator accounts.',
      });
      return;
    }

    const nextRole = updates.role ?? existing.role;
    const nextStatus = updates.status ?? existing.status;

    await runInTransaction(async (client) => {
      await client.query(
        `UPDATE users
         SET role = $1,
             status = $2,
             updated_at_eat_iso = $3,
             updated_at_eat_display = $4
         WHERE id = $5`,
        [nextRole, nextStatus, nowEat.iso, nowEat.display, staffUserId],
      );

      if (updates.jobTitle !== undefined || updates.specialization !== undefined) {
        const sp = await client.query<{ id: string | number }>(
          'SELECT id FROM staff_profiles WHERE user_id = $1 LIMIT 1',
          [staffUserId],
        );

        if (sp.rows.length > 0) {
          await client.query(
            `UPDATE staff_profiles
             SET job_title = COALESCE($1, job_title),
                 specialization = CASE WHEN $2::boolean THEN $3 ELSE specialization END,
                 updated_at_eat_iso = $4,
                 updated_at_eat_display = $5
             WHERE user_id = $6`,
            [
              updates.jobTitle ?? null,
              updates.specialization !== undefined,
              updates.specialization ?? null,
              nowEat.iso,
              nowEat.display,
              staffUserId,
            ],
          );
        }
      }

      if (nextRole === 'admin' || nextRole === 'super_admin') {
        const prefix = nextRole === 'super_admin' ? 'ECG-SUP' : 'ECG-ADM';
        const adminCode = `${prefix}-${String(staffUserId).padStart(4, '0')}`;
        const existingAdmin = await client.query<{ id: string | number; job_title: string }>(
          'SELECT id, job_title FROM administrators WHERE user_id = $1 LIMIT 1',
          [staffUserId],
        );

        if (existingAdmin.rows.length > 0) {
          await client.query(
            `UPDATE administrators
             SET role_key = $1,
                 status = $2,
                 job_title = COALESCE($3, job_title),
                 updated_at_eat_iso = $4,
                 updated_at_eat_display = $5
             WHERE user_id = $6`,
            [nextRole, nextStatus, updates.jobTitle ?? null, nowEat.iso, nowEat.display, staffUserId],
          );
        } else {
          const spInfo = await client.query<{ job_title: string }>(
            'SELECT job_title FROM staff_profiles WHERE user_id = $1 LIMIT 1',
            [staffUserId],
          );
          const resolvedJobTitle =
            updates.jobTitle ||
            spInfo.rows[0]?.job_title ||
            (nextRole === 'super_admin' ? 'Super Administrator' : 'Workshop Administrator');
          await client.query(
            `INSERT INTO administrators (
              admin_code,
              user_id,
              full_name,
              email,
              phone_e164,
              role_key,
              job_title,
              department,
              status,
              created_by_user_id,
              created_at_eat_iso,
              created_at_eat_display,
              updated_at_eat_iso,
              updated_at_eat_display
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
            [
              adminCode,
              staffUserId,
              existing.full_name,
              existing.email,
              existing.phone_e164,
              nextRole,
              resolvedJobTitle,
              nextRole === 'super_admin'
                ? 'Executive & Workshop Governance'
                : 'Workshop Administration',
              nextStatus,
              actor.userId,
              nowEat.iso,
              nowEat.display,
              nowEat.iso,
              nowEat.display,
            ],
          );
        }
      } else if (existing.role === 'admin' || existing.role === 'super_admin') {
        await client.query('DELETE FROM administrators WHERE user_id = $1', [staffUserId]);
      }

      if (nextStatus !== 'active' || nextRole !== existing.role) {
        await client.query('DELETE FROM sessions WHERE user_id = $1', [staffUserId]);
      }

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, NULL, 'STAFF_ACCOUNT_UPDATED', $2, $3, $4, $5)`,
        [
          actor.userId,
          `Updated staff #${staffUserId} (${existing.full_name}): role=${nextRole}, status=${nextStatus}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );
    });

    res.status(200).json({ message: 'Staff account updated successfully.' });
  } catch (error) {
    next(error);
  }
}

const STAFF_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export async function changeOwnWorkshopPassword(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const actor = req.authUser!;
  const validation = validateChangeOwnPasswordRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { currentPassword, newPassword } = validation.data;
  const clientIp = extractClientIp(req);

  try {
    const userRow = await queryOne<{
      id: string | number;
      password_hash: string;
      role: string;
      status: string;
    }>(
      "SELECT id, password_hash, role, status FROM users WHERE id = $1 AND role != 'customer' LIMIT 1",
      [actor.userId],
    );

    if (!userRow || userRow.status !== 'active') {
      res.status(403).json({ error: 'Active workshop or administrator account not found.' });
      return;
    }

    const passwordMatches = await verifyPassword(currentPassword, userRow.password_hash);
    if (!passwordMatches) {
      res.status(401).json({
        error: 'Current password is incorrect.',
        fieldErrors: { current_password: 'Current password is incorrect.' },
      });
      return;
    }

    const newPasswordHash = await hashPassword(newPassword);
    const nowEat = getNowEat();
    const { rawToken, tokenHash } = generateSessionToken();
    const expiresAtMs = Date.now() + STAFF_SESSION_TTL_MS;

    await runInTransaction(async (client) => {
      await client.query(
        `UPDATE users
         SET password_hash = $1,
             updated_at_eat_iso = $2,
             updated_at_eat_display = $3
         WHERE id = $4`,
        [newPasswordHash, nowEat.iso, nowEat.display, actor.userId],
      );

      if (userRow.role === 'admin' || userRow.role === 'super_admin') {
        await client.query(
          `UPDATE administrators
           SET updated_at_eat_iso = $1,
               updated_at_eat_display = $2
           WHERE user_id = $3`,
          [nowEat.iso, nowEat.display, actor.userId],
        );
      }

      // Revoke all previous sessions and issue a fresh active session for this device
      await client.query('DELETE FROM sessions WHERE user_id = $1', [actor.userId]);
      await client.query(
        `INSERT INTO sessions (
          user_id,
          customer_id,
          token_hash,
          expires_at_ms,
          created_at_eat_iso
        ) VALUES ($1, NULL, $2, $3, $4)`,
        [actor.userId, tokenHash, expiresAtMs, nowEat.iso],
      );

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, NULL, 'STAFF_OR_ADMIN_PASSWORD_CHANGED', $2, $3, $4, $5)`,
        [
          actor.userId,
          `Updated password for ${userRow.role} account #${actor.userId} and rotated all active sessions.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );
    });

    setSessionCookie(req, res, rawToken, STAFF_SESSION_TTL_MS);

    res.status(200).json({
      message: 'Password updated securely. All previous sign-in sessions were revoked.',
      token: rawToken,
      updatedAtEatDisplay: nowEat.display,
    });
  } catch (error) {
    if (
      error instanceof DatabaseNotConfiguredError ||
      error instanceof DatabaseTemporarilyUnavailableError
    ) {
      next(error);
      return;
    }
    next(error);
  }
}

export async function changeOwnWorkshopEmail(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const actor = req.authUser!;
  const validation = validateChangeOwnEmailRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { newEmail, currentPassword } = validation.data;
  const clientIp = extractClientIp(req);

  try {
    const userRow = await queryOne<{
      id: string | number;
      email: string;
      password_hash: string;
      role: string;
      status: string;
    }>(
      "SELECT id, email, password_hash, role, status FROM users WHERE id = $1 AND role != 'customer' LIMIT 1",
      [actor.userId],
    );

    if (!userRow || userRow.status !== 'active') {
      res.status(403).json({ error: 'Active workshop or administrator account not found.' });
      return;
    }

    if (userRow.email.toLowerCase() === newEmail) {
      res.status(400).json({
        error: 'Enter a different email address from your current sign-in email.',
        fieldErrors: { new_email: 'Enter a different email address.' },
      });
      return;
    }

    const passwordMatches = await verifyPassword(currentPassword, userRow.password_hash);
    if (!passwordMatches) {
      res.status(401).json({
        error: 'Current password is incorrect.',
        fieldErrors: { current_password: 'Current password is incorrect.' },
      });
      return;
    }

    const duplicateUser = await queryOne<{ id: string | number }>(
      'SELECT id FROM users WHERE email = $1 AND id != $2 LIMIT 1',
      [newEmail, actor.userId],
    );
    if (duplicateUser) {
      res.status(409).json({
        error: 'Another account already uses this email address.',
        fieldErrors: { new_email: 'This email address is already registered.' },
      });
      return;
    }

    const nowEat = getNowEat();

    await runInTransaction(async (client) => {
      await client.query(
        `UPDATE users
         SET email = $1,
             updated_at_eat_iso = $2,
             updated_at_eat_display = $3
         WHERE id = $4`,
        [newEmail, nowEat.iso, nowEat.display, actor.userId],
      );

      await client.query(
        `UPDATE staff_profiles
         SET email = $1,
             updated_at_eat_iso = $2,
             updated_at_eat_display = $3
         WHERE user_id = $4`,
        [newEmail, nowEat.iso, nowEat.display, actor.userId],
      );

      if (userRow.role === 'admin' || userRow.role === 'super_admin') {
        await client.query(
          `UPDATE administrators
           SET email = $1,
               updated_at_eat_iso = $2,
               updated_at_eat_display = $3
           WHERE user_id = $4`,
          [newEmail, nowEat.iso, nowEat.display, actor.userId],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, NULL, 'STAFF_OR_ADMIN_EMAIL_CHANGED', $2, $3, $4, $5)`,
        [
          actor.userId,
          `Updated sign-in email for ${userRow.role} account #${actor.userId} from ${userRow.email} to ${newEmail}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );
    });

    res.status(200).json({
      message: 'Sign-in email updated successfully.',
      email: newEmail,
      updatedAtEatDisplay: nowEat.display,
    });
  } catch (error) {
    if (
      error instanceof DatabaseNotConfiguredError ||
      error instanceof DatabaseTemporarilyUnavailableError
    ) {
      next(error);
      return;
    }
    if (isUniqueViolation(error)) {
      res.status(409).json({
        error: 'Another account already uses this email address.',
        fieldErrors: { new_email: 'This email address is already registered.' },
      });
      return;
    }
    next(error);
  }
}
