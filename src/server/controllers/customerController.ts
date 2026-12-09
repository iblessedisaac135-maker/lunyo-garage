import type { Response } from 'express';
import { getDatabase, runInTransaction } from '../db/database.ts';
import type { AuthenticatedRequest } from '../middleware/ownershipGuard.ts';
import { getNowEat } from '../utils/eatTime.ts';
import {
  validateAppointmentRequestPayload,
  validateProfileUpdateRequest,
  validateServiceRequestPayload,
  validateVehicleRequest,
} from '../validators/customerValidator.ts';

interface CustomerProfileRow {
  id: number;
  account_code: string;
  full_name: string;
  phone_e164: string;
  email: string;
  home_area: string | null;
  created_at_eat_iso: string;
  created_at_eat_display: string;
  updated_at_eat_iso: string;
  updated_at_eat_display: string;
}

function verifyOwnedVehicleId(
  customerId: number,
  userId: number,
  vehicleId: number,
  ipAddress: string | undefined,
  res: Response,
): boolean {
  const db = getDatabase();
  const vehicle = db
    .prepare('SELECT id, customer_id FROM vehicles WHERE id = ? LIMIT 1')
    .get(vehicleId) as { id: number; customer_id: number } | undefined;

  if (!vehicle) {
    res.status(404).json({
      error: 'Selected vehicle was not found.',
      fieldErrors: { vehicle_id: 'Vehicle not found.' },
    });
    return false;
  }

  if (vehicle.customer_id !== customerId) {
    const nowEat = getNowEat();
    db.prepare(
      `INSERT INTO audit_logs (
        actor_user_id,
        target_customer_id,
        action,
        details,
        ip_address,
        occurred_at_eat_iso,
        occurred_at_eat_display
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      userId,
      vehicle.customer_id,
      'ACCESS_DENIED_VEHICLE_REFERENCE',
      `Blocked attempt by customer #${customerId} to attach vehicle #${vehicleId} belonging to customer #${vehicle.customer_id}.`,
      ipAddress || null,
      nowEat.iso,
      nowEat.display,
    );

    res.status(403).json({
      error: 'Access denied. You cannot attach another customer’s vehicle to your request.',
      fieldErrors: { vehicle_id: 'Vehicle belongs to another customer.' },
    });
    return false;
  }

  return true;
}

export function getCustomerPortalData(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const profile = db
    .prepare(
      `SELECT
        id,
        account_code,
        full_name,
        phone_e164,
        email,
        home_area,
        created_at_eat_iso,
        created_at_eat_display,
        updated_at_eat_iso,
        updated_at_eat_display
      FROM customers
      WHERE id = ?
      LIMIT 1`,
    )
    .get(customerId) as CustomerProfileRow | undefined;

  if (!profile) {
    res.status(404).json({ error: 'Customer profile not found.' });
    return;
  }

  const vehicles = db
    .prepare(
      `SELECT
        id,
        customer_id,
        plate_number,
        make_model,
        vehicle_year,
        notes,
        created_at_eat_iso,
        created_at_eat_display
      FROM vehicles
      WHERE customer_id = ?
      ORDER BY id DESC`,
    )
    .all(customerId);

  const serviceRequests = db
    .prepare(
      `SELECT
        sr.id,
        sr.customer_id,
        sr.vehicle_id,
        v.plate_number AS vehicle_plate,
        sr.service_type,
        sr.description,
        sr.status,
        sr.created_at_eat_iso,
        sr.created_at_eat_display
      FROM service_requests sr
      LEFT JOIN vehicles v ON v.id = sr.vehicle_id AND v.customer_id = sr.customer_id
      WHERE sr.customer_id = ?
      ORDER BY sr.id DESC`,
    )
    .all(customerId);

  const appointmentRequests = db
    .prepare(
      `SELECT
        ar.id,
        ar.customer_id,
        ar.vehicle_id,
        v.plate_number AS vehicle_plate,
        ar.preferred_date,
        ar.preferred_time,
        ar.reason,
        ar.status,
        ar.created_at_eat_iso,
        ar.created_at_eat_display
      FROM appointment_requests ar
      LEFT JOIN vehicles v ON v.id = ar.vehicle_id AND v.customer_id = ar.customer_id
      WHERE ar.customer_id = ?
      ORDER BY ar.id DESC`,
    )
    .all(customerId);

  const repairJobs = db
    .prepare(
      `SELECT
        rj.id,
        rj.customer_id,
        rj.vehicle_id,
        v.plate_number AS vehicle_plate,
        rj.job_code,
        rj.title,
        rj.diagnosis_notes,
        rj.status,
        rj.updated_at_eat_iso,
        rj.updated_at_eat_display
      FROM repair_jobs rj
      LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
      WHERE rj.customer_id = ?
      ORDER BY rj.id DESC`,
    )
    .all(customerId);

  const serviceHistory = db
    .prepare(
      `SELECT
        sh.id,
        sh.customer_id,
        sh.vehicle_id,
        v.plate_number AS vehicle_plate,
        sh.service_type,
        sh.status,
        sh.summary,
        sh.recorded_at_eat_iso,
        sh.recorded_at_eat_display
      FROM service_history sh
      LEFT JOIN vehicles v ON v.id = sh.vehicle_id AND v.customer_id = sh.customer_id
      WHERE sh.customer_id = ?
      ORDER BY sh.id DESC`,
    )
    .all(customerId);

  const auditLogs = db
    .prepare(
      `SELECT
        id,
        action,
        details,
        occurred_at_eat_iso,
        occurred_at_eat_display
      FROM audit_logs
      WHERE target_customer_id = ?
      ORDER BY id DESC
      LIMIT 15`,
    )
    .all(customerId);

  res.status(200).json({
    customer: {
      id: profile.id,
      accountCode: profile.account_code,
      fullName: profile.full_name,
      phoneE164: profile.phone_e164,
      email: profile.email,
      homeArea: profile.home_area,
      role: 'customer',
      status: 'active',
      createdAtEatIso: profile.created_at_eat_iso,
      createdAtEatDisplay: profile.created_at_eat_display,
      updatedAtEatIso: profile.updated_at_eat_iso,
      updatedAtEatDisplay: profile.updated_at_eat_display || profile.created_at_eat_display,
    },
    vehicles,
    serviceRequests,
    appointmentRequests,
    repairJobs,
    serviceHistory,
    auditLogs,
  });
}

export function updateCustomerProfile(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;

  const validation = validateProfileUpdateRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { fullName, phoneE164, email, homeArea } = validation.data;
  const db = getDatabase();

  // Ensure the updated phone number or email is not already used by ANOTHER customer
  const conflicts = db
    .prepare(
      'SELECT id, phone_e164, email FROM users WHERE (phone_e164 = ? OR email = ?) AND id != ?',
    )
    .all(phoneE164, email, userId) as Array<{ id: number; phone_e164: string; email: string }>;

  if (conflicts.length > 0) {
    const fieldErrors: Record<string, string> = {};
    for (const row of conflicts) {
      if (row.phone_e164 === phoneE164) {
        fieldErrors.phone =
          'This phone number is already registered to another customer account.';
      }
      if (row.email === email) {
        fieldErrors.email = 'This email address is already used by another customer account.';
      }
    }

    res.status(409).json({
      error: 'Phone number or email address is already taken by another customer.',
      fieldErrors,
    });
    return;
  }

  const nowEat = getNowEat();

  try {
    const updated = runInTransaction((txDb) => {
      txDb
        .prepare(
          `UPDATE users
           SET full_name = ?,
               phone_e164 = ?,
               email = ?,
               updated_at_eat_iso = ?,
               updated_at_eat_display = ?
           WHERE id = ?`,
        )
        .run(fullName, phoneE164, email, nowEat.iso, nowEat.display, userId);

      txDb
        .prepare(
          `UPDATE customers
           SET full_name = ?,
               phone_e164 = ?,
               email = ?,
               home_area = ?,
               updated_at_eat_iso = ?,
               updated_at_eat_display = ?
           WHERE id = ?`,
        )
        .run(fullName, phoneE164, email, homeArea, nowEat.iso, nowEat.display, customerId);

      txDb
        .prepare(
          `INSERT INTO audit_logs (
            actor_user_id,
            target_customer_id,
            action,
            details,
            ip_address,
            occurred_at_eat_iso,
            occurred_at_eat_display
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          userId,
          customerId,
          'PROFILE_UPDATED',
          `Updated customer profile details (${phoneE164}, ${email}).`,
          req.ip || null,
          nowEat.iso,
          nowEat.display,
        );

      return txDb
        .prepare(
          `SELECT
            id,
            account_code,
            full_name,
            phone_e164,
            email,
            home_area,
            created_at_eat_iso,
            created_at_eat_display,
            updated_at_eat_iso,
            updated_at_eat_display
          FROM customers
          WHERE id = ?
          LIMIT 1`,
        )
        .get(customerId) as unknown as CustomerProfileRow;
    });

    // Confirm success ONLY after transaction commit completes
    res.status(200).json({
      message: 'Profile Updated!',
      customer: {
        id: updated.id,
        accountCode: updated.account_code,
        fullName: updated.full_name,
        phoneE164: updated.phone_e164,
        email: updated.email,
        homeArea: updated.home_area,
        role: 'customer',
        status: 'active',
        createdAtEatIso: updated.created_at_eat_iso,
        createdAtEatDisplay: updated.created_at_eat_display,
        updatedAtEatIso: updated.updated_at_eat_iso,
        updatedAtEatDisplay: updated.updated_at_eat_display,
      },
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.includes('UNIQUE constraint failed')) {
      res.status(409).json({
        error: 'Phone number or email address is already taken by another customer.',
        fieldErrors: {
          phone: 'Phone number or email is already in use.',
        },
      });
      return;
    }

    console.error('Failed to update customer profile:', error);
    res.status(500).json({
      error: 'Unable to save your profile updates right now. Please try again.',
    });
  }
}

export function getOwnedVehicle(req: AuthenticatedRequest, res: Response) {
  const vehicleId = Number(req.params.vehicleId);
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const vehicle = db
    .prepare(
      `SELECT
        id,
        customer_id,
        plate_number,
        make_model,
        vehicle_year,
        notes,
        created_at_eat_iso,
        created_at_eat_display
      FROM vehicles
      WHERE id = ? AND customer_id = ?
      LIMIT 1`,
    )
    .get(vehicleId, customerId);

  if (!vehicle) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }

  res.status(200).json({ vehicle });
}

export function addCustomerVehicle(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;

  const validation = validateVehicleRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { plateNumber, makeModel, vehicleYear, notes } = validation.data;
  const db = getDatabase();

  const existingPlate = db
    .prepare('SELECT id FROM vehicles WHERE customer_id = ? AND plate_number = ? LIMIT 1')
    .get(customerId, plateNumber) as { id: number } | undefined;

  if (existingPlate) {
    res.status(409).json({
      error: 'You have already registered a vehicle with that number plate.',
      fieldErrors: {
        plate_number: 'This number plate is already registered under your account.',
      },
    });
    return;
  }

  const nowEat = getNowEat();

  const createdVehicle = runInTransaction((txDb) => {
    const insertRes = txDb
      .prepare(
        `INSERT INTO vehicles (
          customer_id,
          plate_number,
          make_model,
          vehicle_year,
          notes,
          created_at_eat_iso,
          created_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(customerId, plateNumber, makeModel, vehicleYear, notes, nowEat.iso, nowEat.display);

    const vehicleId = Number(insertRes.lastInsertRowid);

    txDb
      .prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        customerId,
        'VEHICLE_REGISTERED',
        `Added vehicle ${plateNumber} (${makeModel}) locked to customer #${customerId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );

    return txDb
      .prepare(
        `SELECT
          id,
          customer_id,
          plate_number,
          make_model,
          vehicle_year,
          notes,
          created_at_eat_iso,
          created_at_eat_display
        FROM vehicles
        WHERE id = ?`,
      )
      .get(vehicleId);
  });

  res.status(201).json({
    message: 'Vehicle saved to your private account.',
    vehicle: createdVehicle,
  });
}

export function deleteCustomerVehicle(req: AuthenticatedRequest, res: Response) {
  const vehicleId = Number(req.params.vehicleId);
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const nowEat = getNowEat();

  runInTransaction((txDb) => {
    txDb
      .prepare('DELETE FROM vehicles WHERE id = ? AND customer_id = ?')
      .run(vehicleId, customerId);

    txDb
      .prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        customerId,
        'VEHICLE_REMOVED',
        `Removed vehicle #${vehicleId} from customer #${customerId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );
  });

  res.status(200).json({ message: 'Vehicle removed.' });
}

// --- Service Requests (FR-10 Ownership Isolated) ---

export function getCustomerServiceRequests(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const serviceRequests = db
    .prepare(
      `SELECT
        sr.id,
        sr.customer_id,
        sr.vehicle_id,
        v.plate_number AS vehicle_plate,
        sr.service_type,
        sr.description,
        sr.status,
        sr.created_at_eat_iso,
        sr.created_at_eat_display
      FROM service_requests sr
      LEFT JOIN vehicles v ON v.id = sr.vehicle_id AND v.customer_id = sr.customer_id
      WHERE sr.customer_id = ?
      ORDER BY sr.id DESC`,
    )
    .all(customerId);

  res.status(200).json({ serviceRequests });
}

export function getOwnedServiceRequest(req: AuthenticatedRequest, res: Response) {
  const requestId = Number(req.params.requestId);
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const serviceRequest = db
    .prepare(
      `SELECT
        sr.id,
        sr.customer_id,
        sr.vehicle_id,
        v.plate_number AS vehicle_plate,
        sr.service_type,
        sr.description,
        sr.status,
        sr.created_at_eat_iso,
        sr.created_at_eat_display
      FROM service_requests sr
      LEFT JOIN vehicles v ON v.id = sr.vehicle_id AND v.customer_id = sr.customer_id
      WHERE sr.id = ? AND sr.customer_id = ?
      LIMIT 1`,
    )
    .get(requestId, customerId);

  if (!serviceRequest) {
    res.status(404).json({ error: 'Service request not found.' });
    return;
  }

  res.status(200).json({ serviceRequest });
}

export function createCustomerServiceRequest(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;

  const validation = validateServiceRequestPayload(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { vehicleId, serviceType, description } = validation.data;
  if (vehicleId !== null && !verifyOwnedVehicleId(customerId, userId, vehicleId, req.ip, res)) {
    return;
  }

  const nowEat = getNowEat();
  const created = runInTransaction((txDb) => {
    const insertRes = txDb
      .prepare(
        `INSERT INTO service_requests (
          customer_id,
          vehicle_id,
          service_type,
          description,
          status,
          created_at_eat_iso,
          created_at_eat_display
        ) VALUES (?, ?, ?, ?, 'Submitted', ?, ?)`,
      )
      .run(customerId, vehicleId, serviceType, description, nowEat.iso, nowEat.display);

    const requestId = Number(insertRes.lastInsertRowid);

    txDb
      .prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        customerId,
        'SERVICE_REQUEST_CREATED',
        `Submitted service request #${requestId} (${serviceType}) for customer #${customerId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );

    return txDb
      .prepare(
        `SELECT
          sr.id,
          sr.customer_id,
          sr.vehicle_id,
          v.plate_number AS vehicle_plate,
          sr.service_type,
          sr.description,
          sr.status,
          sr.created_at_eat_iso,
          sr.created_at_eat_display
        FROM service_requests sr
        LEFT JOIN vehicles v ON v.id = sr.vehicle_id AND v.customer_id = sr.customer_id
        WHERE sr.id = ? AND sr.customer_id = ?
        LIMIT 1`,
      )
      .get(requestId, customerId);
  });

  res.status(201).json({
    message: 'Service request submitted to Lunyo Garage.',
    serviceRequest: created,
  });
}

export function deleteOwnedServiceRequest(req: AuthenticatedRequest, res: Response) {
  const requestId = Number(req.params.requestId);
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const nowEat = getNowEat();

  runInTransaction((txDb) => {
    txDb
      .prepare('DELETE FROM service_requests WHERE id = ? AND customer_id = ?')
      .run(requestId, customerId);

    txDb
      .prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        customerId,
        'SERVICE_REQUEST_CANCELLED',
        `Removed service request #${requestId} for customer #${customerId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );
  });

  res.status(200).json({ message: 'Service request cancelled.' });
}

// --- Appointment Requests (FR-10 Ownership Isolated) ---

export function getCustomerAppointments(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const appointmentRequests = db
    .prepare(
      `SELECT
        ar.id,
        ar.customer_id,
        ar.vehicle_id,
        v.plate_number AS vehicle_plate,
        ar.preferred_date,
        ar.preferred_time,
        ar.reason,
        ar.status,
        ar.created_at_eat_iso,
        ar.created_at_eat_display
      FROM appointment_requests ar
      LEFT JOIN vehicles v ON v.id = ar.vehicle_id AND v.customer_id = ar.customer_id
      WHERE ar.customer_id = ?
      ORDER BY ar.id DESC`,
    )
    .all(customerId);

  res.status(200).json({ appointmentRequests });
}

export function getOwnedAppointment(req: AuthenticatedRequest, res: Response) {
  const appointmentId = Number(req.params.appointmentId);
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const appointment = db
    .prepare(
      `SELECT
        ar.id,
        ar.customer_id,
        ar.vehicle_id,
        v.plate_number AS vehicle_plate,
        ar.preferred_date,
        ar.preferred_time,
        ar.reason,
        ar.status,
        ar.created_at_eat_iso,
        ar.created_at_eat_display
      FROM appointment_requests ar
      LEFT JOIN vehicles v ON v.id = ar.vehicle_id AND v.customer_id = ar.customer_id
      WHERE ar.id = ? AND ar.customer_id = ?
      LIMIT 1`,
    )
    .get(appointmentId, customerId);

  if (!appointment) {
    res.status(404).json({ error: 'Appointment request not found.' });
    return;
  }

  res.status(200).json({ appointment });
}

export function createCustomerAppointment(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;

  const validation = validateAppointmentRequestPayload(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { vehicleId, preferredDate, preferredTime, reason } = validation.data;
  if (vehicleId !== null && !verifyOwnedVehicleId(customerId, userId, vehicleId, req.ip, res)) {
    return;
  }

  const nowEat = getNowEat();
  const created = runInTransaction((txDb) => {
    const insertRes = txDb
      .prepare(
        `INSERT INTO appointment_requests (
          customer_id,
          vehicle_id,
          preferred_date,
          preferred_time,
          reason,
          status,
          created_at_eat_iso,
          created_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, 'Pending', ?, ?)`,
      )
      .run(
        customerId,
        vehicleId,
        preferredDate,
        preferredTime,
        reason,
        nowEat.iso,
        nowEat.display,
      );

    const appointmentId = Number(insertRes.lastInsertRowid);

    txDb
      .prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        customerId,
        'APPOINTMENT_REQUESTED',
        `Requested appointment #${appointmentId} for ${preferredDate} at ${preferredTime}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );

    return txDb
      .prepare(
        `SELECT
          ar.id,
          ar.customer_id,
          ar.vehicle_id,
          v.plate_number AS vehicle_plate,
          ar.preferred_date,
          ar.preferred_time,
          ar.reason,
          ar.status,
          ar.created_at_eat_iso,
          ar.created_at_eat_display
        FROM appointment_requests ar
        LEFT JOIN vehicles v ON v.id = ar.vehicle_id AND v.customer_id = ar.customer_id
        WHERE ar.id = ? AND ar.customer_id = ?
        LIMIT 1`,
      )
      .get(appointmentId, customerId);
  });

  res.status(201).json({
    message: 'Appointment request saved to your account.',
    appointment: created,
  });
}

export function deleteOwnedAppointment(req: AuthenticatedRequest, res: Response) {
  const appointmentId = Number(req.params.appointmentId);
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const nowEat = getNowEat();

  runInTransaction((txDb) => {
    txDb
      .prepare('DELETE FROM appointment_requests WHERE id = ? AND customer_id = ?')
      .run(appointmentId, customerId);

    txDb
      .prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        customerId,
        'APPOINTMENT_CANCELLED',
        `Cancelled appointment request #${appointmentId} for customer #${customerId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );
  });

  res.status(200).json({ message: 'Appointment request cancelled.' });
}

// --- Repair Jobs & Service History (FR-10 Ownership Isolated) ---

export function getCustomerRepairJobs(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const repairJobs = db
    .prepare(
      `SELECT
        rj.id,
        rj.customer_id,
        rj.vehicle_id,
        v.plate_number AS vehicle_plate,
        rj.job_code,
        rj.title,
        rj.diagnosis_notes,
        rj.status,
        rj.updated_at_eat_iso,
        rj.updated_at_eat_display
      FROM repair_jobs rj
      LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
      WHERE rj.customer_id = ?
      ORDER BY rj.id DESC`,
    )
    .all(customerId);

  res.status(200).json({ repairJobs });
}

export function getOwnedRepairJob(req: AuthenticatedRequest, res: Response) {
  const jobId = Number(req.params.jobId);
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const repairJob = db
    .prepare(
      `SELECT
        rj.id,
        rj.customer_id,
        rj.vehicle_id,
        v.plate_number AS vehicle_plate,
        rj.job_code,
        rj.title,
        rj.diagnosis_notes,
        rj.status,
        rj.updated_at_eat_iso,
        rj.updated_at_eat_display
      FROM repair_jobs rj
      LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
      WHERE rj.id = ? AND rj.customer_id = ?
      LIMIT 1`,
    )
    .get(jobId, customerId);

  if (!repairJob) {
    res.status(404).json({ error: 'Repair job record not found.' });
    return;
  }

  res.status(200).json({ repairJob });
}

export function getCustomerServiceHistory(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const serviceHistory = db
    .prepare(
      `SELECT
        sh.id,
        sh.customer_id,
        sh.vehicle_id,
        v.plate_number AS vehicle_plate,
        sh.service_type,
        sh.status,
        sh.summary,
        sh.recorded_at_eat_iso,
        sh.recorded_at_eat_display
      FROM service_history sh
      LEFT JOIN vehicles v ON v.id = sh.vehicle_id AND v.customer_id = sh.customer_id
      WHERE sh.customer_id = ?
      ORDER BY sh.id DESC`,
    )
    .all(customerId);

  res.status(200).json({ serviceHistory });
}

export function getOwnedServiceHistoryRecord(req: AuthenticatedRequest, res: Response) {
  const historyId = Number(req.params.historyId);
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const record = db
    .prepare(
      `SELECT
        sh.id,
        sh.customer_id,
        sh.vehicle_id,
        v.plate_number AS vehicle_plate,
        sh.service_type,
        sh.status,
        sh.summary,
        sh.recorded_at_eat_iso,
        sh.recorded_at_eat_display
      FROM service_history sh
      LEFT JOIN vehicles v ON v.id = sh.vehicle_id AND v.customer_id = sh.customer_id
      WHERE sh.id = ? AND sh.customer_id = ?
      LIMIT 1`,
    )
    .get(historyId, customerId);

  if (!record) {
    res.status(404).json({ error: 'Service history record not found.' });
    return;
  }

  res.status(200).json({ serviceHistoryRecord: record });
}

// --- Staff / Admin Management Endpoints (RBAC Protected) ---

export function listCustomersForStaff(_req: AuthenticatedRequest, res: Response) {
  const db = getDatabase();
  const customers = db
    .prepare(
      `SELECT
        id,
        account_code,
        full_name,
        phone_e164,
        email,
        home_area,
        created_at_eat_display
      FROM customers
      ORDER BY id DESC
      LIMIT 100`,
    )
    .all();

  res.status(200).json({ customers });
}

export function listAuditLogsForAdmin(_req: AuthenticatedRequest, res: Response) {
  const db = getDatabase();
  const auditLogs = db
    .prepare(
      `SELECT
        id,
        actor_user_id,
        target_customer_id,
        action,
        details,
        occurred_at_eat_iso,
        occurred_at_eat_display
      FROM audit_logs
      ORDER BY id DESC
      LIMIT 100`,
    )
    .all();

  res.status(200).json({ auditLogs });
}
