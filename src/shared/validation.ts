export interface PhoneNormalizationResult {
  valid: boolean;
  e164: string | null;
  localDisplay: string | null;
  kind?: 'ugandan' | 'international';
  error?: string;
}

/**
 * Normalizes both Ugandan phone formats (local 07XX/03XX/04XX and +256...)
 * and international E.164 numbers (+CC... or 00CC...) into canonical E.164.
 *
 * Examples:
 * - 0772123456       -> +256772123456
 * - +256772123456    -> +256772123456
 * - +2560772123456   -> +256772123456
 * - +254712345678    -> +254712345678
 * - 00447700900123   -> +447700900123
 */
export function normalizePhone(rawInput: string): PhoneNormalizationResult {
  if (typeof rawInput !== 'string') {
    return {
      valid: false,
      e164: null,
      localDisplay: null,
      error: 'Enter a valid Ugandan (e.g. 0772123456) or international phone number (e.g. +447700900123).',
    };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      e164: null,
      localDisplay: null,
      error: 'Phone number is required.',
    };
  }

  // Strip spaces, hyphens, dots, parentheses; preserve optional leading '+'
  let compact = trimmed.replace(/[\s\-().]/g, '');
  if (!/^\+?\d+$/.test(compact)) {
    return {
      valid: false,
      e164: null,
      localDisplay: null,
      error: 'Phone number can only contain digits and an optional leading + country code.',
    };
  }

  // Convert international dialing prefix 00 -> +
  if (compact.startsWith('00') && compact.length > 4) {
    compact = `+${compact.slice(2)}`;
  }

  // Check Ugandan formats first so 07XXXXXXXX and +2567XXXXXXXX always map identically
  let ugandaSubscriber: string | null = null;
  if (compact.startsWith('+2560') && compact.length === 14) {
    ugandaSubscriber = compact.slice(5);
  } else if (compact.startsWith('+256') && compact.length === 13) {
    ugandaSubscriber = compact.slice(4);
  } else if (compact.startsWith('2560') && compact.length === 13) {
    ugandaSubscriber = compact.slice(4);
  } else if (compact.startsWith('256') && compact.length === 12) {
    ugandaSubscriber = compact.slice(3);
  } else if (compact.startsWith('0') && compact.length === 10) {
    ugandaSubscriber = compact.slice(1);
  } else if (compact.length === 9 && compact.startsWith('7')) {
    ugandaSubscriber = compact;
  }

  if (ugandaSubscriber !== null) {
    if (/^[2347]\d{8}$/.test(ugandaSubscriber)) {
      return {
        valid: true,
        e164: `+256${ugandaSubscriber}`,
        localDisplay: `0${ugandaSubscriber}`,
        kind: 'ugandan',
      };
    }
    return {
      valid: false,
      e164: null,
      localDisplay: null,
      error: 'Ugandan numbers must be 10 digits locally (e.g. 0772123456) or +256 followed by 9 digits.',
    };
  }

  // Reject incomplete +256 or 256 Ugandan numbers rather than misclassifying
  if (compact.startsWith('+256') || compact.startsWith('256')) {
    return {
      valid: false,
      e164: null,
      localDisplay: null,
      error: 'Ugandan numbers must have 9 digits after +256 (e.g. +256772123456).',
    };
  }

  // International E.164 format (+[country code 1-9][6..14 remaining digits], total 7..15 digits)
  if (compact.startsWith('+')) {
    if (/^\+[1-9]\d{6,14}$/.test(compact)) {
      return {
        valid: true,
        e164: compact,
        localDisplay: compact,
        kind: 'international',
      };
    }
    return {
      valid: false,
      e164: null,
      localDisplay: null,
      error: 'International phone numbers must use E.164 format with 7 to 15 digits (e.g. +447700900123).',
    };
  }

  return {
    valid: false,
    e164: null,
    localDisplay: null,
    error: 'Enter a valid Ugandan number (e.g. 0772123456) or an international number starting with + (e.g. +254712345678).',
  };
}

export const normalizeUgandaPhone = normalizePhone;

export interface PasswordRuleState {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Empty' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  valid: boolean;
  rules: PasswordRuleState;
  error?: string;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const value = typeof password === 'string' ? password : '';
  const rules: PasswordRuleState = {
    minLength: value.length >= 8 && value.length <= 128,
    hasUppercase: /[A-Z]/.test(value),
    hasLowercase: /[a-z]/.test(value),
    hasNumber: /\d/.test(value),
    hasSymbol: /[^A-Za-z0-9\s]/.test(value),
  };

  if (!value) {
    return {
      score: 0,
      label: 'Empty',
      valid: false,
      rules,
      error: 'Password is required.',
    };
  }

  if (value.length > 128) {
    return {
      score: 1,
      label: 'Weak',
      valid: false,
      rules,
      error: 'Password must be 128 characters or fewer.',
    };
  }

  const passedCount = Object.values(rules).filter(Boolean).length;
  const allPassed = passedCount === 5;

  let score: 0 | 1 | 2 | 3 | 4 = 1;
  let label: PasswordStrengthResult['label'] = 'Weak';

  if (allPassed && value.length >= 12) {
    score = 4;
    label = 'Strong';
  } else if (allPassed) {
    score = 3;
    label = 'Good';
  } else if (passedCount >= 3 && value.length >= 8) {
    score = 2;
    label = 'Fair';
  } else {
    score = 1;
    label = 'Weak';
  }

  if (!allPassed) {
    const missing: string[] = [];
    if (!rules.minLength) missing.push('at least 8 characters');
    if (!rules.hasUppercase) missing.push('an uppercase letter');
    if (!rules.hasLowercase) missing.push('a lowercase letter');
    if (!rules.hasNumber) missing.push('a number');
    if (!rules.hasSymbol) missing.push('a symbol (e.g. !@#$%)');

    return {
      score,
      label,
      valid: false,
      rules,
      error: `Password must include ${missing.join(', ')}.`,
    };
  }

  return {
    score: score === 3 && value.length >= 10 ? 4 : score,
    label: score === 3 && value.length >= 10 ? 'Strong' : label,
    valid: true,
    rules,
  };
}

export function validateFullName(rawName: string): { valid: boolean; sanitized: string; error?: string } {
  const sanitized = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ') : '';
  if (!sanitized) {
    return { valid: false, sanitized: '', error: 'Full name is required.' };
  }
  if (sanitized.length < 2 || sanitized.length > 100) {
    return {
      valid: false,
      sanitized,
      error: 'Full name must be between 2 and 100 characters.',
    };
  }
  if (!/^[\p{L}\p{M}' .-]+$/u.test(sanitized)) {
    return {
      valid: false,
      sanitized,
      error: 'Full name may only contain letters, spaces, hyphens, periods, or apostrophes.',
    };
  }
  return { valid: true, sanitized };
}

export function validateEmailAddress(rawEmail: string): { valid: boolean; sanitized: string; error?: string } {
  const sanitized = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
  if (!sanitized) {
    return { valid: false, sanitized: '', error: 'Email address is required.' };
  }
  if (sanitized.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(sanitized)) {
    return {
      valid: false,
      sanitized,
      error: 'Enter a valid email address (e.g. name@example.com).',
    };
  }
  return { valid: true, sanitized };
}

export function validateHomeArea(rawAddress: unknown): { valid: boolean; sanitized: string | null; error?: string } {
  if (rawAddress === undefined || rawAddress === null) {
    return { valid: true, sanitized: null };
  }
  if (typeof rawAddress !== 'string') {
    return { valid: false, sanitized: null, error: 'Home area / address must be text.' };
  }
  const sanitized = rawAddress.trim().replace(/\s+/g, ' ');
  if (!sanitized) {
    return { valid: true, sanitized: null };
  }
  if (sanitized.length < 2 || sanitized.length > 200) {
    return {
      valid: false,
      sanitized,
      error: 'Home area / address must be between 2 and 200 characters.',
    };
  }
  return { valid: true, sanitized };
}
