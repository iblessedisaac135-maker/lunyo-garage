import type { Response } from 'express';
import { getDatabase, runInTransaction } from '../db/database.ts';
import type { AuthenticatedRequest } from '../middleware/ownershipGuard.ts';
import { getNowEat } from '../utils/eatTime.ts';
import {
  validateProfileUpdateRequest,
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
}

export function getCustomerPortalData(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId;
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
        updated_at_eat_iso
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

  const serviceHistory = db
    .prepare(
      `SELECT
        id,
        customer_id,
        vehicle_id,
        service_type,
        status,
        summary,
        recorded_at_eat_iso,
        recorded_at_eat_display
      FROM service_history
      WHERE customer_id = ?
      ORDER BY id DESC`,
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
    },
    vehicles,
    serviceHistory,
    auditLogs,
  });
}

export function updateCustomerProfile(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId;
  const userId = req.authUser!.userId;

  const validation = validateProfileUpdateRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { fullName, homeArea } = validation.data;
  const nowEat = getNowEat();

  const updated = runInTransaction((txDb) => {
    txDb
      .prepare('UPDATE users SET full_name = ?, updated_at_eat_iso = ? WHERE id = ?')
      .run(fullName, nowEat.iso, userId);

    txDb
      .prepare(
        'UPDATE customers SET full_name = ?, home_area = ?, updated_at_eat_iso = ? WHERE id = ?',
      )
      .run(fullName, homeArea, nowEat.iso, customerId);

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
        `Customer updated profile name and home area.`,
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
          updated_at_eat_iso
        FROM customers
        WHERE id = ?
        LIMIT 1`,
      )
      .get(customerId) as unknown as CustomerProfileRow;
  });

  res.status(200).json({
    message: 'Profile updated successfully.',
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
    },
  });
}

export function addCustomerVehicle(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId;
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
  const customerId = req.authUser!.customerId;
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
