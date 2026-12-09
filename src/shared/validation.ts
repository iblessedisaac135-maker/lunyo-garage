export interface PhoneNormalizationResult {
  valid: boolean;
  e164: string | null;
  localDisplay: string | null;
  error?: string;
}

/**
 * Normalizes Ugandan mobile phone formats into canonical E.164 (+2567XXXXXXXX).
 * Handles:
 * - 0772123456       -> +256772123456
 * - +256772123456    -> +256772123456
 * - 256772123456     -> +256772123456
 * - +2560772123456   -> +256772123456
 * - 772123456        -> +256772123456
 */
export function normalizeUgandaPhone(rawInput: string): PhoneNormalizationResult {
  if (typeof rawInput !== 'string') {
    return {
      valid: false,
      e164: null,
      localDisplay: null,
      error: 'Please enter your Ugandan phone number (e.g. 0772123456 or +256772123456).',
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
  const compact = trimmed.replace(/[\s\-().]/g, '');
  if (!/^\+?\d+$/.test(compact)) {
    return {
      valid: false,
      e164: null,
      localDisplay: null,
      error: 'Phone number can only contain digits and an optional +256 prefix.',
    };
  }

  let subscriberDigits = '';

  if (compact.startsWith('+2560') && compact.length === 14) {
    subscriberDigits = compact.slice(5);
  } else if (compact.startsWith('+256') && compact.length === 13) {
    subscriberDigits = compact.slice(4);
  } else if (compact.startsWith('2560') && compact.length === 13) {
    subscriberDigits = compact.slice(4);
  } else if (compact.startsWith('256') && compact.length === 12) {
    subscriberDigits = compact.slice(3);
  } else if (compact.startsWith('0') && compact.length === 10) {
    subscriberDigits = compact.slice(1);
  } else if (compact.length === 9 && compact.startsWith('7')) {
    subscriberDigits = compact;
  } else {
    return {
      valid: false,
      e164: null,
      localDisplay: null,
      error: 'Enter a valid 10-digit Ugandan mobile number (e.g. 0772123456 or +256772123456).',
    };
  }

  // Uganda mobile subscriber numbers begin with 7 followed by 8 digits
  if (!/^7\d{8}$/.test(subscriberDigits)) {
    return {
      valid: false,
      e164: null,
      localDisplay: null,
      error: 'Ugandan mobile numbers must start with 07X or +256 7X (e.g. 0772123456).',
    };
  }

  return {
    valid: true,
    e164: `+256${subscriberDigits}`,
    localDisplay: `0${subscriberDigits}`,
  };
}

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
