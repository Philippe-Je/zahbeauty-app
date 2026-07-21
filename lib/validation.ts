// lib/validation.ts
// ----------------------------------------------------------------------------
// Pure input-validation + sanitization helpers. No UI, no side effects — each
// validator takes a value and returns { valid, error }, so screens can show the
// error string inline under the relevant field.
//
// Used by: signup, login, and the profile password-change flow. Centralizing
// the rules here means the same email/password/phone/name logic is applied
// everywhere and there's one place to change them.
// ----------------------------------------------------------------------------

// The standard shape every validator returns. `error` is only present when
// `valid` is false, and is a human-readable message ready to show the user.
export type ValidationResult = {
  valid: boolean;
  error?: string;
};

// A reusable "all good" result so we're not re-creating the object everywhere.
const OK: ValidationResult = { valid: true };

// ----------------------------------------------------------------------------
// EMAIL
// Format check + length cap. We keep the regex intentionally simple: it checks
// for "something@something.something" without spaces. Trying to fully validate
// every RFC-legal email with regex is a losing game — Supabase does the real
// verification server-side. This just catches obvious typos before we submit.
// ----------------------------------------------------------------------------
export function validateEmail(email: string): ValidationResult {
  const trimmed = email.trim();

  if (!trimmed) {
    return { valid: false, error: "Email is required." };
  }

  // Max length guard (255 is the practical DB/standard limit).
  if (trimmed.length > 255) {
    return { valid: false, error: "Email is too long." };
  }

  // Simple, robust pattern: non-space chars, @, non-space chars, dot, more.
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(trimmed)) {
    return { valid: false, error: "Enter a valid email address." };
  }

  return OK;
}

// ----------------------------------------------------------------------------
// PASSWORD
// Strength rule (per the project spec, appropriate for a payments app):
//   - at least 8 characters
//   - at least one uppercase letter
//   - at least one lowercase letter
//   - at least one number
//   - at least one special character
// We report the FIRST unmet requirement so the message is specific and
// actionable ("add a number") rather than a generic "password too weak".
// ----------------------------------------------------------------------------
export function validatePassword(password: string): ValidationResult {
  // Note: we do NOT trim passwords — leading/trailing spaces are valid
  // password characters and trimming would silently change what the user typed.

  if (password.length < 8) {
    return {
      valid: false,
      error: "Password must be at least 8 characters.",
    };
  }

  if (!/[A-Z]/.test(password)) {
    return {
      valid: false,
      error: "Password must include an uppercase letter.",
    };
  }

  if (!/[a-z]/.test(password)) {
    return {
      valid: false,
      error: "Password must include a lowercase letter.",
    };
  }

  if (!/[0-9]/.test(password)) {
    return {
      valid: false,
      error: "Password must include a number.",
    };
  }

  // Any character that isn't a letter or digit counts as "special".
  if (!/[^A-Za-z0-9]/.test(password)) {
    return {
      valid: false,
      error: "Password must include a special character (e.g. !?@#).",
    };
  }

  return OK;
}

// ----------------------------------------------------------------------------
// PHONE
// Required field. We strip everything except digits first, so common formats
// like "347-339-3046", "(347) 339 3046", or "+1 347 339 3046" all validate on
// their digit count. Accept 10–15 digits (10 = US local, up to 15 = full
// international per the E.164 max).
// ----------------------------------------------------------------------------
export function validatePhone(phone: string): ValidationResult {
  const trimmed = phone.trim();

  if (!trimmed) {
    return { valid: false, error: "Phone number is required." };
  }

  // Keep only digits for the length check.
  const digits = trimmed.replace(/\D/g, "");

  if (digits.length < 10 || digits.length > 15) {
    return {
      valid: false,
      error: "Enter a valid phone number.",
    };
  }

  return OK;
}

// ----------------------------------------------------------------------------
// NAME
// 2–100 characters after trimming, and no angle brackets (basic guard against
// someone pasting HTML/script-looking text into a field that gets displayed).
// ----------------------------------------------------------------------------
export function validateName(name: string): ValidationResult {
  const trimmed = name.trim();

  if (trimmed.length < 2) {
    return { valid: false, error: "Enter your full name." };
  }

  if (trimmed.length > 100) {
    return { valid: false, error: "Name is too long." };
  }

  // Reject angle brackets outright — no legitimate name contains < or >, and
  // this blocks the most obvious injection-looking input.
  if (/[<>]/.test(trimmed)) {
    return { valid: false, error: "Name contains invalid characters." };
  }

  return OK;
}

// ----------------------------------------------------------------------------
// SANITIZE FREE TEXT
// For user-entered text that gets stored and displayed back (review comments,
// names). Trims whitespace and strips angle brackets. This is a light cleanup,
// not a security boundary — React Native's <Text> doesn't interpret HTML, so
// the main goal is keeping stored data clean and predictable.
// ----------------------------------------------------------------------------
export function sanitizeText(text: string): string {
  return text.trim().replace(/[<>]/g, "");
}
