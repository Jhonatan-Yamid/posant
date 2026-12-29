import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

// Cifrado autenticado de secretos por tenant usando la clave ya existente de la app.
// Formato: v1:<iv base64url>:<tag base64url>:<ciphertext base64url>
const ALGORITHM = 'aes-256-gcm';
const PREFIX = 'v1:';

function encryptionKey() {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('NEXTAUTH_SECRET es requerido para cifrar credenciales por tenant');
  return createHash('sha256').update(secret).digest();
}

export function isEncryptedSecret(value) {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

export function encryptSecret(plain) {
  if (plain == null || plain === '') return null;
  const value = String(plain);
  if (isEncryptedSecret(value)) return value;
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `${PREFIX}${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptSecret(stored) {
  if (!isEncryptedSecret(stored)) return null;
  const parts = stored.slice(PREFIX.length).split(':');
  if (parts.length !== 3) return null;
  try {
    const decipher = createDecipheriv(ALGORITHM, encryptionKey(), Buffer.from(parts[0], 'base64url'));
    decipher.setAuthTag(Buffer.from(parts[1], 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(parts[2], 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
