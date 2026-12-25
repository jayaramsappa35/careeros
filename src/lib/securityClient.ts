export interface PasswordStrengthResult {
  score: number; // 0..5
  label: 'Very Weak' | 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  meetsPolicy: boolean;
  checks: {
    length: boolean;
    upper: boolean;
    lower: boolean;
    digit: boolean;
    symbol: boolean;
  };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    length: password.length >= 10,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };
  const score = Object.values(checks).filter(Boolean).length;
  const label: PasswordStrengthResult['label'] =
    score <= 1 ? 'Very Weak' : score === 2 ? 'Weak' : score === 3 ? 'Fair' : score === 4 ? 'Strong' : 'Very Strong';
  const meetsPolicy = checks.length && checks.upper && checks.lower && checks.digit;
  return { score, label, meetsPolicy, checks };
}

const SESSION_KEY_STORAGE = 'careeros_device_session_key_v1';
let memorySessionKey: string | null = null;

function randomHex(bytes = 24): string {
  const arr = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Returns a random opaque device identifier sent only over authenticated requests
 * so the server can track and revoke individual device sessions (the server stores
 * only its SHA-256 hash). Not a bearer auth credential — Firebase ID token remains
 * the sole authentication proof.
 */
export function getOrCreateDeviceSessionKey(): string {
  if (memorySessionKey) return memorySessionKey;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const existing = window.sessionStorage.getItem(SESSION_KEY_STORAGE);
      if (existing && existing.length >= 16) {
        memorySessionKey = existing;
        return existing;
      }
      const next = randomHex(24);
      window.sessionStorage.setItem(SESSION_KEY_STORAGE, next);
      memorySessionKey = next;
      return next;
    }
  } catch {
    // Fallback to in-memory key only
  }
  memorySessionKey = randomHex(24);
  return memorySessionKey;
}

export function clearDeviceSessionKey(): void {
  memorySessionKey = null;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(SESSION_KEY_STORAGE);
    }
  } catch {
    // Ignore storage errors
  }
}
