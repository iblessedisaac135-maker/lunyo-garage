import {
  evaluatePasswordStrength,
  normalizePhone,
  validateEmailAddress,
  validateFullName,
  validateHomeArea,
} from '../../shared/validation.ts';

const FORBIDDEN_PRIVILEGE_KEYS = new Set([
  'role',
  'status',
  'permissions',
  'privileges',
  'id',
  'user_id',
  'userId',
  'customer_id',
  'customerId',
  'account_code',
  'accountCode',
  'is_admin',
  'isAdmin',
  'is_staff',
  'isStaff',
  'is_superuser',
  'isSuperuser',
  'password_hash',
  'passwordHash',
  'email_verified',
  'emailVerified',
  'created_at_eat_iso',
  'created_at_eat_display',
  'updated_at_eat_iso',
  'updated_at_eat_display',
]);

export interface SanitizedRegistrationPayload {
  fullName: string;
  phoneE164: string;
  email: string;
  homeArea: string | null;
  password: string;
}

export interface ValidationFailure {
  valid: false;
  message: string;
  fieldErrors: Record<string, string>;
}

export type ValidationOutcome<T> = { valid: true; data: T } | ValidationFailure;

function assertPlainObject(body: unknown): body is Record<string, unknown> {
  return Boolean(body) && typeof body === 'object' && !Array.isArray(body);
}

function hasForbiddenKeys(body: Record<string, unknown>): string[] {
  return Object.keys(body).filter((key) => FORBIDDEN_PRIVILEGE_KEYS.has(key));
}

export function validateRegistrationRequest(
  rawBody: unknown,
): ValidationOutcome<SanitizedRegistrationPayload> {
  if (!assertPlainObject(rawBody)) {
    return {
      valid: false,
      message: 'Invalid registration payload.',
      fieldErrors: {},
    };
  }

  const forbidden = hasForbiddenKeys(rawBody);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: 'Protected account attributes cannot be supplied during registration.',
      fieldErrors: {},
    };
  }

  const fieldErrors: Record<string, string> = {};

  const nameCheck = validateFullName(
    typeof rawBody.full_name === 'string' ? rawBody.full_name : '',
  );
  if (!nameCheck.valid && nameCheck.error) {
    fieldErrors.full_name = nameCheck.error;
  }

  const phoneCheck = normalizePhone(
    typeof rawBody.phone === 'string' ? rawBody.phone : '',
  );
  if (!phoneCheck.valid && phoneCheck.error) {
    fieldErrors.phone = phoneCheck.error;
  }

  const emailCheck = validateEmailAddress(
    typeof rawBody.email === 'string' ? rawBody.email : '',
  );
  if (!emailCheck.valid && emailCheck.error) {
    fieldErrors.email = emailCheck.error;
  }

  const addressCheck = validateHomeArea(rawBody.address);
  if (!addressCheck.valid && addressCheck.error) {
    fieldErrors.address = addressCheck.error;
  }

  const passwordRaw = typeof rawBody.password === 'string' ? rawBody.password : '';
  const confirmRaw =
    typeof rawBody.confirm_password === 'string' ? rawBody.confirm_password : '';

  const passwordCheck = evaluatePasswordStrength(passwordRaw);
  if (!passwordCheck.valid && passwordCheck.error) {
    fieldErrors.password = passwordCheck.error;
  }

  if (!confirmRaw) {
    fieldErrors.confirm_password = 'Please confirm your password.';
  } else if (passwordRaw !== confirmRaw) {
    fieldErrors.confirm_password = 'Passwords do not match.';
  }

  if (Object.keys(fieldErrors).length > 0 || !phoneCheck.e164) {
    return {
      valid: false,
      message: 'Please correct the highlighted fields below.',
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: {
      fullName: nameCheck.sanitized,
      phoneE164: phoneCheck.e164,
      email: emailCheck.sanitized,
      homeArea: addressCheck.sanitized,
      password: passwordRaw,
    },
  };
}

export interface SanitizedLoginPayload {
  identifierType: 'phone' | 'email';
  identifierValue: string;
  password: string;
}

export function validateLoginRequest(rawBody: unknown): ValidationOutcome<SanitizedLoginPayload> {
  if (!assertPlainObject(rawBody)) {
    return {
      valid: false,
      message: 'Invalid login payload.',
      fieldErrors: {},
    };
  }

  const fieldErrors: Record<string, string> = {};
  const hasExplicitEmailField = rawBody.email !== undefined;
  const emailRaw = typeof rawBody.email === 'string' ? rawBody.email.trim() : '';
  const identifierRaw =
    typeof rawBody.identifier === 'string' ? rawBody.identifier.trim() : '';
  const passwordRaw = typeof rawBody.password === 'string' ? rawBody.password : '';

  let identifierType: 'phone' | 'email' = 'email';
  let identifierValue = '';

  if (hasExplicitEmailField) {
    const emailCheck = validateEmailAddress(emailRaw);
    if (!emailCheck.valid && emailCheck.error) {
      fieldErrors.email = emailCheck.error;
    } else {
      identifierType = 'email';
      identifierValue = emailCheck.sanitized;
    }
  } else if (!identifierRaw) {
    fieldErrors.email = 'Email address is required.';
    fieldErrors.identifier = 'Enter your email address or phone number.';
  } else if (identifierRaw.includes('@')) {
    const emailCheck = validateEmailAddress(identifierRaw);
    if (!emailCheck.valid && emailCheck.error) {
      fieldErrors.identifier = emailCheck.error;
    } else {
      identifierType = 'email';
      identifierValue = emailCheck.sanitized;
    }
  } else {
    const phoneCheck = normalizePhone(identifierRaw);
    if (!phoneCheck.valid || !phoneCheck.e164) {
      fieldErrors.identifier =
        'Enter a valid email address (e.g. name@example.com) or phone number.';
    } else {
      identifierType = 'phone';
      identifierValue = phoneCheck.e164;
    }
  }

  if (!passwordRaw) {
    fieldErrors.password = 'Enter your password.';
  } else if (passwordRaw.length > 128) {
    fieldErrors.password = 'Password exceeds maximum length.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      message: 'Please check your sign-in details.',
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: {
      identifierType,
      identifierValue,
      password: passwordRaw,
    },
  };
}

export interface SanitizedProfileUpdatePayload {
  fullName: string;
  phoneE164: string;
  submittedEmail: string | null;
  homeArea: string | null;
}

export function validateProfileUpdateRequest(
  rawBody: unknown,
): ValidationOutcome<SanitizedProfileUpdatePayload> {
  if (!assertPlainObject(rawBody)) {
    return {
      valid: false,
      message: 'Invalid profile update payload.',
      fieldErrors: {},
    };
  }

  const forbidden = hasForbiddenKeys(rawBody);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message:
        'Protected account fields (Customer ID, Role, Permissions, Status) cannot be edited.',
      fieldErrors: {},
    };
  }

  const allowedKeys = new Set(['full_name', 'phone', 'address', 'email']);
  const unexpectedKeys = Object.keys(rawBody).filter((key) => !allowedKeys.has(key));
  if (unexpectedKeys.length > 0) {
    return {
      valid: false,
      message: 'Unsupported profile fields were submitted and rejected.',
      fieldErrors: {},
    };
  }

  const fieldErrors: Record<string, string> = {};
  const nameCheck = validateFullName(
    typeof rawBody.full_name === 'string' ? rawBody.full_name : '',
  );
  if (!nameCheck.valid && nameCheck.error) {
    fieldErrors.full_name = nameCheck.error;
  }

  const phoneCheck = normalizePhone(
    typeof rawBody.phone === 'string' ? rawBody.phone : '',
  );
  if (!phoneCheck.valid && phoneCheck.error) {
    fieldErrors.phone = phoneCheck.error;
  }

  let submittedEmail: string | null = null;
  if (rawBody.email !== undefined) {
    const emailCheck = validateEmailAddress(
      typeof rawBody.email === 'string' ? rawBody.email : '',
    );
    if (!emailCheck.valid && emailCheck.error) {
      fieldErrors.email = emailCheck.error;
    } else {
      submittedEmail = emailCheck.sanitized;
    }
  }

  const addressCheck = validateHomeArea(rawBody.address);
  if (!addressCheck.valid && addressCheck.error) {
    fieldErrors.address = addressCheck.error;
  }

  if (Object.keys(fieldErrors).length > 0 || !phoneCheck.e164) {
    return {
      valid: false,
      message: 'Please correct the highlighted fields before saving.',
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: {
      fullName: nameCheck.sanitized,
      phoneE164: phoneCheck.e164,
      submittedEmail,
      homeArea: addressCheck.sanitized,
    },
  };
}

export interface SanitizedEmailChangePayload {
  newEmail: string;
  currentPassword: string;
}

export function validateEmailChangeRequestPayload(
  rawBody: unknown,
): ValidationOutcome<SanitizedEmailChangePayload> {
  if (!assertPlainObject(rawBody)) {
    return {
      valid: false,
      message: 'Invalid email change request payload.',
      fieldErrors: {},
    };
  }

  const forbidden = hasForbiddenKeys(rawBody);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: 'Protected account attributes cannot be supplied.',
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
    fieldErrors.current_password = 'Enter your current password to confirm an email change.';
  } else if (currentPassword.length > 128) {
    fieldErrors.current_password = 'Password exceeds maximum length.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      message: 'Please correct the highlighted fields for your email change request.',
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

export interface SanitizedVehiclePayload {
  plateNumber: string;
  makeModel: string;
  vehicleYear: number | null;
  notes: string | null;
}

export function validateVehicleRequest(
  rawBody: unknown,
): ValidationOutcome<SanitizedVehiclePayload> {
  if (!assertPlainObject(rawBody)) {
    return {
      valid: false,
      message: 'Invalid vehicle details.',
      fieldErrors: {},
    };
  }

  const forbidden = hasForbiddenKeys(rawBody);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: 'Ownership fields cannot be supplied manually.',
      fieldErrors: {},
    };
  }

  const fieldErrors: Record<string, string> = {};

  const plateRaw =
    typeof rawBody.plate_number === 'string'
      ? rawBody.plate_number.trim().toUpperCase().replace(/\s+/g, ' ')
      : '';
  if (!plateRaw) {
    fieldErrors.plate_number = 'Number plate is required (e.g. UBG 412K).';
  } else if (plateRaw.length < 4 || plateRaw.length > 16 || !/^[A-Z0-9 -]+$/.test(plateRaw)) {
    fieldErrors.plate_number = 'Enter a valid registration plate (4–16 alphanumeric characters).';
  }

  const makeModelRaw =
    typeof rawBody.make_model === 'string'
      ? rawBody.make_model.trim().replace(/\s+/g, ' ')
      : '';
  if (!makeModelRaw) {
    fieldErrors.make_model = 'Vehicle make and model is required (e.g. Toyota Prado).';
  } else if (makeModelRaw.length < 2 || makeModelRaw.length > 80) {
    fieldErrors.make_model = 'Make and model must be between 2 and 80 characters.';
  }

  let parsedYear: number | null = null;
  if (rawBody.vehicle_year !== undefined && rawBody.vehicle_year !== null && rawBody.vehicle_year !== '') {
    const yearNum = Number(rawBody.vehicle_year);
    const maxYear = new Date().getUTCFullYear() + 1;
    if (!Number.isInteger(yearNum) || yearNum < 1950 || yearNum > maxYear) {
      fieldErrors.vehicle_year = `Enter a valid year between 1950 and ${maxYear}.`;
    } else {
      parsedYear = yearNum;
    }
  }

  let parsedNotes: string | null = null;
  if (typeof rawBody.notes === 'string' && rawBody.notes.trim()) {
    const cleanedNotes = rawBody.notes.trim().replace(/\s+/g, ' ');
    if (cleanedNotes.length > 240) {
      fieldErrors.notes = 'Vehicle notes must be 240 characters or fewer.';
    } else {
      parsedNotes = cleanedNotes;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      message: 'Please correct the vehicle details below.',
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: {
      plateNumber: plateRaw,
      makeModel: makeModelRaw,
      vehicleYear: parsedYear,
      notes: parsedNotes,
    },
  };
}

export interface SanitizedServiceRequestPayload {
  vehicleId: number | null;
  serviceType: string;
  description: string;
}

export function validateServiceRequestPayload(
  rawBody: unknown,
): ValidationOutcome<SanitizedServiceRequestPayload> {
  if (!assertPlainObject(rawBody)) {
    return {
      valid: false,
      message: 'Invalid service request payload.',
      fieldErrors: {},
    };
  }

  const forbidden = hasForbiddenKeys(rawBody);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: 'Ownership and workflow status fields cannot be supplied manually.',
      fieldErrors: {},
    };
  }

  const fieldErrors: Record<string, string> = {};

  let vehicleId: number | null = null;
  if (rawBody.vehicle_id !== undefined && rawBody.vehicle_id !== null && rawBody.vehicle_id !== '') {
    const parsed = Number(rawBody.vehicle_id);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      fieldErrors.vehicle_id = 'Select a valid vehicle from your account.';
    } else {
      vehicleId = parsed;
    }
  }

  const serviceType =
    typeof rawBody.service_type === 'string'
      ? rawBody.service_type.trim().replace(/\s+/g, ' ')
      : '';
  if (!serviceType) {
    fieldErrors.service_type = 'Service type is required (e.g. Engine Diagnostics).';
  } else if (serviceType.length < 2 || serviceType.length > 100) {
    fieldErrors.service_type = 'Service type must be between 2 and 100 characters.';
  }

  const description =
    typeof rawBody.description === 'string'
      ? rawBody.description.trim().replace(/\s+/g, ' ')
      : '';
  if (!description) {
    fieldErrors.description = 'Describe the vehicle issue or requested work.';
  } else if (description.length < 5 || description.length > 1000) {
    fieldErrors.description = 'Description must be between 5 and 1000 characters.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      message: 'Please correct the service request details.',
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: {
      vehicleId,
      serviceType,
      description,
    },
  };
}

export interface SanitizedAppointmentRequestPayload {
  vehicleId: number | null;
  preferredDate: string;
  preferredTime: string;
  reason: string;
}

export function validateAppointmentRequestPayload(
  rawBody: unknown,
): ValidationOutcome<SanitizedAppointmentRequestPayload> {
  if (!assertPlainObject(rawBody)) {
    return {
      valid: false,
      message: 'Invalid appointment request payload.',
      fieldErrors: {},
    };
  }

  const forbidden = hasForbiddenKeys(rawBody);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: 'Ownership and workflow status fields cannot be supplied manually.',
      fieldErrors: {},
    };
  }

  const fieldErrors: Record<string, string> = {};

  let vehicleId: number | null = null;
  if (rawBody.vehicle_id !== undefined && rawBody.vehicle_id !== null && rawBody.vehicle_id !== '') {
    const parsed = Number(rawBody.vehicle_id);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      fieldErrors.vehicle_id = 'Select a valid vehicle from your account.';
    } else {
      vehicleId = parsed;
    }
  }

  const preferredDate =
    typeof rawBody.preferred_date === 'string' ? rawBody.preferred_date.trim() : '';
  if (!preferredDate) {
    fieldErrors.preferred_date = 'Preferred appointment date is required.';
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(preferredDate)) {
    fieldErrors.preferred_date = 'Use YYYY-MM-DD date format (e.g. 2026-04-20).';
  }

  const preferredTime =
    typeof rawBody.preferred_time === 'string'
      ? rawBody.preferred_time.trim().replace(/\s+/g, ' ')
      : '';
  if (!preferredTime) {
    fieldErrors.preferred_time = 'Preferred time slot is required (e.g. 09:00 EAT).';
  } else if (preferredTime.length < 2 || preferredTime.length > 40) {
    fieldErrors.preferred_time = 'Preferred time must be between 2 and 40 characters.';
  }

  const reason =
    typeof rawBody.reason === 'string'
      ? rawBody.reason.trim().replace(/\s+/g, ' ')
      : '';
  if (!reason) {
    fieldErrors.reason = 'Reason for appointment is required.';
  } else if (reason.length < 3 || reason.length > 500) {
    fieldErrors.reason = 'Reason must be between 3 and 500 characters.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      message: 'Please correct the appointment details.',
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: {
      vehicleId,
      preferredDate,
      preferredTime,
      reason,
    },
  };
}

export interface SanitizedForgotPasswordPayload {
  identifierType: 'email' | 'phone';
  identifierValue: string;
}

export function validateForgotPasswordRequest(
  rawBody: unknown,
): ValidationOutcome<SanitizedForgotPasswordPayload> {
  if (!assertPlainObject(rawBody)) {
    return {
      valid: false,
      message: 'Invalid password reset request.',
      fieldErrors: {},
    };
  }

  const rawIdentifier =
    typeof rawBody.identifier === 'string'
      ? rawBody.identifier.trim()
      : typeof rawBody.email === 'string'
        ? rawBody.email.trim()
        : '';

  if (!rawIdentifier) {
    return {
      valid: false,
      message: 'Enter your registered email address or Ugandan phone number.',
      fieldErrors: {
        identifier: 'Email address or phone number is required.',
      },
    };
  }

  if (rawIdentifier.includes('@')) {
    const emailCheck = validateEmailAddress(rawIdentifier);
    if (!emailCheck.valid) {
      return {
        valid: false,
        message: 'Please enter a valid email address.',
        fieldErrors: {
          identifier: emailCheck.error || 'Enter a valid email address.',
        },
      };
    }

    return {
      valid: true,
      data: {
        identifierType: 'email',
        identifierValue: emailCheck.sanitized,
      },
    };
  }

  const phoneCheck = normalizePhone(rawIdentifier);
  if (!phoneCheck.valid || !phoneCheck.e164) {
    return {
      valid: false,
      message: 'Please enter a valid email address or Ugandan phone number.',
      fieldErrors: {
        identifier:
          phoneCheck.error ||
          'Enter a valid email address or Ugandan phone number (e.g. 0772123456 or +256772123456).',
      },
    };
  }

  return {
    valid: true,
    data: {
      identifierType: 'phone',
      identifierValue: phoneCheck.e164,
    },
  };
}

export interface SanitizedResetPasswordPayload {
  token: string;
  newPassword: string;
}

export function validateResetPasswordRequest(
  rawBody: unknown,
): ValidationOutcome<SanitizedResetPasswordPayload> {
  if (!assertPlainObject(rawBody)) {
    return {
      valid: false,
      message: 'Invalid password reset submission.',
      fieldErrors: {},
    };
  }

  const forbidden = hasForbiddenKeys(rawBody);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: 'Protected account attributes cannot be supplied during password reset.',
      fieldErrors: {},
    };
  }

  const fieldErrors: Record<string, string> = {};
  const token = typeof rawBody.token === 'string' ? rawBody.token.trim() : '';
  if (!token || token.length < 20 || token.length > 256 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    fieldErrors.token = 'Enter the valid reset code or use the full reset link.';
  }

  const newPassword = typeof rawBody.new_password === 'string' ? rawBody.new_password : '';
  const confirmPassword =
    typeof rawBody.confirm_password === 'string' ? rawBody.confirm_password : '';

  const strength = evaluatePasswordStrength(newPassword);
  if (!strength.valid && strength.error) {
    fieldErrors.new_password = strength.error;
  }

  if (!confirmPassword) {
    fieldErrors.confirm_password = 'Please confirm your new password.';
  } else if (newPassword !== confirmPassword) {
    fieldErrors.confirm_password = 'Passwords do not match.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      valid: false,
      message: 'Please correct the highlighted fields below.',
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: {
      token,
      newPassword,
    },
  };
}
