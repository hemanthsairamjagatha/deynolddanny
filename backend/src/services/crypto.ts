// Web Crypto services — OTP generation, hashing, constant-time compare, token generation

/**
 * Constant-time string comparison using UTF-8 bytes and padded length loop.
 */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    const av = i < aBytes.length ? aBytes[i] : 0;
    const bv = i < bBytes.length ? bBytes[i] : 0;
    diff |= av ^ bv;
  }
  return diff === 0;
}

/**
 * Computes SHA-256 hex digest of any string.
 */
export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Computes HMAC-SHA256 hex digest with domain-separated key and message.
 */
export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Generates a cryptographically random 6-digit OTP using rejection sampling (strictly zero modulo bias).
 */
export async function generateOtp(): Promise<string> {
  const range = 900_000;
  const limit = Math.floor(0x1_0000_0000 / range) * range;
  const array = new Uint32Array(1);
  let val = 0;
  do {
    crypto.getRandomValues(array);
    val = array[0];
  } while (val >= limit);
  return (100000 + (val % range)).toString();
}

/**
 * Domain-separated HMAC-SHA256 OTP hash bound to email and purpose.
 */
export async function hashOtpHmac(
  otp: string,
  email: string,
  purpose: string,
  secret: string,
): Promise<string> {
  return hmacSha256Hex(secret, `otp:${purpose}:${email.toLowerCase()}:${otp}`);
}

/**
 * Returns a hex-encoded SHA-256 hash of (salt + otp) — preserved for refresh tokens & legacy/test compatibility.
 */
export async function hashOtp(otp: string, salt: string): Promise<string> {
  return sha256Hex(salt + otp);
}

/**
 * Constant-time OTP verification supporting both HMAC domain-separated hashes and legacy salt+otp hashes.
 */
export async function verifyOtp(
  otp: string,
  salt: string,
  storedHash: string,
  email?: string,
  purpose = 'login',
): Promise<boolean> {
  if (email) {
    const hmacHash = await hashOtpHmac(otp, email, purpose, salt);
    if (timingSafeEqualStrings(hmacHash, storedHash)) return true;
  }
  const legacyHash = await hashOtp(otp, salt);
  return timingSafeEqualStrings(legacyHash, storedHash);
}

/**
 * Generates a 64-character hex refresh token (256 bits of entropy).
 */
export function generateRefreshToken(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return Array.from(array)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Generates a prefixed ID using 12 random bytes (24 hex chars).
 */
export function generateId(prefix: string): string {
  const array = new Uint8Array(12);
  crypto.getRandomValues(array);
  const hex = Array.from(array)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return prefix + hex;
}
