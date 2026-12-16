import {
  evaluatePasswordStrength,
  normalizePhone,
  validateEmailAddress,
  validateFullName,
} from '../../shared/validation.ts';
import type { ValidationOutcome } from './customerValidator.ts';

export type StaffRole = 'mechanic' | 'manager' | 'admin' | 'super_admin';
export type AccountStatus = 'active' | 'inactive' | 'suspended';
export type JobCardStatus = 'Open' | 'In Progress' | 'Completed' | 'Delivered' | 'Cancelled';
export type JobCardPriority = 'Normal' | 'Urgent' | 'Critical';
export type ServiceRequestStatus = 'Submitted' | 'Reviewed' | 'Approved' | 'Cancelled';
export type AppointmentStatus = 'Pending' | 'Confirmed' | 'Rescheduled' | 'Cancelled';

const VALID_STAFF_ROLES = new Set<StaffRole>(['mechanic', 'manager', 'admin', 'super_admin']);
const VALID_STATUSES = new Set<AccountStatus>(['active', 'inactive', 'suspended']);
const VALID_JOB_STATUSES = new Set<JobCardStatus>([
  'Open',
  'In Progress',
  'Completed',
  'Delivered',
  'Cancelled',
]);
const VALID_JOB_PRIORITIES = new Set<JobCardPriority>(['Normal', 'Urgent', 'Critical']);
const VALID_SERVICE_REQ_STATUSES = new Set<ServiceRequestStatus>([
  'Submitted',
  'Reviewed',
  'Approved',
  'Cancelled',
]);
const VALID_APPOINTMENT_STATUSES = new Set<AppointmentStatus>([
  'Pending',
  'Confirmed',
  'Rescheduled',
  'Cancelled',
]);

function assertPlainObject(body: unknown): body is Record<string, unknown> {
  return Boolean(body) && typeof body === 'object' && !Array.isArray(body);
}

export interface SanitizedAdminBootstrapPayload {
  fullName: string;
  phoneE164: string;
  email: string;
  password: string;
  jobTitle: string;
  setupSecret: string;
}

export function validateAdminBootstrapRequest(
  rawBody: unknown,
  headerSecret: string | undefined,
): ValidationOutcome<SanitizedAdminBootstrapPayload> {
  if (!assertPlainObject(rawBody)) {
    return { valid: false, message: 'Invalid administrator setup payload.', fieldErrors: {} };
  }

  const forbiddenKeys = ['role', 'status', 'permissions', 'id', 'user_id', 'is_admin'];
  if (Object.keys(rawBody).some((key) => forbiddenKeys.includes(key))) {
    return {
      valid: false,
      message: 'Protected system attributes cannot be manually supplied during bootstrap.',
      fieldErrors: {},
    };
  }

  const fieldErrors: Record<string, string> = {};

  const nameCheck = validateFullName(
    typeof rawBody.full_name === 'string' ? rawBody.full_name : '',
  );
  if (!nameCheck.valid && nameCheck.error) fieldErrors.full_name = nameCheck.error;

  const phoneCheck = normalizePhone(typeof rawBody.phone === 'string' ? rawBody.phone : '');
  if (!phoneCheck.valid && phoneCheck.error) fieldErrors.phone = phoneCheck.error;

  const emailCheck = validateEmailAddress(typeof rawBody.email === 'string' ? rawBody.email : '');
  if (!emailCheck.valid && emailCheck.error) fieldErrors.email = emailCheck.error;

  const passwordRaw = typeof rawBody.password === 'string' ? rawBody.password : '';
  const confirmRaw = typeof rawBody.confirm_password === 'string' ? rawBody.confirm_password : '';

  const pwCheck = evaluatePasswordStrength(passwordRaw);
  if (!pwCheck.valid && pwCheck.error) fieldErrors.password = pwCheck.error;

  if (!confirmRaw) {
    fieldErrors.confirm_password = 'Please confirm your password.';
  } else if (passwordRaw !== confirmRaw) {
    fieldErrors.confirm_password = 'Passwords do not match.';
  }

  const rawTitle =
    typeof rawBody.job_title === 'string' && rawBody.job_title.trim()
      ? rawBody.job_title.trim().replace(/\s+/g, ' ')
      : 'Garage Administrator';
  if (rawTitle.length < 2 || rawTitle.length > 80) {
    fieldErrors.job_title = 'Job title must be between 2 and 80 characters.';
  }

  const setupSecret =
    (typeof headerSecret === 'string' && headerSecret.trim()) ||
    (typeof rawBody.setup_secret === 'string' ? rawBody.setup_secret.trim() : '');

  if (Object.keys(fieldErrors).length > 0 || !phoneCheck.e164) {
    return {
      valid: false,
      message: 'Please correct the highlighted administrator setup fields.',
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: {
      fullName: nameCheck.sanitized,
      phoneE164: phoneCheck.e164,
      email: emailCheck.sanitized,
      password: passwordRaw,
      jobTitle: rawTitle,
      setupSecret,
    },
  };
}

export interface SanitizedCreateStaffPayload {
  fullName: string;
  phoneE164: string;
  email: string;
  role: StaffRole;
  jobTitle: string;
  specialization: string | null;
  department: string | null;
  password: string;
}

export function validateCreateStaffRequest(
  rawBody: unknown,
): ValidationOutcome<SanitizedCreateStaffPayload> {
  if (!assertPlainObject(rawBody)) {
    return { valid: false, message: 'Invalid staff account payload.', fieldErrors: {} };
  }

  const fieldErrors: Record<string, string> = {};

  const nameCheck = validateFullName(
    typeof rawBody.full_name === 'string' ? rawBody.full_name : '',
  );
  if (!nameCheck.valid && nameCheck.error) fieldErrors.full_name = nameCheck.error;

  const phoneCheck = normalizePhone(typeof rawBody.phone === 'string' ? rawBody.phone : '');
  if (!phoneCheck.valid && phoneCheck.error) fieldErrors.phone = phoneCheck.error;

  const emailCheck = validateEmailAddress(typeof rawBody.email === 'string' ? rawBody.email : '');
  if (!emailCheck.valid && emailCheck.error) fieldErrors.email = emailCheck.error;

  const roleRaw = typeof rawBody.role === 'string' ? rawBody.role.trim().toLowerCase() : '';
  if (!VALID_STAFF_ROLES.has(roleRaw as StaffRole)) {
    fieldErrors.role = "Role must be 'mechanic', 'manager', 'admin', or 'super_admin'.";
  }

  const jobTitle =
    typeof rawBody.job_title === 'string' ? rawBody.job_title.trim().replace(/\s+/g, ' ') : '';
  if (!jobTitle) {
    fieldErrors.job_title = 'Job title is required (e.g. Senior Diagnostic Mechanic).';
  } else if (jobTitle.length < 2 || jobTitle.length > 80) {
    fieldErrors.job_title = 'Job title must be between 2 and 80 characters.';
  }

  let specialization: string | null = null;
  if (typeof rawBody.specialization === 'string' && rawBody.specialization.trim()) {
    const cleaned = rawBody.specialization.trim().replace(/\s+/g, ' ');
    if (cleaned.length > 120) {
      fieldErrors.specialization = 'Specialization must be 120 characters or fewer.';
    } else {
      specialization = cleaned;
    }
  }

  let department: string | null = null;
  if (typeof rawBody.department === 'string' && rawBody.department.trim()) {
    const cleaned = rawBody.department.trim().replace(/\s+/g, ' ');
    if (cleaned.length > 80) {
      fieldErrors.department = 'Department must be 80 characters or fewer.';
    } else {
      department = cleaned;
    }
  }

  const passwordRaw = typeof rawBody.password === 'string' ? rawBody.password : '';
  const confirmRaw = typeof rawBody.confirm_password === 'string' ? rawBody.confirm_password : '';

  const pwCheck = evaluatePasswordStrength(passwordRaw);
  if (!pwCheck.valid && pwCheck.error) fieldErrors.password = pwCheck.error;

  if (confirmRaw && passwordRaw !== confirmRaw) {
    fieldErrors.confirm_password = 'Passwords do not match.';
  }

  if (Object.keys(fieldErrors).length > 0 || !phoneCheck.e164) {
    return {
      valid: false,
      message: 'Please correct the highlighted staff account fields.',
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: {
      fullName: nameCheck.sanitized,
      phoneE164: phoneCheck.e164,
      email: emailCheck.sanitized,
      role: roleRaw as StaffRole,
      jobTitle,
      specialization,
      department,
      password: passwordRaw,
    },
  };
}

export interface SanitizedUpdateStaffPayload {
  role?: StaffRole;
  status?: AccountStatus;
  jobTitle?: string;
  specialization?: string | null;
}

export function validateUpdateStaffRequest(
  rawBody: unknown,
): ValidationOutcome<SanitizedUpdateStaffPayload> {
  if (!assertPlainObject(rawBody)) {
    return { valid: false, message: 'Invalid staff update payload.', fieldErrors: {} };
  }

  const fieldErrors: Record<string, string> = {};
  const result: SanitizedUpdateStaffPayload = {};

  if (rawBody.role !== undefined) {
    const roleRaw = typeof rawBody.role === 'string' ? rawBody.role.trim().toLowerCase() : '';
    if (!VALID_STAFF_ROLES.has(roleRaw as StaffRole)) {
      fieldErrors.role = "Role must be 'mechanic', 'manager', 'admin', or 'super_admin'.";
    } else {
      result.role = roleRaw as StaffRole;
    }
  }

  if (rawBody.status !== undefined) {
    const statusRaw =
      typeof rawBody.status === 'string' ? rawBody.status.trim().toLowerCase() : '';
    if (!VALID_STATUSES.has(statusRaw as AccountStatus)) {
      fieldErrors.status = "Status must be 'active', 'inactive', or 'suspended'.";
    } else {
      result.status = statusRaw as AccountStatus;
    }
  }

  if (rawBody.job_title !== undefined) {
    const title =
      typeof rawBody.job_title === 'string' ? rawBody.job_title.trim().replace(/\s+/g, ' ') : '';
    if (title.length < 2 || title.length > 80) {
      fieldErrors.job_title = 'Job title must be between 2 and 80 characters.';
    } else {
      result.jobTitle = title;
    }
  }

  if (rawBody.specialization !== undefined) {
    if (rawBody.specialization === null || rawBody.specialization === '') {
      result.specialization = null;
    } else if (typeof rawBody.specialization === 'string') {
      const cleaned = rawBody.specialization.trim().replace(/\s+/g, ' ');
      if (cleaned.length > 120) {
        fieldErrors.specialization = 'Specialization must be 120 characters or fewer.';
      } else {
        result.specialization = cleaned || null;
      }
    } else {
      fieldErrors.specialization = 'Invalid specialization value.';
    }
  }

  if (Object.keys(result).length === 0 && Object.keys(fieldErrors).length === 0) {
    return {
      valid: false,
      message: 'Provide at least one staff attribute (role, status, job_title, or specialization) to update.',
      fieldErrors: {},
    };
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { valid: false, message: 'Invalid staff update fields.', fieldErrors };
  }

  return { valid: true, data: result };
}

export interface SanitizedCreateJobCardPayload {
  customerId: number;
  vehicleId: number | null;
  serviceRequestId: number | null;
  appointmentId: number | null;
  assignedMechanicUserId: number | null;
  title: string;
  diagnosisNotes: string | null;
  workNotes: string | null;
  priority: JobCardPriority;
  estimatedCostUgx: number | null;
}

function parseOptionalPositiveInt(
  raw: unknown,
  fieldName: string,
  fieldErrors: Record<string, string>,
): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    fieldErrors[fieldName] = `Invalid ${fieldName} identifier.`;
    return null;
  }
  return n;
}

export function validateCreateJobCardRequest(
  rawBody: unknown,
): ValidationOutcome<SanitizedCreateJobCardPayload> {
  if (!assertPlainObject(rawBody)) {
    return { valid: false, message: 'Invalid job card payload.', fieldErrors: {} };
  }

  const fieldErrors: Record<string, string> = {};

  const customerId = Number(rawBody.customer_id);
  if (!Number.isInteger(customerId) || customerId <= 0) {
    fieldErrors.customer_id = 'Valid customer_id is required.';
  }

  const vehicleId = parseOptionalPositiveInt(rawBody.vehicle_id, 'vehicle_id', fieldErrors);
  const serviceRequestId = parseOptionalPositiveInt(
    rawBody.service_request_id,
    'service_request_id',
    fieldErrors,
  );
  const appointmentId = parseOptionalPositiveInt(
    rawBody.appointment_id,
    'appointment_id',
    fieldErrors,
  );
  const assignedMechanicUserId = parseOptionalPositiveInt(
    rawBody.assigned_mechanic_user_id,
    'assigned_mechanic_user_id',
    fieldErrors,
  );

  const title =
    typeof rawBody.title === 'string' ? rawBody.title.trim().replace(/\s+/g, ' ') : '';
  if (!title) {
    fieldErrors.title = 'Job card title is required (e.g. Brake Caliper Replacement).';
  } else if (title.length < 3 || title.length > 120) {
    fieldErrors.title = 'Job card title must be between 3 and 120 characters.';
  }

  let diagnosisNotes: string | null = null;
  if (typeof rawBody.diagnosis_notes === 'string' && rawBody.diagnosis_notes.trim()) {
    const cleaned = rawBody.diagnosis_notes.trim().replace(/\s+/g, ' ');
    if (cleaned.length > 1000) {
      fieldErrors.diagnosis_notes = 'Diagnosis notes must be 1000 characters or fewer.';
    } else {
      diagnosisNotes = cleaned;
    }
  }

  let workNotes: string | null = null;
  if (typeof rawBody.work_notes === 'string' && rawBody.work_notes.trim()) {
    const cleaned = rawBody.work_notes.trim().replace(/\s+/g, ' ');
    if (cleaned.length > 1000) {
      fieldErrors.work_notes = 'Work notes must be 1000 characters or fewer.';
    } else {
      workNotes = cleaned;
    }
  }

  let priority: JobCardPriority = 'Normal';
  if (rawBody.priority !== undefined && rawBody.priority !== null && rawBody.priority !== '') {
    const rawPriority = typeof rawBody.priority === 'string' ? rawBody.priority.trim() : '';
    if (!VALID_JOB_PRIORITIES.has(rawPriority as JobCardPriority)) {
      fieldErrors.priority = "Priority must be 'Normal', 'Urgent', or 'Critical'.";
    } else {
      priority = rawPriority as JobCardPriority;
    }
  }

  let estimatedCostUgx: number | null = null;
  if (
    rawBody.estimated_cost_ugx !== undefined &&
    rawBody.estimated_cost_ugx !== null &&
    rawBody.estimated_cost_ugx !== ''
  ) {
    const cost = Number(rawBody.estimated_cost_ugx);
    if (!Number.isInteger(cost) || cost < 0 || cost > 500_000_000) {
      fieldErrors.estimated_cost_ugx = 'Estimated cost must be a valid non-negative UGX amount.';
    } else {
      estimatedCostUgx = cost;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      message: 'Please correct the highlighted job card details.',
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: {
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
    },
  };
}

export function validateAssignMechanicRequest(
  rawBody: unknown,
): ValidationOutcome<{ assignedMechanicUserId: number | null }> {
  if (!assertPlainObject(rawBody)) {
    return { valid: false, message: 'Invalid assignment payload.', fieldErrors: {} };
  }

  if (
    rawBody.assigned_mechanic_user_id === null ||
    rawBody.assigned_mechanic_user_id === '' ||
    rawBody.assigned_mechanic_user_id === undefined
  ) {
    if (rawBody.assigned_mechanic_user_id === null) {
      return { valid: true, data: { assignedMechanicUserId: null } };
    }
    return {
      valid: false,
      message: 'Provide assigned_mechanic_user_id (or null to unassign).',
      fieldErrors: { assigned_mechanic_user_id: 'Select a mechanic or pass null to unassign.' },
    };
  }

  const mechanicId = Number(rawBody.assigned_mechanic_user_id);
  if (!Number.isInteger(mechanicId) || mechanicId <= 0) {
    return {
      valid: false,
      message: 'Invalid mechanic identifier.',
      fieldErrors: { assigned_mechanic_user_id: 'Invalid mechanic user ID.' },
    };
  }

  return { valid: true, data: { assignedMechanicUserId: mechanicId } };
}

export interface SanitizedUpdateJobCardPayload {
  status?: JobCardStatus;
  diagnosisNotes?: string | null;
  workNotes?: string | null;
  priority?: JobCardPriority;
  estimatedCostUgx?: number | null;
  progressNote?: string | null;
}

export function validateUpdateJobCardRequest(
  rawBody: unknown,
): ValidationOutcome<SanitizedUpdateJobCardPayload> {
  if (!assertPlainObject(rawBody)) {
    return { valid: false, message: 'Invalid job card update payload.', fieldErrors: {} };
  }

  const fieldErrors: Record<string, string> = {};
  const result: SanitizedUpdateJobCardPayload = {};

  if (rawBody.status !== undefined) {
    const rawStatus = typeof rawBody.status === 'string' ? rawBody.status.trim() : '';
    if (!VALID_JOB_STATUSES.has(rawStatus as JobCardStatus)) {
      fieldErrors.status =
        "Status must be 'Open', 'In Progress', 'Completed', 'Delivered', or 'Cancelled'.";
    } else {
      result.status = rawStatus as JobCardStatus;
    }
  }

  if (rawBody.diagnosis_notes !== undefined) {
    if (rawBody.diagnosis_notes === null || rawBody.diagnosis_notes === '') {
      result.diagnosisNotes = null;
    } else if (typeof rawBody.diagnosis_notes === 'string') {
      const cleaned = rawBody.diagnosis_notes.trim().replace(/\s+/g, ' ');
      if (cleaned.length > 1000) {
        fieldErrors.diagnosis_notes = 'Diagnosis notes must be 1000 characters or fewer.';
      } else {
        result.diagnosisNotes = cleaned || null;
      }
    } else {
      fieldErrors.diagnosis_notes = 'Invalid diagnosis notes.';
    }
  }

  if (rawBody.work_notes !== undefined) {
    if (rawBody.work_notes === null || rawBody.work_notes === '') {
      result.workNotes = null;
    } else if (typeof rawBody.work_notes === 'string') {
      const cleaned = rawBody.work_notes.trim().replace(/\s+/g, ' ');
      if (cleaned.length > 1000) {
        fieldErrors.work_notes = 'Work notes must be 1000 characters or fewer.';
      } else {
        result.workNotes = cleaned || null;
      }
    } else {
      fieldErrors.work_notes = 'Invalid work notes.';
    }
  }

  if (rawBody.priority !== undefined) {
    const rawPriority = typeof rawBody.priority === 'string' ? rawBody.priority.trim() : '';
    if (!VALID_JOB_PRIORITIES.has(rawPriority as JobCardPriority)) {
      fieldErrors.priority = "Priority must be 'Normal', 'Urgent', or 'Critical'.";
    } else {
      result.priority = rawPriority as JobCardPriority;
    }
  }

  if (rawBody.estimated_cost_ugx !== undefined) {
    if (rawBody.estimated_cost_ugx === null || rawBody.estimated_cost_ugx === '') {
      result.estimatedCostUgx = null;
    } else {
      const cost = Number(rawBody.estimated_cost_ugx);
      if (!Number.isInteger(cost) || cost < 0 || cost > 500_000_000) {
        fieldErrors.estimated_cost_ugx = 'Estimated cost must be a valid non-negative UGX amount.';
      } else {
        result.estimatedCostUgx = cost;
      }
    }
  }

  if (rawBody.progress_note !== undefined && rawBody.progress_note !== null && rawBody.progress_note !== '') {
    if (typeof rawBody.progress_note === 'string') {
      const cleaned = rawBody.progress_note.trim().replace(/\s+/g, ' ');
      if (cleaned.length > 500) {
        fieldErrors.progress_note = 'Progress note must be 500 characters or fewer.';
      } else {
        result.progressNote = cleaned;
      }
    } else {
      fieldErrors.progress_note = 'Invalid progress note.';
    }
  }

  if (Object.keys(result).length === 0 && Object.keys(fieldErrors).length === 0) {
    return {
      valid: false,
      message: 'Provide at least one job card field to update.',
      fieldErrors: {},
    };
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { valid: false, message: 'Invalid job card update details.', fieldErrors };
  }

  return { valid: true, data: result };
}

export function validateServiceRequestStatusUpdate(
  rawBody: unknown,
): ValidationOutcome<{ status: ServiceRequestStatus }> {
  if (!assertPlainObject(rawBody)) {
    return { valid: false, message: 'Invalid status payload.', fieldErrors: {} };
  }
  const statusRaw = typeof rawBody.status === 'string' ? rawBody.status.trim() : '';
  if (!VALID_SERVICE_REQ_STATUSES.has(statusRaw as ServiceRequestStatus)) {
    return {
      valid: false,
      message: "Status must be 'Submitted', 'Reviewed', 'Approved', or 'Cancelled'.",
      fieldErrors: { status: 'Invalid service request status.' },
    };
  }
  return { valid: true, data: { status: statusRaw as ServiceRequestStatus } };
}

export function validateAppointmentStatusUpdate(
  rawBody: unknown,
): ValidationOutcome<{ status: AppointmentStatus }> {
  if (!assertPlainObject(rawBody)) {
    return { valid: false, message: 'Invalid status payload.', fieldErrors: {} };
  }
  const statusRaw = typeof rawBody.status === 'string' ? rawBody.status.trim() : '';
  if (!VALID_APPOINTMENT_STATUSES.has(statusRaw as AppointmentStatus)) {
    return {
      valid: false,
      message: "Status must be 'Pending', 'Confirmed', 'Rescheduled', or 'Cancelled'.",
      fieldErrors: { status: 'Invalid appointment status.' },
    };
  }
  return { valid: true, data: { status: statusRaw as AppointmentStatus } };
}

export interface SanitizedChangeOwnPasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export function validateChangeOwnPasswordRequest(
  rawBody: unknown,
): ValidationOutcome<SanitizedChangeOwnPasswordPayload> {
  if (!assertPlainObject(rawBody)) {
    return { valid: false, message: 'Invalid password update payload.', fieldErrors: {} };
  }

  const forbiddenKeys = ['role', 'status', 'permissions', 'id', 'user_id', 'is_admin'];
  if (Object.keys(rawBody).some((key) => forbiddenKeys.includes(key))) {
    return {
      valid: false,
      message: 'Protected system attributes cannot be supplied in this request.',
      fieldErrors: {},
    };
  }

  const fieldErrors: Record<string, string> = {};
  const currentPassword =
    typeof rawBody.current_password === 'string' ? rawBody.current_password : '';
  const newPassword = typeof rawBody.new_password === 'string' ? rawBody.new_password : '';
  const confirmPassword =
    typeof rawBody.confirm_password === 'string' ? rawBody.confirm_password : '';

  if (!currentPassword) {
    fieldErrors.current_password = 'Enter your current password.';
  } else if (currentPassword.length > 128) {
    fieldErrors.current_password = 'Current password exceeds maximum length.';
  }

  const strength = evaluatePasswordStrength(newPassword);
  if (!strength.valid && strength.error) {
    fieldErrors.new_password = strength.error;
  } else if (currentPassword && newPassword === currentPassword) {
    fieldErrors.new_password =
      'Choose a new unique password that is different from your current password.';
  }

  if (!confirmPassword) {
    fieldErrors.confirm_password = 'Please confirm your new password.';
  } else if (newPassword !== confirmPassword) {
    fieldErrors.confirm_password = 'New passwords do not match.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      message: 'Please correct the highlighted password fields.',
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: {
      currentPassword,
      newPassword,
    },
  };
}

export interface SanitizedChangeOwnEmailPayload {
  newEmail: string;
  currentPassword: string;
}

export function validateChangeOwnEmailRequest(
  rawBody: unknown,
): ValidationOutcome<SanitizedChangeOwnEmailPayload> {
  if (!assertPlainObject(rawBody)) {
    return { valid: false, message: 'Invalid email update payload.', fieldErrors: {} };
  }

  const forbiddenKeys = ['role', 'status', 'permissions', 'id', 'user_id', 'is_admin'];
  if (Object.keys(rawBody).some((key) => forbiddenKeys.includes(key))) {
    return {
      valid: false,
      message: 'Protected system attributes cannot be supplied in this request.',
      fieldErrors: {},
    };
  }

  const fieldErrors: Record<string, string> = {};
  const emailCheck = validateEmailAddress(
    typeof rawBody.new_email === 'string' ? rawBody.new_email : '',
  );
  if (!emailCheck.valid && emailCheck.error) {
    fieldErrors.new_email = emailCheck.error;
  }

  const currentPassword =
    typeof rawBody.current_password === 'string' ? rawBody.current_password : '';
  if (!currentPassword) {
    fieldErrors.current_password = 'Enter your current password to confirm this email change.';
  } else if (currentPassword.length > 128) {
    fieldErrors.current_password = 'Current password exceeds maximum length.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      message: 'Please correct the highlighted email fields.',
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: {
      newEmail: emailCheck.sanitized,
      currentPassword,
    },
  };
}
