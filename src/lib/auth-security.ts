import crypto from "crypto";

/**
 * Generates a cryptographically secure temporary password meeting Supabase auth requirements.
 * Format: 'Adm!' + 14 high-entropy random characters from guaranteed character classes.
 */
export function generateSecureTemporaryPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefhgjkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%^&*";
  const all = upper + lower + digits + symbols;

  const bytes = crypto.randomBytes(14);
  const chars: string[] = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    symbols[bytes[3] % symbols.length],
  ];

  for (let i = 4; i < 14; i++) {
    chars.push(all[bytes[i] % all.length]);
  }

  // Fisher-Yates shuffle using crypto bytes
  const shuffleBytes = crypto.randomBytes(chars.length);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleBytes[i] % (i + 1);
    const temp = chars[i];
    chars[i] = chars[j];
    chars[j] = temp;
  }

  return "Adm!" + chars.join("");
}

/**
 * Server-side Permanent Password Policy Validation.
 * - Minimum 8 characters
 * - Maximum 72 characters (bcrypt safe limit)
 * - Must contain uppercase letter
 * - Must contain lowercase letter
 * - Must contain number or special character
 */
export function validatePermanentPassword(password: unknown): { valid: boolean; error?: string } {
  if (typeof password !== 'string' || !password.trim()) {
    return { valid: false, error: "Password is required and cannot be empty." };
  }

  if (password.length < 8) {
    return { valid: false, error: "Password must be at least 8 characters in length." };
  }

  if (password.length > 72) {
    return { valid: false, error: "Password must not exceed 72 characters." };
  }

  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigitOrSpecial = /[\d\W_]/.test(password);

  if (!hasUpper || !hasLower || !hasDigitOrSpecial) {
    return {
      valid: false,
      error: "Password must contain at least one uppercase letter, one lowercase letter, and one number or special character.",
    };
  }

  return { valid: true };
}

// =====================================================================
// IN-MEMORY RATE LIMITER & COOLDOWN (Sliding Window)
// =====================================================================

interface AttemptRecord {
  count: number;
  resetAt: number;
  lastAttemptAt: number;
}

const rateLimitStore = new Map<string, AttemptRecord>();

// Periodic cleanup of expired records (every 2 minutes)
if (typeof setInterval !== "undefined") {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of rateLimitStore.entries()) {
      if (v.resetAt < now) {
        rateLimitStore.delete(k);
      }
    }
  }, 120000);
  if (timer.unref) {
    timer.unref();
  }
}

export function checkRateLimit(key: string, config: { windowMs: number; maxAttempts: number }): {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const record = rateLimitStore.get(key);

  if (!record || record.resetAt <= now) {
    return { allowed: true, remaining: config.maxAttempts, retryAfterSeconds: 0 };
  }

  if (record.count >= config.maxAttempts) {
    const retryAfter = Math.ceil((record.resetAt - now) / 1000);
    return { allowed: false, remaining: 0, retryAfterSeconds: Math.max(1, retryAfter) };
  }

  return {
    allowed: true,
    remaining: config.maxAttempts - record.count,
    retryAfterSeconds: 0,
  };
}

export function recordFailedAttempt(key: string, windowMs: number): number {
  const now = Date.now();
  const record = rateLimitStore.get(key);

  if (!record || record.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs, lastAttemptAt: now });
    return 1;
  }

  record.count += 1;
  record.lastAttemptAt = now;
  return record.count;
}

export function checkCooldown(key: string, cooldownSeconds: number): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const record = rateLimitStore.get(key);

  if (!record) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const elapsedSeconds = Math.floor((now - record.lastAttemptAt) / 1000);
  if (elapsedSeconds < cooldownSeconds) {
    return { allowed: false, retryAfterSeconds: cooldownSeconds - elapsedSeconds };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordCooldownActivity(key: string, cooldownSeconds: number) {
  const now = Date.now();
  rateLimitStore.set(key, {
    count: 1,
    resetAt: now + cooldownSeconds * 1000,
    lastAttemptAt: now,
  });
}

export function resetRateLimit(key: string) {
  rateLimitStore.delete(key);
}

export function clearAllRateLimits() {
  rateLimitStore.clear();
}
